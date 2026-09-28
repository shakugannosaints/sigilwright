import { R } from '../../core/registry'
import { TAU, add, angleOf, dist, polar, sub, type V2 } from '../../core/math/vec'
import { closestOnCurve } from '../../core/geometry/intersect'
import { intersect } from '../../core/geometry/intersect'
import type { Curve, SigilDoc } from '../../core/sigil/types'

export type SnapKind = 'center' | 'vertex' | 'intersection' | 'curve' | 'polar' | 'free'

export interface Snap {
  p: V2
  kind: SnapKind
  /** Angle in degrees for polar snaps. */
  deg?: number
}

const PRIORITY: Record<SnapKind, number> = { center: 0, vertex: 1, intersection: 2, curve: 3, polar: 4, free: 5 }
const WARD: Curve = { t: 'circle', c: { x: 0, y: 0 }, r: 1 }

export interface SnapIndex {
  centers: V2[]
  vertices: V2[]
  points: V2[]
  curves: Curve[]
}

/** Build snap candidates from a document, excluding some shapes (e.g. the one being dragged). */
export function buildSnapIndex(doc: SigilDoc, exclude: Set<string> = new Set()): SnapIndex {
  const centers: V2[] = [{ x: 0, y: 0 }]
  const vertices: V2[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }]
  const curves: Curve[] = [WARD]
  const bodies: Curve[][] = [[WARD]]
  for (const s of doc.shapes) {
    if (exclude.has(s.id)) continue
    const g = R.primitives.get(s.prim)?.geom(s.p)
    if (!g) continue
    for (const sn of g.snaps) (sn.kind === 'center' ? centers : vertices).push(sn.p)
    curves.push(...g.curves)
    bodies.push(g.curves)
  }
  const points: V2[] = []
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++)
      for (const a of bodies[i]) for (const b of bodies[j]) for (const p of intersect(a, b, 1e-4)) if (Math.hypot(p.x, p.y) < 1.6) points.push(p)
  return { centers, vertices, points, curves }
}

/**
 * Snap a world point. `radius` is the snap distance in world units.
 * `origin` enables polar snapping (15° steps) relative to the gesture start.
 */
export function snapPoint(p: V2, idx: SnapIndex, radius: number, origin?: V2): Snap {
  let best: Snap | undefined
  let bestD = Infinity
  const consider = (q: V2, kind: SnapKind) => {
    const d = dist(p, q)
    if (d > radius) return
    if (!best || PRIORITY[kind] < PRIORITY[best.kind] || (PRIORITY[kind] === PRIORITY[best.kind] && d < bestD)) {
      best = { p: q, kind }
      bestD = d
    }
  }
  for (const q of idx.centers) consider(q, 'center')
  for (const q of idx.vertices) consider(q, 'vertex')
  for (const q of idx.points) consider(q, 'intersection')
  if (best) return best
  // On-curve projection
  let cq: V2 | undefined
  let cd = radius
  for (const c of idx.curves) {
    const q = closestOnCurve(p, c)
    const d = dist(p, q)
    if (d <= cd) { cd = d; cq = q }
  }
  if (origin && dist(origin, p) > radius * 1.5) {
    const a = angleOf(sub(p, origin))
    const step = TAU / 24
    const sa = Math.round(a / step) * step
    const r = dist(origin, p)
    const q = add(origin, polar(r, sa))
    // Combine: on-curve point along the polar direction beats both separately.
    if (cq) {
      const dir = polar(1, sa)
      let hit: V2 | undefined
      let hd = radius
      for (const c of idx.curves) {
        const ray: Curve = { t: 'ray', o: origin, d: dir }
        for (const x of intersect(ray, c, 1e-6)) {
          const d = dist(x, p)
          if (d < hd) { hd = d; hit = x }
        }
      }
      if (hit) return { p: hit, kind: 'curve', deg: Math.round((sa * 180) / Math.PI) }
      return { p: cq, kind: 'curve' }
    }
    if (dist(q, p) <= radius * 1.2) return { p: q, kind: 'polar', deg: Math.round(((sa * 180) / Math.PI + 360) % 360) }
  }
  if (cq) return { p: cq, kind: 'curve' }
  return { p, kind: 'free' }
}
