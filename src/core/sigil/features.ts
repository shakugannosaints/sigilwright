import { R } from '../registry'
import { contour, covered as curveCovered, sameContour, INK_EPS } from '../geometry/contour'
import { EPS, dist, len, type V2 } from '../math/vec'
import { PointClusters, distToCurve, incidenceTolerance, intersect } from '../geometry/intersect'
import type { AnalyzeContext, CircleF, Curve, FeatureShape, Features, Junction, ShapeDef, SigilDoc } from './types'
import { sameSubGeometry, symmetryGeometry } from './symmetry-geometry'
import { boundaryContacts, boundaryIndex } from '../geometry/entities'
import { findSpokes, independentSupports, retracedInk, sharesEdgeAt } from '../geometry/straight'

export const WARD: CircleF = { id: 'ward', c: { x: 0, y: 0 }, r: 1 }
export const WARD_CURVE: Curve = { t: 'circle', c: WARD.c, r: 1 }

/**
 * `tol` is the relation tolerance in ward units. The strict pass uses EPS; the resonance
 * pass rebuilds the same features with a wider tolerance to find near-misses.
 */
const geometryCache = new Map<string, { f: Features; weight: number }>()
let geometryWeight = 0
const junctionCache = new Map<string, { points: Junction[]; bytes: number }>()
let junctionBytes = 0
type ContactBody = { id: string; geom: { curves: Curve[] } }

/** Active ink is already resolved and deduplicated in the current context.
 * Only contacts are shared; loads, child geometry and rule settlement are not. */
function cachedJunctions(active: ContactBody[], tol: number): Junction[] {
  const key = JSON.stringify([tol, active.map(s => [s.id, s.geom.curves])])
  let entry = junctionCache.get(key)
  if (!entry) {
    const points = junctionsUncached(active, tol)
    const bytes = key.length * 2 + points.reduce((n, p) => n + 64 + p.ids.reduce((m, id) => m + 24 + id.length * 2, 0), 0)
    entry = { points, bytes }
    if (bytes <= 32 * 1024 * 1024) {
      junctionCache.set(key, entry); junctionBytes += bytes
      while (junctionCache.size > 512 || junctionBytes > 32 * 1024 * 1024) {
        const first = junctionCache.keys().next().value!
        junctionBytes -= junctionCache.get(first)!.bytes; junctionCache.delete(first)
      }
    }
  } else { junctionCache.delete(key); junctionCache.set(key, entry) }
  return entry.points.map(p => ({ p: { ...p.p }, ids: [...p.ids] }))
}

export function buildFeatures(doc: SigilDoc, ctx: Pick<AnalyzeContext, 'precision'> & Partial<AnalyzeContext>, tol = EPS): Features {
  // Nested geometry and context-dependent primitive loads are resolved normally.
  // Ordinary intersections depend only on the drawing, precision and tolerance.
  if (doc.shapes.some(s => R.primitives.get(s.prim)?.loadIn || R.primitives.get(s.prim)?.nested)) return buildFeaturesUncached(doc, ctx, tol, true)
  const key = JSON.stringify([ctx.precision, tol, doc.shapes])
  let entry = geometryCache.get(key)
  if (!entry) {
    const frozen = { ...doc, shapes: doc.shapes.map(s => ({ ...s, p: { ...s.p } })) }
    const f = buildFeaturesUncached(frozen, ctx, tol)
    f.geometry = symmetryGeometry([...f.src.values()], {}, new Map(f.active.map(s => [s.id, s.geom])), boundaryIndex(f))
    entry = { f, weight: f.points.length + f.shapes.reduce((n, s) => n + 8 + s.geom.curves.length + s.geom.vertices.length, 0) }
    geometryCache.set(key, entry); geometryWeight += entry.weight
    while (geometryCache.size > 1 && (geometryCache.size > 512 || geometryWeight > 400_000)) {
      const first = geometryCache.keys().next().value!
      geometryWeight -= geometryCache.get(first)!.weight; geometryCache.delete(first)
    }
  }
  const f = entry.f
  return { ...f, shapes: [...f.shapes], active: [...f.active], circles: [...f.circles], points: [...f.points],
    src: new Map(f.src), paint: new Map(f.paint), byId: new Map(f.byId), aliases: new Map(f.aliases), cores: [], subCores: [], applied: new Set() }
}

