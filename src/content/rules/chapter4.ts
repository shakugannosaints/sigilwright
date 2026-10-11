import { defineRule } from '../../core/registry'
import { coreGeometryKey, corePolygonFacts } from '../../core/geometry/facts'
import { boundaryIndex } from '../../core/geometry/entities'
import { coversCircularArc } from '../../core/geometry/circular'
import { polylineProjector } from '../../core/geometry/path'
import { dist, dot, len, type V2 } from '../../core/math/vec'
import type { Core, FeatureShape, Features, RuleHit } from '../../core/sigil/types'
import { BAL } from '../economy/balance'
import { PHI, inPolygon, petalOf } from '../primitives/curves'

// Chapter IV rules (ward tier IV): curves. Every rule is discovered by drawing.
const TIER = 4
const B = BAL.rules
const C4 = BAL.ch4
/** Tangent directions within this angle count as a smooth (G1) seam. */
const SMOOTH_COS = Math.cos((4 * Math.PI) / 180)

/** Distance from a point to a closed outline. */
function polyDist(p: V2, poly: V2[]): number {
  let d = Infinity
  for (let i = 0; i < poly.length; i++) d = Math.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length]))
  return d
}
/** A core lies in a loop when its centre is inside and every vertex is inside or on the outline. */
const coreInside = (k: Core, poly: V2[], tol: number) => inPolygon(k.center, poly) && k.vertices.every(v => inPolygon(v, poly) || polyDist(v, poly) <= tol)

// ---------------------------------------------------------------- streamline loops

export interface Loop {
  arcs: string[]
  /** Closed outline (sampled). */
  poly: V2[]
  seams: number
  smooth: number
}

/** Closed loops made of circular arcs joined end to end (every junction joins exactly two arcs). */
export function arcLoops(f: Features): Loop[] {
  const circular = boundaryIndex(f).circular
  const arcs = circular.filter(s => !s.closed)
  const tol = Math.max(f.tol, 1e-3) * 1.5
  const nodes: V2[] = []
  const nodeOf = (p: V2) => {
    let i = nodes.findIndex(q => dist(p, q) <= tol)
    if (i < 0) { nodes.push(p); i = nodes.length - 1 }
    return i
  }
  const edges = arcs.map(s => ({ s, a: nodeOf(s.p0), b: nodeOf(s.p1) })).filter(e => e.a !== e.b)
  const inc = new Map<number, number[]>()
  edges.forEach((e, i) => { for (const n of [e.a, e.b]) inc.set(n, [...(inc.get(n) ?? []), i]) })
  const used = new Set<number>()
  const loops: Loop[] = circular.filter(s => s.closed).map(s => ({ arcs: s.sourceIds, poly: s.path.slice(0, -1), seams: 1, smooth: 1 }))
  for (let start = 0; start < edges.length; start++) {
    if (used.has(start)) continue
    // Walk the component; it is a loop when every node on it has degree 2 and the walk returns.
    const poly: V2[] = []
    const ids: string[] = []
    let seams = 0, smooth = 0, ok = true
    let ei = start
    let at = edges[start].a
    const first = at
    let prevOut: V2 | null = null
    let firstIn: V2 | null = null
    const walked: number[] = []
    for (let guard = 0; guard < edges.length + 1; guard++) {
      if ((inc.get(at)?.length ?? 0) !== 2) { ok = false; break }
      const e = edges[ei]
      const fwd = e.a === at
      const A = e.s
      const out = fwd ? A.t0 : { x: -A.t1.x, y: -A.t1.y }
      const inn = fwd ? A.t1 : { x: -A.t0.x, y: -A.t0.y }
      if (prevOut) { seams++; if (dot(prevOut, out) >= SMOOTH_COS) smooth++ }
      else firstIn = out
      const path = fwd ? A.path : [...A.path].reverse()
      poly.push(...path.slice(0, -1))
      ids.push(...e.s.sourceIds)
      walked.push(ei)
      prevOut = inn
      at = fwd ? e.b : e.a
      if (at === first) {
        seams++
        if (firstIn && dot(prevOut, firstIn) >= SMOOTH_COS) smooth++
        break
      }
      const next = inc.get(at)!.find(j => j !== ei)
      if (next === undefined || walked.includes(next)) { ok = false; break }
      ei = next
    }
    for (const w of walked) used.add(w)
    if (ok && at === first && walked.length >= 2) loops.push({ arcs: [...new Set(ids)], poly, seams, smooth })
  }
  return loops
}

