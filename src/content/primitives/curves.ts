import { definePrimitive } from '../../core/registry'
import { TAU, add, angleNear, angleOf, dist, len, lerp, modAngle, near, nearV, norm, polar, scale, sub, type V2 } from '../../core/math/vec'
import type { Curve, Params, ShapeGeom, Xf } from '../../core/sigil/types'
import { center, centeredDrag, centeredHandles, transformCentered } from './shapes'

/** The golden ratio. */
export const PHI = (1 + Math.sqrt(5)) / 2

/** Consecutive segments through the sampled points. */
export function polyline(pts: V2[], closed = false): Curve[] {
  const out: Curve[] = []
  for (let i = 0; i + 1 < pts.length; i++) out.push({ t: 'seg', a: pts[i], b: pts[i + 1] })
  if (closed && pts.length > 2) out.push({ t: 'seg', a: pts[pts.length - 1], b: pts[0] })
  return out
}

/** Even-odd point-in-polygon test for any simple polygon. */
export function inPolygon(p: V2, poly: V2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Whether a similarity transform reverses orientation (a reflection). */
const flips = (xf: Xf): boolean => modAngle(xf.angle(0.3) - xf.angle(0)) > Math.PI

// ---------------------------------------------------------------- arc

/** Minimum sagitta: flatter arcs are drawn as segments instead. */
const MIN_H = 0.004

/** Circle through the arc: chord p0 → p1 with signed sagitta h (positive bulges to the left of the chord). */
export function arcInfo(p: Params) {
  const a = { x: p.x1, y: p.y1 }
  const b = { x: p.x2, y: p.y2 }
  const L = Math.max(dist(a, b), 1e-6)
  const h = Math.abs(p.h) < MIN_H ? (p.h < 0 ? -MIN_H : MIN_H) : p.h
  const u = scale(sub(b, a), 1 / L)
  const n = { x: -u.y, y: u.x }
  const m = lerp(a, b, 0.5)
  const half = L / 2
  const r = (half * half + h * h) / (2 * Math.abs(h))
  const c = add(m, scale(n, h - Math.sign(h) * r))
  const bulge = add(m, scale(n, h))
  const a0 = angleOf(sub(a, c))
  const a1 = angleOf(sub(b, c))
  const ab = angleOf(sub(bulge, c))
  const ccwSweep = modAngle(a1 - a0)
  const ccw = modAngle(ab - a0) < ccwSweep
  const sweep = ccw ? ccwSweep : ccwSweep - TAU
  const steps = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI / 36)))
  const path: V2[] = []
  for (let i = 0; i <= steps; i++) path.push(add(c, polar(r, a0 + (sweep * i) / steps)))
  path[0] = a
  path[steps] = b
  const tan = (ang: number): V2 => (ccw ? { x: -Math.sin(ang), y: Math.cos(ang) } : { x: Math.sin(ang), y: -Math.cos(ang) })
  return { a, b, c, r, h, bulge, sweep, path, t0: tan(a0), t1: tan(a1), mid: m }
}

