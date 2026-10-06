import { R } from '../registry'
import { INK_EPS, contour, sameContour } from './contour'
import { polygonFacts, type PolygonFacts } from './facts'
import { distToCurve } from './intersect'
import { cross, dist, dot, len, modAngle, sub, TAU, type V2 } from '../math/vec'
import type { Core, Curve, FeatureShape, Features, ShapeGeom } from '../sigil/types'

/** An editing object is evidence, not the identity of the outline it draws. */
export interface BoundaryEntity {
  id: string
  sourceIds: string[]
  directIds: string[]
  geom: ShapeGeom
  polygon?: PolygonFacts
}
export interface BoundaryIndex {
  outlines: BoundaryEntity[]
  polygons: BoundaryEntity[]
  stars: BoundaryEntity[]
  byId: Map<string, BoundaryEntity>
  owners: Map<string, string[]>
  polygonBuckets: Map<string, BoundaryEntity[]>
}
type BoundarySource = Pick<Features, 'active' | 'tol' | 'aliases'>
const memo = new WeakMap<BoundarySource, { key: string; index: BoundaryIndex }>()
const scopes = new WeakMap<BoundarySource, BoundaryIndex>()
const coreScopes = new WeakMap<BoundarySource, Map<Core, BoundaryEntity | undefined>>()
const shared = new Map<string, { index: BoundaryIndex; bytes: number }>()
let retained = 0

/** The hull and an actual closed traversal prove a star, regardless of its tool. */
function starGeometry(g: ShapeGeom, tol: number): ShapeGeom | undefined {
  const vs = g.vertices.filter((v, i, all) => !all.slice(0, i).some(p => dist(v, p) <= INK_EPS))
    .filter(v => !g.vertices.some((a, i) => {
      const b = g.vertices[(i + 1) % g.vertices.length]
      const u = sub(v, a), d = sub(b, a), length = len(d)
      return length > 0 && dist(v, a) > INK_EPS && dist(v, b) > INK_EPS &&
        Math.abs(cross(u, d)) <= INK_EPS * length && dot(u, d) > 0 && dot(u, d) < length * length
    }))
  const n = vs.length
  if (n < 5) return undefined
  const c = { x: vs.reduce((s, v) => s + v.x, 0) / n, y: vs.reduce((s, v) => s + v.y, 0) / n }
  const r = dist(vs[0], c)
  if (!(r > tol) || vs.some(v => Math.abs(dist(v, c) - r) > tol)) return undefined
  const ordered = [...vs].sort((a, b) => modAngle(Math.atan2(a.y - c.y, a.x - c.x)) - modAngle(Math.atan2(b.y - c.y, b.x - c.x)))
  const angles = ordered.map(v => modAngle(Math.atan2(v.y - c.y, v.x - c.x)))
  if (angles.some((a, i) => Math.abs((i + 1 < n ? angles[i + 1] : angles[0] + TAU) - a - TAU / n) * r > tol)) return undefined
  for (let k = 2; k < n / 2; k++) {
    const curves: Curve[] = ordered.map((a, i) => ({ t: 'seg', a, b: ordered[(i + k) % n] }))
    if (!sameContour(contour(g.curves), contour(curves), INK_EPS)) continue
    const rin = r * Math.cos(Math.PI * k / n) / Math.cos(Math.PI / n)
    const rot = angles[0] + ((k + 1) % 2) * Math.PI / n
    const inner = Array.from({ length: n }, (_, i) => ({ x: c.x + rin * Math.cos(rot + TAU * i / n), y: c.y + rin * Math.sin(rot + TAU * i / n) }))
    return { ...g, family: 'star', center: c, radius: r, vertices: ordered, star: { n, k, inner } }
  }
  return undefined
}

/** Join real straight strokes. Split/reversed/repeated edges produce the same graph.
 * Intersections do not become turns: an inserted collinear node continues straight. */