defineRule({
  id: 'st.stream', phase: 'structure', order: 12, tier: TIER, nameKey: 'rule.st.stream', descKey: 'rule.st.stream.desc',
  flavorKey: 'flavor.rule.st.stream', icon: 'arc', discovery: 'explore', hintKey: 'hint.rule.st.stream',
  params: ctx => ({ v: ctx.tune('st.stream.per', B.stream.base) * 100, s: C4.streamSmooth * 100,
    power: ctx.tune('rw.stream', 0) >= 1 ? .5 : 1 }),
  evaluate(f, ctx): RuleHit[] {
    const base = ctx.tune('st.stream.per', B.stream.base)
    const best = new Map<string, { mul: number; hl: string[] }>()
    for (const L of arcLoops(f)) {
      const inside = f.cores.filter(k => coreInside(k, L.poly, Math.max(f.tol, 1e-3) * 1.5))
      if (inside.length === 0) continue
      const share = L.seams ? L.smooth / L.seams : 0
      // The rewrite «宽流» shares the loop by √m instead of m.
      const m = ctx.tune('rw.stream', 0) >= 1 ? Math.sqrt(inside.length) : inside.length
      const mul = 1 + (base + C4.streamSmooth * share) / m
      for (const k of inside) if ((best.get(k.id)?.mul ?? 0) < mul) best.set(k.id, { mul, hl: [...k.shapeIds, ...L.arcs] })
    }
    return [...best].map(([core, b]) => ({ core, mul: b.mul, value: b.mul, highlight: b.hl }))
  },
})

// ---------------------------------------------------------------- constant width (Reuleaux)

/** Odd regular polygon cores wrapped by their Reuleaux arcs: arcs centred on each vertex through the two opposite vertices. */
export function reuleauxOf(f: Features): { core: Core; arcs: string[] }[] {
  const arcs = boundaryIndex(f).circular
  if (arcs.length < 3) return []
  const out: { core: Core; arcs: string[] }[] = []
  const tol = Math.max(f.tol, 1e-3) * 1.5
  for (const k of f.cores) {
    const polygon = corePolygonFacts(k, f.tol), n = polygon?.regular?.n ?? 0
    if (n < 3 || n % 2 === 0 || arcs.length < n) continue
    const vertices = polygon!.vertices
    const used: string[] = []
    for (let i = 0; i < n; i++) {
      const v = vertices[i]
      const p = vertices[(i + (n - 1) / 2) % n], q = vertices[(i + (n + 1) / 2) % n]
      const hit = arcs.find(s => !used.includes(s.id) && coversCircularArc(s, v, p, q, tol))
      if (!hit) break
      used.push(hit.id)
    }
    if (used.length === n) out.push({ core: k, arcs: [...new Set(used.flatMap(id => arcs.find(s => s.id === id)!.sourceIds))] })
  }
  return out
}

defineRule({
  id: 'st.width', phase: 'structure', order: 13, tier: TIER, nameKey: 'rule.st.width', descKey: 'rule.st.width.desc',
  flavorKey: 'flavor.rule.st.width', icon: 'reuleaux', discovery: 'explore', hintKey: 'hint.rule.st.width',
  params: ctx => ({ v: ctx.tune('st.width.mul', B.width.base) }),
  evaluate(f, ctx): RuleHit[] {
    const mul = ctx.tune('st.width.mul', B.width.base)
    return reuleauxOf(f).map(r => ({ core: r.core.id, mul, highlight: [...r.core.shapeIds, ...r.arcs] }))
  },
})

// ---------------------------------------------------------------- petal chambers