export function buildFeaturesUncached(doc: SigilDoc, ctx: Pick<AnalyzeContext, 'precision'> & Partial<AnalyzeContext>, tol = EPS, cachePoints = false): Features {
  const shapes: FeatureShape[] = []
  const aliases = new Map<string, string[]>()
  const ink = new Map<string, ReturnType<typeof contour>>()
  const sourceById = new Map<string, ShapeDef>()
  for (const s of doc.shapes) if (!sourceById.has(s.id)) sourceById.set(s.id, s)
  for (const s of doc.shapes) {
    const def = R.primitives.get(s.prim)
    if (!def) continue
    const geom = def.geom(s.p)
    ink.set(s.id, contour(geom.curves))
    const fs: FeatureShape = { id: s.id, seq: s.seq, prim: s.prim, family: geom.family, geom, load: def.loadIn && ctx.ruleState ? def.loadIn(s.p, ctx as AnalyzeContext) : def.load(s.p), weight: def.weight(s.p), active: true }
    if (s.guide) { fs.active = false; fs.reason = 'guide' }
    else if (geom.extent > 1 + EPS * 2) { fs.active = false; fs.reason = 'outside' }
    else if (geom.size < ctx.precision - 1e-9) { fs.active = false; fs.reason = 'precision' }
    else if (geom.family === 'circle' && geom.center && len(geom.center) <= EPS && Math.abs((geom.radius ?? 0) - 1) <= EPS) {
      fs.active = false; fs.reason = 'merged'
    }
    shapes.push(fs)
  }
  // Near-duplicate matching is not transitive. Choose representatives in a
  // stable tool/parameter order, retaining editor order for the drawing itself.
  const tools = new Map(R.primitives.all().map((def, i) => [def.id, i]))
  const orderedShapes = shapes.filter(s => s.active).sort((a, b) => {
    if (a.prim !== b.prim) return tools.get(a.prim)! - tools.get(b.prim)!
    const p = sourceById.get(a.id)!.p, q = sourceById.get(b.id)!.p
    for (const { key } of R.primitives.must(a.prim).params) {
      // Package import renumbers designs. Identical ink can still carry
      // different cores: prefer the stronger geometric output, then keep
      // the original placement order on ties. Never rank by library ID.
      if (a.prim === 'sub' && key === 'did') {
        const diff = (ctx.sub?.(q.did)?.total ?? 0) - (ctx.sub?.(p.did)?.total ?? 0)
        return diff || a.seq - b.seq
      }
      if (p[key] !== q[key]) return p[key] - q[key]
    }
    return 0
  })
  const unique: FeatureShape[] = []
  for (const s of orderedShapes) {
    const def = R.primitives.must(s.prim), p = sourceById.get(s.id)!.p
    const dup = unique.find(a => {
      if (a.prim === s.prim) {
        const q = sourceById.get(a.id)!.p
        if (s.prim === 'sub' && ctx.sub) return sameSubGeometry(q, p, ctx, Math.max(EPS, tol))
        if (def.same(q, p, Math.max(EPS, tol))) return true
      }
      return !def.nested && !R.primitives.must(a.prim).nested && sameContour(ink.get(a.id)!, ink.get(s.id)!, INK_EPS)
    })
    if (dup) {
      s.active = false; s.reason = 'merged'
      aliases.get(dup.id)!.push(s.id)
    } else { unique.push(s); aliases.set(s.id, [s.id]) }
  }
  const active = shapes.filter(s => s.active)
  const circles: CircleF[] = [WARD]
  for (const a of active) if (a.family === 'circle' && a.geom.center && a.geom.radius) circles.push({ id: a.id, c: a.geom.center, r: a.geom.radius })

  const byId = new Map<string, FeatureShape>()
  for (const s of shapes) byId.set(s.id, s)
  const src = new Map<string, ShapeDef>()
  for (const s of doc.shapes) if (byId.get(s.id)?.active) src.set(s.id, s)
  const f: Features = { ward: WARD, shapes, active, circles, points: [], junctionIndices: [],
    cores: [], subCores: [], byId, src, paint: sourceById, aliases, tol, applied: new Set() }
  const index = boundaryIndex(f)
  // Decide on the same snapshot for every outline. A shared side can complete
  // both of its neighbours, regardless of which neighbour was drawn first.
  const copies = new Map<string, string[]>()
  const completeSources = new Set(index.outlines.flatMap(e => e.directIds))
  for (const e of index.outlines) if (e.directIds.length) {
    const owner = e.directIds.find(id => byId.get(id)?.active)
    if (!owner) continue
    const fragments = e.sourceIds.filter(id => id !== owner && byId.get(id)?.active && !completeSources.has(id) &&
      byId.get(id)!.geom.curves.every(c => curveCovered(c, e.geom.curves, INK_EPS)))
    // Partial coincident ink may prove a different closed path. Fold only a
    // complete assembled copy, rather than every fragment touching its owner.
    if (!sameContour(contour(fragments.flatMap(id => byId.get(id)!.geom.curves)), contour(e.geom.curves), INK_EPS)) continue
    for (const id of fragments) copies.set(id, [...(copies.get(id) ?? []), owner])
  }
  if (copies.size) {
    f.unfoldedSpokes = findSpokes(f)
    const keep = new Set(f.unfoldedSpokes.flatMap(g => g.ids))
    const corners = new Map<string, V2[]>(), endpoints = new Map<string, V2[]>()
    const add = (grid: Map<string, V2[]>, p: V2) => {
      const key = `${Math.floor(p.x / INK_EPS)}:${Math.floor(p.y / INK_EPS)}`
      const bucket = grid.get(key) ?? []
      bucket.push(p); grid.set(key, bucket)
    }
    const has = (grid: Map<string, V2[]>, p: V2) => {
      const x = Math.floor(p.x / INK_EPS), y = Math.floor(p.y / INK_EPS)
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
        if (grid.get(`${x + dx}:${y + dy}`)?.some(v => dist(p, v) <= INK_EPS)) return true
      return false
    }
    for (const e of index.outlines) for (const p of e.polygon?.vertices ?? e.geom.vertices) add(corners, p)
    // The spans are in geometric order. Keep a witness for any corner of
    // another closed path which would otherwise disappear with these copies.
    for (const span of index.strokes) for (const { id, a, b } of span.fragments) if (!copies.has(id) || keep.has(id)) {
      add(endpoints, a); add(endpoints, b)
    }
    for (const span of index.strokes) for (const { id, a, b } of span.fragments) if (copies.has(id) && !keep.has(id)) {
      if (![a, b].some(p => has(corners, p) && !has(endpoints, p))) continue
      keep.add(id); add(endpoints, a); add(endpoints, b)
    }
    for (const [id, owners] of copies) if (!keep.has(id)) {
      for (const owner of owners) aliases.get(owner)!.push(...aliases.get(id)!)
      aliases.delete(id)
      const s = byId.get(id)!; s.active = false; s.reason = 'merged'; src.delete(id)
    }
    f.active = active.filter(s => s.active)
  }
  const settled = boundaryIndex(f)
  const retraced = retracedInk(settled.strokes, byId)
  for (const id of retraced) {
    const shape = byId.get(id)!
    shape.retraced = true
    shape.weight = 0
  }
  // A reconstructed copy of the ward is still the ward, not another drawn
  // ring for concentric counts or discoveries. Keep the direct-circle gate.
  f.circles = [WARD, ...settled.outlines.filter(e => e.geom.family === 'circle'
    && !(len(e.geom.center!) <= EPS && Math.abs(e.geom.radius! - 1) <= EPS)).map(e => ({
    id: e.id, c: e.geom.center!, r: e.geom.radius!,
  })), ...circles.filter(c => c.id !== 'ward' && R.primitives.get(byId.get(c.id)!.prim)?.nested)]
  // The same physical stroke has the same contacts, whether drawn as a whole
  // polygon, a reversed side or several touching segments. Include crossings
  // within one editing object and exclude artificial collinear seams.
  const bodies: ContactBody[] = settled.strokes.map(s => ({ id: s.id, geom: { curves: [{ t: 'seg', a: s.a, b: s.b }] } }))
  for (const s of f.active) {
    const curves = s.geom.arc || s.geom.curve || R.primitives.get(s.prim)?.nested
      ? s.geom.curves : s.geom.curves.filter(c => c.t !== 'seg')
    if (curves.length) bodies.push({ id: s.id, geom: { curves } })
  }
  const ordered = bodies.map(body => ({ body, key: JSON.stringify(contour(body.geom.curves).bounds) }))
    .sort((a, b) => a.key.localeCompare(b.key)).map(({ body }) => body)
  const points = cachePoints ? cachedJunctions(ordered, tol) : junctionsUncached(ordered, tol)
  const strokes = new Map(settled.strokes.map(s => [s.id, s]))
  const contactTol = incidenceTolerance(tol)
  // Redrawing part of a chord can introduce new editable corners and hence
  // more inferred outlines. It cannot add independent contact bodies.
  const excluded = new Set<string>()
  if (retraced.size) {
    const endpoints = settled.strokes.flatMap(s => s.fragments.flatMap(c => retraced.has(c.id) ? [] : [c.a, c.b]))
    for (const e of settled.outlines) if ((e.polygon || e.geom.star) &&
      e.geom.vertices.some(v => !endpoints.some(p => dist(p, v) <= INK_EPS))) excluded.add(e.id)
  }
  for (const j of points) {
    const contacts = boundaryContacts(settled, j, tol, strokes, excluded)
    j.geometryIds = [...new Set(contacts.flatMap(c => c.ids))]
    if (j.geometryIds.length < 2) continue
    if (j.geometryIds.length >= 3 && independentSupports(contacts, 3)) f.junctionIndices.push(f.points.length)
    j.ids = [...new Set(j.ids.flatMap(id => {
      const stroke = strokes.get(id)
      return stroke ? stroke.fragments.filter(c => distToCurve(j.p, { t: 'seg', a: c.a, b: c.b }) <= contactTol).map(c => c.id) : [id]
    }))]
    f.points.push(j)
  }
  return f
}