export const arc = definePrimitive({
  id: 'arc',
  family: 'arc',
  nameKey: 'prim.arc',
  icon: 'arc',
  hotkey: 'A',
  gesture: 'twoPoint',
  unlock: 'r.arc',
  verb: 'arc',
  params: [
    { key: 'x1', kind: 'x' }, { key: 'y1', kind: 'y' }, { key: 'x2', kind: 'x' }, { key: 'y2', kind: 'y' },
    { key: 'h', kind: 'len', min: -2, max: 2 },
  ],
  create: (a, b, o) => {
    const e = b && dist(a, b) > 0.005 ? b : add(a, polar(o.defaultSize * 2, o.rot ?? 0))
    return { x1: a.x, y1: a.y, x2: e.x, y2: e.y, h: dist(a, e) / 2 }
  },
  geom(p): ShapeGeom {
    const A = arcInfo(p)
    return {
      family: 'arc', curves: polyline(A.path), vertices: [A.a, A.b], anchorPoints: [A.a, A.b],
      size: Math.min(A.r, dist(A.a, A.b)), extent: Math.max(...A.path.map(len)),
      snaps: [{ p: A.a, kind: 'vertex' }, { p: A.b, kind: 'vertex' }, { p: A.bulge, kind: 'mid' }, { p: A.c, kind: 'center' }],
      arc: { c: A.c, r: A.r, p0: A.a, p1: A.b, t0: A.t0, t1: A.t1, path: A.path },
    }
  },
  load: p => 0.25 + 0.75 * Math.min(1, Math.abs(arcInfo(p).sweep) / TAU),
  weight: () => 0.2,
  transform: (p, xf) => {
    const a = xf.point({ x: p.x1, y: p.y1 })
    const b = xf.point({ x: p.x2, y: p.y2 })
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, h: p.h * xf.scale * (flips(xf) ? -1 : 1) }
  },
  same: (p, q, tol) => {
    const a = { x: p.x1, y: p.y1 }, b = { x: p.x2, y: p.y2 }
    const c = { x: q.x1, y: q.y1 }, d = { x: q.x2, y: q.y2 }
    // Reversing the chord flips the sign of the sagitta.
    return (nearV(a, c, tol) && nearV(b, d, tol) && near(p.h, q.h, tol)) || (nearV(a, d, tol) && nearV(b, c, tol) && near(p.h, -q.h, tol))
  },
  handles: p => {
    const A = arcInfo(p)
    return [
      { id: 'a', p: A.a, kind: 'point' },
      { id: 'b', p: A.b, kind: 'point' },
      { id: 'bulge', p: A.bulge, kind: 'point' },
    ]
  },
  drag: (p, h, to, from): Params => {
    if (h === 'a') return { ...p, x1: to.x, y1: to.y }
    if (h === 'b') return { ...p, x2: to.x, y2: to.y }
    if (h === 'bulge') {
      const A = arcInfo(from.p)
      const u = norm(sub(A.b, A.a))
      const n = { x: -u.y, y: u.x }
      const s = (to.x - A.mid.x) * n.x + (to.y - A.mid.y) * n.y
      return { ...p, h: Math.abs(s) < MIN_H ? MIN_H : s }
    }
    const d = sub(to, from.at)
    return { ...p, x1: from.p.x1 + d.x, y1: from.p.y1 + d.y, x2: from.p.x2 + d.x, y2: from.p.y2 + d.y }
  },
  tone: 9,
})

// ---------------------------------------------------------------- rose

/** Local frequency within each petal. Petals are drawn explicitly, including even counts with odd k. */
export const roseK = (n: number): number => (n % 2 === 1 ? n : n / 2)
export const ROSE_PETALS = [3, 4, 5, 6, 8, 10, 12]

function roseGeom(p: Params): ShapeGeom {
  const c = center(p)
  const n = p.n
  const k = roseK(n)
  const half = Math.PI / (2 * k)
  const steps = 2 * Math.ceil(Math.max(24, 120 / n) / 2)
  const path: V2[] = []
  // Trace each lobe from the center through its tip and back. A signed global cosine
  // folds n=6/10 onto the same 3/5 petals; these sectors also match petalOf exactly.
  for (let petal = 0; petal < n; petal++) {
    const axis = p.rot + TAU * petal / n
    for (let i = 0; i <= steps; i++) {
      if (petal > 0 && i === 0) continue
      const delta = -half + 2 * half * i / steps
      path.push(i === 0 || i === steps ? { ...c } : add(c, polar(p.R * Math.cos(k * delta), axis + delta)))
    }
  }
  const tips = Array.from({ length: n }, (_, i) => add(c, polar(p.R, p.rot + (TAU * i) / n)))
  return {
    family: 'curve', curves: polyline(path), vertices: tips, anchorPoints: tips, center: c, radius: p.R, sides: n,
    size: p.R * Math.sin(Math.PI / (2 * k)), extent: Math.max(...tips.map(len)),
    snaps: [{ p: c, kind: 'center' }, ...tips.map(q => ({ p: q, kind: 'vertex' as const }))],
    curve: { kind: 'rose', c, R: p.R, rot: p.rot, n, path, petal: { half, k } },
  }
}

/** Index of the petal containing the point, or -1. */
export function petalOf(q: V2, cur: { c: V2; R: number; rot: number; n: number; petal?: { half: number; k: number } }, margin = 0): number {
  if (!cur.petal) return -1
  const d = sub(q, cur.c)
  const rho = len(d)
  if (rho < 1e-9) return -1
  const step = TAU / cur.n
  const phi = modAngle(angleOf(d) - cur.rot)
  const i = Math.round(phi / step) % cur.n
  const delta = phi - Math.round(phi / step) * step
  if (Math.abs(delta) >= cur.petal.half) return -1
  return rho < cur.R * Math.cos(cur.petal.k * delta) - margin ? i : -1
}

