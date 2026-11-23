import { measureMainThread } from '../../core/performance'
import { R } from '../../core/registry'
import { TAU, add, angleOf, dist, dot, len, polar, scale, sub, type V2 } from '../../core/math/vec'
import { closestOnCurve, distToCurve, intersect } from '../../core/geometry/intersect'
import type { Curve, ShapeDef, ShapeGeom, SigilDoc } from '../../core/sigil/types'

export type SnapKind = 'center' | 'vertex' | 'mid' | 'intersection' | 'tangent' | 'equal' | 'curve' | 'polar' | 'free'

export interface Snap {
  p: V2
  kind: SnapKind
  /** Angle in degrees for polar snaps. */
  deg?: number
  /** Polar reference point (draws the tracking line). */
  ref?: V2
  /** Radius matched by a tangent / equal-radius snap. */
  r?: number
}

const PRIORITY: Record<SnapKind, number> = { center: 0, vertex: 1, mid: 1, intersection: 2, tangent: 3, equal: 4, curve: 5, polar: 6, free: 7 }
const POINT_KINDS = new Set<SnapKind>(['center', 'vertex', 'mid', 'intersection'])
const O: V2 = { x: 0, y: 0 }
const WARD: Curve = { t: 'circle', c: O, r: 1 }
/** Keep a locked snap until the cursor moves this many snap radii away. */
const HOLD = 1.7

export interface SnapIndex {
  centers: V2[]
  vertices: V2[]
  midpoints: V2[]
  points: V2[]
  /** Query only intersections close enough to acquire, in original pair order. */
  intersections?(p: V2, radius: number): Iterable<V2>
  curves: Curve[]
  /** Radii of circles and polygon circumcircles (for equal-radius snaps). */
  radii: number[]
}

type SnapBounds = [minX: number, minY: number, maxX: number, maxY: number]
function segmentBodyBounds(curves: Curve[]): SnapBounds | undefined {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const c of curves) {
    if (c.t !== 'seg') return undefined
    // Use the rounded endpoint of the same clamped projection at t = 1.
    const x = c.a.x + (c.b.x - c.a.x), y = c.a.y + (c.b.y - c.a.y)
    minX = Math.min(minX, c.a.x, x); maxX = Math.max(maxX, c.a.x, x)
    minY = Math.min(minY, c.a.y, y); maxY = Math.max(maxY, c.a.y, y)
  }
  return [minX, minY, maxX, maxY]
}

/** Build snap candidates from a document, excluding some shapes (e.g. the one being dragged). */
export function buildSnapIndex(doc: SigilDoc, exclude: Set<string> = new Set(), geometry?: { s: ShapeDef; g: ShapeGeom }[]): SnapIndex {
  return measureMainThread('snap', () => {
    const centers: V2[] = [O]
    const vertices: V2[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }]
    const curves: Curve[] = [WARD]
    const midpoints: V2[] = [], explicitIntersections: V2[] = []
    const bodies: { curves: Curve[]; bounds?: SnapBounds }[] = [{ curves: [WARD] }]
    const radii: number[] = [1]
    const geoms = geometry ?? doc.shapes.flatMap(s => {
      const g = R.primitives.get(s.prim)?.geom(s.p)
      return g ? [{ s, g }] : []
    })
    for (const { s, g } of geoms) {
      if (exclude.has(s.id)) continue
      for (const sn of g.snaps) {
        const points = sn.kind === 'center' ? centers : sn.kind === 'vertex' ? vertices : sn.kind === 'mid' ? midpoints : explicitIntersections
        points.push(sn.p)
      }
      curves.push(...g.curves)
      if (g.curves.length) bodies.push({ curves: g.curves, bounds: segmentBodyBounds(g.curves) })
      for (const c of g.curves) if (c.t === 'circle') radii.push(c.r)
      if (g.center && g.vertices.length > 2) radii.push(dist(g.center, g.vertices[0]))
    }
    function* intersections(p?: V2, radius = Infinity): Iterable<V2> {
      for (const q of explicitIntersections) if (!p || dist(p, q) <= radius) yield q
      // An eligible intersection is on both nearby curves. Include the tolerance
      // band too: approximate tangencies / segment endpoints must still acquire.
      const near: Curve[][] = []
      if (p && Number.isFinite(radius)) {
        const margin = radius + 1e-4 + 1e-9
        for (const body of bodies) {
          if (body.bounds) {
            const [minX, minY, maxX, maxY] = body.bounds
            if (minX - p.x > margin || p.x - maxX > margin || minY - p.y > margin || p.y - maxY > margin) continue
          }
          let matches: Curve[] | undefined
          for (const c of body.curves) {
            const limit = c.t === 'ray' ? radius + 1e-4 * Math.max(1, len(c.d)) + 1e-9 : margin
            if (distToCurve(p, c) <= limit) (matches ??= []).push(c)
          }
          if (matches) near.push(matches)
        }
      } else for (const body of bodies) near.push(body.curves)
      for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++)
        for (const a of near[i]) for (const b of near[j]) for (const q of intersect(a, b, 1e-4))
          if (Math.hypot(q.x, q.y) < 1.6 && (!p || dist(p, q) <= radius)) yield q
    }
    radii.sort((a, b) => a - b)
    const uniq = radii.filter((r, i) => i === 0 || r - radii[i - 1] > 1e-6)
    return {
      centers, vertices, midpoints, curves, radii: uniq, intersections,
      // Compatibility for exports/tests which explicitly request every point.
      // Interactive snapping never materialises or retains this quadratic list.
      get points() { return [...intersections()] },
    }
  })
}

