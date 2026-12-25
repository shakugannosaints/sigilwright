import { R } from '../registry'
import { EPS, TAU, angleOf, cross, dist, dot, len, modAngle, nearV, sub, type V2 } from '../math/vec'
import type { Curve, FeatureShape, Features } from '../sigil/types'
import { INK_EPS, covered } from './contour'
import { distToCurve, incidenceTolerance } from './intersect'

export interface StraightSpan {
  a: V2
  b: V2
  fragments: { id: string; a: V2; b: V2 }[]
}

export interface StraightContact {
  a: V2
  b: V2
  ids: string[]
}

/** Independent supporting lines at a point, with the outlines using each line.
 * Splits, reversed edges and shared ink cannot supply additional lines. */
export function straightContacts(p: V2, outlines: readonly { id: string; geom: { curves: readonly Curve[] } }[], tol: number): StraightContact[] {
  tol = incidenceTolerance(tol)
  const contacts: StraightContact[] = []
  for (const outline of outlines) for (const edge of outline.geom.curves) {
    if (edge.t !== 'seg' || dist(edge.a, edge.b) <= INK_EPS || distToCurve(p, edge) > tol) continue
    const old = contacts.find(line => {
      const delta = sub(line.b, line.a), size = len(delta)
      return Math.abs(cross(sub(edge.a, line.a), delta)) <= INK_EPS * size &&
        Math.abs(cross(sub(edge.b, line.a), delta)) <= INK_EPS * size
    })
    if (old) { if (!old.ids.includes(outline.id)) old.ids.push(outline.id) }
    else contacts.push({ a: edge.a, b: edge.b, ids: [outline.id] })
  }
  return contacts
}

/** Require different lines to be supplied by different outlines. Merely counting
 * owners also admits two lines owned by one polygon and a shared third line. */
export function independentSupports(contacts: readonly Pick<StraightContact, 'ids'>[], count: number): boolean {
  if (contacts.length < count) return false
  const assigned = new Map<string, number>()
  const assign = (line: number, seen: Set<string>): boolean => {
    for (const id of contacts[line].ids) {
      if (seen.has(id)) continue
      seen.add(id)
      const old = assigned.get(id)
      if (old === undefined || assign(old, seen)) { assigned.set(id, line); return true }
    }
    return false
  }
  for (let line = 0; line < contacts.length; line++) {
    if (assign(line, new Set()) && assigned.size >= count) return true
  }
  return false
}

/** The union of actual collinear ink. Bounded outline checks can reject the
 * entire selection as soon as it uses too many distinct supporting lines. */
