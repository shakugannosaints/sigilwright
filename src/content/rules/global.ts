import { defineRule } from '../../core/registry'
import { len } from '../../core/math/vec'
import { BAL } from '../economy/balance'
import { anchoredShapes } from '../../core/sigil/features'
import { globalMirrorAxis, globalRotationOrder } from '../../core/sigil/symmetry-policy'

defineRule({
  id: 'gl.rotation', phase: 'global', order: 1, nameKey: 'rule.gl.rotation', descKey: 'rule.gl.rotation.desc', flavorKey: 'flavor.rule.gl.rotation',
  icon: 'rotate', discovery: 'start',
  params: ctx => ({ v: ctx.tune('gl.rotation.k', BAL.rules.rotation.base) * 100 }),
  evaluate(f, ctx) {
    const n = globalRotationOrder(f)
    if (n < 2) return []
    const k = ctx.tune('gl.rotation.k', BAL.rules.rotation.base)
    const rewarded = Math.max(1, Math.min(n, Math.floor(ctx.symCap)))
    return [{ mul: 1 + k * (rewarded - 1), value: n, highlight: f.active.map(s => s.id) }]
  },
})

defineRule({
  id: 'gl.mirror', phase: 'global', order: 2, nameKey: 'rule.gl.mirror', descKey: 'rule.gl.mirror.desc', flavorKey: 'flavor.rule.gl.mirror',
  icon: 'mirror', discovery: 'start',
  evaluate(f, ctx) {
    const axis = globalMirrorAxis(f)
    if (axis === undefined) return []
    return [{ mul: 1.2 * ctx.tune('gl.mirror.mul', 1), value: axis, highlight: f.active.map(s => s.id) }]
  },
})

defineRule({
  id: 'gl.junction', phase: 'global', order: 3, nameKey: 'rule.gl.junction', descKey: 'rule.gl.junction.desc', flavorKey: 'flavor.rule.gl.junction',
  icon: 'junction', discovery: 'explore', hintKey: 'hint.rule.gl.junction',
  params: ctx => ({ v: ctx.tune('gl.junction.per', BAL.rules.junction.base) * 100, cap: ctx.junctionCap }),
  evaluate(f, ctx) {
    const pts = f.points.filter(p => (p.geometryIds ?? p.ids).length >= 3)
    if (pts.length === 0) return []
    const count = Math.min(pts.length, ctx.junctionCap)
    const per = ctx.tune('gl.junction.per', BAL.rules.junction.base)
    return [{ mul: 1 + per * count, count, value: pts.length, highlight: [...new Set(pts.flatMap(p => p.ids))].filter(id => id !== 'ward'), points: pts.map(p => p.p) }]
  },
})

defineRule({
  id: 'gl.lead', phase: 'global', order: 4, nameKey: 'rule.gl.lead', descKey: 'rule.gl.lead.desc', flavorKey: 'flavor.rule.gl.lead',
  icon: 'ray', discovery: 'explore', hintKey: 'hint.rule.gl.lead',
  params: ctx => ({ v: ctx.tune('gl.lead.gen', BAL.rules.lead.base) * 100, throughput: ctx.tune('gl.lead.amp', 0.5) * 100 }),
  evaluate(f, ctx) {
    // Boundary origins remain on the ward after rotation/reflection, apart from
    // floating-point roundoff. Do not use the much wider drawing tolerance here.
    const rays = f.active.filter(s => s.family === 'ray' && len(s.geom.vertices[0]) <= 1 + 1e-9)
    if (rays.length === 0) return []
    const c = rays.length
    return [{ mul: 1 + ctx.tune('gl.lead.gen', BAL.rules.lead.base) * c, ampMul: 1, tMul: 1 + ctx.tune('gl.lead.amp', 0.5) * c, count: c, highlight: rays.map(r => r.id) }]
  },
})

defineRule({
  id: 'ld.anchor', phase: 'load', order: 1, nameKey: 'rule.ld.anchor', descKey: 'rule.ld.anchor.desc', flavorKey: 'flavor.rule.ld.anchor',
  icon: 'anchor', discovery: 'explore', hintKey: 'hint.rule.ld.anchor',
  params: ctx => ({ v: ctx.tune('ld.anchor.mul', BAL.rules.anchor.base) }),
  evaluate(f, ctx) {
    const mul = ctx.tune('ld.anchor.mul', BAL.rules.anchor.base)
    return anchoredShapes(f)
      .map(s => ({ loadMul: { shape: s.id, mul }, highlight: [s.id], points: s.geom.anchorPoints }))
  },
})

defineRule({
  id: 'ld.settle', phase: 'load', order: 9, nameKey: 'rule.ld.settle', descKey: 'rule.ld.settle.desc', flavorKey: 'flavor.rule.ld.settle',
  icon: 'load', discovery: 'start',
  evaluate: () => [],
})