function closedPaths(shapes: FeatureShape[]): { geom: ShapeGeom; ids: string[] }[] {
  const strokes = shapes.filter(s => !s.geom.arc && !s.geom.curve && !R.primitives.get(s.prim)?.nested)
    .flatMap(s => s.geom.curves.flatMap(c => c.t === 'seg' ? [{ c, id: s.id }] : []))
  const points: V2[] = []
  const cells = new Map<string, number[]>()
  const node = (p: V2) => {
    const x = Math.floor(p.x / INK_EPS), y = Math.floor(p.y / INK_EPS)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const i of cells.get(`${x + dx},${y + dy}`) ?? []) if (dist(points[i], p) <= INK_EPS) return i
    const i = points.length, key = `${x},${y}`
    points.push(p); cells.set(key, [...(cells.get(key) ?? []), i]); return i
  }
  for (const { c } of strokes) { node(c.a); node(c.b) }
  type Edge = { a: number; b: number; ids: Set<string> }
  const edges: Edge[] = [], lookup = new Map<string, number>()
  for (const { c, id } of strokes) {
    const d = sub(c.b, c.a), length = len(d)
    if (length <= INK_EPS) continue
    const on = points.flatMap((p, i) => {
      const v = sub(p, c.a), t = dot(v, d) / (length * length)
      return t >= -INK_EPS / length && t <= 1 + INK_EPS / length && Math.abs(cross(v, d)) <= INK_EPS * length ? [{ i, t }] : []
    }).sort((a, b) => a.t - b.t)
    for (let j = 1; j < on.length; j++) {
      const a = on[j - 1].i, b = on[j].i, key = `${Math.min(a, b)}:${Math.max(a, b)}`
      const old = lookup.get(key)
      if (old !== undefined) edges[old].ids.add(id)
      else { lookup.set(key, edges.length); edges.push({ a, b, ids: new Set([id]) }) }
    }
  }
  const incident = new Map<number, number[]>()
  edges.forEach((e, i) => { for (const at of [e.a, e.b]) incident.set(at, [...(incident.get(at) ?? []), i]) })
  // Remove dangling strokes before walking boundaries. Their presence cannot
  // break a closed outline or silently discard the rest of a source object.
  const bridges = new Set<number>(), entered = new Map<number, number>(), low = new Map<number, number>()
  let tick = 0
  for (const root of incident.keys()) if (!entered.has(root)) {
    entered.set(root, ++tick); low.set(root, tick)
    const pending = [{ at: root, parent: -1, cursor: 0 }]
    while (pending.length) {
      const frame = pending[pending.length - 1], nextEdges = incident.get(frame.at)!
      if (frame.cursor === nextEdges.length) {
        pending.pop()
        const parent = pending[pending.length - 1]
        if (parent) {
          low.set(parent.at, Math.min(low.get(parent.at)!, low.get(frame.at)!))
          if (low.get(frame.at)! > entered.get(parent.at)!) bridges.add(frame.parent)
        }
        continue
      }
      const edge = nextEdges[frame.cursor++]
      if (edge === frame.parent) continue
      const e = edges[edge], next = e.a === frame.at ? e.b : e.a
      if (!entered.has(next)) { entered.set(next, ++tick); low.set(next, tick); pending.push({ at: next, parent: edge, cursor: 0 }) }
      else low.set(frame.at, Math.min(low.get(frame.at)!, entered.get(next)!))
    }
  }
  const walked = new Set<string>(), loops: { geom: ShapeGeom; ids: string[] }[] = []
  for (const hand of [-1, 1]) for (let first = 0; first < edges.length; first++) for (const start of [edges[first].a, edges[first].b]) {
    if (bridges.has(first) || walked.has(`${hand}:${first}:${start}`)) continue
    const vertices: V2[] = [], curves: Curve[] = [], ids = new Set<string>(), visited = new Set<string>()
    let at = start, edge = first, closed = false
    for (;;) {
      const key = `${edge}:${at}`
      if (visited.has(key)) { closed = at === start && edge === first; break }
      visited.add(key); walked.add(`${hand}:${key}`)
      const e = edges[edge], next = e.a === at ? e.b : e.a
      vertices.push(points[at]); curves.push({ t: 'seg', a: points[at], b: points[next] }); e.ids.forEach(id => ids.add(id))
      const options = (incident.get(next) ?? []).filter(i => i !== edge && !bridges.has(i))
      const incoming = sub(points[next], points[at])
      const straight = options.filter(i => {
        const q = edges[i], out = sub(points[q.a === next ? q.b : q.a], points[next])
        return dot(incoming, out) > 0 && Math.abs(cross(incoming, out)) <= INK_EPS * Math.min(len(incoming), len(out))
      })
      const candidate = straight.length === 1 ? straight[0] : options.length === 1 ? options[0] : options.sort((a, b) => {
        const angle = (i: number) => {
          const e = edges[i], out = sub(points[e.a === next ? e.b : e.a], points[next])
          return modAngle(hand * Math.atan2(cross(incoming, out), dot(incoming, out)))
        }
        return angle(a) - angle(b)
      })[0]
      if (candidate === undefined) break
      at = next; edge = candidate
    }
    if (!closed || vertices.length < 3) continue
    // Remove only collinear subdivisions, keeping the contour's actual turns.
    const turns = vertices.filter((v, i) => {
      const u = sub(v, vertices[(i + vertices.length - 1) % vertices.length]), w = sub(vertices[(i + 1) % vertices.length], v)
      return Math.abs(cross(u, w)) > INK_EPS * Math.min(len(u), len(w)) || dot(u, w) <= 0
    })
    const center = { x: turns.reduce((s, v) => s + v.x, 0) / turns.length, y: turns.reduce((s, v) => s + v.y, 0) / turns.length }
    const radius = Math.max(...turns.map(v => dist(v, center)))
    loops.push({ ids: [...ids], geom: { family: 'polygon', curves, vertices: turns, center, radius, size: radius,
      extent: Math.max(...turns.map(len)), anchorPoints: turns, snaps: [] } })
  }
  return loops
}

