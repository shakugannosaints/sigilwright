import type { Core, ElementId } from './types'
import type { V2 } from '../math/vec'

export const OVERLAP_FREE = 6
export const OVERLAP_RETAIN = .9
export interface OverlapCore {
  coreIds: string[]; shapeIds: string[]; elements: ElementId[]
  count: number; efficiency: number
}
export interface CoreOverlap { cores: OverlapCore[]; taxed: number }
type Segment = [V2, V2]
interface Footprint {
  core: Core; row: OverlapCore; points: V2[]; arms: Segment[]
  bounds: number[]; magnitude: number; witness: V2; winding: number
}
const cross = (a: V2, b: V2, p: V2) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
const distance = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.y - b.y)
/** Only floating-point roundoff is absorbed. Research/snap tolerance must not
 * turn a physical gap into an intersection or a touching edge into an area. */
const epsilon = (a: Footprint, b: Footprint) => Number.EPSILON * 32 * Math.max(a.magnitude, b.magnitude)
const efficiency = (n: number) => OVERLAP_RETAIN ** Math.max(0, n - OVERLAP_FREE)
function footprints(cores: readonly Core[]): Footprint[] {
  const groups = new Map<string, Footprint>()
  for (const core of cores) {
    // Interstice cores keep their production but neither receive nor contribute
    // overlap tax. Filter before grouping so shared contours stay independent
    // of the order in which exempt and participating channels arrive.
    if (core.rule === 'core.interstice') continue
    const key = core.kind === 'sub' ? `sub:${core.shapeIds[0]}` : core.geometryId ? `boundary:${core.geometryId}` : core.id
    const old = groups.get(key)
    if (old) {
      old.row.coreIds.push(core.id)
      old.row.shapeIds = [...new Set([...old.row.shapeIds, ...core.shapeIds])]
      if (!old.row.elements.includes(core.element)) old.row.elements.push(core.element)
      continue
    }
    const points = core.kind === 'sub' ? [] : core.vertices
    const arms: Segment[] = core.kind === 'spokes' ? points.map(p => [core.center, p]) : []
    const vs = arms.length ? [core.center, ...points] : points
    const bounds = core.kind === 'sub'
      ? [core.center.x - core.circumR, core.center.y - core.circumR, core.center.x + core.circumR, core.center.y + core.circumR]
      : [Math.min(...vs.map(p => p.x)), Math.min(...vs.map(p => p.y)), Math.max(...vs.map(p => p.x)), Math.max(...vs.map(p => p.y))]
    if (!bounds.every(Number.isFinite) || (core.kind === 'sub' ? !(core.circumR > 0) : !arms.length && points.length < 3)) continue
    const witness = core.kind === 'sub' || arms.length ? core.center
      : { x: points.reduce((n, p) => n + p.x, 0) / points.length, y: points.reduce((n, p) => n + p.y, 0) / points.length }
    const area = points.reduce((n, p, i) => n + cross(witness, p, points[(i + 1) % points.length]), 0)
    if (!arms.length && core.kind !== 'sub' && area === 0) continue
    groups.set(key, { core, points, arms, bounds, magnitude: Math.max(...bounds.map(Math.abs), Number.MIN_VALUE), witness, winding: area < 0 ? -1 : 1,
      row: { coreIds: [core.id], shapeIds: core.shapeIds, elements: [core.element], count: 0, efficiency: 1 } })
  }
  return [...groups.values()]
}
function boxes(a: number[], b: number[], e: number) {
  return a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e
}
function inside(p: V2, f: Footprint, e: number, strict = true): boolean {
  if (f.core.kind === 'sub') return distance(p, f.core.center) < f.core.circumR - (strict ? e : -e)
  return f.points.every((a, i) => {
    const b = f.points[(i + 1) % f.points.length], length = distance(a, b)
    return length === 0 || f.winding * cross(a, b, p) / length > (strict ? e : -e)
  })
}
function segmentDistance(p: V2, a: V2, b: V2) {
  const x = b.x - a.x, y = b.y - a.y, size = x * x + y * y
  const t = size ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / size)) : 0
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y)
}
function segmentInterior([a, b]: Segment, f: Footprint, e: number): boolean {
  if (f.core.kind === 'sub') return segmentDistance(f.core.center, a, b) < f.core.circumR - e
  // Clip the finite arm to the strict interior of every convex half-plane.
  let lo = 0, hi = 1
  for (let i = 0; i < f.points.length; i++) {
    const p = f.points[i], q = f.points[(i + 1) % f.points.length], length = distance(p, q)
    if (!length) continue
    const start = f.winding * cross(p, q, a) / length, end = f.winding * cross(p, q, b) / length, slope = end - start
    if (Math.abs(slope) <= e) { if (start <= e) return false; continue }
    const t = (e - start) / slope
    if (slope > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t)
    if (hi <= lo) return false
  }
  return hi > lo
}
function segmentsMeet([a, b]: Segment, [c, d]: Segment, e: number): boolean {
  if (!boxes([Math.min(a.x,b.x), Math.min(a.y,b.y), Math.max(a.x,b.x), Math.max(a.y,b.y)],
    [Math.min(c.x,d.x), Math.min(c.y,d.y), Math.max(c.x,d.x), Math.max(c.y,d.y)], e)) return false
  const sign = (n: number, length: number) => Math.abs(n) <= e * length ? 0 : Math.sign(n)
  return sign(cross(a,b,c), distance(a,b)) * sign(cross(a,b,d), distance(a,b)) <= 0 &&
    sign(cross(c,d,a), distance(c,d)) * sign(cross(c,d,b), distance(c,d)) <= 0
}
function polygonDisk(p: Footprint, disk: Footprint, e: number) {
  if (inside(disk.core.center, p, e, false)) return true
  return p.points.some((a, i) => segmentDistance(disk.core.center, a, p.points[(i + 1) % p.points.length]) < disk.core.circumR - e)
}
function polygonArea(a: Footprint, b: Footprint, e: number): boolean {
  // Common interior witnesses make dense concentric layouts cheap to settle.
  if (inside(a.witness, b, e) || inside(b.witness, a, e)) return true
  // Strict separating-axis test: touching projections have no open area.
  for (const f of [a, b]) for (let i = 0; i < f.points.length; i++) {
    const p = f.points[i], q = f.points[(i + 1) % f.points.length], length = distance(p, q)
    if (!length) continue
    const project = (v: V2) => cross(p, q, v) / length
    const A = a.points.map(project), B = b.points.map(project)
    if (Math.min(Math.max(...A), Math.max(...B)) - Math.max(Math.min(...A), Math.min(...B)) <= e) return false
  }
  return true
}
function overlaps(a: Footprint, b: Footprint): boolean {
  const e = epsilon(a, b)
  if (!boxes(a.bounds, b.bounds, e)) return false
  if (a.arms.length && b.arms.length) return a.arms.some(x => b.arms.some(y => segmentsMeet(x, y, e)))
  if (a.arms.length || b.arms.length) {
    const wind = a.arms.length ? a : b, face = wind === a ? b : a
    return wind.arms.some(arm => segmentInterior(arm, face, e))
  }
  if (a.core.kind === 'sub' && b.core.kind === 'sub') return distance(a.core.center, b.core.center) < a.core.circumR + b.core.circumR - e
  if (a.core.kind === 'sub' || b.core.kind === 'sub') return a.core.kind === 'sub' ? polygonDisk(b, a, e) : polygonDisk(a, b, e)
  return polygonArea(a, b, e)
}
/** Count unordered physical-core pairs once. The sweep skips disjoint bounds;
 * no neighbor lists are retained, keeping dense inspection/cache data linear. */
export function coreOverlap(cores: readonly Core[]): CoreOverlap {
  const fs = footprints(cores), sorted = [...fs].sort((a, b) => a.bounds[0] - b.bounds[0])
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
    const a = sorted[i], b = sorted[j]
    if (b.bounds[0] > a.bounds[2] + epsilon(a, b)) break
    if (overlaps(a, b)) { a.row.count++; b.row.count++ }
  }
  for (const f of fs) f.row.efficiency = efficiency(f.row.count)
  return { cores: fs.map(f => f.row), taxed: fs.filter(f => f.row.count > OVERLAP_FREE).length }
}
/** Resolve counterpart highlights only on interaction, without another solve
 * or quadratic adjacency data in Worker replies and nested caches. */
export function overlapHighlights(cores: readonly Core[], ids: readonly string[]): string[] {
  const fs = footprints(cores), selected = fs.filter(f => f.row.coreIds.some(id => ids.includes(id)))
  return [...new Set(fs.filter(f => selected.some(s => s === f || overlaps(s, f))).flatMap(f => f.row.shapeIds))]
}
