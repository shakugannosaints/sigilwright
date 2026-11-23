import { polygonFacts, regularPolygonKind } from '../../core/geometry/facts'
import { boundaryHighlights, boundaryIndex } from '../../core/geometry/entities'
import { spanArms } from '../../core/geometry/straight'
import { defineLeyNamed, defineNamedSigil } from '../../core/registry'
import { TAU, angleNear, angleOf, dist, modAngle, nearV, polar, sub, type V2 } from '../../core/math/vec'
import type { LeyModel } from '../../core/ley/ley'
import type { CurioReward } from '../../core/sigil/defs'
import { addShape } from '../../core/sigil/ops'
import { emptyDoc, type Features, type FeatureShape, type Params, type SigilDoc } from '../../core/sigil/types'
import { BAL } from '../economy/balance'

// R7 — 拾遗 (curios): common, easily stumbled-upon figures. Each attempts its instant reward once
// (BAL.curio) and carries no permanent multiplier; the veiled atlas card shows only a cryptic verse.
// Every curio ships a sample construction used by the atlas thumbnail and the tests.

const P = Math.PI
const atol = (f: Features) => Math.max(0.01, f.tol * 1.5)
const par = (f: Features, s: FeatureShape): Params => f.src.get(s.id)!.p
const of = (f: Features, ...prims: string[]) => f.active.filter(s => prims.includes(s.prim))
/** Drawn circles (the ward ring excluded). */
const drawn = (f: Features) => f.circles.filter(c => c.id !== 'ward' && f.byId.get(c.id)?.prim !== 'sub')
const noWard = (ids: string[]) => ids.filter(id => id !== 'ward')

/** One distinct witness in every angular slot. Extra strokes do not disqualify a
 * complete figure, and two near directions cannot stand in for a missing slot. */
function directionSlots(angs: number[], k: number, tol: number, phase?: number): number[] | null {
  if (angs.length < k || angs.some(a => !Number.isFinite(a))) return null
  const sorted = angs.map((a, i) => ({ a: modAngle(a), i })).sort((a, b) => a.a - b.a || a.i - b.i)
  const wrapped = [-TAU, 0, TAU].flatMap(offset => sorted.map(s => ({ a: s.a + offset, i: s.i })))
  const candidates = (a: number) => {
    let lo = 0, hi = wrapped.length
    while (lo < hi) { const mid = (lo + hi) >>> 1; wrapped[mid].a < a - tol ? lo = mid + 1 : hi = mid }
    const ids: number[] = []
    for (let j = lo; j < wrapped.length && wrapped[j].a <= a + tol; j++) ids.push(wrapped[j].i)
    return ids
  }
  for (const start of phase === undefined ? angs : [phase]) {
    const slots = Array.from({ length: k }, (_, i) => candidates(modAngle(start + i * TAU / k)))
    if (slots.some(s => !s.length)) continue
    const owner = new Int32Array(angs.length).fill(-1), chosen = new Int32Array(k).fill(-1)
    const place = (slot: number, seen: Set<number>): boolean => {
      // Prefer free evidence; reroute earlier choices only when bands overlap.
      for (const i of slots[slot]) if (owner[i] < 0) { owner[i] = slot; chosen[slot] = i; return true }
      for (const i of slots[slot]) {
        if (seen.has(i)) continue
        seen.add(i)
        if (place(owner[i], seen)) { owner[i] = slot; chosen[slot] = i; return true }
      }
      return false
    }
    if (slots.every((_s, i) => place(i, new Set()))) return Array.from(chosen)
  }
  return null
}

/** Preserve figures with any complete regular order above their declared minimum. */
function regularSubset(angs: number[], minK: number, tol: number): number[] | null {
  if (angs.length < minK) return null
  const sorted = angs.map(a => modAngle(a)).sort((a, b) => a - b)
  let gap = 0
  for (let i = 0; i < sorted.length; i++) gap = Math.max(gap, (i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + TAU) - sorted[i])
  // A complete k-slot grid cannot leave a gap wider than its step plus the
  // two endpoint tolerances. This only rejects impossible orders, not phases.
  const maxK = gap > tol * 2 ? Math.min(angs.length, Math.floor(TAU / (gap - tol * 2) + 1e-9)) : angs.length
  for (let k = minK; k <= maxK; k++) {
    const hit = directionSlots(angs, k, tol)
    if (hit) return hit
  }
  return null
}

