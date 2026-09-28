import { defineConstruct, R } from '../../core/registry'
import { TAU, add, len, polar, sub } from '../../core/math/vec'
import { xfReflect, xfRotate } from '../../core/sigil/xf'
import type { Params, ShapeDef } from '../../core/sigil/types'

const isCentered = (s: ShapeDef) => 'cx' in s.p
const radiusOf = (s: ShapeDef) => (s.prim === 'circle' ? s.p.r : s.p.R)
const apothemFactor = (s: ShapeDef) => {
  if (s.prim === 'star') return Math.cos((Math.PI * s.p.k) / s.p.n)
  const n = s.prim === 'tri' ? 3 : s.prim === 'square' ? 4 : 6
  return Math.cos(Math.PI / n)
}
const withCenter = (p: Params, c: { x: number; y: number }): Params => ({ ...p, cx: c.x, cy: c.y })

defineConstruct({
  id: 'circumcircle',
  nameKey: 'construct.circumcircle',
  icon: 'circumcircle',
  unlock: null,
  group: false,
  accepts: (_s, fam) => fam === 'polygon' || fam === 'star',
  spawn: () => [{ prim: 'circle', args: {} }],
  derive: src => ({ prim: 'circle', p: { cx: src.p.cx, cy: src.p.cy, r: src.p.R } }),
  inverse: (src, _a, _prim, next) => ({ source: { ...src.p, cx: next.cx, cy: next.cy, R: next.r } }),
})

defineConstruct({
  id: 'incircle',
  nameKey: 'construct.incircle',
  icon: 'incircle',
  unlock: null,
  group: false,
  accepts: (_s, fam) => fam === 'polygon' || fam === 'star',
  spawn: () => [{ prim: 'circle', args: {} }],
  derive: src => ({ prim: 'circle', p: { cx: src.p.cx, cy: src.p.cy, r: src.p.R * apothemFactor(src) } }),
  inverse: (src, _a, _prim, next) => ({ source: { ...src.p, cx: next.cx, cy: next.cy, R: next.r / apothemFactor(src) } }),
})

defineConstruct({
  id: 'ring',
  nameKey: 'construct.ring',
  icon: 'ring',
  unlock: 'r.concentric',
  group: false,
  accepts: s => isCentered(s),
  spawn: (src, o) => {
    const base = radiusOf(src)
    const reach = len({ x: src.p.cx, y: src.p.cy })
    let f = o.f ?? 1.2
    if (reach + base * f > 0.995) f = Math.max(1.02, (base + (1 - reach - base) / 2) / base)
    return [{ prim: 'circle', args: { f } }]
  },
  derive: (src, a) => ({ prim: 'circle', p: { cx: src.p.cx, cy: src.p.cy, r: radiusOf(src) * a.f } }),
  inverse: (src, _a, _prim, next) => ({ source: withCenter(src.p, { x: next.cx, y: next.cy }), args: { f: next.r / radiusOf(src) } }),
})

const SIDES_PRIM: Record<number, string> = { 3: 'tri', 4: 'square', 6: 'hex' }

defineConstruct({
  id: 'inscribe',
  nameKey: 'construct.inscribe',
  icon: 'inscribe',
  unlock: null,
  group: false,
  accepts: (_s, fam) => fam === 'circle',
  spawn: (_src, o) => {
    const sides = o.sides ?? 3
    return [{ prim: SIDES_PRIM[sides] ?? 'tri', args: { rot: o.rot ?? Math.PI / 2 } }]
  },
  derive: (src, a, prim) => ({ prim, p: { cx: src.p.cx, cy: src.p.cy, R: src.p.r, rot: a.rot } }),
  inverse: (src, _a, _prim, next) => ({ source: { ...src.p, cx: next.cx, cy: next.cy, r: next.R }, args: { rot: next.rot } }),
})

defineConstruct({
  id: 'rotate',
  nameKey: 'construct.rotate',
  icon: 'rotate',
  unlock: 'r.rotcopy',
  group: true,
  accepts: () => true,
  spawn: (src, o) => {
    const n = Math.max(2, Math.round(o.n ?? 3))
    return Array.from({ length: n - 1 }, (_, i) => ({ prim: src.prim, args: { angle: (TAU * (i + 1)) / n, px: o.px ?? 0, py: o.py ?? 0 } }))
  },
  derive: (src, a) => ({ prim: src.prim, p: R.primitives.must(src.prim).transform(src.p, xfRotate(a.angle, { x: a.px ?? 0, y: a.py ?? 0 })) }),
  inverse: (src, a, _prim, next) => ({ source: R.primitives.must(src.prim).transform(next, xfRotate(-a.angle, { x: a.px ?? 0, y: a.py ?? 0 })) }),
})

defineConstruct({
  id: 'mirror',
  nameKey: 'construct.mirror',
  icon: 'mirror',
  unlock: 'r.mirrorTool',
  group: true,
  accepts: () => true,
  spawn: (_src, o) => [{ prim: _src.prim, args: { axis: o.axis ?? Math.PI / 2 } }],
  derive: (src, a) => ({ prim: src.prim, p: R.primitives.must(src.prim).transform(src.p, xfReflect(a.axis)) }),
  inverse: (src, a, _prim, next) => ({ source: R.primitives.must(src.prim).transform(next, xfReflect(a.axis)) }),
})

defineConstruct({
  id: 'orbit',
  nameKey: 'construct.orbit',
  icon: 'orbit',
  unlock: 'r.orbit',
  group: false,
  accepts: (_s, fam) => fam === 'circle',
  spawn: (_src, o) => {
    const n = Math.max(3, Math.round(o.n ?? 6))
    return Array.from({ length: n }, (_, i) => ({ prim: 'circle', args: { i, n, phase: o.phase ?? Math.PI / 2 } }))
  },
  derive: (src, a) => {
    const c = add({ x: src.p.cx, y: src.p.cy }, polar(src.p.r, a.phase + (TAU * a.i) / a.n))
    return { prim: 'circle', p: { cx: c.x, cy: c.y, r: src.p.r } }
  },
  inverse: (src, a, _prim, next) => {
    const expected = add({ x: src.p.cx, y: src.p.cy }, polar(src.p.r, a.phase + (TAU * a.i) / a.n))
    const moved = sub({ x: next.cx, y: next.cy }, expected)
    if (Math.abs(next.r - src.p.r) > 1e-9) return { source: { ...src.p, r: next.r } }
    const c = add({ x: src.p.cx, y: src.p.cy }, moved)
    return { source: { ...src.p, cx: c.x, cy: c.y } }
  },
})