export const rose = definePrimitive({
  id: 'rose',
  family: 'curve',
  nameKey: 'prim.rose',
  icon: 'rose',
  hotkey: 'O',
  gesture: 'center',
  unlock: 'r.rose',
  verb: 'rose',
  params: [
    { key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'R', kind: 'len', min: 0.01, max: 2 }, { key: 'rot', kind: 'angle' },
    { key: 'n', kind: 'int', options: ROSE_PETALS },
  ],
  create: (a, b, o) => {
    const n = o.variant?.n ?? 6
    return b && dist(a, b) > 0.005
      ? { cx: a.x, cy: a.y, R: dist(a, b), rot: angleOf(sub(b, a)), n }
      : { cx: a.x, cy: a.y, R: o.defaultSize, rot: o.rot ?? Math.PI / 2, n }
  },
  normalize: p => ({ ...p, n: ROSE_PETALS.includes(Math.round(p.n)) ? Math.round(p.n) : 6 }),
  geom: roseGeom,
  load: p => 1.0 + 0.1 * p.n,
  weight: p => 0.1 * p.n,
  transform: (p, xf) => transformCentered(p, xf, 'R', true),
  same: (a, b, tol) => a.n === b.n && nearV(center(a), center(b), tol) && near(a.R, b.R, tol) && angleNear(a.rot, b.rot, TAU / a.n, tol * 2),
  handles: p => centeredHandles(p, 'R', true),
  drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'R', true),
  tone: 3,
})

// ---------------------------------------------------------------- cycloid (hypocycloid)

export const CYCLOID_CUSPS = [3, 4, 5, 6, 8, 10, 12]

function cycloidGeom(p: Params): ShapeGeom {
  const c = center(p)
  const n = p.n
  const R = p.R
  const r = R / n
  const steps = Math.max(96, 24 * n)
  const path: V2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = (TAU * i) / steps
    const x = (R - r) * Math.cos(t) + r * Math.cos(((R - r) / r) * t)
    const y = (R - r) * Math.sin(t) - r * Math.sin(((R - r) / r) * t)
    const cs = Math.cos(p.rot), sn = Math.sin(p.rot)
    path.push({ x: c.x + x * cs - y * sn, y: c.y + x * sn + y * cs })
  }
  const cusps = Array.from({ length: n }, (_, i) => add(c, polar(R, p.rot + (TAU * i) / n)))
  return {
    family: 'curve', curves: polyline(path), vertices: cusps, anchorPoints: cusps, center: c, radius: R, sides: n,
    size: R, extent: Math.max(...cusps.map(len)),
    snaps: [{ p: c, kind: 'center' }, ...cusps.map(q => ({ p: q, kind: 'vertex' as const }))],
    curve: { kind: 'cycloid', c, R, rot: p.rot, n, path, cusps },
  }
}

export const cycloid = definePrimitive({
  id: 'cycloid',
  family: 'curve',
  nameKey: 'prim.cycloid',
  icon: 'cycloid',
  hotkey: 'Y',
  gesture: 'center',
  unlock: 'r.cycloid',
  verb: 'cycloid',
  params: [
    { key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'R', kind: 'len', min: 0.01, max: 2 }, { key: 'rot', kind: 'angle' },
    { key: 'n', kind: 'int', options: CYCLOID_CUSPS },
  ],
  create: (a, b, o) => {
    const n = o.variant?.n ?? 3
    return b && dist(a, b) > 0.005
      ? { cx: a.x, cy: a.y, R: dist(a, b), rot: angleOf(sub(b, a)), n }
      : { cx: a.x, cy: a.y, R: o.defaultSize, rot: o.rot ?? Math.PI / 2, n }
  },
  normalize: p => ({ ...p, n: CYCLOID_CUSPS.includes(Math.round(p.n)) ? Math.round(p.n) : 3 }),
  geom: cycloidGeom,
  load: p => 0.8 + 0.1 * p.n,
  weight: p => 0.1 * p.n,
  transform: (p, xf) => transformCentered(p, xf, 'R', true),
  same: (a, b, tol) => a.n === b.n && nearV(center(a), center(b), tol) && near(a.R, b.R, tol) && angleNear(a.rot, b.rot, TAU / a.n, tol * 2),
  handles: p => centeredHandles(p, 'R', true),
  drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'R', true),
  tone: 10,
})