type Pt = { id: string; c: V2; r: number }
/** Items of equal size whose centres sit evenly on a ring (≥ minK of them). */
function ring(items: Pt[], f: Features, minK: number, ok: (d: number, r: number) => boolean): string[] | null {
  const tol = f.tol, at = atol(f)
  const searched = new Set<number>()
  const centers = items.map(b => b.c)
  for (const a of items) {
    if (searched.has(a.r)) continue
    searched.add(a.r)
    const same = items.filter(b => Math.abs(b.r - a.r) <= tol)
    if (same.length < minK) continue
    const mean = { x: same.reduce((s, b) => s + b.c.x, 0) / same.length, y: same.reduce((s, b) => s + b.c.y, 0) / same.length }
    const cands: V2[] = [{ x: 0, y: 0 }, mean, ...centers]
    for (const O of cands) {
      const distances = same.map(b => dist(b.c, O))
      const sorted = distances.map((d, i) => ({ d, i })).sort((a, b) => a.d - b.d)
      const finite = distances.every(Number.isFinite)
      const searchedRings = new Set<string>()
      for (let ref = 0; ref < same.length; ref++) {
        const d = distances[ref]
        if (d < 0.02 || !ok(d, a.r)) continue
        let mem: Pt[]
        if (!finite) mem = same.filter((_b, i) => Math.abs(distances[i] - d) <= tol)
        else {
          // Binary bounds use the original subtraction / tolerance predicate,
          // including its rounding at the boundary. Restore input order before
          // direction grouping, and skip only exactly identical member sets.
          const bound = (before: (x: number) => boolean) => {
            let lo = 0, hi = sorted.length
            while (lo < hi) { const mid = (lo + hi) >>> 1; before(sorted[mid].d) ? lo = mid + 1 : hi = mid }
            return lo
          }
          const lo = bound(x => x < d && d - x > tol)
          const hi = bound(x => x <= d || x - d <= tol)
          if (hi - lo < minK) continue
          const key = `${lo}:${hi}`
          if (searchedRings.has(key)) continue
          searchedRings.add(key)
          mem = sorted.slice(lo, hi).sort((a, b) => a.i - b.i).map(({ i }) => same[i])
        }
        if (mem.length < minK) continue
        const hit = regularSubset(mem.map(b => angleOf(sub(b.c, O))), minK, at)
        if (hit) return hit.map(i => mem[i].id)
      }
    }
    // An extra member shifts the mean of a translated ring. Recover its centre
    // from an adjacent pair and a possible regular order instead of assuming
    // the drawing is centred on the ward or all equal-size items participate.
    const xs = [...same].sort((a, b) => a.c.x - b.c.x)
    const low = { x: xs[0].c.x, y: Math.min(...same.map(b => b.c.y)) }
    const high = { x: xs[xs.length - 1].c.x, y: Math.max(...same.map(b => b.c.y)) }
    const bounded = at < P / 2 - P / minK, diameter = dist(low, high)
    const hasPoint = (p: V2, radius: number) => {
      let lo = 0, hi = xs.length
      while (lo < hi) { const mid = (lo + hi) >>> 1; xs[mid].c.x < p.x - radius ? lo = mid + 1 : hi = mid }
      for (let i = lo; i < xs.length && xs[i].c.x <= p.x + radius; i++) if (nearV(xs[i].c, p, radius)) return true
      return false
    }
    for (let i = 0; i < same.length; i++) for (let j = i + 1; j < same.length; j++) {
      const a = same[i].c, b = same[j].c, chord = dist(a, b)
      if (chord < 1e-10) continue
      // A full angular grid surrounds its centre. Thus its centre is inside
      // this cohort's box and its orbital radius cannot exceed the box diagonal.
      const maxK = bounded ? Math.min(same.length, Math.floor(P / Math.asin(Math.min(1, chord / (2 * diameter))) + 1e-9)) : same.length
      for (let k = minK; k <= maxK; k++) {
        const step = TAU / k, h = 1 / (2 * Math.tan(P / k)), radius = chord / (2 * Math.sin(P / k))
        if (radius < .02 || !ok(radius, same[i].r)) continue
        for (const sign of [-1, 1]) {
          const O = { x: (a.x + b.x) / 2 - sign * (b.y - a.y) * h, y: (a.y + b.y) / 2 + sign * (b.x - a.x) * h }
          if (bounded && (O.x < low.x || O.x > high.x || O.y < low.y || O.y > high.y)) continue
          const third = polar(radius, angleOf(sub(b, O)) + sign * step)
          // A full proof must supply this neighbour too. Index rejection avoids
          // scanning the whole cohort for every impossible pair/order.
          if (!hasPoint({ x: O.x + third.x, y: O.y + third.y }, tol * 2 + radius * at * 2)) continue
          const mem = same.filter(c => Math.abs(dist(c.c, O) - radius) <= tol)
          const hit = regularSubset(mem.map(c => angleOf(sub(c.c, O))), minK, at)
          if (hit) return hit.map(i => mem[i].id)
        }
      }
    }
  }
  return null
}

type Poly = { id: string; prim: string; c: V2; R: number; n: number; rot: number; vs: V2[] }
const polys = (f: Features, ...prims: string[]): Poly[] =>
  boundaryIndex(f).outlines.flatMap(s => {
    const facts = polygonFacts(s.geom, f.tol), regular = facts?.regular
    const kind = regular ? regularPolygonKind(regular.n) : s.geom.star ? 'star' : undefined
    if (!kind || !prims.includes(kind)) return []
    return [{ id: s.id, prim: kind, c: facts?.circum?.c ?? s.geom.center!, R: facts?.circum?.r ?? s.geom.radius!, n: regular?.n ?? s.geom.star!.n, rot: regular?.rot ?? angleOf(sub(s.geom.vertices[0], s.geom.center!)), vs: s.geom.vertices }]
  })