/** Shared, context-free outline facts. Never expands children or creates cores. */
export function boundaryIndex(f: BoundarySource): BoundaryIndex {
  const scoped = scopes.get(f)
  if (scoped) return scoped
  const key = JSON.stringify([f.tol, f.active.map(s => [s.id, s.prim, s.geom]), [...(f.aliases ?? [])]])
  const previous = memo.get(f)
  if (previous?.key === key) return previous.index
  let entry = shared.get(key)
  if (!entry) {
    const outlines: BoundaryEntity[] = []
    const sourceNames = new Set(f.active.flatMap(s => f.aliases?.get(s.id) ?? [s.id]))
    let synthetic = 0
    const add = (g: ShapeGeom, sourceIds: string[], directIds: string[]) => {
      const polygon = polygonFacts(g, f.tol), star = polygon ? undefined : starGeometry(g, f.tol)
      if (!polygon && !star && g.family !== 'circle') return
      const geometry = star ?? g, ink = contour(geometry.curves)
      const old = outlines.find(e => sameContour(contour(e.geom.curves), ink, INK_EPS))
      if (old) { old.sourceIds = [...new Set([...old.sourceIds, ...sourceIds])]; old.directIds = [...new Set([...old.directIds, ...directIds])]; return }
      while (sourceNames.has(`boundary:${synthetic}`)) synthetic++
      const id = directIds[0] ?? `boundary:${synthetic++}`
      outlines.push({ id, sourceIds, directIds, geom: geometry, polygon })
    }
    for (const s of f.active) {
      if (R.primitives.get(s.prim)?.nested) continue
      const ids = f.aliases?.get(s.id) ?? [s.id]
      add(s.geom, ids, ids)
    }
    for (const p of closedPaths(f.active)) {
      // Complete-source eligibility follows the actual stroke contour as well;
      // optional vertex/family metadata cannot turn a whole path into fragments.
      const ink = contour(p.geom.curves)
      const direct = p.ids.filter(id => sameContour(contour(f.active.find(s => s.id === id)!.geom.curves), ink, INK_EPS))
      add(p.geom, [...new Set(p.ids.flatMap(id => f.aliases?.get(id) ?? [id]))], direct)
    }
    const owners = new Map<string, string[]>()
    for (const e of outlines) for (const id of e.sourceIds) owners.set(id, [...(owners.get(id) ?? []), e.id])
    const polygonBuckets = new Map<string, BoundaryEntity[]>()
    for (const e of outlines.filter(e => e.polygon)) {
      const bounds = contour(e.geom.curves).bounds
      const key = `${e.polygon!.vertices.length}:${Math.floor(bounds[0] / INK_EPS)}:${Math.floor(bounds[1] / INK_EPS)}`
      polygonBuckets.set(key, [...(polygonBuckets.get(key) ?? []), e])
    }
    const index: BoundaryIndex = { outlines, polygons: outlines.filter(e => e.polygon), stars: outlines.filter(e => e.geom.star),
      byId: new Map(outlines.map(e => [e.id, e])), owners, polygonBuckets }
    const bytes = key.length * 2 + outlines.reduce((n, e) => n + 200 + e.geom.curves.length * 64 + e.sourceIds.length * 40, 0)
    entry = { index, bytes }
    if (bytes <= 8 * 1024 * 1024) {
      shared.set(key, entry); retained += bytes
      while (shared.size > 256 || retained > 8 * 1024 * 1024) {
        const first = shared.keys().next().value!
        retained -= shared.get(first)!.bytes; shared.delete(first)
      }
    }
  } else { shared.delete(key); shared.set(key, entry) }
  memo.set(f, { key, index: entry.index }); return entry.index
}