/** Sorted list of snap angles (radians, [0, 2π)) from unlocked division sets. */
export function buildAngles(sets: { divisions: number; offset: number }[]): number[] {
  const out: number[] = []
  for (const s of sets) {
    const off = (s.offset * Math.PI) / 180
    for (let k = 0; k < s.divisions; k++) {
      const a = (((off + (k * TAU) / s.divisions) % TAU) + TAU) % TAU
      if (!out.some(b => Math.abs(b - a) < 1e-6 || Math.abs(b - a) > TAU - 1e-6)) out.push(a)
    }
  }
  return out.sort((a, b) => a - b)
}

function nearestAngle(a: number, angles: number[]): number | undefined {
  let best: number | undefined
  let bd = Infinity
  const x = ((a % TAU) + TAU) % TAU
  for (const b of angles) {
    let d = Math.abs(x - b)
    if (d > Math.PI) d = TAU - d
    if (d < bd) { bd = d; best = b }
  }
  return best
}

const degOf = (a: number) => {
  const d = ((((a * 180) / Math.PI) % 360) + 360) % 360
  const r = Math.round(d * 10) / 10
  return r >= 360 ? 0 : r
}

export interface SnapOpts {
  /** Snap distance in world units. */
  radius: number
  /** Unlocked polar angles (see buildAngles). */
  angles: number[]
  /** Gesture start: enables polar tracking about this point. */
  origin?: V2
  /** Size gesture about a center: enables equal-radius (and, for circles, tangent) snaps. */
  radial?: { center: V2; tangent: boolean }
  /** Previous snap of the same gesture, for hysteresis. */
  prev?: Snap
}

/** An arc's bulge can only move along the chord's perpendicular bisector.
 * Snap on that line, so the subsequent drag projection preserves the target. */
export function snapArcBulge(p: V2, idx: SnapIndex, o: SnapOpts, a: V2, b: V2): Snap {
  const chord = sub(b, a), L = len(chord)
  if (L < 1e-9) return { p, kind: 'free' }
  const origin = scale(add(a, b), .5), direction = { x: -chord.y / L, y: chord.x / L }
  const projected = add(origin, scale(direction, dot(sub(p, origin), direction)))
  const onLine = (q: V2) => Math.abs(dot(sub(q, origin), scale(chord, 1 / L))) < 1e-9
  const rays: Curve[] = [
    { t: 'ray', o: origin, d: direction },
    { t: 'ray', o: origin, d: scale(direction, -1) },
  ]
  const constrained: SnapIndex = {
    centers: idx.centers.filter(onLine), vertices: idx.vertices.filter(onLine),
    midpoints: idx.midpoints.filter(onLine), curves: [], radii: [], points: [],
    *intersections(q, radius) {
      for (const c of idx.curves) {
        if (distToCurve(q, c) > radius + 1e-9) continue
        for (const ray of rays) for (const hit of intersect(ray, c, 1e-9))
          if (dist(q, hit) <= radius) yield hit
      }
    },
  }
  const best = pointSnap(projected, constrained, o.radius, true) ?? { p: projected, kind: 'free' as const }
  const prev = o.prev
  if (prev && onLine(prev.p) && POINT_KINDS.has(prev.kind) && dist(projected, prev.p) <= o.radius * HOLD
    && (!POINT_KINDS.has(best.kind) || dist(projected, prev.p) <= dist(projected, best.p) + 1e-9)) return prev
  return best
}