/** Two or more concentric equal polygons/stars whose vertex directions together make m even spokes. */
function union(f: Features, m: number): string[] | null {
  const ps = polys(f, 'tri', 'square', 'pent', 'hex', 'star')
  const at = atol(f)
  for (const a of ps) {
    const group = ps.filter(b => nearV(b.c, a.c, f.tol) && Math.abs(b.R - a.R) <= f.tol)
    if (group.length < 2) continue
    // All phases about this center test the same corner directions.
    const directions = new Map(group.map(b => [b, b.vs.map(v => angleOf(sub(v, a.c)))]))
    const angles = (b: Poly) => directions.get(b)!
    for (const phase of group.flatMap(angles)) {
      // The construction combines at least two complete aligned outlines.
      // Off-grid noise must not make a lone m-point star count as a union.
      const aligned = group.filter(b => angles(b).every(v => angleNear(v, phase, TAU / m, at)))
      if (aligned.length < 2) continue
      const hit = directionSlots(aligned.flatMap(angles), m, at, phase)
      if (hit) return aligned.map(b => b.id)
    }
  }
  return null
}

/** A circle matching (c, r). */
const circleAt = (f: Features, c: V2, r: number) => f.circles.find(k => nearV(k.c, c, f.tol) && Math.abs(k.r - r) <= f.tol)

// ── registration ─────────────────────────────────────────────────
type Detect = (f: Features) => string[] | null
const curioFacts = new Map<string, Map<Detect, string[] | null>>()
let curioWeight = 0
const uncachedCurios = new Map<string, Detect>()

/** These detectors read only drawn geometry, source parameters and tolerance. */
function cachedCurio(detect: Detect, f: Features): string[] | null {
  const key = f.detectionKeys?.get(curioFacts) ?? JSON.stringify([f.tol, f.active.map(s => [s.id, s.prim, s.family, s.geom, f.src.get(s.id)?.p]),
    [...(f.aliases ?? [])].map(([id, aliases]) => [id, aliases.map(alias => [alias, f.byId.get(alias)?.geom])]),
    f.circles.map(c => [c, f.byId.get(c.id)?.prim])])
  f.detectionKeys?.set(curioFacts, key)
  let row = curioFacts.get(key)
  if (row) { curioFacts.delete(key); curioFacts.set(key, row) }
  else {
    row = new Map(); curioFacts.set(key, row); curioWeight += key.length * 2
    while (curioFacts.size > 1 && (curioFacts.size > 2048 || curioWeight > 32 * 1024 * 1024)) {
      const first = curioFacts.keys().next().value!
      curioWeight -= first.length * 2; curioFacts.delete(first)
    }
  }
  if (!row.has(detect)) row.set(detect, detect(f)?.slice() ?? null)
  const ids = row.get(detect)
  return ids ? boundaryHighlights(f, ids) : null
}

export function detectCurioUncached(id: string, f: Features): string[] | null {
  const ids = uncachedCurios.get(id)?.(f)
  return ids ? boundaryHighlights(f, ids) : null
}
function curio(key: keyof typeof BAL.curio, tier: number, primitives: string[], detect: Detect, sample: () => SigilDoc): void {
  const id = `named.c.${key}`
  uncachedCurios.set(id, detect)
  const reward = BAL.curio[key] as CurioReward
  defineNamedSigil({
    id, nameKey: id, descKey: `${id}.desc`, flavorKey: `flavor.${id}`, difficulty: tier,
    progress: { primitives },
    bonusKey: 'named.curio.reward',
    bonus: reward.startMana ? [{ stat: 'start.mana', op: 'add', value: reward.startMana, source: id }] : [],
    minor: { tier, reward },
    detect: f => cachedCurio(detect, f), sample,
  })
}

// Sample helpers
type D = SigilDoc
const add = (d: D, prim: string, p: Params): D => addShape(d, prim, p).doc
const ngon = (d: D, prim: string, R: number, rot: number, cx = 0, cy = 0, extra: Params = {}) => add(d, prim, { cx, cy, R, rot, ...extra })
const circ = (d: D, r: number, cx = 0, cy = 0) => add(d, 'circle', { cx, cy, r })
const seg = (d: D, a: V2, b: V2) => add(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y })
const build = (...fs: ((d: D) => D)[]) => () => fs.reduce((d, g) => g(d), emptyDoc())
const times = (n: number, g: (d: D, i: number) => D) => (d: D) => { for (let i = 0; i < n; i++) d = g(d, i); return d }