/** Geometry is fixed during one solve/recognition pass. Public, mutable feature
 * queries outside that scope still validate actual curves before reusing facts. */
export function withBoundaries<T>(f: Features, read: () => T): T {
  if (scopes.has(f)) return read()
  scopes.set(f, boundaryIndex(f))
  coreScopes.set(f, new Map())
  try { return read() } finally { coreScopes.delete(f); scopes.delete(f) }
}

export function boundaryHighlights(f: Features, ids: string[]): string[] {
  const index = boundaryIndex(f)
  return [...new Set(ids.flatMap(id => index.byId.get(id)?.sourceIds ?? [id]))]
}
/** Provenance is not membership: a source's other edges may lie elsewhere. */
export function boundaryMembership(index: BoundaryIndex, p: { p: V2; ids: string[] }, tol: number): string[] {
  return [...new Set(p.ids.flatMap(id => {
    const owners = index.owners.get(id)?.filter(owner => index.byId.get(owner)!.geom.curves.some(c => distToCurve(p.p, c) <= tol))
    return owners?.length ? owners : [id]
  }))]
}
export function coreBoundary(f: Features, core: Core, index = boundaryIndex(f)): BoundaryEntity | undefined {
  const cache = coreScopes.get(f)
  if (cache?.has(core)) return cache.get(core)
  const entity = coreBoundaryMeasured(core, index)
  cache?.set(core, entity)
  return entity
}
function coreBoundaryMeasured(core: Core, index: BoundaryIndex): BoundaryEntity | undefined {
  if (!core.edges.length) return
  const ink = contour(core.edges.map(([a, b]) => ({ t: 'seg', a, b })))
  const owned = core.geometryId ? index.byId.get(core.geometryId) : undefined
  if (owned && sameContour(contour(owned.geom.curves), ink, INK_EPS)) return owned
  const x = Math.floor(ink.bounds[0] / INK_EPS), y = Math.floor(ink.bounds[1] / INK_EPS)
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
    for (const e of index.polygonBuckets.get(`${core.sides}:${x + dx}:${y + dy}`) ?? [])
      if (sameContour(contour(e.geom.curves), ink, INK_EPS)) return e
  return undefined
}

/** Complete source outlines have a direct licence. Assembled paths retain the
 * same facts but acquire production through the separate interstice policy. */
export function directPolygons(f: Features, predicate: (p: PolygonFacts) => boolean): BoundaryEntity[] {
  return boundaryIndex(f).polygons.filter(e => e.directIds.length > 0 && predicate(e.polygon!))
}
