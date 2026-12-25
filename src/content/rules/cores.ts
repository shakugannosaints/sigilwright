import { polygonFacts } from '../../core/geometry/facts'
import { boundaryIndex, directPolygons } from '../../core/geometry/entities'
import { findSpokes } from '../../core/geometry/straight'
import { defineRule } from '../../core/registry'
import { dist, type V2 } from '../../core/math/vec'
import type { Core, ElementId, FeatureShape, RuleHit } from '../../core/sigil/types'

export function polygonCore(s: Pick<FeatureShape, 'id' | 'geom'>, rule: string, element: ElementId, base: number): Core {
  const g = s.geom, polygon = polygonFacts(g), circle = polygon?.circum
  return {
    id: `core:${s.id}`, kind: 'polygon', rule, element, base, sourceShapeId: s.id, shapeIds: [s.id], center: circle?.c ?? g.center!, vertices: g.vertices,
    edges: g.curves.map(c => (c.t === 'seg' ? [c.a, c.b] : [g.center!, g.center!]) as [V2, V2]), circumR: circle?.r ?? g.radius ?? 0, sides: polygon?.vertices.length ?? g.sides ?? 0,
  }
}

function polygonRule(id: string, prim: string, element: ElementId, base: number, discovery: 'start' | 'research', research: string | undefined, order: number) {
  const sides = ({ tri: 3, square: 4, hex: 6 } as Record<string, number>)[prim]
  return defineRule({
    id, phase: 'core', order, nameKey: `rule.${id}`, descKey: `rule.${id}.desc`, flavorKey: `flavor.rule.${id}`, icon: prim,
    discovery, research,
    recognize: f => boundaryIndex(f).polygons.filter(e => e.polygon?.regular?.n === sides).map(e => ({ highlight: e.sourceIds })),
    evaluate(f, ctx): RuleHit[] {
      const b = base * ctx.tune(`${id}.base`, 1)
      return directPolygons(f, p => p.regular?.n === sides).map(s => ({ newCore: polygonCore(s, id, element, b), highlight: s.sourceIds, value: b }))
    },
  })
}

polygonRule('core.tri', 'tri', 'fire', 0.1, 'start', undefined, 1)
polygonRule('core.square', 'square', 'earth', 0.08, 'research', 'r.square', 2)
polygonRule('core.hex', 'hex', 'water', 0.06, 'research', 'r.hex', 3)

defineRule({
  id: 'core.spokes', phase: 'core', order: 4, nameKey: 'rule.core.spokes', descKey: 'rule.core.spokes.desc', flavorKey: 'flavor.rule.core.spokes',
  icon: 'spokes', discovery: 'research', research: 'r.segment',
  evaluate(f, ctx) {
    return (f.unfoldedSpokes ?? findSpokes(f)).map(sp => {
      const base = 0.05 * Math.sqrt(sp.tips.length) * ctx.tune('core.spokes.base', 1)
      const core: Core = {
        id: `core:spokes:${sp.hub.x}:${sp.hub.y}`, kind: 'spokes', rule: 'core.spokes', element: 'wind', base, shapeIds: sp.ids, center: sp.hub,
        vertices: sp.tips, edges: [], circumR: Math.max(...sp.tips.map(t => dist(t, sp.hub))), sides: sp.tips.length,
      }
      return { newCore: core, highlight: sp.ids, value: base, count: sp.tips.length }
    })
  },
})
