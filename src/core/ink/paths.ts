import { R } from '../registry'
import { closestOnCircle, closestOnSegment, dist, dot, sub, TAU, type V2 } from '../math/vec'
import type { Curve, ShapeDef } from '../sigil/types'

export interface InkPath { curve: Curve; length: number; offset: number; shape: ShapeDef; total: number }
/** Rays are painted only inside the actual ward; sub-array contents stay private. */
export function shapePaths(shape: ShapeDef): InkPath[] {
  if (shape.guide || shape.prim === 'sub' || R.primitives.get(shape.prim)?.nested) return []
  const curves = R.primitives.get(shape.prim)?.geom(shape.p).curves ?? []
  let offset = 0
  const paths: InkPath[] = []
  for (let curve of curves) {
    if (curve.t === 'ray') {
      const d = curve.d, o = curve.o, aa = dot(d, d), b = dot(o, d), c = dot(o, o) - 1
      const disc = b * b - aa * c
      if (!(aa > 0) || disc < 0) continue
      const lo = Math.max(0, (-b - Math.sqrt(disc)) / aa), hi = (-b + Math.sqrt(disc)) / aa
      if (!(hi > lo)) continue
      curve = { t: 'seg', a: { x: o.x + d.x * lo, y: o.y + d.y * lo }, b: { x: o.x + d.x * hi, y: o.y + d.y * hi } }
    }
    const length = curve.t === 'circle' ? TAU * Math.abs(curve.r) : dist(curve.a, curve.b)
    if (!(length > 1e-10)) continue
    paths.push({ curve, length, offset, shape, total: 0 }); offset += length
  }
  for (const path of paths) path.total = offset
  return paths
}
export function pathPoint(path: InkPath, t: number): V2 {
  const c = path.curve
  if (c.t === 'circle') return { x: c.c.x + c.r * Math.cos(t * TAU), y: c.c.y + c.r * Math.sin(t * TAU) }
  if (c.t === 'seg') return { x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t }
  return c.o
}
export function pathParameter(path: InkPath, p: V2): number {
  const c = path.curve
  if (c.t === 'circle') return ((Math.atan2(p.y - c.c.y, p.x - c.c.x) / TAU) % 1 + 1) % 1
  if (c.t === 'seg') { const d = sub(c.b, c.a); return Math.max(0, Math.min(1, dot(sub(p, c.a), d) / dot(d, d))) }
  return 0
}
export function pathNearest(path: InkPath, p: V2): V2 {
  const c = path.curve
  return c.t === 'circle' ? closestOnCircle(p, c.c, c.r) : c.t === 'seg' ? closestOnSegment(p, c.a, c.b).point : c.o
}