// ── Tier I ───────────────────────────────────────────────────────
curio('twelve', 1, ['hex'], f => union(f, 12), build(d => ngon(d, 'hex', 0.8, 0), d => ngon(d, 'hex', 0.8, P / 6)))
// The player's own clumsy construction: four hexagons turned by quarter-hours.
curio('solar', 1, ['hex'], f => union(f, 24), build(times(4, (d, i) => ngon(d, 'hex', 1, P / 2 - (i * P) / 4)), d => circ(d, Math.sqrt(3) / 2)))
curio('eight', 1, ['square'], f => union(f, 8), build(d => ngon(d, 'square', 0.8, 0), d => ngon(d, 'square', 0.8, P / 4)))
curio('rings', 1, ['circle'], f => {
  const cs = drawn(f)
  for (const a of cs) {
    const g = cs.filter(b => nearV(b.c, a.c, f.tol))
    const rs: number[] = []
    for (const b of g) if (!rs.some(r => Math.abs(r - b.r) <= f.tol * 2)) rs.push(b.r)
    if (rs.length >= 5) return g.map(b => b.id)
  }
  return null
}, build(times(5, (d, i) => circ(d, 0.2 + 0.15 * i))))
curio('trio', 1, ['circle'], f => {
  const cs = drawn(f)
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) for (let k = j + 1; k < cs.length; k++) {
    const t = [cs[i], cs[j], cs[k]], r = t[0].r
    if (t.some(c => Math.abs(c.r - r) > f.tol)) continue
    if ([[0, 1], [1, 2], [0, 2]].every(([a, b]) => Math.abs(dist(t[a].c, t[b].c) - r) <= f.tol)) return t.map(c => c.id)
  }
  return null
}, build(times(3, (d, i) => { const c = polar(0.4 / Math.sqrt(3), P / 2 + (i * TAU) / 3); return circ(d, 0.4, c.x, c.y) })))
curio('beads', 1, ['circle'], f => ring(drawn(f), f, 8, (d, r) => d > 2.2 * r), build(times(8, (d, i) => { const c = polar(0.6, (i * TAU) / 8); return circ(d, 0.12, c.x, c.y) })))
curio('medial', 1, ['tri'], f => {
  const ts = polys(f, 'tri')
  for (const a of ts) for (const b of ts) {
    if (a === b || !nearV(a.c, b.c, f.tol) || Math.abs(a.R - 2 * b.R) > f.tol) continue
    if (angleNear(a.rot + P / 3, b.rot, (2 * P) / 3, atol(f))) return [a.id, b.id]
  }
  return null
}, build(d => ngon(d, 'tri', 0.8, P / 2), d => ngon(d, 'tri', 0.4, -P / 2)))
curio('squared', 1, ['square', 'circle'], f => {
  const qs = polys(f, 'square')
  for (const a of qs) for (const b of qs) {
    if (a === b || !nearV(a.c, b.c, f.tol) || Math.abs(a.R / Math.SQRT2 - b.R) > f.tol) continue
    if (!angleNear(a.rot + P / 4, b.rot, P / 2, atol(f))) continue
    const o = circleAt(f, a.c, a.R), m = circleAt(f, a.c, b.R)
    if (o && m) return noWard([a.id, b.id, o.id, m.id])
  }
  return null
}, build(d => circ(d, 0.8), d => ngon(d, 'square', 0.8, P / 4), d => circ(d, 0.8 / Math.SQRT2), d => ngon(d, 'square', 0.8 / Math.SQRT2, 0)))
const segs = (f: Features, at?: V2) => boundaryIndex(f).strokes.flatMap(s =>
  at ? spanArms(s, at, f.tol).map(b => ({ ...s, a: at, b })) : [s])
