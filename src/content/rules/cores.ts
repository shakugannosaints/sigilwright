import { polygonFacts } from '../../core/geometry/facts'
import { directPolygons } from '../../core/geometry/entities'
import { defineRule } from '../../core/registry'
import { EPS, TAU, angleOf, dist, modAngle, nearV, sub, type V2 } from '../../core/math/vec'
import type { Core, ElementId, FeatureShape, Features, RuleHit } from '../../core/sigil/types'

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
    evaluate(f, ctx): RuleHit[] {
      const b = base * ctx.tune(`${id}.base`, 1)
      return directPolygons(f, p => p.regular?.n === sides).map(s => ({ newCore: polygonCore(s, id, element, b), highlight: s.sourceIds, value: b }))
    },
  })
}

polygonRule('core.tri', 'tri', 'fire', 0.1, 'start', undefined, 1)
polygonRule('core.square', 'square', 'earth', 0.08, 'research', 'r.square', 2)
polygonRule('core.hex', 'hex', 'water', 0.06, 'research', 'r.hex', 3)

/** Spokes: three or more segments sharing one endpoint, evenly spaced in angle. */
export function findSpokes(f: Features): { hub: V2; ids: string[]; tips: V2[] }[] {
  const segs = f.active.filter(s => s.prim === 'segment')
  const hubs: V2[] = []
  const tol = Math.max(f.tol, EPS * 2)
  const endpoints = segs.flatMap(s => s.geom.vertices).sort((a, b) => a.x - b.x || a.y - b.y)
  for (const v of endpoints) if (!hubs.some(h => nearV(h, v, tol))) hubs.push(v)
  const found: { hub: V2; ids: string[]; tips: V2[] }[] = []
  const groups = hubs.map(hub => {
    const members = segs
      .map(s => {
        const [a, b] = s.geom.vertices
        if (nearV(a, hub, tol)) return { id: s.id, tip: b }
        if (nearV(b, hub, tol)) return { id: s.id, tip: a }
        return null
      })
      .filter((m): m is { id: string; tip: V2 } => !!m && dist(m.tip, hub) > tol)
    return { hub, members }
  })
  for (const g of groups) {
    // Each hub proves its own geometry; an edge may support both endpoints.
    const ms = g.members
    if (ms.length < 3) continue
    const angs = ms.map(m => ({ ...m, a: modAngle(angleOf(sub(m.tip, g.hub))) })).sort((x, y) => x.a - y.a)
    const step = TAU / angs.length
    let even = true
    for (let i = 0; i < angs.length; i++) {
      const next = i + 1 < angs.length ? angs[i + 1].a : angs[0].a + TAU
      if (Math.abs(next - angs[i].a - step) > Math.max(0.01, f.tol * 1.5)) { even = false; break }
    }
    if (!even) continue
    found.push({ hub: g.hub, ids: angs.map(m => m.id), tips: angs.map(m => m.tip) })
  }
  return found
}

defineRule({
  id: 'core.spokes', phase: 'core', order: 4, nameKey: 'rule.core.spokes', descKey: 'rule.core.spokes.desc', flavorKey: 'flavor.rule.core.spokes',
  icon: 'spokes', discovery: 'research', research: 'r.segment',
  evaluate(f, ctx) {
    return findSpokes(f).map(sp => {
      const base = 0.05 * Math.sqrt(sp.ids.length) * ctx.tune('core.spokes.base', 1)
      const core: Core = {
        id: `core:spokes:${sp.ids[0]}`, kind: 'spokes', rule: 'core.spokes', element: 'wind', base, shapeIds: sp.ids, center: sp.hub,
        vertices: sp.tips, edges: [], circumR: Math.max(...sp.tips.map(t => dist(t, sp.hub))), sides: sp.ids.length,
      }
      return { newCore: core, highlight: sp.ids, value: base, count: sp.ids.length }
    })
  },
})