/** Cores alone in a rose petal; `full` marks roses whose every petal holds exactly one core. */
export function petalHits(f: Features, cap = 1): { core: Core; rose: FeatureShape; full: boolean }[] {
  const roses = f.active.filter(s => s.geom.curve?.kind === 'rose')
  const best = new Map<string, { core: Core; rose: FeatureShape; full: boolean }>()
  for (const r of roses) {
    const cur = r.geom.curve!
    const per: Core[][] = Array.from({ length: cur.n }, () => [])
    for (const k of f.cores) {
      const i = petalOf(k.center, cur)
      if (i < 0 || !k.vertices.every(v => petalOf(v, cur, -f.tol) === i)) continue
      per[i].push(k)
    }
    const full = per.every(p => p.length >= 1 && p.length <= cap)
    for (const p of per) if (p.length >= 1 && p.length <= cap) for (const k of p) {
      const prev = best.get(k.id)
      if (!prev || (full && !prev.full)) best.set(k.id, { core: k, rose: r, full })
    }
  }
  return [...best.values()]
}

defineRule({
  id: 'st.petal', phase: 'structure', order: 14, tier: TIER, nameKey: 'rule.st.petal', descKey: 'rule.st.petal.desc',
  flavorKey: 'flavor.rule.st.petal', icon: 'rose', discovery: 'explore', hintKey: 'hint.rule.st.petal',
  params: ctx => ({ v: ctx.tune('st.petal.mul', B.petal.base), b: C4.bloom * 100, cap: 1 + ctx.tune('rw.petal', 0) }),
  evaluate(f, ctx): RuleHit[] {
    const mul = ctx.tune('st.petal.mul', B.petal.base)
    return petalHits(f, 1 + ctx.tune('rw.petal', 0)).map(h => {
      const m = mul * (h.full ? 1 + C4.bloom * h.rose.geom.curve!.n : 1)
      return { core: h.core.id, mul: m, value: m, highlight: [...h.core.shapeIds, h.rose.id] }
    })
  },
})

// ---------------------------------------------------------------- cusp lock

defineRule({
  id: 'st.lock', phase: 'structure', order: 15, tier: TIER, nameKey: 'rule.st.lock', descKey: 'rule.st.lock.desc',
  flavorKey: 'flavor.rule.st.lock', icon: 'cycloid', discovery: 'explore', hintKey: 'hint.rule.st.lock',
  params: ctx => ({ v: ctx.tune('st.lock.per', B.lock.base) * 100 }),
  evaluate(f, ctx): RuleHit[] {
    const per = ctx.tune('st.lock.per', B.lock.base)
    const cyc = f.active.filter(s => s.geom.curve?.kind === 'cycloid')
    if (cyc.length === 0) return []
    const tol = Math.max(f.tol, 1e-3) * 1.5
    const ward = ctx.tune('rw.lock', 0) >= 1
    const hits: RuleHit[] = []
    for (const k of f.cores) {
      const polygon = corePolygonFacts(k, f.tol)
      if (!polygon) continue
      const by = new Set<string>()
      let locked = 0
      for (const v of polygon.vertices) {
        // Vertices on the ward belong to anchoring (the rewrite «共锁» lets them lock as well).
        if (!ward && Math.abs(len(v) - 1) <= tol) continue
        const c = cyc.find(s => s.geom.curve!.cusps!.some(q => dist(q, v) <= tol))
        if (c) { locked++; by.add(c.id) }
      }
      if (locked) hits.push({ core: k.id, mul: 1 + per * locked, count: locked, highlight: [...k.shapeIds, ...by] })
    }
    return hits
  },
})

// ---------------------------------------------------------------- golden growth

/** A longest chain through every eligible core. Alternate members and separate
 * chains share support without being counted twice within a single chain. */