curio('cross', 1, ['segment'], f => {
  const ss = segs(f)
  for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
    const s = ss[i], t = ss[j]
    const ms = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, mt = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }
    const ls = dist(s.a, s.b), lt = dist(t.a, t.b)
    if (ls < 0.2 || !nearV(ms, mt, f.tol) || Math.abs(ls - lt) > f.tol) continue
    if (angleNear(angleOf(sub(s.b, s.a)), angleOf(sub(t.b, t.a)) + P / 2, P, atol(f))) return [s.id, t.id]
  }
  return null
}, build(d => seg(d, { x: -0.7, y: 0 }, { x: 0.7, y: 0 }), d => seg(d, { x: 0, y: -0.7 }, { x: 0, y: 0.7 })))
curio('sun', 1, ['ray'], f => {
  const rs = of(f, 'ray').map(s => { const p = par(f, s); return { id: s.id, o: { x: p.x, y: p.y }, a: p.a } })
  for (const r0 of rs) {
    const g = rs.filter(r => nearV(r.o, r0.o, f.tol))
    const hit = regularSubset(g.map(r => r.a), 8, atol(f))
    if (hit) return hit.map(i => g[i].id)
  }
  return null
}, build(times(8, (d, i) => add(d, 'ray', { x: 0, y: 0, a: (i * TAU) / 8 }))))
curio('wheel', 1, ['segment', 'circle'], f => {
  for (const c of f.circles) {
    const ss = segs(f, c.c)
    const sp = ss.filter(s => (nearV(s.a, c.c, f.tol) && Math.abs(dist(s.b, c.c) - c.r) <= f.tol) || (nearV(s.b, c.c, f.tol) && Math.abs(dist(s.a, c.c) - c.r) <= f.tol))
    if (sp.length < 8) continue
    const hit = regularSubset(sp.map(s => angleOf(sub(nearV(s.a, c.c, f.tol) ? s.b : s.a, c.c))), 8, atol(f))
    if (hit) return noWard([c.id, ...hit.map(i => sp[i].id)])
  }
  return null
}, build(d => circ(d, 0.7), times(8, (d, i) => seg(d, { x: 0, y: 0 }, polar(0.7, (i * TAU) / 8)))))
/** Seven equal polygons: one centre, six neighbours at distance k·R along directions rot + off + i·60°. */
function cell7(f: Features, prim: string, k: number, off: number, n: number): string[] | null {
  const ps = polys(f, prim)
  for (const c0 of ps) {
    const nb = ps.filter(p => p !== c0 && Math.abs(p.R - c0.R) <= f.tol && angleNear(p.rot, c0.rot, TAU / n, atol(f)) && Math.abs(dist(p.c, c0.c) - k * c0.R) <= f.tol * 2)
    if (nb.length < 6) continue
    const hit = directionSlots(nb.map(p => angleOf(sub(p.c, c0.c))), 6, atol(f), c0.rot + off)
    if (hit) return [c0.id, ...hit.map(i => nb[i].id)]
  }
  return null
}
curio('hive', 1, ['hex'], f => cell7(f, 'hex', Math.sqrt(3), P / 6, 6), build(d => ngon(d, 'hex', 0.25, 0), times(6, (d, i) => { const c = polar(0.25 * Math.sqrt(3), P / 6 + (i * P) / 3); return ngon(d, 'hex', 0.25, 0, c.x, c.y) })))
curio('grid', 1, ['square'], f => {
  const ps = polys(f, 'square')
  for (const c0 of ps) {
    const s = c0.R * Math.SQRT2
    const u = polar(s, c0.rot + P / 4), w = polar(s, c0.rot + (3 * P) / 4)
    const ids = [c0.id]
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      if (!i && !j) continue
      const at = { x: c0.c.x + i * u.x + j * w.x, y: c0.c.y + i * u.y + j * w.y }
      const q = ps.find(p => nearV(p.c, at, f.tol) && Math.abs(p.R - c0.R) <= f.tol && angleNear(p.rot, c0.rot, P / 2, atol(f)))
      if (!q) break
      ids.push(q.id)
    }
    if (ids.length === 9) return ids
  }
  return null
}, build(times(9, (d, i) => ngon(d, 'square', 0.2, P / 4, ((i % 3) - 1) * 0.2 * Math.SQRT2, (Math.floor(i / 3) - 1) * 0.2 * Math.SQRT2))))
/** A star {n/k} framed by a circle through its tips. */
const framedStar = (n: number) => (f: Features) => {
  for (const s of polys(f, 'star')) {
    if (s.n !== n) continue
    const c = circleAt(f, s.c, s.R)
    if (c) return noWard([s.id, c.id])
  }
  return null
}
curio('pentacle', 1, ['star', 'circle'], framedStar(5), build(d => ngon(d, 'star', 0.7, P / 2, 0, 0, { n: 5, k: 2 }), d => circ(d, 0.7)))
curio('eye', 1, ['circle'], f => {
  const cs = drawn(f)
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j], d = dist(a.c, b.c)
    if (Math.abs(a.r - b.r) > f.tol || d < 0.05 || d > 1.5 * a.r) continue
    const m = { x: (a.c.x + b.c.x) / 2, y: (a.c.y + b.c.y) / 2 }
    const e = cs.find(c => c !== a && c !== b && nearV(c.c, m, f.tol) && c.r < a.r - d / 2 + f.tol)
    if (e) return [a.id, b.id, e.id]
  }
  return null
}, build(d => circ(d, 0.4, -0.2, 0), d => circ(d, 0.4, 0.2, 0), d => circ(d, 0.15)))
curio('moon', 1, ['circle'], f => {
  const cs = drawn(f)
  for (const a of cs) for (const b of cs) {
    if (a === b || b.r > a.r * 0.9 || b.r < a.r * 0.3) continue
    const d = dist(a.c, b.c)
    if (d > 0.02 && Math.abs(d - (a.r - b.r)) <= f.tol) return [a.id, b.id]
  }
  return null
}, build(d => circ(d, 0.6), d => circ(d, 0.45, 0.15, 0)))

