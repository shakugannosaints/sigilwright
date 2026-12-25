import { R } from '../registry'
import { closedStraightPaths, sharesEdgeAt, spanSources, straightSpans, type StraightSpan } from './straight'
import { INK_EPS, contour, ContourIndex, sameContour } from './contour'
import { polygonFacts, type PolygonFacts } from './facts'
import { distToCurve, incidenceTolerance } from './intersect'
import { circularPaths, type CircularPath } from './circular'
import { cross, dist, dot, len, modAngle, sub, TAU, type V2 } from '../math/vec'
import type { Core, Curve, Features, ShapeGeom } from '../sigil/types'

/** An editing object is evidence, not the identity of the outline it draws. */
export interface BoundaryEntity {
  id: string
  sourceIds: string[]
  directIds: string[]
  geom: ShapeGeom
  /** Actual owned ink can differ from reconstructed analytic shape facts. */
  contactCurves: readonly Curve[]
  contactBounds: readonly number[][]
  polygon?: PolygonFacts
}
export interface BoundaryIndex {
  outlines: BoundaryEntity[]
  polygons: BoundaryEntity[]
  stars: BoundaryEntity[]
  byId: Map<string, BoundaryEntity>
  owners: Map<string, BoundaryEntity[]>
  polygonBuckets: Map<string, BoundaryEntity[]>
  strokes: (StraightSpan & { id: string; sourceIds: string[] })[]
  strokeIds: Map<string, string[]>
  circular: CircularPath[]
}
type BoundarySource = Pick<Features, 'active' | 'tol' | 'aliases'> & Partial<Pick<Features, 'byId'>>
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