export function straightSpans(shapes: readonly Pick<FeatureShape, 'id' | 'prim' | 'geom'>[], maxGroups = Infinity): StraightSpan[] {
  const groups: { origin: V2; dir: V2; fragments: StraightSpan['fragments'] }[] = []
  const fragments = shapes.flatMap(s => s.geom.arc || s.geom.curve || R.primitives.get(s.prim)?.nested ? []
    : s.geom.curves.flatMap(c => c.t === 'seg' ? [{ id: s.id, a: c.a, b: c.b }] : []))
    .map(c => c.a.x > c.b.x || c.a.x === c.b.x && c.a.y > c.b.y ? { ...c, a: c.b, b: c.a } : c)
    .sort((a, b) => a.a.x - b.a.x || a.a.y - b.a.y || a.b.x - b.b.x || a.b.y - b.b.y || a.id.localeCompare(b.id))
  for (const c of fragments) {
    const delta = sub(c.b, c.a), length = len(delta)
    if (length <= INK_EPS) continue
    const group = groups.find(g => Math.abs(cross(sub(c.a, g.origin), g.dir)) <= INK_EPS &&
      Math.abs(cross(sub(c.b, g.origin), g.dir)) <= INK_EPS)
    if (group) group.fragments.push(c)
    else if (groups.length >= maxGroups) return []
    else groups.push({ origin: c.a, dir: { x: delta.x / length, y: delta.y / length }, fragments: [c] })
  }
  const result: StraightSpan[] = []
  for (const { origin, dir, fragments } of groups) {
    const intervals = fragments.map(f => {
      const a = dot(sub(f.a, origin), dir), b = dot(sub(f.b, origin), dir)
      return { lo: Math.min(a, b), hi: Math.max(a, b), start: a <= b ? f.a : f.b, end: a <= b ? f.b : f.a, f }
    }).sort((a, b) => a.lo - b.lo || b.hi - a.hi)
    let span: { lo: number; hi: number; a: V2; b: V2; fragments: StraightSpan['fragments'] } | undefined
    const flush = () => { if (span) result.push({ a: span.a, b: span.b, fragments: span.fragments }) }
    for (const part of intervals) {
      if (!span || part.lo > span.hi + INK_EPS) {
        flush(); span = { lo: part.lo, hi: part.hi, a: part.start, b: part.end, fragments: [part.f] }
      } else {
        if (part.hi > span.hi) { span.hi = part.hi; span.b = part.end }
        span.fragments.push(part.f)
      }
    }
    flush()
  }
  // Contact clustering and matching must not inherit drawing order or direction.
  for (const span of result) if (span.a.x > span.b.x + INK_EPS ||
    Math.abs(span.a.x - span.b.x) <= INK_EPS && span.a.y > span.b.y) [span.a, span.b] = [span.b, span.a]
  const ordered = (p: V2) => [Math.round(p.x / INK_EPS), Math.round(p.y / INK_EPS)]
  return result.sort((a, b) => {
    const x = [...ordered(a.a), ...ordered(a.b)], y = [...ordered(b.a), ...ordered(b.b)]
    return x.reduce((n, v, i) => n || v - y[i], 0)
  })
}

/** Remove a stroke only while the remaining ink still covers every edge.
 * Prefer a whole outline over its tracings and a long segment over its parts.
 * The fragments within each span already have a geometric order. */
export function retracedInk(spans: readonly StraightSpan[], byId: Features['byId']): Set<string> {
  const parts = new Map<string, StraightSpan[]>()
  for (const span of spans) if (span.fragments.length > 1) {
    for (const { id } of span.fragments) {
      const group = parts.get(id) ?? []
      group.push(span); parts.set(id, group)
    }
  }
  const candidates = [...parts].flatMap(([id, group]) => {
    const shape = byId.get(id)!
    if (group.length !== shape.geom.curves.length) return []
    const length = shape.geom.curves.reduce((n, c) => n + (c.t === 'seg' ? dist(c.a, c.b) : 0), 0)
    return [{ id, group, length, segment: shape.prim === 'segment' }]
  }).sort((a, b) => Number(b.segment) - Number(a.segment) || a.length - b.length)
  const repeated = new Set<string>()
  for (const { id, group } of candidates) {
    const targets = group.flatMap(span => span.fragments.flatMap(c =>
      c.id === id || repeated.has(c.id) ? [] : [{ t: 'seg' as const, a: c.a, b: c.b }]))
    if (byId.get(id)!.geom.curves.every(c => covered(c, targets, INK_EPS))) repeated.add(id)
  }
  return repeated
}

/** A shared endpoint alone is valid support. A shared length at that
 * endpoint is the same ink, even when traversed in opposite directions. */
export function sharesEdgeAt(p: V2, a: readonly Curve[], b: readonly Curve[]): boolean {
  for (const edge of a) {
    if (edge.t !== 'seg' || distToCurve(p, edge) > INK_EPS) continue
    const d = sub(edge.b, edge.a), size = len(d)
    if (size <= INK_EPS) continue
    const dir = { x: d.x / size, y: d.y / size }
    for (const other of b) {
      if (other.t !== 'seg' || distToCurve(p, other) > INK_EPS) continue
      const u = sub(other.a, edge.a), v = sub(other.b, edge.a)
      if (Math.abs(cross(u, dir)) > INK_EPS || Math.abs(cross(v, dir)) > INK_EPS) continue
      const x = dot(u, dir), y = dot(v, dir)
      if (Math.min(size, Math.max(x, y)) - Math.max(0, Math.min(x, y)) > INK_EPS) return true
    }
  }
  return false
}

