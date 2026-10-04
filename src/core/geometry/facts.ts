import { angleOf, dist, modAngle, sub, TAU, type V2 } from '../math/vec'
import type { ShapeGeom } from '../sigil/types'
import { contour, INK_EPS, sameContour } from './contour'

export interface TriangleAxis { A: V2; M: V2; rot: number; h: number; w: number }
export interface PolygonFacts {
  vertices: V2[]
  centroid: V2
  circum?: { c: V2; r: number }
  regular?: { n: number; rot: number }
  axes: TriangleAxis[]
}

/** Facts describe the ink, not the tool, vertex numbering or chosen apex.
 * Geometry objects are immutable within an analysis; tolerance is part of the cache key. */
const cache = new WeakMap<ShapeGeom, Map<number, PolygonFacts | undefined>>()
export function polygonFacts(g: ShapeGeom, tol = INK_EPS): PolygonFacts | undefined {
  let memo = cache.get(g)
  if (!memo) { memo = new Map(); cache.set(g, memo) }
  if (memo.has(tol)) return memo.get(tol)
  const value = derive(g, tol)
  memo.set(tol, value)
  return value
}

function derive(g: ShapeGeom, tol: number): PolygonFacts | undefined {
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