// ---------------------------------------------------------------- golden spiral

/** Radius on the golden spiral at angle θ ∈ [0, Θ]: R at the outer end, shrinking ×1/φ per quarter turn inward. */
export const spiralRho = (R: number, q: number, th: number): number => R * Math.pow(PHI, -((q * Math.PI) / 2 - th) / (Math.PI / 2))

function spiralGeom(p: Params): ShapeGeom {
  const c = center(p)
  const q = p.q
  const Th = (q * Math.PI) / 2
  const steps = 24 * q
  const path: V2[] = []
  for (let i = 0; i <= steps; i++) {
    const th = (Th * i) / steps
    path.push(add(c, polar(spiralRho(p.R, q, th), p.rot + (p.w ?? 1) * th)))
  }
  const outer = path[path.length - 1]
  return {
    family: 'curve', curves: polyline(path), vertices: [outer, path[0]], anchorPoints: [outer], center: c, radius: p.R,
    size: p.R, extent: Math.max(...path.map(len)),
    snaps: [{ p: c, kind: 'center' }, { p: outer, kind: 'vertex' }, { p: path[0], kind: 'vertex' }],
    curve: { kind: 'spiral', c, R: p.R, rot: p.rot, n: q, path },
  }
}

export const spiral = definePrimitive({
  id: 'spiral',
  family: 'curve',
  nameKey: 'prim.spiral',
  icon: 'spiral',
  hotkey: 'Z',
  gesture: 'center',
  unlock: 'r.spiral',
  verb: 'spiral',
  params: [
    { key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'R', kind: 'len', min: 0.01, max: 2 }, { key: 'rot', kind: 'angle' },
    { key: 'q', kind: 'int', min: 2, max: 12 }, { key: 'w', kind: 'int', options: [1, -1] },
  ],
  create: (a, b, o) => {
    const q = o.variant?.q ?? 6
    const w = o.variant?.w === -1 ? -1 : 1
    // The drag sets the outer end; rot is chosen so the outer end lands under the pointer.
    return b && dist(a, b) > 0.005
      ? { cx: a.x, cy: a.y, R: dist(a, b), rot: angleOf(sub(b, a)) - (w * q * Math.PI) / 2, q, w }
      : { cx: a.x, cy: a.y, R: o.defaultSize, rot: (o.rot ?? Math.PI / 2) - (w * q * Math.PI) / 2, q, w }
  },
  normalize: p => ({ ...p, q: Math.min(12, Math.max(2, Math.round(p.q))), w: p.w === -1 ? -1 : 1 }),
  geom: spiralGeom,
  load: p => 0.8 + 0.1 * p.q,
  weight: p => 0.1 * p.q,
  transform: (p, xf) => {
    const out = transformCentered(p, xf, 'R', true)
    const w = p.w ?? 1
    const Th = (p.q * Math.PI) / 2
    // Map the outer end's direction; a reflection also reverses the winding.
    const w2 = flips(xf) ? -w : w
    out.w = w2
    out.rot = xf.angle(p.rot + w * Th) - w2 * Th
    return out
  },
  same: (a, b, tol) => a.q === b.q && (a.w ?? 1) === (b.w ?? 1) && nearV(center(a), center(b), tol) && near(a.R, b.R, tol) && angleNear(a.rot, b.rot, TAU, tol * 2),
  handles: p => {
    const c = center(p)
    return [
      { id: 'center', p: c, kind: 'move' },
      { id: 'size', p: add(c, polar(p.R, p.rot + (p.w ?? 1) * (p.q * Math.PI) / 2)), kind: 'point' },
    ]
  },
  drag: (p, h, to, from) => {
    if (h === 'center') return centeredDrag(p, h, to, from, 'R', true)
    const c = center(p)
    return { ...p, R: Math.max(0.01, dist(c, to)), rot: angleOf(sub(to, c)) - (p.w ?? 1) * (p.q * Math.PI) / 2 }
  },
  tone: 1,
})