/** Provenance of only the covered portion, rather than an entire supporting line. */
export function spanSources(span: StraightSpan, a: V2 = span.a, b: V2 = span.b): string[] {
  const delta = sub(span.b, span.a), length = len(delta), dir = { x: delta.x / length, y: delta.y / length }
  const start = dot(sub(a, span.a), dir), end = dot(sub(b, span.a), dir), lo = Math.min(start, end), hi = Math.max(start, end)
  return [...new Set(span.fragments.filter(f => {
    const x = dot(sub(f.a, span.a), dir), y = dot(sub(f.b, span.a), dir)
    return Math.min(Math.max(x, y), hi) - Math.max(Math.min(x, y), lo) > INK_EPS
  }).map(f => f.id))]
}

/** A geometric branch can lie inside a maximal stroke; expose both outgoing arms. */
export function spanArms(span: StraightSpan, at: V2, tol: number): V2[] {
  const delta = sub(span.b, span.a), size = len(delta), dir = { x: delta.x / size, y: delta.y / size }
  const v = sub(at, span.a), t = dot(v, dir)
  if (t < -tol || t > size + tol || Math.abs(cross(v, dir)) > tol) return []
  return [span.a, span.b].filter(p => dist(at, p) > tol)
}

/** Check every endpoint-backed direction before folding complete copies.
 * An extra unequal arm must still disqualify an otherwise regular fan. */
export function findSpokes(f: Pick<Features, 'active' | 'tol'>) {
  const segs = f.active.filter(s => s.prim === 'segment')
  if (segs.length < 3) return []
  const spans = straightSpans(segs)
  const hubs: V2[] = []
  const tol = Math.max(f.tol, EPS * 2)
  const endpoints = segs.flatMap(s => s.geom.vertices).sort((a, b) => a.x - b.x || a.y - b.y)
  for (const v of endpoints) if (!hubs.some(h => nearV(h, v, tol))) hubs.push(v)
  const found: { hub: V2; ids: string[]; tips: V2[] }[] = []
  for (const hub of hubs) {
    const members = spans.flatMap(s => spanArms(s, hub, tol).filter(tip => {
      const dir = sub(tip, hub)
      return s.fragments.some(({ a, b }) => {
        const atA = nearV(a, hub, tol), atB = nearV(b, hub, tol)
        return atA !== atB && dot(sub(atA ? b : a, hub), dir) > 0
      })
    }).map(tip => ({ ids: spanSources(s, hub, tip), tip })))
    if (members.length < 3) continue
    const angs = members.map(m => ({ ...m, a: modAngle(angleOf(sub(m.tip, hub))) })).sort((x, y) => x.a - y.a)
    const step = TAU / angs.length
    const even = angs.every(({ a }, i) => {
      const next = i + 1 < angs.length ? angs[i + 1].a : angs[0].a + TAU
      return Math.abs(next - a - step) <= Math.max(0.01, f.tol * 1.5)
    })
    if (even) found.push({ hub, ids: [...new Set(angs.flatMap(m => m.ids))].sort(), tips: angs.map(m => m.tip) })
  }
  return found
}