function pointSnap(p: V2, idx: SnapIndex, radius: number, compareIntersections = false): Snap | undefined {
  let best: Snap | undefined
  let bestD = Infinity
  const consider = (q: V2, kind: SnapKind) => {
    const dx = p.x - q.x, dy = p.y - q.y
    if (Math.abs(dx) > radius || Math.abs(dy) > radius) return
    const d = Math.hypot(dx, dy)
    if (d > radius) return
    // Discrete points compete by distance; type only breaks coincident ties.
    // Otherwise a nearby center can make an edge midpoint impossible to acquire.
    if (!best || d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && PRIORITY[kind] < PRIORITY[best.kind])) {
      best = { p: q, kind }
      bestD = d
    }
  }
  for (const q of idx.centers) consider(q, 'center')
  for (const q of idx.vertices) consider(q, 'vertex')
  for (const q of idx.midpoints) consider(q, 'mid')
  if (!best || compareIntersections) for (const q of idx.intersections?.(p, radius) ?? idx.points) consider(q, 'intersection')
  return best
}

/** Tangent / equal-radius candidates for a size gesture about `c`. */
function radialSnap(p: V2, idx: SnapIndex, radius: number, c: V2, tangent: boolean, angles: number[]): Snap | undefined {
  const r = dist(p, c)
  if (r < radius * 1.5) return undefined
  const dir = scale(sub(p, c), 1 / r)
  let best: Snap | undefined
  let bd = radius
  if (tangent) {
    for (const cv of idx.curves) {
      if (cv.t === 'circle') {
        const d = dist(c, cv.c)
        if (d < 1e-6) continue // concentric: covered by equal radius
        const u = scale(sub(c, cv.c), 1 / d)
        const cands: [number, V2][] = [[Math.abs(d - cv.r), add(cv.c, scale(u, cv.r))], [d + cv.r, sub(cv.c, scale(u, cv.r))]]
        for (const [rt, q] of cands) {
          if (rt < 1e-3) continue
          const e = Math.abs(r - rt)
          if (e < bd) { bd = e; best = { p: q, kind: 'tangent', r: rt } }
        }
      } else {
        const o = cv.t === 'seg' ? cv.a : cv.o
        const v = cv.t === 'seg' ? sub(cv.b, cv.a) : cv.d
        const vv = dot(v, v)
        if (vv < 1e-12) continue
        const tt = dot(sub(c, o), v) / vv
        if (tt < 0 || (cv.t === 'seg' && tt > 1)) continue
        const f = add(o, scale(v, tt))
        const rt = dist(c, f)
        if (rt < 1e-3) continue
        const e = Math.abs(r - rt)
        if (e < bd) { bd = e; best = { p: f, kind: 'tangent', r: rt } }
      }
    }
  }
  if (best) return best
  for (const rr of idx.radii) {
    const e = Math.abs(r - rr)
    if (e < bd) {
      bd = e
      // Keep the cursor's direction, snapped to a polar angle when close.
      let a = angleOf(dir)
      const sa = nearestAngle(a, angles)
      if (sa !== undefined && Math.abs(Math.sin(a - sa)) * rr <= radius) a = sa
      best = { p: add(c, polar(rr, a)), kind: 'equal', r: rr, deg: sa === a ? degOf(a) : undefined, ref: sa === a ? c : undefined }
    }
  }
  return best
}

function curveSnap(p: V2, idx: SnapIndex, radius: number): V2 | undefined {
  let cq: V2 | undefined
  let cd = radius
  for (const c of idx.curves) {
    const q = closestOnCurve(p, c)
    const d = dist(p, q)
    if (d <= cd) { cd = d; cq = q }
  }
  return cq
}