// ── Tier II ──────────────────────────────────────────────────────
curio('web', 2, ['hex', 'segment'], f => {
  const ps = polys(f, 'tri', 'square', 'pent', 'hex')
  for (const a of ps) {
    const ss = segs(f, a.c)
    const g = ps.filter(b => b.prim === a.prim && nearV(b.c, a.c, f.tol) && angleNear(b.rot, a.rot, TAU / a.n, atol(f)))
    const rs: number[] = []
    for (const b of g) if (!rs.some(r => Math.abs(r - b.R) <= f.tol * 2)) rs.push(b.R)
    if (rs.length < 3) continue
    const Rm = Math.max(...rs)
    const sp = ss.filter(s => (nearV(s.a, a.c, f.tol) && dist(s.b, a.c) >= 0.9 * Rm) || (nearV(s.b, a.c, f.tol) && dist(s.a, a.c) >= 0.9 * Rm))
    const hit = directionSlots(sp.map(s => angleOf(sub(nearV(s.a, a.c, f.tol) ? s.b : s.a, a.c))), a.n, atol(f), a.rot)
    if (hit) return [...g.map(b => b.id), ...hit.map(i => sp[i].id)]
  }
  return null
}, build(times(3, (d, i) => ngon(d, 'hex', 0.3 + 0.25 * i, 0)), times(6, (d, i) => seg(d, { x: 0, y: 0 }, polar(0.8, (i * P) / 3)))))
curio('cube', 2, ['hex', 'segment'], f => {
  for (const h of polys(f, 'hex')) {
    const ss = segs(f, h.c)
    const hit = new Set<number>(), ids: string[] = []
    for (const s of ss) {
      const far = nearV(s.a, h.c, f.tol) ? s.b : nearV(s.b, h.c, f.tol) ? s.a : null
      if (!far) continue
      const k = h.vs.findIndex(v => nearV(v, far, f.tol))
      if (k >= 0) { hit.add(k); ids.push(s.id) }
    }
    if ([0, 1].some(o => [0, 2, 4].every(i => hit.has(i + o)))) return [h.id, ...ids]
  }
  return null
}, build(d => ngon(d, 'hex', 0.7, P / 2), times(3, (d, i) => seg(d, { x: 0, y: 0 }, polar(0.7, P / 2 + (i * TAU) / 3)))))
curio('seven', 2, ['star', 'circle'], framedStar(7), build(d => ngon(d, 'star', 0.7, P / 2, 0, 0, { n: 7, k: 2 }), d => circ(d, 0.7)))
curio('eightfold', 2, ['star', 'square'], f => {
  for (const s of polys(f, 'star')) {
    if (s.n !== 8) continue
    const qs = polys(f, 'square').filter(q => nearV(q.c, s.c, f.tol) && Math.abs(q.R - s.R) <= f.tol)
    const a = qs.find(q => angleNear(q.rot, s.rot, P / 2, atol(f))), b = qs.find(q => angleNear(q.rot, s.rot + P / 4, P / 2, atol(f)))
    if (a && b) return [s.id, a.id, b.id]
  }
  return null
}, build(d => ngon(d, 'star', 0.8, P / 2, 0, 0, { n: 8, k: 3 }), d => ngon(d, 'square', 0.8, P / 2), d => ngon(d, 'square', 0.8, P / 4)))
curio('lotus', 2, ['circle'], f => ring(drawn(f), f, 12, (d, r) => Math.abs(d - r) <= f.tol), build(times(12, (d, i) => { const c = polar(0.35, (i * TAU) / 12); return circ(d, 0.35, c.x, c.y) })))

// ── Tier III ─────────────────────────────────────────────────────
curio('ten', 3, ['pent'], f => union(f, 10), build(d => ngon(d, 'pent', 0.8, P / 2), d => ngon(d, 'pent', 0.8, -P / 2)))
curio('pent5', 3, ['pent'], f => {
  const ps = polys(f, 'pent')
  for (const a of ps) {
    const g = ps.filter(b => nearV(b.c, a.c, f.tol) && angleNear(b.rot, a.rot, TAU / 5, atol(f)))
    const rs: number[] = []
    for (const b of g) if (!rs.some(r => Math.abs(r - b.R) <= f.tol * 2)) rs.push(b.R)
    if (rs.length >= 5) return g.map(b => b.id)
  }
  return null
}, build(times(5, (d, i) => ngon(d, 'pent', 0.2 + 0.15 * i, P / 2))))
const subs = (f: Features) => of(f, 'sub').map(s => { const p = par(f, s); return { id: s.id, c: { x: p.cx, y: p.cy }, r: p.r, did: p.did } })
curio('six', 3, ['sub'], f => {
  const ss = subs(f)
  const groups = new Map<number, typeof ss>()
  for (const a of ss) {
    // NaN IDs did not match themselves in the original strict-equality filter.
    if (Number.isNaN(a.did)) continue
    let group = groups.get(a.did)
    if (!group) { group = []; groups.set(a.did, group) }
    group.push(a)
  }
  for (const group of groups.values()) {
    const hit = ring(group, f, 6, (d, r) => d > 1.5 * r)
    if (hit) return hit
  }
  return null
}, build(times(6, (d, i) => { const c = polar(0.6, P / 2 + (i * P) / 3); return add(d, 'sub', { cx: c.x, cy: c.y, r: 0.25, rot: 0, did: 1 }) })))
curio('gemini', 3, ['sub'], f => {
  const ss = subs(f)
  for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
    const a = ss[i], b = ss[j]
    if (a.did !== b.did || Math.abs(a.r - b.r) > f.tol) continue
    if (dist(a.c, { x: 0, y: 0 }) > a.r + f.tol && nearV(a.c, { x: -b.c.x, y: -b.c.y }, f.tol)) return [a.id, b.id]
  }
  return null
}, build(d => add(d, 'sub', { cx: -0.45, cy: 0, r: 0.3, rot: 0, did: 1 }), d => add(d, 'sub', { cx: 0.45, cy: 0, r: 0.3, rot: 0, did: 1 })))

