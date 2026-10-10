import { R } from '../registry'
import { analyze, defaultContext } from '../sigil/analyze'
import { type AnalyzeContext, type SigilDoc } from '../sigil/types'
import { RELATION_KINDS, regionGeometry, relationMass, regionMultiplier, type RelationKind, type RegionGeometry } from '../geometry/regions'
import { regionColorBonus } from './region-color'
import type { InkId } from './types'

/** A ward-sized area benchmark, not generator P or amplifier m. Subdivision
 * preserves total area; only actual new relations can improve its efficiency. */
export const PROCESSING = { reference: Math.PI * .64 } as const
export interface ProcessingAnalysis {
  recipe: InkId; factor: number; area: number; structure: number; color: number
  eta: number; load: number; capacity: number; geometry: RegionGeometry
  regions: { id: number; factor: number; geometry: number; color: number }[]
  relations: { kind: RelationKind; count: number; multiplier: number }[]
  warning?: 'limit' | 'empty'; ignoredReferences: number
}
const fallback = defaultContext({ capacity: 128, precision: .001, ink: { coverage: .1, power: 1, similar: true, opposite: true, geometry: true } })
const cache = new WeakMap<SigilDoc, WeakMap<AnalyzeContext, Map<InkId, ProcessingAnalysis>>>()
export function analyzeProcessing(doc: SigilDoc, recipe: InkId, ctx: AnalyzeContext = fallback): ProcessingAnalysis {
  let byContext = cache.get(doc); if (!byContext) { byContext = new WeakMap(); cache.set(doc, byContext) }
  let byRecipe = byContext.get(ctx); if (!byRecipe) { byRecipe = new Map(); byContext.set(ctx, byRecipe) }
  const hit = byRecipe.get(recipe); if (hit) return hit
  const local = { ...doc, shapes: doc.shapes.filter(s => s.prim !== 'sub' && !R.primitives.get(s.prim)?.nested) }
  const a = analyze(local, ctx, { namedFilter: () => false }), geometry = regionGeometry(a.features)
  const regions = geometry.regions.map(r => {
    const rs = geometry.relations.filter(relation => relation.regions.includes(r.id))
    const structure = RELATION_KINDS.reduce((n, kind) => n * regionMultiplier(rs.filter(relation => relation.kind === kind).reduce((s, relation) => s + relationMass(relation), 0)), 1)
    const color = ctx.ink ? regionColorBonus(geometry, recipe, ctx.ink, r.edges, rs).multiplier : 1
    return { id: r.id, geometry: structure, color, factor: r.area / PROCESSING.reference * structure * color * a.eta }
  })
  const area = geometry.area, geometric = regions.reduce((n, r) => n + geometry.regions[r.id].area * r.geometry, 0)
  const result: ProcessingAnalysis = { recipe, factor: geometry.warning ? 0 : regions.reduce((n, r) => n + r.factor, 0), area,
    structure: area > 0 ? geometric / area : 1,
    color: geometric > 0 ? regions.reduce((n, r) => n + geometry.regions[r.id].area * r.geometry * r.color, 0) / geometric : 1,
    eta: a.eta, load: a.load, capacity: a.capacity, geometry, regions,
    relations: RELATION_KINDS.flatMap(kind => { const rs = geometry.relations.filter(r => r.kind === kind)
      return rs.length ? [{ kind, count: rs.length, multiplier: regionMultiplier(rs.reduce((n, r) => n + relationMass(r), 0)) }] : [] }),
    ...(geometry.warning ? { warning: geometry.warning } : area <= 1e-10 ? { warning: 'empty' as const } : {}),
    ignoredReferences: doc.shapes.length - local.shapes.length }
  byRecipe.set(recipe, result); return result
}