/** Polar tracking about `origin`, combined with curves when both apply. */
function polarSnap(p: V2, idx: SnapIndex, radius: number, origin: V2, angles: number[], onCurve?: V2): Snap | undefined {
  const r = dist(origin, p)
  if (r < radius * 1.5 || !angles.length) return undefined
  const sa = nearestAngle(angleOf(sub(p, origin)), angles)
  if (sa === undefined) return undefined
  const q = add(origin, polar(r, sa))
  if (dist(q, p) > radius * 1.15) return undefined
  const deg = degOf(sa)
  if (onCurve) {
    const ray: Curve = { t: 'ray', o: origin, d: polar(1, sa) }
    let hit: V2 | undefined
    let hd = radius * 1.4
    for (const c of idx.curves) for (const x of intersect(ray, c, 1e-6)) {
      const d = dist(x, p)
      if (d < hd) { hd = d; hit = x }
    }
    if (hit) return { p: hit, kind: 'curve', deg, ref: origin }
  }
  return { p: q, kind: 'polar', deg, ref: origin }
}

/** Snap a world point. */
export function snapPoint(p: V2, idx: SnapIndex, o: SnapOpts): Snap {
  const { radius, angles } = o
  const fresh = (): Snap => {
    const pt = pointSnap(p, idx, radius)
    if (pt) return pt
    if (o.radial) {
      const rs = radialSnap(p, idx, radius, o.radial.center, o.radial.tangent, angles)
      if (rs) return rs
    }
    const cq = curveSnap(p, idx, radius)
    const ps = o.origin ? polarSnap(p, idx, radius, o.origin, angles, cq) : undefined
    if (ps) return ps
    if (cq) return { p: cq, kind: 'curve' }
    // Polar tracking about the ward center for free points.
    if (!o.origin || dist(o.origin, O) > 1e-6) {
      const cs = polarSnap(p, idx, radius, O, angles)
      if (cs && len(p) > radius * 3) return cs
    }
    return { p, kind: 'free' }
  }
  const best = fresh()
  const prev = o.prev
  if (prev && POINT_KINDS.has(prev.kind) && dist(p, prev.p) <= radius * HOLD) {
    // Retain a point over continuous tracking, but let a closer discrete point
    // take over regardless of its type (drawing and control-point editing).
    if (!POINT_KINDS.has(best.kind) || dist(p, prev.p) <= dist(p, best.p) + 1e-9) return prev
    return best
  }
  if (!prev || prev.kind === 'free' || PRIORITY[best.kind] <= PRIORITY[prev.kind]) return best
  // Hysteresis: hold a stronger snap a little longer than it takes to acquire.
  if (o.radial && (prev.kind === 'tangent' || prev.kind === 'equal') && prev.r !== undefined) {
    const c = o.radial.center
    if (Math.abs(dist(p, c) - prev.r) <= radius * HOLD) {
      if (prev.kind === 'tangent') return prev
      const a = prev.ref ? angleOf(sub(prev.p, c)) : angleOf(sub(p, c))
      return { ...prev, p: add(c, polar(prev.r, a)) }
    }
  }
  return best
}

/**
 * Snap a moving selection: tries each key point (centers, vertices, midpoints) of the moving shapes
 * against point and curve targets; returns the adjusted offset and the snap used.
 */
export function snapMove(keys: V2[], d: V2, idx: SnapIndex, radius: number, prev?: { key: number; snap: Snap }): { d: V2; hit?: { key: number; snap: Snap } } {
  let best: { key: number; snap: Snap; e: number } | undefined
  keys.forEach((k, i) => {
    const q = add(k, d)
    const pt = pointSnap(q, idx, radius)
    if (!pt) return
    const e = dist(q, pt.p)
    if (!best || e < best.e - 1e-9 || (Math.abs(e - best.e) <= 1e-9 && PRIORITY[pt.kind] < PRIORITY[best.snap.kind])) best = { key: i, snap: pt, e }
  })
  if (prev && keys[prev.key]) {
    const e = dist(add(keys[prev.key], d), prev.snap.p)
    if (e <= radius * HOLD && (!best || (POINT_KINDS.has(prev.snap.kind) && e <= best.e + 1e-9))) return { d: sub(prev.snap.p, keys[prev.key]), hit: prev }
  }
  // Continuous curves cannot steal an acquired discrete point. Only query
  // them when no point target or held target was found.
  if (!best) keys.forEach((k, i) => {
    const q = add(k, d), c = curveSnap(q, idx, radius * 0.8)
    if (!c) return
    const e = dist(q, c)
    if (!best || e < best.e) best = { key: i, snap: { p: c, kind: 'curve' }, e }
  })
  if (!best) return { d }
  const b = best as { key: number; snap: Snap; e: number }
  return { d: sub(b.snap.p, keys[b.key]), hit: { key: b.key, snap: b.snap } }
}