// ── Tier IV ──────────────────────────────────────────────────────
const arcs = (f: Features) => boundaryIndex(f).circular.flatMap(s => {
  const starts = s.closed ? [s.start, s.start + P] : [s.start]
  return starts.map(start => ({ ids: s.sourceIds, c: s.c, r: s.r, sweep: s.closed ? P : s.sweep,
    bulge: { x: s.c.x + s.r * Math.cos(start + (s.closed ? P : s.sweep) / 2),
      y: s.c.y + s.r * Math.sin(start + (s.closed ? P : s.sweep) / 2) } }))
})
curio('taiji', 4, ['arc', 'circle'], f => {
  const as = arcs(f)
  for (const c of f.circles) {
    const half = as.filter(a => Math.abs(a.r - c.r / 2) <= f.tol && Math.abs(dist(a.c, c.c) - c.r / 2) <= f.tol && Math.abs(Math.abs(a.sweep) - P) <= 0.05)
    for (let i = 0; i < half.length; i++) for (let j = i + 1; j < half.length; j++) {
      const a = half[i], b = half[j]
      if (!nearV(sub(a.c, c.c), sub(c.c, b.c), f.tol)) continue
      const ma = a.bulge, mb = b.bulge
      if (nearV(sub(ma, c.c), sub(c.c, mb), f.tol * 2)) return noWard([c.id, ...a.ids, ...b.ids])
    }
  }
  return null
}, build(d => circ(d, 0.7), d => add(d, 'arc', { x1: 0, y1: 0, x2: 0.7, y2: 0, h: 0.35 }), d => add(d, 'arc', { x1: 0, y1: 0, x2: -0.7, y2: 0, h: 0.35 })))
/** A hypocycloid of n cusps whose cusps sit on the corners of a matching polygon. */
const cuspPoly = (n: number, prim: string) => (f: Features) => {
  for (const s of of(f, 'cycloid')) {
    const cv = s.geom.curve
    if (!cv?.cusps || cv.n !== n) continue
    const p = polys(f, prim).find(q => nearV(q.c, cv.c, f.tol) && Math.abs(q.R - cv.R) <= f.tol && cv.cusps!.every(k => q.vs.some(v => nearV(v, k, f.tol * 2))))
    if (p) return [s.id, p.id]
  }
  return null
}
const cuspSample = (n: number, prim: string, rot: number) => build(d => ngon(d, 'cycloid', 0.8, rot, 0, 0, { n }), d => ngon(d, prim, 0.8, rot))
curio('astroid', 4, ['cycloid', 'square'], cuspPoly(4, 'square'), cuspSample(4, 'square', P / 2))
curio('deltoid', 4, ['cycloid', 'tri'], cuspPoly(3, 'tri'), cuspSample(3, 'tri', P / 2))
curio('triskele', 4, ['spiral'], f => {
  const sp = of(f, 'spiral').map(s => ({ id: s.id, p: par(f, s) }))
  for (const a of sp) {
    const g = sp.filter(b => nearV({ x: b.p.cx, y: b.p.cy }, { x: a.p.cx, y: a.p.cy }, f.tol) && Math.abs(b.p.R - a.p.R) <= f.tol && b.p.q === a.p.q && b.p.w === a.p.w)
    const hit = regularSubset(g.map(b => b.p.rot), 3, atol(f))
    if (hit) return hit.map(i => g[i].id)
  }
  return null
}, build(times(3, (d, i) => ngon(d, 'spiral', 0.8, P / 2 + (i * TAU) / 3, 0, 0, { q: 6, w: 1 }))))
curio('clover', 4, ['rose', 'circle'], f => {
  for (const s of of(f, 'rose')) {
    const cv = s.geom.curve
    if (!cv || cv.n !== 4) continue
    const c = circleAt(f, cv.c, cv.R)
    if (c) return noWard([s.id, c.id])
  }
  return null
}, build(d => ngon(d, 'rose', 0.8, P / 2, 0, 0, { n: 4 }), d => circ(d, 0.8)))