export function growthChains(f: Features): { spiral: FeatureShape; cores: Core[] }[] {
  const spirals = f.active.filter(s => s.geom.curve?.kind === 'spiral').sort((a, b) => {
    const x = a.geom.curve!, y = b.geom.curve!
    return x.c.x - y.c.x || x.c.y - y.c.y || x.R - y.R || x.rot - y.rot || x.n - y.n
  })
  const out: { spiral: FeatureShape; cores: Core[] }[] = []
  if (!spirals.length) return out
  const tol = Math.max(f.tol, 1e-3) * 2
  const candidates = f.cores.flatMap(core => {
    const polygon = corePolygonFacts(core, f.tol), circle = polygon?.circum
    return polygon && circle ? [{ core, sides: polygon.vertices.length,
      radius: circle.r, center: circle.c, key: coreGeometryKey(core) }] : []
  })
  for (const sp of spirals) {
    // Spiral samples run inner → outer in either winding. Project once per core;
    // membership, distinct placement and direction must describe the same path.
    const project = polylineProjector(sp.geom.curve!.path)
    const onIt = candidates.flatMap(k => {
      const position = project(k.center, tol)
      return position ? [{ ...k, position }] : []
    })
    const follows = (a: typeof onIt[number], b: typeof onIt[number]) =>
      Math.abs(a.radius / b.radius / PHI - 1) <= C4.growthTol &&
      a.position.offset - b.position.offset > tol &&
      dist(a.position.point, b.position.point) > tol && dist(a.center, b.center) > tol
    const bySides = new Map<number, typeof onIt>()
    for (const k of onIt) bySides.set(k.sides, [...(bySides.get(k.sides) ?? []), k])
    for (const [, list] of [...bySides].sort((a, b) => a[0] - b[0])) {
      const s = [...list].sort((a, b) => b.radius - a.radius || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      // Longest larger-prefix and smaller-suffix at each core; their sum minus
      // one is the longest chain containing that core, even when paths branch.
      const len_ = s.map(() => 1), prev = s.map(() => -1)
      const tail = s.map(() => 1), next = s.map(() => -1)
      for (let i = 0; i < s.length; i++) for (let j = 0; j < i; j++) {
        if (len_[j] + 1 > len_[i] && follows(s[j], s[i])) { len_[i] = len_[j] + 1; prev[i] = j }
      }
      for (let i = s.length - 1; i >= 0; i--) for (let j = i + 1; j < s.length; j++) {
        if (tail[j] + 1 > tail[i] && follows(s[i], s[j])) { tail[i] = tail[j] + 1; next[i] = j }
      }
      const seen = new Set<string>()
      for (let at = 0; at < s.length; at++) if (len_[at] + tail[at] - 1 >= 3) {
        const chain: Core[] = []
        for (let i = at; i >= 0; i = prev[i]) chain.push(s[i].core)
        chain.reverse()
        for (let i = next[at]; i >= 0; i = next[i]) chain.push(s[i].core)
        const signature = JSON.stringify(chain.map(k => k.id))
        if (seen.has(signature)) continue
        seen.add(signature)
        out.push({ spiral: sp, cores: chain })
      }
    }
  }
  return out
}
function segDist(p: V2, a: V2, b: V2): number {
  const d = { x: b.x - a.x, y: b.y - a.y }
  const L2 = d.x * d.x + d.y * d.y
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / L2)) : 0
  return Math.hypot(p.x - a.x - d.x * t, p.y - a.y - d.y * t)
}

defineRule({
  id: 'st.growth', phase: 'structure', order: 16, tier: TIER, nameKey: 'rule.st.growth', descKey: 'rule.st.growth.desc',
  flavorKey: 'flavor.rule.st.growth', icon: 'spiral', discovery: 'explore', hintKey: 'hint.rule.st.growth',
  params: ctx => ({ v: ctx.tune('st.growth.per', B.growth.base) * 100 }),
  evaluate(f, ctx): RuleHit[] {
    const per = ctx.tune('st.growth.per', B.growth.base)
    const best = new Map<string, { mul: number; hl: string[]; n: number }>()
    for (const ch of growthChains(f)) {
      const mul = 1 + per * (ch.cores.length - 2)
      const hl = [ch.spiral.id, ...ch.cores.flatMap(k => k.shapeIds)]
      for (const k of ch.cores) if ((best.get(k.id)?.mul ?? 0) < mul) best.set(k.id, { mul, hl, n: ch.cores.length })
    }
    return [...best].map(([core, b]) => ({ core, mul: b.mul, count: b.n, value: b.mul, highlight: b.hl }))
  },
})
