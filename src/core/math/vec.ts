/** 2D vector math in ward units (ward radius = 1, origin = ward center, y up). */
export interface V2 {
  x: number
  y: number
}

export const EPS = 1e-3
export const TAU = Math.PI * 2

export const v = (x: number, y: number): V2 => ({ x, y })
export const add = (a: V2, b: V2): V2 => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: V2, b: V2): V2 => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: V2, s: number): V2 => ({ x: a.x * s, y: a.y * s })
export const dot = (a: V2, b: V2): number => a.x * b.x + a.y * b.y
export const cross = (a: V2, b: V2): number => a.x * b.y - a.y * b.x
export const len = (a: V2): number => Math.hypot(a.x, a.y)
export const dist = (a: V2, b: V2): number => Math.hypot(a.x - b.x, a.y - b.y)
export const lerp = (a: V2, b: V2, t: number): V2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
export const polar = (r: number, a: number): V2 => ({ x: r * Math.cos(a), y: r * Math.sin(a) })
export const angleOf = (a: V2): number => Math.atan2(a.y, a.x)
export const norm = (a: V2): V2 => {
  const l = len(a)
  return l < 1e-12 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }
}
export const rotate = (p: V2, a: number, about: V2 = { x: 0, y: 0 }): V2 => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const dx = p.x - about.x
  const dy = p.y - about.y
  return { x: about.x + dx * c - dy * s, y: about.y + dx * s + dy * c }
}
/** Reflect point across a line through the origin at angle `axis`. */
export const reflect = (p: V2, axis: number): V2 => {
  const c = Math.cos(2 * axis)
  const s = Math.sin(2 * axis)
  return { x: p.x * c + p.y * s, y: p.x * s - p.y * c }
}
export const near = (a: number, b: number, tol = EPS): boolean => Math.abs(a - b) <= tol
export const nearV = (a: V2, b: V2, tol = EPS): boolean => dist(a, b) <= tol

/** Normalize an angle into [0, period). */
export const modAngle = (a: number, period = TAU): number => {
  const m = a % period
  return m < 0 ? m + period : m
}
/** True when two angles are equal modulo `period`, within tolerance (radians). */
export const angleNear = (a: number, b: number, period = TAU, tol = EPS): boolean => {
  const d = modAngle(a - b, period)
  return d <= tol || period - d <= tol
}

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
export const round = (x: number, digits = 6): number => {
  const f = 10 ** digits
  return Math.round(x * f) / f
}
export const deg = (rad: number): number => (rad * 180) / Math.PI
export const rad = (d: number): number => (d * Math.PI) / 180

/** Closest point on segment ab to p, with parameter t in [0,1]. */
export const closestOnSegment = (p: V2, a: V2, b: V2): { point: V2; t: number } => {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  if (l2 < 1e-14) return { point: a, t: 0 }
  const t = clamp(dot(sub(p, a), ab) / l2, 0, 1)
  return { point: add(a, scale(ab, t)), t }
}
/** Closest point on the ray from o in unit direction d. */
export const closestOnRay = (p: V2, o: V2, d: V2): { point: V2; t: number } => {
  const t = Math.max(0, dot(sub(p, o), d))
  return { point: add(o, scale(d, t)), t }
}
export const closestOnCircle = (p: V2, c: V2, r: number): V2 => {
  const d = sub(p, c)
  const l = len(d)
  if (l < 1e-12) return { x: c.x + r, y: c.y }
  return add(c, scale(d, r / l))
}

/** Point in convex polygon (vertices in either winding), inclusive with tolerance. */
export const inConvexPolygon = (p: V2, verts: V2[], tol = EPS): boolean => {
  let sign = 0
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i]
    const b = verts[(i + 1) % verts.length]
    const e = sub(b, a)
    const l = len(e)
    if (l < 1e-12) continue
    const c = cross(e, sub(p, a)) / l
    if (Math.abs(c) <= tol) continue
    const s = c > 0 ? 1 : -1
    if (sign === 0) sign = s
    else if (s !== sign) return false
  }
  return true
}
