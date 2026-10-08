import { R } from '../registry'
import { hasInternalGeometry } from '../sigil/defs'
import { angleOf, cross, dist, dot, len, modAngle, sub, TAU, type V2 } from '../math/vec'
import type { ArcInfo, Curve, Features } from '../sigil/types'
import { covered, INK_EPS } from './contour'

/** A continuous circular boundary, independent of editing objects and seams. */
export interface CircularPath extends ArcInfo {
  id: string
  sourceIds: string[]
  start: number
  sweep: number
  closed: boolean
  curves: Curve[]
}
type Interval = { lo: number; hi: number; ids: string[]; curves: Curve[] }
type Group = { c: V2; r: number; intervals: Interval[] }
type Segment = Extract<Curve, { t: 'seg' }> & { ids: string[] }
const STEP = Math.PI / 36
const signedAngle = (a: number) => modAngle(a + Math.PI) - Math.PI

/** Circumcircle of three genuinely turning sample points. */
function circleThrough(a: V2, b: V2, c: V2): { c: V2; r: number } | undefined {
  const u = sub(b, a), v = sub(c, a), determinant = 2 * cross(u, v)
  if (Math.abs(determinant) < 1e-14) return
  const uu = u.x * u.x + u.y * u.y, vv = v.x * v.x + v.y * v.y
  const center = { x: a.x + (v.y * uu - u.y * vv) / determinant, y: a.y + (u.x * vv - v.x * uu) / determinant }
  const r = dist(center, a)
  return Number.isFinite(r) && r > INK_EPS ? { c: center, r } : undefined
}

/** Circular facts come from effective ink; a nested body supplies only its
 * outer ring. Arc metadata is used only if its sampled contour is present. */
