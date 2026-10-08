import { cross, dist, dot, len, sub } from '../math/vec'
import type { Curve } from '../sigil/types'

/** Physical ink, independent of primitive IDs, vertex order and construction parameters. */
export interface Contour { curves: readonly Curve[]; bounds: number[] }
/** Identity absorbs transform roundoff only; contact/hint tolerance is separate. */
export const INK_EPS = 1e-6
export function contour(curves: readonly Curve[]): Contour {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity]
  const point = (x: number, y: number) => {
    bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y)
    bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y)
  }
  for (const c of curves) {
    if (c.t === 'ray') { bounds.fill(NaN); break }
    if (c.t === 'circle') { point(c.c.x-c.r, c.c.y-c.r); point(c.c.x+c.r, c.c.y+c.r) }
    else { point(c.a.x, c.a.y); point(c.b.x, c.b.y) }
  }
  return { curves, bounds }
}

/** Cover the entire piece, not merely its endpoints (which could hide a gap). */
export function covered(piece: Curve, targets: readonly Curve[], tol: number): boolean {
  if (piece.t === 'circle') return targets.some(c => c.t === 'circle' && dist(piece.c,c.c)+Math.abs(piece.r-c.r) <= tol)
  const origin = piece.t === 'seg' ? piece.a : piece.o
  const delta = piece.t === 'seg' ? sub(piece.b,piece.a) : piece.d, length = len(delta)
  if (!(length > 0)) return false
  const direction = { x: delta.x/length, y: delta.y/length }
  const end = piece.t === 'seg' ? length : Infinity
  const intervals: [number,number][] = []
  const offset = (p: typeof origin) => Math.abs(cross(sub(p,origin),direction))
  const along = (p: typeof origin) => dot(sub(p,origin),direction)
  for (const c of targets) {
    if (c.t === 'seg' && offset(c.a) <= tol && offset(c.b) <= tol) {
      const a=along(c.a), b=along(c.b); intervals.push([Math.min(a,b),Math.max(a,b)])
    } else if (c.t === 'ray' && offset(c.o) <= tol && len(c.d)>0) {
      // An angular error cannot stay within a finite distance along an infinite ray.
      const d={x:c.d.x/len(c.d),y:c.d.y/len(c.d)}
      if (Math.abs(cross(direction,d)) <= 1e-12) intervals.push(dot(direction,d)>0 ? [along(c.o),Infinity] : [-Infinity,along(c.o)])
    }
  }
  intervals.sort((a,b)=>a[0]-b[0])
  let reach=0
  for (const [a,b] of intervals) {
    if (a > reach+tol) return false
    reach=Math.max(reach,b)
    if (reach >= end-tol) return true
  }
  return false
}

/** Equality of the union of complete curves: splitting, reversing or repeating ink is irrelevant. */
export function sameContour(a: Contour, b: Contour, tol: number): boolean {
  if (!Number.isFinite(tol) || tol < 0 || !a.curves.length || !b.curves.length) return false
  if (a.bounds.some((v,i)=>Number.isFinite(v) && Number.isFinite(b.bounds[i]) && Math.abs(v-b.bounds[i])>tol)) return false
  return a.curves.every(c=>covered(c,b.curves,tol)) && b.curves.every(c=>covered(c,a.curves,tol))
}

/** Bounds only narrow candidates; complete physical ink decides identity.
 * Retain the earliest match, including unbounded and unsafe-coordinate contours. */
export class ContourIndex {
  private inks: Contour[] = []
  private buckets = new Map<string, number[]>()
  private cell(ink: Contour): [number, number] { return [Math.floor(ink.bounds[0] / INK_EPS), Math.floor(ink.bounds[1] / INK_EPS)] }
  find(ink: Contour): number {
    const [x, y] = this.cell(ink)
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y))
      return this.inks.findIndex(value => sameContour(value, ink, INK_EPS))
    const candidates: number[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      candidates.push(...(this.buckets.get(`${x + dx}:${y + dy}`) ?? []))
    return candidates.sort((a, b) => a - b).find(i => sameContour(this.inks[i], ink, INK_EPS)) ?? -1
  }
  /** Store a contour after the caller has checked identity with find(). */
  add(ink: Contour): void {
    const i = this.inks.length, [x, y] = this.cell(ink)
    this.inks.push(ink)
    const key = `${x}:${y}`, bucket = this.buckets.get(key) ?? []
    bucket.push(i); this.buckets.set(key, bucket)
  }
}

/** A geometry-only view may merge repeated ink without altering source tools/cores.
 * Opaque/nested components (no contour) retain their own identity and boundaries. */
export function distinctInk<T>(items: readonly T[], ink: (item: T) => Contour | undefined): T[] {
  const known = new ContourIndex(), result: T[] = []
  for (const item of items) {
    const value = ink(item)
    if (value && known.find(value) >= 0) continue
    if (value) known.add(value)
    result.push(item)
  }
  return result
}
