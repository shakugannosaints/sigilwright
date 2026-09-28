import { definePrimitive } from '../../core/registry'
import { add, angleNear, angleOf, dist, len, lerp, nearV, polar, sub, type V2 } from '../../core/math/vec'
import type { Params, ShapeGeom } from '../../core/sigil/types'

export const segment = definePrimitive({
  id: 'segment',
  family: 'segment',
  nameKey: 'prim.segment',
  icon: 'segment',
  hotkey: 'L',
  gesture: 'twoPoint',
  unlock: 'r.segment',
  verb: 'line',
  params: [{ key: 'x1', kind: 'x' }, { key: 'y1', kind: 'y' }, { key: 'x2', kind: 'x' }, { key: 'y2', kind: 'y' }],
  create: (a, b, o) => {
    const e = b && dist(a, b) > 0.005 ? b : add(a, polar(o.defaultSize, o.rot ?? 0))
    return { x1: a.x, y1: a.y, x2: e.x, y2: e.y }
  },
  geom(p): ShapeGeom {
    const a = { x: p.x1, y: p.y1 }
    const b = { x: p.x2, y: p.y2 }
    const mid = lerp(a, b, 0.5)
    return {
      family: 'segment', curves: [{ t: 'seg', a, b }], vertices: [a, b], anchorPoints: [a, b], center: mid,
      size: dist(a, b), extent: Math.max(len(a), len(b)),
      snaps: [{ p: a, kind: 'vertex' }, { p: b, kind: 'vertex' }, { p: mid, kind: 'mid' }],
    }
  },
  load: () => 0.4,
  weight: () => 0.2,
  transform: (p, xf) => {
    const a = xf.point({ x: p.x1, y: p.y1 })
    const b = xf.point({ x: p.x2, y: p.y2 })
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
  },
  same: (p, q, tol) => {
    const a = { x: p.x1, y: p.y1 }, b = { x: p.x2, y: p.y2 }
    const c = { x: q.x1, y: q.y1 }, d = { x: q.x2, y: q.y2 }
    return (nearV(a, c, tol) && nearV(b, d, tol)) || (nearV(a, d, tol) && nearV(b, c, tol))
  },
  handles: p => [
    { id: 'a', p: { x: p.x1, y: p.y1 }, kind: 'point' },
    { id: 'b', p: { x: p.x2, y: p.y2 }, kind: 'point' },
    { id: 'center', p: { x: (p.x1 + p.x2) / 2, y: (p.y1 + p.y2) / 2 }, kind: 'move' },
  ],
  drag: (p, h, to, from): Params => {
    if (h === 'a') return { ...p, x1: to.x, y1: to.y }
    if (h === 'b') return { ...p, x2: to.x, y2: to.y }
    const d = sub(to, from.at)
    return { x1: from.p.x1 + d.x, y1: from.p.y1 + d.y, x2: from.p.x2 + d.x, y2: from.p.y2 + d.y }
  },
  tone: 2,
})

export const RAY_DRAW_LENGTH = 3

export const ray = definePrimitive({
  id: 'ray',
  family: 'ray',
  nameKey: 'prim.ray',
  icon: 'ray',
  hotkey: 'R',
  gesture: 'twoPoint',
  unlock: 'r.ray',
  verb: 'ray',
  params: [{ key: 'x', kind: 'x' }, { key: 'y', kind: 'y' }, { key: 'a', kind: 'angle' }],
  create: (a, b, o) => ({ x: a.x, y: a.y, a: b && dist(a, b) > 0.005 ? angleOf(sub(b, a)) : (o.rot ?? angleOf(a)) }),
  geom(p): ShapeGeom {
    const o: V2 = { x: p.x, y: p.y }
    const d = polar(1, p.a)
    return {
      family: 'ray', curves: [{ t: 'ray', o, d }], vertices: [o], anchorPoints: [o], center: o,
      size: 1, extent: len(o), snaps: [{ p: o, kind: 'vertex' }],
    }
  },
  load: () => 0.5,
  weight: () => 0,
  transform: (p, xf) => {
    const o = xf.point({ x: p.x, y: p.y })
    return { x: o.x, y: o.y, a: xf.angle(p.a) }
  },
  same: (p, q, tol) => nearV({ x: p.x, y: p.y }, { x: q.x, y: q.y }, tol) && angleNear(p.a, q.a, Math.PI * 2, tol * 2),
  handles: p => [
    { id: 'center', p: { x: p.x, y: p.y }, kind: 'move' },
    { id: 'dir', p: add({ x: p.x, y: p.y }, polar(0.35, p.a)), kind: 'rotate' },
  ],
  drag: (p, h, to, from) => {
    if (h === 'dir') return { ...p, a: angleOf(sub(to, { x: p.x, y: p.y })) }
    const d = sub(to, from.at)
    return { ...p, x: from.p.x + d.x, y: from.p.y + d.y }
  },
  tone: 9,
})
