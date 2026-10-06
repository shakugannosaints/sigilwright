import { angleOf, closestOnSegment, dist, inConvexPolygon, modAngle, nearV, sub, TAU, type V2 } from '../math/vec'
import type { CircleF, Core, FeatureShape, ShapeGeom } from '../sigil/types'
import { contour, INK_EPS, sameContour } from './contour'

export interface TriangleAxis { A: V2; M: V2; rot: number; h: number; w: number }
export interface PolygonFacts {
  vertices: V2[]
  centroid: V2
  circum?: { c: V2; r: number }
  regular?: { n: number; rot: number }
  axes: TriangleAxis[]
}

type PolygonBoundary = Pick<ShapeGeom, 'vertices' | 'curves'>
/** Facts describe complete ink. Public feature edits must invalidate cached facts. */
const cache = new WeakMap<PolygonBoundary, { key: string; values: Map<number, PolygonFacts | undefined> }>()
export function polygonFacts(g: PolygonBoundary, tol = INK_EPS): PolygonFacts | undefined {
  if (g.vertices.length < 3) return undefined
  const key = JSON.stringify([g.vertices, g.curves])
  let memo = cache.get(g)
  if (!memo || memo.key !== key) { memo = { key, values: new Map() }; cache.set(g, memo) }
  if (memo.values.has(tol)) return memo.values.get(tol)
  const value = derive(g, tol)
  memo.values.set(tol, value)
  return value
}

/** A core's boundary is distinct from the larger shapes that contributed its edges. */
const coreBoundaries = new WeakMap<Core, PolygonBoundary>()
export function corePolygonFacts(core: Core, tol = INK_EPS): PolygonFacts | undefined {
  let boundary = coreBoundaries.get(core)
  if (!boundary) { boundary = { vertices: [], curves: [] }; coreBoundaries.set(core, boundary) }
  boundary.vertices = core.vertices
  boundary.curves = core.edges.map(([a, b]) => ({ t: 'seg', a, b }))
  return polygonFacts(boundary, tol)
}

/** Stable tie ordering for equivalent-value relations, independent of source IDs
 * and the order in which cores or boundary vertices were supplied. */
export function coreGeometryKey(core: Core): string {
  const vertices = [...core.vertices].sort((a, b) => a.x - b.x || a.y - b.y)
  return JSON.stringify([core.center.x, core.center.y, vertices.map(v => [v.x, v.y]),
    core.element, core.kind, core.rule])
}

/** A genuine incircle is inside a closed polygon and tangent to every boundary edge. */
export function isPolygonIncircle(polygon: PolygonFacts, circle: Pick<CircleF, 'c' | 'r'>, tol: number): boolean {
  if (!inConvexPolygon(circle.c, polygon.vertices, tol)) return false
  return polygon.vertices.every((a, i) => {
    const q = closestOnSegment(circle.c, a, polygon.vertices[(i + 1) % polygon.vertices.length])
    return q.t > 1e-6 && q.t < 1 - 1e-6 && Math.abs(dist(q.point, circle.c) - circle.r) <= tol
  })
}

/** Both six-point-star consumers use the same actual congruent, opposite triangles. */
export function hexagramPairs(shapes: (Pick<FeatureShape, 'id' | 'geom'> & { sourceIds?: string[] })[], tol: number) {
  const triangles = shapes.flatMap(s => {
    const p = polygonFacts(s.geom, tol)
    return p?.regular?.n === 3 && p.circum ? [{ s, p, circle: p.circum }] : []
  })
  const pairs: { ids: string[]; regions: V2[][]; center: V2; radius: number }[] = []
  for (let i = 0; i < triangles.length; i++) for (let j = i + 1; j < triangles.length; j++) {
    const a = triangles[i], b = triangles[j], c = a.p.centroid
    if (!nearV(c, b.p.centroid, tol)) continue
    if (!a.p.vertices.every(v => b.p.vertices.some(w => nearV(w, { x: 2 * c.x - v.x, y: 2 * c.y - v.y }, tol)))) continue
    pairs.push({ ids: [...(a.s.sourceIds ?? [a.s.id]), ...(b.s.sourceIds ?? [b.s.id])], regions: [a.p.vertices, b.p.vertices], center: c, radius: a.circle.r })
  }
  return pairs
}

function derive(g: PolygonBoundary, tol: number): PolygonFacts | undefined {
  if (g.vertices.length < 3 || !g.vertices.every(v => Number.isFinite(v.x) && Number.isFinite(v.y))) return undefined
  // Convex boundary vertices are geometric: order, duplicate points and collinear
  // subdivisions must not change the number of sides or the available axes.
  const points = [...g.vertices].sort((a, b) => a.x - b.x || a.y - b.y)
    .filter((p, i, xs) => i === 0 || dist(p, xs[i - 1]) > INK_EPS)
  const turn = (a: V2, b: V2, c: V2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const chain = (points: V2[]) => {
    const result: V2[] = []
    for (const p of points) {
      while (result.length > 1 && turn(result[result.length - 2], result[result.length - 1], p) <= 1e-12) result.pop()
      result.push(p)
    }
    return result.slice(0, -1)
  }
  const vs = [...chain(points), ...chain([...points].reverse())], n = vs.length
  if (n < 3) return undefined
  // A vertex cloud alone does not prove a closed polygon (stars, arcs and open paths).
  const edges = vs.map((a, i) => ({ t: 'seg' as const, a, b: vs[(i + 1) % n] }))
  if (!sameContour(contour(g.curves), contour(edges), INK_EPS)) return undefined
  const centroid = { x: vs.reduce((s, v) => s + v.x, 0) / n, y: vs.reduce((s, v) => s + v.y, 0) / n }
  const [a, b, c] = vs, u = sub(b, a), v = sub(c, a)
  const determinant = 2 * (u.x * v.y - u.y * v.x)
  if (Math.abs(determinant) <= 1e-12) return undefined
  const uu = u.x * u.x + u.y * u.y, vv = v.x * v.x + v.y * v.y
  const center = { x: a.x + (uu * v.y - vv * u.y) / determinant, y: a.y + (u.x * vv - v.x * uu) / determinant }
  const radius = dist(center, a)
  const circum = vs.every(p => Math.abs(dist(p, center) - radius) <= tol) ? { c: center, r: radius } : undefined
  const angles = vs.map(p => modAngle(angleOf(sub(p, centroid)))).sort((a, b) => a - b)
  const r = dist(vs[0], centroid)
  const regular = r > tol && vs.every(p => Math.abs(dist(p, centroid) - r) <= tol)
    && angles.every((a, i) => Math.abs((i + 1 < n ? angles[i + 1] : angles[0] + TAU) - a - TAU / n) * r <= tol)
    ? { n, rot: modAngle(angles[0], TAU / n) } : undefined
  const axes: TriangleAxis[] = []
  if (n === 3) for (let i = 0; i < 3; i++) {
    const A = vs[i], B = vs[(i + 1) % 3], C = vs[(i + 2) % 3]
    if (Math.abs(dist(A, B) - dist(A, C)) > tol) continue
    const M = { x: (B.x + C.x) / 2, y: (B.y + C.y) / 2 }
    axes.push({ A, M, rot: angleOf(sub(M, A)), h: dist(A, M), w: dist(B, C) / 2 })
  }
  return { vertices: vs, centroid, circum, regular, axes }
}

export const regularPolygonKind = (n: number): string | undefined => ({ 3: 'tri', 4: 'square', 5: 'pent', 6: 'hex' } as Record<number, string>)[n]