// ── Tier V ───────────────────────────────────────────────────────
curio('pentcusp', 5, ['cycloid', 'pent'], cuspPoly(5, 'pent'), cuspSample(5, 'pent', P / 2))
curio('hexcusp', 5, ['cycloid', 'hex'], cuspPoly(6, 'hex'), cuspSample(6, 'hex', P / 2))
curio('mandala', 5, ['rose', 'star', 'circle'], f => {
  for (const r of of(f, 'rose')) {
    const cv = r.geom.curve
    if (!cv || cv.n !== 8) continue
    const s = polys(f, 'star').find(q => q.n === 8 && nearV(q.c, cv.c, f.tol) && Math.abs(q.R - cv.R) <= f.tol)
    const c = circleAt(f, cv.c, cv.R)
    if (s && c) return noWard([r.id, s.id, c.id])
  }
  return null
}, build(d => ngon(d, 'rose', 0.8, P / 2, 0, 0, { n: 8 }), d => ngon(d, 'star', 0.8, P / 2, 0, 0, { n: 8, k: 3 }), d => circ(d, 0.8)))

// ── Tier VI ──────────────────────────────────────────────────────
const itris = (f: Features) => boundaryIndex(f).polygons.flatMap(s =>
  (polygonFacts(s.geom, f.tol)?.axes ?? []).map(axis => ({ id: s.id, ...axis })))
const pairs = <T,>(xs: T[], ok: (a: T, b: T) => boolean): [T, T] | null => {
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (ok(xs[i], xs[j])) return [xs[i], xs[j]]
  return null
}
curio('hourglass', 6, ['itri'], f => {
  const hit = pairs(itris(f), (a, b) => a.id !== b.id && nearV(a.A, b.A, f.tol) && angleNear(a.rot, b.rot + P, TAU, atol(f)) && Math.abs(a.h - b.h) <= f.tol && Math.abs(a.w - b.w) <= f.tol)
  return hit && hit.map(t => t.id)
}, build(d => add(d, 'itri', { ax: 0, ay: 0, rot: P / 2, h: 0.6, w: 0.35 }), d => add(d, 'itri', { ax: 0, ay: 0, rot: -P / 2, h: 0.6, w: 0.35 })))
curio('rhomb', 6, ['itri'], f => {
  const hit = pairs(itris(f), (a, b) => a.id !== b.id && nearV(a.M, b.M, f.tol) && angleNear(a.rot, b.rot + P, TAU, atol(f)) && Math.abs(a.h - b.h) <= f.tol && Math.abs(a.w - b.w) <= f.tol)
  return hit && hit.map(t => t.id)
}, build(d => add(d, 'itri', { ax: 0, ay: 0.6, rot: -P / 2, h: 0.6, w: 0.4 }), d => add(d, 'itri', { ax: 0, ay: -0.6, rot: P / 2, h: 0.6, w: 0.4 })))
curio('peak', 6, ['itri'], f => {
  const ts = itris(f)
  for (const m of ts) {
    const u = polar(1, m.rot), n = { x: -u.y, y: u.x }
    const side = ts.filter(t => t.id !== m.id && angleNear(t.rot, m.rot, TAU, atol(f)) && t.h < m.h - f.tol &&
      Math.abs((t.M.x - m.M.x) * u.x + (t.M.y - m.M.y) * u.y) <= f.tol &&
      Math.abs(Math.abs((t.M.x - m.M.x) * n.x + (t.M.y - m.M.y) * n.y) - (t.w + m.w)) <= f.tol)
    const l = side.find(t => (t.M.x - m.M.x) * n.x + (t.M.y - m.M.y) * n.y > 0), r = side.find(t => (t.M.x - m.M.x) * n.x + (t.M.y - m.M.y) * n.y < 0)
    if (l && r && l.id !== r.id) return [l.id, m.id, r.id]
  }
  return null
}, build(d => add(d, 'itri', { ax: 0, ay: 0.7, rot: -P / 2, h: 1.1, w: 0.3 }), d => add(d, 'itri', { ax: -0.6, ay: 0, rot: -P / 2, h: 0.4, w: 0.3 }), d => add(d, 'itri', { ax: 0.6, ay: 0, rot: -P / 2, h: 0.4, w: 0.3 })))

// ── Ley curios (Chapter V) ───────────────────────────────────────
function leyCurio(key: 'ltrio' | 'lhub', detect: (m: LeyModel) => boolean): void {
  const id = `c.${key}`
  defineLeyNamed({ id, nameKey: `ley.named.${id}`, flavorKey: `ley.named.${id}.flavor`, icon: 'junction', order: 100 + (key === 'ltrio' ? 0 : 1), weight: 0, minor: { tier: 5, reward: BAL.curio[key] }, detect })
}
leyCurio('ltrio', m => {
  const A = m.active
  for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) for (let k = j + 1; k < A.length; k++) {
    const meet = (a: typeof A[0], b: typeof A[0]) => a.members.find(x => b.members.includes(x))
    const p = meet(A[i], A[j]), q = meet(A[j], A[k]), r = meet(A[i], A[k])
    if (p && q && r && new Set([p, q, r]).size === 3) return true
  }
  return false
})
leyCurio('lhub', m => [...m.degree.values()].some(d => d >= 5))