export function circularPaths(f: Pick<Features, 'active' | 'aliases'>): CircularPath[] {
  const groups: Group[] = [], buckets = new Map<string, Group[]>()
  const sources = f.active.filter(s => !hasInternalGeometry(R.primitives.get(s.prim)))
  const group = (c: V2, r: number): Group => {
    const x = Math.floor(c.x / INK_EPS), y = Math.floor(c.y / INK_EPS)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const old = buckets.get(`${x + dx}:${y + dy}`)?.find(g => dist(g.c, c) + Math.abs(g.r - r) <= INK_EPS)
      if (old) return old
    }
    const g = { c, r, intervals: [] as Interval[] }, key = `${x}:${y}`
    buckets.set(key, [...(buckets.get(key) ?? []), g]); groups.push(g); return g
  }
  const add = (g: Group, start: number, sweep: number, ids: string[], curves: Curve[]) => {
    const lo = modAngle(start), hi = lo + sweep
    if (hi <= TAU) g.intervals.push({ lo, hi, ids, curves })
    else { g.intervals.push({ lo, hi: TAU, ids, curves }); g.intervals.push({ lo: 0, hi: hi - TAU, ids, curves }) }
  }
  const segments: Segment[] = []
  for (const s of sources) {
    const ids = f.aliases?.get(s.id) ?? [s.id], A = s.geom.arc
    const arcInk: Curve[] = A ? A.path.slice(1).map((b, i) => ({ t: 'seg', a: A.path[i], b })) : []
    const support = A && A.path.length >= 4 ? circleThrough(A.path[0], A.path[Math.floor(A.path.length / 2)], A.path[A.path.length - 1]) : undefined
    const validArc = A && support && A.path.every(p => Math.abs(dist(p, support.c) - support.r) <= INK_EPS)
      && arcInk.length >= 3 && arcInk.every(c => covered(c, s.geom.curves, INK_EPS))
    let consumedArc = false
    if (validArc) {
      const angles = A.path.map(p => angleOf(sub(p, support.c)))
      const steps = angles.slice(1).map((a, i) => signedAngle(a - angles[i]))
      const sweep = steps.reduce((sum, a) => sum + a, 0)
      if (steps.every(a => a * sweep >= 0 && Math.abs(a) <= STEP + 1e-9)) {
        add(group(support.c, support.r), sweep < 0 ? angles[angles.length - 1] : angles[0], Math.abs(sweep), ids, arcInk)
        consumedArc = true
      }
    }
    for (const c of s.geom.curves) {
      if (c.t === 'circle') add(group(c.c, c.r), 0, TAU, ids, [c])
      else if (c.t === 'seg' && (!consumedArc || !covered(c, arcInk, INK_EPS))) segments.push({ ...c, ids })
    }
  }

  // Reconstruct the same sampled arc when its edges are supplied by separate
  // objects. Four cocircular points and bounded sample turns rule out chords,
  // ordinary polygon corners and arbitrary curved polylines.
  const nodes: { p: V2; edges: number[] }[] = [], cells = new Map<string, number[]>()
  const node = (p: V2) => {
    const x = Math.floor(p.x / INK_EPS), y = Math.floor(p.y / INK_EPS)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const i of cells.get(`${x + dx}:${y + dy}`) ?? []) if (dist(nodes[i].p, p) <= INK_EPS) return i
    const i = nodes.length, key = `${x}:${y}`
    nodes.push({ p, edges: [] }); cells.set(key, [...(cells.get(key) ?? []), i]); return i
  }
  const edges = segments.map(s => ({ s, a: node(s.a), b: node(s.b) }))
  edges.forEach((e, i) => { nodes[e.a].edges.push(i); nodes[e.b].edges.push(i) })
  // A subdivision point on a sampled chord is not a circle sample. Expose
  // continuous straight portions as well as the original edges: removing an
  // original corner can erase a smooth junction between different circles.
  const original = nodes.map(n => [...n.edges]), joined = new Set(edges.map(e => `${Math.min(e.a, e.b)}:${Math.max(e.a, e.b)}`))
  for (const seed of [...edges]) for (const [from, to] of [[seed.a, seed.b], [seed.b, seed.a]]) {
    const p = nodes[from].p, delta = sub(nodes[to].p, p), size = len(delta)
    if (size <= INK_EPS) continue
    const direction = { x: delta.x / size, y: delta.y / size }
    const queue = [{ at: to, ids: seed.s.ids }], seen = new Set([from])
    while (queue.length) {
      const { at, ids } = queue.pop()!
      if (seen.has(at)) continue
      seen.add(at)
      const key = `${Math.min(from, at)}:${Math.max(from, at)}`
      if (!joined.has(key)) {
        joined.add(key)
        const index = edges.length
        edges.push({ a: from, b: at, s: { t: 'seg', a: p, b: nodes[at].p, ids } })
        nodes[from].edges.push(index); nodes[at].edges.push(index)
      }
      for (const next of original[at]) {
        const e = edges[next], end = e.a === at ? e.b : e.a, q = nodes[end].p
        if (dot(sub(q, nodes[at].p), direction) > INK_EPS && Math.abs(cross(sub(q, p), direction)) <= INK_EPS)
          queue.push({ at: end, ids: [...new Set([...ids, ...e.s.ids])] })
      }
    }
  }
  const assigned = new Set<number>()
  for (const n of nodes) for (let i = 0; i < n.edges.length; i++) for (let j = i + 1; j < n.edges.length; j++) {
    const ai = n.edges[i], bi = n.edges[j]
    if (assigned.has(ai) && assigned.has(bi)) continue
    const a = edges[ai], b = edges[bi]
    const p = dist(a.s.a, n.p) <= INK_EPS ? a.s.b : a.s.a
    const q = dist(b.s.a, n.p) <= INK_EPS ? b.s.b : b.s.a
    const circle = circleThrough(p, n.p, q)
    if (!circle) continue
    const valid = (s: Segment) => Math.abs(dist(s.a, circle.c) - circle.r) <= INK_EPS
      && Math.abs(dist(s.b, circle.c) - circle.r) <= INK_EPS
      && Math.abs(signedAngle(angleOf(sub(s.b, circle.c)) - angleOf(sub(s.a, circle.c)))) <= STEP + 1e-9
    if (!valid(a.s) || !valid(b.s)) continue
    const members = new Set<number>(), queue = [ai, bi]
    while (queue.length) {
      const at = queue.pop()!
      if (members.has(at) || !valid(edges[at].s)) continue
      members.add(at)
      for (const k of [edges[at].a, edges[at].b]) for (const next of nodes[k].edges) if (!members.has(next)) queue.push(next)
    }
    if (members.size < 3 || new Set([...members].flatMap(i => [edges[i].a, edges[i].b])).size < 4) continue
    const g = group(circle.c, circle.r)
    for (const at of members) {
      assigned.add(at)
      const s = edges[at].s, start = angleOf(sub(s.a, g.c)), end = angleOf(sub(s.b, g.c))
      const delta = signedAngle(end - start)
      add(g, delta < 0 ? end : start, Math.abs(delta), s.ids, [s])
    }
  }

  // A child body's outer ring remains real circle evidence, but references
  // keep their own identities: never fold their contents into ordinary ink.
  for (const s of f.active.filter(s => hasInternalGeometry(R.primitives.get(s.prim)))) for (const c of s.geom.curves) if (c.t === 'circle')
    groups.push({ c: c.c, r: c.r, intervals: [{ lo: 0, hi: TAU, ids: f.aliases?.get(s.id) ?? [s.id], curves: [c] }] })

  const result: CircularPath[] = [], names = new Set(f.active.flatMap(s => f.aliases?.get(s.id) ?? [s.id]))
  for (const g of groups) {
    const intervals = g.intervals.sort((a, b) => a.lo - b.lo), merged: Interval[] = []
    const angularEps = INK_EPS / g.r
    for (const s of intervals) {
      const last = merged[merged.length - 1]
      if (last && s.lo <= last.hi + angularEps) { last.hi = Math.max(last.hi, s.hi); last.ids.push(...s.ids); last.curves.push(...s.curves) }
      else merged.push({ ...s, ids: [...s.ids], curves: [...s.curves] })
    }
    if (merged.length > 1 && merged[0].lo + TAU - merged[merged.length - 1].hi <= angularEps) {
      const first = merged.shift()!, last = merged.pop()!
      merged.push({ lo: last.lo, hi: first.hi + TAU, ids: [...last.ids, ...first.ids], curves: [...last.curves, ...first.curves] })
    }
    for (const interval of merged) {
      const closed = interval.hi - interval.lo >= TAU - angularEps
      const start = interval.lo, sweep = closed ? TAU : interval.hi - interval.lo
      const steps = Math.max(8, Math.ceil(sweep / STEP))
      const path = Array.from({ length: steps + 1 }, (_, i) => {
        const a = start + sweep * i / steps
        return { x: g.c.x + g.r * Math.cos(a), y: g.c.y + g.r * Math.sin(a) }
      })
      const tangent = (a: number) => ({ x: -Math.sin(a), y: Math.cos(a) })
      let id = `circular:${result.length}`
      while (names.has(id)) id += ':'
      result.push({ id, c: g.c, r: g.r, start, sweep, closed, path, p0: path[0], p1: path[steps],
        t0: tangent(start), t1: tangent(start + sweep), sourceIds: [...new Set(interval.ids)], curves: [...new Set(interval.curves)] })
    }
  }
  return result
}

/** Entire short arc must be present; internal gaps are never filled by the
 * wider relation/hint tolerance. Endpoints retain the usual contact tolerance. */
export function coversCircularArc(arc: CircularPath, center: V2, p: V2, q: V2, tol: number): boolean {
  if (dist(arc.c, center) > tol || Math.abs(dist(arc.c, p) - arc.r) > tol || Math.abs(dist(arc.c, q) - arc.r) > tol) return false
  if (arc.closed) return true
  let start = angleOf(sub(p, arc.c)), sweep = modAngle(angleOf(sub(q, arc.c)) - start)
  if (sweep > Math.PI) { start += sweep; sweep = TAU - sweep }
  const offset = modAngle(start - arc.start), allowance = tol / arc.r
  return offset + sweep <= arc.sweep + allowance || offset - TAU >= -allowance && offset - TAU + sweep <= arc.sweep + allowance
}