/** Original corners are retained as evidence; artificial subdivisions do not force turns. */
export function closedStraightPaths(spans: StraightSpan[], segments: ReadonlySet<string>): { geom: FeatureShape['geom']; ids: string[] }[] {
  const points: V2[] = [], cells = new Map<string, number[]>()
  const find = (p: V2) => {
    const x = Math.floor(p.x / INK_EPS), y = Math.floor(p.y / INK_EPS)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const i of cells.get(`${x + dx},${y + dy}`) ?? []) if (dist(points[i], p) <= INK_EPS) return i
    return -1
  }
  const corner = (p: V2) => {
    const old = find(p)
    if (old >= 0) return old
    const i = points.length, key = `${Math.floor(p.x / INK_EPS)},${Math.floor(p.y / INK_EPS)}`
    points.push(p); cells.set(key, [...(cells.get(key) ?? []), i])
    return i
  }
  // A collinear cut supplies no independent end. Balance the two directions
  // locally, retaining actual polygon corners and independently traced edges.
  const turns = new Set<number>()
  for (const span of spans) {
    const ends = new Map<number, number>()
    for (const f of span.fragments) {
      const a = corner(f.a), b = corner(f.b)
      if (!segments.has(f.id)) { turns.add(a); turns.add(b); continue }
      const sign = dot(sub(f.b, f.a), sub(span.b, span.a)) > 0 ? 1 : -1
      ends.set(a, (ends.get(a) ?? 0) + sign)
      ends.set(b, (ends.get(b) ?? 0) - sign)
    }
    for (const [i, net] of ends) if (net) turns.add(i)
  }
  const adjacent = points.map(() => new Map<number, string[]>())
  for (const span of spans) {
    const delta = sub(span.b, span.a), size = len(delta), dir = { x: delta.x / size, y: delta.y / size }
    const on = points.flatMap((p, i) => {
      const v = sub(p, span.a), t = dot(v, dir)
      return t >= -INK_EPS && t <= size + INK_EPS && Math.abs(cross(v, dir)) <= INK_EPS ? [i] : []
    })
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = on[i], b = on[j], ids = spanSources(span, points[a], points[b])
      adjacent[a].set(b, ids); adjacent[b].set(a, ids)
    }
  }
  const result: { geom: FeatureShape['geom']; ids: string[] }[] = [], seen = new Set<string>()
  const add = (vertices: number[]) => {
    // Two cuts on a through-line cannot by themselves supply the base of
    // another triangle. A shared apex (an hourglass) remains a valid turn.
    // Interstices still use every true crossing, independently of these cuts.
    if (vertices.length === 3 && vertices.filter(i => turns.has(i)).length < 2) return
    const edges = vertices.map((a, i) => [a, vertices[(i + 1) % vertices.length]])
    const key = edges.map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`).sort().join(',')
    if (seen.has(key)) return
    seen.add(key)
    const vs = vertices.map(i => points[i]), center = { x: vs.reduce((n, v) => n + v.x, 0) / vs.length, y: vs.reduce((n, v) => n + v.y, 0) / vs.length }
    const radius = Math.max(...vs.map(v => dist(v, center))), curves: Curve[] = edges.map(([a, b]) => ({ t: 'seg', a: points[a], b: points[b] }))
    result.push({ ids: [...new Set(edges.flatMap(([a, b]) => adjacent[a].get(b)!))],
      geom: { family: 'polygon', curves, vertices: vs, center, radius, size: radius, extent: Math.max(...vs.map(len)), anchorPoints: vs, snaps: [] } })
  }
  // Three mutually connected corners prove every triangle, including non-regular ones.
  for (let a = 0; a < points.length; a++) for (const b of adjacent[a].keys()) if (b > a)
    for (const c of adjacent[b].keys()) if (c > b && adjacent[c].has(a) && Math.abs(cross(sub(points[b], points[a]), sub(points[c], points[a]))) > 1e-12) add([a, b, c])
  // Equal edge length and constant turn uniquely determine a regular polygon or
  // star. No arbitrary cycle enumeration or primitive-specific side limit is needed.
  for (let a = 0; a < points.length; a++) for (const b of adjacent[a].keys()) {
    const u = sub(points[b], points[a]), size = len(u)
    for (const c of adjacent[b].keys()) {
      if (c === a) continue
      const v = sub(points[c], points[b])
      if (Math.abs(len(v) - size) > INK_EPS || Math.abs(cross(u, v)) <= INK_EPS * size) continue
      const cos = dot(u, v) / (size * size), sin = cross(u, v) / (size * size), vertices = [a, b, c], used = new Set(vertices)
      let before = b, at = c
      for (;;) {
        const d = sub(points[at], points[before]), next = find({ x: points[at].x + d.x * cos - d.y * sin, y: points[at].y + d.x * sin + d.y * cos })
        if (next < 0 || !adjacent[at].has(next)) break
        if (next === a) { if (vertices.length > 3) add(vertices); break }
        if (used.has(next)) break
        used.add(next); vertices.push(next); before = at; at = next
      }
    }
  }
  return result
}
