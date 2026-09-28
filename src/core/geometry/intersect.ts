import type { Curve } from '../sigil/types'
import { add, closestOnCircle, closestOnRay, closestOnSegment, cross, dist, dot, len, scale, sub, type V2 } from '../math/vec'

const T_EPS = 1e-9

/** Whether a point parameter lies on the bounded part of a line curve. */
function onPiece(c: Curve, t: number, tol: number): boolean {
  if (c.t === 'seg') {
    const L = dist(c.a, c.b)
    const tt = tol / Math.max(L, 1e-9)
    return t >= -tt && t <= 1 + tt
  }
  if (c.t === 'ray') return t >= -tol
  return true
}

function lineOf(c: Curve): { p: V2; d: V2 } {
  if (c.t === 'seg') return { p: c.a, d: sub(c.b, c.a) }
  if (c.t === 'ray') return { p: c.o, d: c.d }
  throw new Error('not a line')
}

function lineLine(a: Curve, b: Curve, tol: number): V2[] {
  const A = lineOf(a)
  const B = lineOf(b)
  const den = cross(A.d, B.d)
  if (Math.abs(den) < T_EPS) {
    // Parallel: collinear overlaps contribute their shared endpoints.
    const off = Math.abs(cross(sub(B.p, A.p), A.d)) / Math.max(len(A.d), 1e-12)
    if (off > tol) return []
    const pts: V2[] = []
    const ends = (c: Curve): V2[] => (c.t === 'seg' ? [c.a, c.b] : c.t === 'ray' ? [c.o] : [])
    for (const p of ends(a)) if (distToCurve(p, b) <= tol) pts.push(p)
    for (const p of ends(b)) if (distToCurve(p, a) <= tol) pts.push(p)
    return pts
  }
  const w = sub(B.p, A.p)
  const t = cross(w, B.d) / den
  const u = cross(w, A.d) / den
  const tolA = a.t === 'seg' ? tol : tol
  if (!onPiece(a, t, tolA) || !onPiece(b, u, tol)) return []
  return [add(A.p, scale(A.d, t))]
}

function lineCircle(l: Curve, c: { c: V2; r: number }, tol: number): V2[] {
  const L = lineOf(l)
  const dl = len(L.d)
  const u = scale(L.d, 1 / dl)
  const f = sub(L.p, c.c)
  const b = dot(f, u)
  const cc = dot(f, f) - c.r * c.r
  const disc = b * b - cc
  // Perpendicular distance from center to the line.
  const perp = Math.abs(cross(f, u))
  const out: V2[] = []
  const push = (s: number) => {
    const t = l.t === 'seg' ? s / dl : s
    if (onPiece(l, t, tol)) out.push(add(L.p, scale(u, s)))
  }
  if (Math.abs(perp - c.r) <= tol) {
    push(-b) // tangent
  } else if (disc > 0) {
    const sq = Math.sqrt(disc)
    push(-b - sq)
    push(-b + sq)
  }
  return out
}

function circleCircle(a: { c: V2; r: number }, b: { c: V2; r: number }, tol: number): V2[] {
  const d = dist(a.c, b.c)
  if (d < tol) return [] // concentric (or coincident)
  if (d > a.r + b.r + tol) return []
  if (d < Math.abs(a.r - b.r) - tol) return []
  const ex = scale(sub(b.c, a.c), 1 / d)
  if (Math.abs(d - (a.r + b.r)) <= tol || Math.abs(d - Math.abs(a.r - b.r)) <= tol) {
    // Tangent
    const s = Math.abs(d - (a.r + b.r)) <= tol ? a.r : a.r > b.r ? a.r : -a.r
    return [add(a.c, scale(ex, s))]
  }
  const x = (d * d + a.r * a.r - b.r * b.r) / (2 * d)
  const h2 = a.r * a.r - x * x
  if (h2 < 0) return []
  const h = Math.sqrt(h2)
  const ey = { x: -ex.y, y: ex.x }
  const base = add(a.c, scale(ex, x))
  return [add(base, scale(ey, h)), add(base, scale(ey, -h))]
}

export function intersect(a: Curve, b: Curve, tol: number): V2[] {
  if (a.t === 'circle' && b.t === 'circle') return circleCircle(a, b, tol)
  if (a.t === 'circle') return lineCircle(b, a, tol)
  if (b.t === 'circle') return lineCircle(a, b, tol)
  return lineLine(a, b, tol)
}

export function closestOnCurve(p: V2, c: Curve): V2 {
  if (c.t === 'circle') return closestOnCircle(p, c.c, c.r)
  if (c.t === 'seg') return closestOnSegment(p, c.a, c.b).point
  return closestOnRay(p, c.o, c.d).point
}

export function distToCurve(p: V2, c: Curve): number {
  return dist(p, closestOnCurve(p, c))
}

/** Cluster points closer than tol; returns cluster centers with member indices. */
export function clusterPoints<T>(items: { p: V2; tag: T }[], tol: number): { p: V2; tags: T[] }[] {
  const out: { p: V2; tags: T[]; n: number }[] = []
  for (const it of items) {
    let hit = out.find(c => dist(c.p, it.p) <= tol)
    if (!hit) {
      hit = { p: { ...it.p }, tags: [], n: 0 }
      out.push(hit)
    } else {
      hit.p = { x: (hit.p.x * hit.n + it.p.x) / (hit.n + 1), y: (hit.p.y * hit.n + it.p.y) / (hit.n + 1) }
    }
    hit.n++
    hit.tags.push(it.tag)
  }
  return out.map(({ p, tags }) => ({ p, tags }))
}
