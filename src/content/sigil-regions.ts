import { defineRule } from '../core/registry'
import { RELATION_KINDS, regionGeometry, inRegion, relationMass, regionMultiplier, type RegionGeometry, type GeometryRelation } from '../core/geometry/regions'
import { coreBoundary } from '../core/geometry/entities'

/** Preserve first-seen highlight order without materializing repeated edge/source arrays. */
function relationHighlights(g:RegionGeometry, relations:GeometryRelation[]):string[] {
  const ids=new Set<string>()
  for(const relation of relations)for(const edge of relation.edges)for(const id of g.edges[edge].shapeIds)ids.add(id)
  return [...ids]
}

for (const [i, kind] of RELATION_KINDS.entries()) defineRule({
  id: `st.region.${kind}`, phase: 'structure', order: 900 + i,
  nameKey: `rule.st.region.${kind}`, descKey: `rule.st.region.${kind}.desc`, icon: 'circle',
  discovery: 'research', research: 'r.ink.processing',
  evaluate(f, ctx) {
    if (!ctx.ink?.geometry) return []
    const g = regionGeometry(f), rs = g.relations.filter(r => r.kind === kind)
    if (g.warning || !rs.length) return []
    const local = f.cores.filter(c => c.kind !== 'sub')
    if (!local.length && !f.subCores.length) {
      const multiplier = regionMultiplier(rs.reduce((n, r) => n + relationMass(r), 0))
      return [{ ampMul: multiplier, highlight: relationHighlights(g,rs) }]
    }
    return local.flatMap(c => {
      const boundary = coreBoundary(f, c)
      const related = rs.filter(r => boundary && r.outlines.includes(boundary.id)
        || r.regions.some(id => inRegion(c.center, g.regions[id])))
      if (!related.length) return []
      return [{ core: c.id, mul: regionMultiplier(related.reduce((n, r) => n + relationMass(r), 0)),
        highlight: relationHighlights(g,related) }]
    })
  },
})