export function junctionsUncached(active: ContactBody[], tol: number): Junction[] {
  tol = incidenceTolerance(tol)
  // Junction points: intersections between curves of different shapes (the ward included).
  const bodies: { id: string; curves: Curve[] }[] = [{ id: WARD.id, curves: [WARD_CURVE] }, ...active.map(a => ({ id: a.id, curves: a.geom.curves }))]
  const clusters = new PointClusters<string>(tol)
  // Bounding boxes (x0, y0, x1, y1) prune pairs of sampled curves that cannot meet.
  type Box = [number, number, number, number]
  const box = (c: Curve): Box =>
    c.t === 'circle' ? [c.c.x - c.r, c.c.y - c.r, c.c.x + c.r, c.c.y + c.r]
      : c.t === 'seg' ? [Math.min(c.a.x, c.b.x), Math.min(c.a.y, c.b.y), Math.max(c.a.x, c.b.x), Math.max(c.a.y, c.b.y)]
        : [-Infinity, -Infinity, Infinity, Infinity]
  const pad = tol * 2
  const meets = (p: Box, q: Box) => p[0] <= q[2] + pad && q[0] <= p[2] + pad && p[1] <= q[3] + pad && q[1] <= p[3] + pad
  const boxes = bodies.map(b => b.curves.map(box))
  const hull = boxes.map(bs => bs.reduce<Box>((u, v) => [Math.min(u[0], v[0]), Math.min(u[1], v[1]), Math.max(u[2], v[2]), Math.max(u[3], v[3])], [Infinity, Infinity, -Infinity, -Infinity]))
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      if (!meets(hull[i], hull[j])) continue
      for (let ai = 0; ai < bodies[i].curves.length; ai++) {
        const ca = bodies[i].curves[ai]
        const ba = boxes[i][ai]
        if (!meets(ba, hull[j])) continue
        for (let bi = 0; bi < bodies[j].curves.length; bi++) {
          const cb = bodies[j].curves[bi]
          if (!meets(ba, boxes[j][bi])) continue
          for (const p of intersect(ca, cb, tol)) {
            // Rays extend beyond the ward; junctions count inside the ward only.
            if (len(p) > 1 + EPS * 2) continue
            clusters.add(p, bodies[i].id)
            clusters.add(p, bodies[j].id)
          }
        }
      }
    }
  }
  const curves = new Map(bodies.map(b => [b.id, b.curves]))
  return clusters.values()
    // Recheck every owner at the final position. A centroid may move while
    // collecting several intersections; old tags cannot grant new membership.
    .map(c => ({ p: c.p, ids: [...new Set(c.tags)].filter(id => curves.get(id)!.some(curve => distToCurve(c.p, curve) <= tol)) }))
    .filter(c => c.ids.length >= 2)

}

