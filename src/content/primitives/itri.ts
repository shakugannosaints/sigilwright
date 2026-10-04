import { definePrimitive } from '../../core/registry'
import { TAU, add, angleNear, dist, len, near, nearV, polar, sub, type V2 } from '../../core/math/vec'
import type { Params, ShapeGeom } from '../../core/sigil/types'

// Chapter VI — the free isosceles triangle. Apex (ax, ay), axis direction rot (apex → base),
// height h along the axis and half-base w. Drawn by dragging from the apex to a base corner;
// the axis snaps to the nearest quarter turn, so a stack of triangles shares one axis easily.

const apex = (p: Params): V2 => ({ x: p.ax, y: p.ay })
export function itriVertices(p: Params): [V2, V2, V2] {
  const A = apex(p)
  const d = polar(1, p.rot)
  const n = { x: -d.y, y: d.x }
  const M = add(A, { x: d.x * p.h, y: d.y * p.h })
  return [A, add(M, { x: n.x * p.w, y: n.y * p.w }), add(M, { x: -n.x * p.w, y: -n.y * p.w })]
}
/** Params from an apex, a base corner and an axis angle. */
function fromCorner(a: V2, b: V2, rot: number): Params {
  const d = polar(1, rot)
  const v = sub(b, a)
  const h = Math.max(0.01, v.x * d.x + v.y * d.y)
  const w = Math.max(0.01, Math.abs(-v.x * d.y + v.y * d.x))
  return { ax: a.x, ay: a.y, rot, h, w }
}
const quarter = (v: V2) => Math.round(Math.atan2(v.y, v.x) / (Math.PI / 2)) * (Math.PI / 2)

function circum(vs: V2[]): { c: V2; r: number } {
  const [a, b, c] = vs
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
  if (Math.abs(d) < 1e-12) return { c: a, r: 0 }
  const s = (p: V2) => p.x * p.x + p.y * p.y
  const ux = (s(a) * (b.y - c.y) + s(b) * (c.y - a.y) + s(c) * (a.y - b.y)) / d
  const uy = (s(a) * (c.x - b.x) + s(b) * (a.x - c.x) + s(c) * (b.x - a.x)) / d
  const o = { x: ux, y: uy }
  return { c: o, r: dist(o, a) }
}

export const itri = definePrimitive({
  id: 'itri',
  family: 'polygon',
  nameKey: 'prim.itri',
  icon: 'itri',
  hotkey: 'I',
  gesture: 'center',
  unlock: 'r.itri',
  verb: 'itri',
  params: [
    { key: 'ax', kind: 'x' }, { key: 'ay', kind: 'y' }, { key: 'rot', kind: 'angle' },
    { key: 'h', kind: 'len', min: 0.01, max: 2 }, { key: 'w', kind: 'len', min: 0.01, max: 2 },
  ],
  create: (a, b, o) => b && dist(a, b) > 0.005
    ? fromCorner(a, b, quarter(sub(b, a)) + (Math.abs(sub(b, a).x) > Math.abs(sub(b, a).y) ? 0 : 0))
    : { ax: a.x, ay: a.y, rot: -Math.PI / 2, h: o.defaultSize * 1.5, w: o.defaultSize },
  normalize: p => ({ ...p, h: Math.max(0.01, p.h), w: Math.max(0.01, p.w) }),
  geom(p): ShapeGeom {
    const vs = itriVertices(p)
    const curves = vs.map((a, i) => ({ t: 'seg' as const, a, b: vs[(i + 1) % 3] }))
    const cc = circum(vs)
    const centroid = { x: (vs[0].x + vs[1].x + vs[2].x) / 3, y: (vs[0].y + vs[1].y + vs[2].y) / 3 }
    const mids = vs.map((a, i) => ({ p: { x: (a.x + vs[(i + 1) % 3].x) / 2, y: (a.y + vs[(i + 1) % 3].y) / 2 }, kind: 'mid' as const }))
    return {
      family: 'polygon', curves, vertices: vs, anchorPoints: vs, center: centroid, radius: cc.r, sides: 3, size: Math.max(p.h, p.w),
      extent: Math.max(...vs.map(len)),
      snaps: [{ p: centroid, kind: 'center' }, ...vs.map(q => ({ p: q, kind: 'vertex' as const })), ...mids],
    }
  },
  load: () => 1.1,
  weight: () => 0.3,
  transform: (p, xf) => {
    const A = xf.point(apex(p))
    const vs = itriVertices(p)
    const M = xf.point({ x: (vs[1].x + vs[2].x) / 2, y: (vs[1].y + vs[2].y) / 2 })
    return { ...p, ax: A.x, ay: A.y, rot: Math.atan2(M.y - A.y, M.x - A.x), h: p.h * xf.scale, w: p.w * xf.scale }
  },
  same: (a, b, tol) => nearV(apex(a), apex(b), tol) && near(a.h, b.h, tol) && near(a.w, b.w, tol) && angleNear(a.rot, b.rot, TAU, tol * 2),
  handles: p => {
    const vs = itriVertices(p)
    return [{ id: 'apex', p: vs[0], kind: 'move' }, { id: 'corner', p: vs[2], kind: 'point' }]
  },
  drag: (p, h, to, from) => {
    if (h === 'apex') {
      const d = sub(to, from.at)
      return { ...p, ax: from.p.ax + d.x, ay: from.p.ay + d.y }
    }
    const q = fromCorner(apex(p), to, p.rot)
    return { ...p, h: q.h, w: q.w }
  },
  tone: 7,
})