/** Shared, context-free outline facts. Never expands children or creates cores. */
export function boundaryIndex(f: BoundarySource): BoundaryIndex {
  const scoped = scopes.get(f)
  if (scoped) return scoped
  // Duplicate sources are provenance, not extra corner coordinates. Whole
  // contour sources keep their independent production licences in Features;
  // only redundant fragments are folded into a complete representative.
  const sources = f.active
  const key = JSON.stringify([f.tol, sources.map(s => [s.id, s.prim, s.geom]), [...(f.aliases ?? [])]])
  const previous = memo.get(f)
  if (previous?.key === key) return previous.index
  let entry = shared.get(key)
  if (!entry) {
    const outlines: BoundaryEntity[] = []
    const inkIndex = new ContourIndex()
    const sourceNames = new Set(f.active.flatMap(s => f.aliases?.get(s.id) ?? [s.id]))
    let synthetic = 0
    const add = (g: ShapeGeom, sourceIds: string[], directIds: string[], contactCurves: readonly Curve[] = g.curves) => {
      const polygon = polygonFacts(g, f.tol), star = polygon ? undefined : starGeometry(g, f.tol)
      if (!polygon && !star && g.family !== 'circle') return
      const geometry = star ?? g, ink = contour(geometry.curves)
      const old = outlines[inkIndex.find(ink)]
      if (old) {
        old.sourceIds = [...new Set([...old.sourceIds, ...sourceIds])]
        old.directIds = [...new Set([...old.directIds, ...directIds])]
        old.contactCurves = [...new Set([...old.contactCurves, ...contactCurves])]
        old.contactBounds = old.contactCurves.map(curve => contour([curve]).bounds)
        return
      }
      while (sourceNames.has(`boundary:${synthetic}`)) synthetic++
      const id = directIds[0] ?? `boundary:${synthetic++}`
      inkIndex.add(ink)
      outlines.push({ id, sourceIds, directIds, geom: geometry, contactCurves, contactBounds: contactCurves.map(curve => contour([curve]).bounds), polygon })
    }
    for (const s of sources) {
      if (R.primitives.get(s.prim)?.nested) continue
      const ids = f.aliases?.get(s.id) ?? [s.id]
      add(s.geom, ids, ids.filter(id => id === s.id || !!f.byId?.get(id) &&
        sameContour(contour(f.byId.get(id)!.geom.curves), contour(s.geom.curves), INK_EPS)))
    }
    const spans = straightSpans(sources)
    const segments = new Set(sources.filter(s => s.prim === 'segment').map(s => s.id))
    for (const p of closedStraightPaths(spans, segments)) {
      // Complete-source eligibility follows the actual stroke contour as well;
      // optional vertex/family metadata cannot turn a whole path into fragments.
      const ink = contour(p.geom.curves)
      const direct = p.ids.filter(id => sameContour(contour(sources.find(s => s.id === id)!.geom.curves), ink, INK_EPS))
      add(p.geom, [...new Set(p.ids.flatMap(id => f.aliases?.get(id) ?? [id]))], direct)
    }
    const circular = circularPaths(f)
    const ordinaryIds = new Set(sources.filter(s => !R.primitives.get(s.prim)?.nested).flatMap(s => f.aliases?.get(s.id) ?? [s.id]))
    for (const p of circular) if (p.closed && p.sourceIds.some(id => ordinaryIds.has(id))) {
      // A proven closed circular boundary supplies circle facts, not a new
      // editing object or a production licence for an assembled polygon.
      const direct = sources.filter(s => !R.primitives.get(s.prim)?.nested && s.geom.curves.some(c => c.t === 'circle'
        && dist(c.c, p.c) + Math.abs(c.r - p.r) <= INK_EPS)).map(s => s.id)
      add({ family: 'circle', curves: [{ t: 'circle', c: p.c, r: p.r }], vertices: [], anchorPoints: [], snaps: [],
        center: p.c, radius: p.r, size: p.r, extent: len(p.c) + p.r }, p.sourceIds, direct, p.curves)
    }
    const byId = new Map(outlines.map(e => [e.id, e]))
    const owners = new Map<string, BoundaryEntity[]>()
    for (const outline of outlines) {
      const owner = byId.get(outline.id)!
      for (const id of outline.sourceIds) {
        const candidates = owners.get(id)
        if (!candidates) owners.set(id, [owner])
        else if (!candidates.includes(owner)) candidates.push(owner)
      }
    }
    const polygonBuckets = new Map<string, BoundaryEntity[]>()
    for (const e of outlines.filter(e => e.polygon)) {
      const bounds = contour(e.geom.curves).bounds
      const key = `${e.polygon!.vertices.length}:${Math.floor(bounds[0] / INK_EPS)}:${Math.floor(bounds[1] / INK_EPS)}`
      polygonBuckets.set(key, [...(polygonBuckets.get(key) ?? []), e])
    }
    const strokes = spans.map((span, i) => {
      let id = `stroke:${i}`
      while (sourceNames.has(id)) id += ':'
      return { ...span, id, sourceIds: spanSources(span) }
    })
    // Every crossing of a stroke starts from the same ordered outline candidates.
    for (const stroke of strokes) {
      const candidates = [...new Set(stroke.sourceIds.flatMap(id => owners.get(id) ?? []))]
      if (candidates.length) owners.set(stroke.id, candidates)
    }
    const index: BoundaryIndex = { outlines, polygons: outlines.filter(e => e.polygon), stars: outlines.filter(e => e.geom.star),
      byId, owners, polygonBuckets, strokes, strokeIds: new Map(strokes.map(s => [s.id, s.sourceIds])), circular }
    const bytes = key.length * 2 + outlines.reduce((n, e) => n + 200 + e.geom.curves.length * 64 + e.contactCurves.length * 128 + e.sourceIds.length * 40, 0)
      + strokes.reduce((n, s) => n + 160 + s.fragments.length * 96 + s.sourceIds.length * 40, 0)
      + circular.reduce((n, s) => n + 200 + s.path.length * 32 + s.curves.length * 64 + s.sourceIds.length * 40, 0)
      + [...owners].reduce((n, [id, candidates]) => n + 80 + id.length * 2 + candidates.length * 8, 0)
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

/** A suspended solve owns its own immutable feature graph. Close the scope on
 * cancellation too; other jobs have independent WeakMap entries. */
export function* withBoundarySteps<T>(f: Features, read: Generator<void, T>): Generator<void, T> {
  const owned = !scopes.has(f)
  if (owned) { scopes.set(f, boundaryIndex(f)); coreScopes.set(f, new Map()) }
  try { return yield* read }
  finally { if (owned) { coreScopes.delete(f); scopes.delete(f) } }
}

export function boundaryHighlights(f: Features, ids: string[]): string[] {
  const index = boundaryIndex(f)
  return [...new Set(ids.flatMap(id => index.byId.get(id)?.sourceIds ?? index.strokeIds.get(id) ?? [id]))]
}
/** Provenance is not membership: a source's other edges may lie elsewhere. */
export function boundaryMembership(index: BoundaryIndex, p: { p: V2; ids: string[] }, tol: number): string[] {
  return [...new Set(boundaryContacts(index, p, tol).flatMap(c => c.ids))]
}

/** Keep the owner choices for each physical stroke separate. Several outlines
 * may use the same stroke, and a single outline can turn at the contact. */
export function boundaryContacts(index: BoundaryIndex, p: { p: V2; ids: string[] }, tol: number,
  strokes?: Map<string, StraightSpan>, excluded?: Set<string>) {
  tol = incidenceTolerance(tol)
  const pad = 2 * tol, { x, y } = p.p
  return p.ids.map(id => {
    const members: string[] = []
    const candidates = index.owners.get(id)
    const stroke = strokes?.get(id)
    let ownOutline = false
    if (candidates) for (const owner of candidates) {
      if (excluded?.has(owner.id)) continue
      if (owner.id === id) ownOutline = true
      for (let i = 0; i < owner.contactCurves.length; i++) {
        // The extra margin leaves exact and near-boundary cases to the same
        // distance check. Unbounded rays have NaN bounds and take that path too.
        const box = owner.contactBounds[i]
        if (x < box[0] - pad || x > box[2] + pad || y < box[1] - pad || y > box[3] + pad) continue
        const curve = owner.contactCurves[i]
        if (distToCurve(p.p, curve) <= tol && (!stroke ||
          sharesEdgeAt(p.p, [{ t: 'seg', a: stroke.a, b: stroke.b }], [curve]))) {
          members.push(owner.id)
          break
        }
      }
    }
    // Keep a proved raw contact outside its reconstructed outlines. Its identity
    // cannot masquerade as an outline that just rejected actual membership.
    if (!members.length && !ownOutline) members.push(id)
    return { ids: members }
  })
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