/** A repeated outline cannot act as independent physical support. Wider hint
 * tolerances acquire contacts, but must not turn distinct nearby ink into copies. */
function anchorSupport(f: Features) {
  const ink = new Map(f.active.map(s => [s.id, contour(s.geom.curves)]))
  const supports = new Map<string, FeatureShape[]>()
  return (p: V2, exceptId: string): boolean => {
    if (Math.abs(dist(p, WARD.c) - 1) <= f.tol) return true
    let candidates = supports.get(exceptId)
    if (!candidates) {
      const own = ink.get(exceptId)
      candidates = f.active.filter(s => s.id !== exceptId && !s.retraced &&
        (!own || !sameContour(own, ink.get(s.id)!, Math.min(f.tol, INK_EPS))))
      supports.set(exceptId, candidates)
    }
    const own = ink.get(exceptId)
    return candidates.some(s => s.geom.curves.some(c => distToCurve(p,c) <= f.tol) &&
      (!own || !sharesEdgeAt(p, own.curves, s.geom.curves)))
  }
}

/** Whether a point lies on independent supporting ink (the ward included). */
export function onAnyCurve(p: V2, f: Features, exceptId: string): boolean {
  return anchorSupport(f)(p,exceptId)
}

const anchorCache = new Map<string, boolean[]>()
let anchorWeight = 0

/** Pure anchor membership, separate from the current rule's load multiplier. */
export function anchoredShapes(f: Features): FeatureShape[] {
  const key = JSON.stringify([f.tol, f.active.map(s => [s.id, s.retraced, s.geom.curves, s.geom.anchorPoints])])
  let membership = anchorCache.get(key)
  if (!membership) {
    const supported = anchorSupport(f)
    membership = f.active.map(s => s.geom.anchorPoints.length > 0 && s.geom.anchorPoints.every(p => supported(p,s.id)))
    anchorCache.set(key, membership); anchorWeight += key.length
    while (anchorCache.size > 1 && (anchorCache.size > 512 || anchorWeight > 4_000_000)) {
      const first = anchorCache.keys().next().value!
      anchorWeight -= first.length; anchorCache.delete(first)
    }
  }
  return f.active.filter((_, i) => membership[i])
}
