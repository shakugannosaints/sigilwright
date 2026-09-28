import { defineRule } from '../../core/registry'
import { len } from '../../core/math/vec'
import { onAnyCurve } from '../../core/sigil/features'
import { mirrorAxis, rotationalOrder } from '../../core/sigil/symmetry'
import type { Features } from '../../core/sigil/types'

const activeDefs = (f: Features) => f.active.map(s => f.src.get(s.id)!).filter(Boolean)

defineRule({
  id: 'gl.rotation', phase: 'global', order: 1, nameKey: 'rule.gl.rotation', descKey: 'rule.gl.rotation.desc', flavorKey: 'flavor.rule.gl.rotation',
  icon: 'rotate', discovery: 'start',
  evaluate(f, ctx) {
    const n = rotationalOrder(activeDefs(f), ctx.symCap)
    if (n < 2) return []
    const k = 0.2 * ctx.tune('gl.rotation.k', 1)
    return [{ mul: 1 + k * (n - 1), value: n, highlight: f.active.map(s => s.id) }]
  },
})

defineRule({
  id: 'gl.mirror', phase: 'global', order: 2, nameKey: 'rule.gl.mirror', descKey: 'rule.gl.mirror.desc', flavorKey: 'flavor.rule.gl.mirror',
  icon: 'mirror', discovery: 'start',
  evaluate(f, ctx) {
    const axis = mirrorAxis(activeDefs(f))
    if (axis === undefined) return []
    return [{ mul: 1.2 * ctx.tune('gl.mirror.mul', 1), value: axis, highlight: f.active.map(s => s.id) }]
  },
})

defineRule({
  id: 'gl.junction', phase: 'global', order: 3, nameKey: 'rule.gl.junction', descKey: 'rule.gl.junction.desc', flavorKey: 'flavor.rule.gl.junction',
  icon: 'junction', discovery: 'hidden', research: 'r.junction',
  evaluate(f, ctx) {
    const pts = f.points.filter(p => p.ids.length >= 3)
    if (pts.length === 0) return []
    const count = Math.min(pts.length, ctx.junctionCap)
    const per = 0.03 * ctx.tune('gl.junction.per', 1)
    return [{ mul: 1 + per * count, count, value: pts.length, highlight: [...new Set(pts.flatMap(p => p.ids))].filter(id => id !== 'ward'), points: pts.map(p => p.p) }]
  },
})

defineRule({
  id: 'gl.lead', phase: 'global', order: 4, nameKey: 'rule.gl.lead', descKey: 'rule.gl.lead.desc', flavorKey: 'flavor.rule.gl.lead',
  icon: 'ray', discovery: 'research', research: 'r.ray',
  evaluate(f, ctx) {
    const rays = f.active.filter(s => s.family === 'ray' && len(s.geom.vertices[0]) <= 1)
    if (rays.length === 0) return []
    const c = rays.length
    return [{ mul: 1 + 0.08 * ctx.tune('gl.lead.gen', 1) * c, ampMul: 1, tMul: 1 + 0.5 * ctx.tune('gl.lead.amp', 1) * c, count: c, highlight: rays.map(r => r.id) }]
  },
})

defineRule({
  id: 'ld.anchor', phase: 'load', order: 1, nameKey: 'rule.ld.anchor', descKey: 'rule.ld.anchor.desc', flavorKey: 'flavor.rule.ld.anchor',
  icon: 'anchor', discovery: 'hidden', research: 'r.anchor',
  evaluate(f, ctx) {
    const mul = ctx.tune('ld.anchor.mul', 0.8)
    return f.active
      .filter(s => s.geom.anchorPoints.length > 0 && s.geom.anchorPoints.every(p => onAnyCurve(p, f, s.id)))
      .map(s => ({ loadMul: { shape: s.id, mul }, highlight: [s.id], points: s.geom.anchorPoints }))
  },
})

defineRule({
  id: 'ld.settle', phase: 'load', order: 9, nameKey: 'rule.ld.settle', descKey: 'rule.ld.settle.desc', flavorKey: 'flavor.rule.ld.settle',
  icon: 'load', discovery: 'start',
  evaluate: () => [],
})
