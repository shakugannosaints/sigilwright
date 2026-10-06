import Decimal from 'break_eternity.js'
import type { ElementId, SigilAnalysis } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { generatorRates } from '../../content/economy/nodes'
import type { Game } from '../../core/economy/game'
import type { EconomicDetail, EconomicPreview } from '../sigil/economicPreview'
export type ProductionAnalysis = SigilAnalysis & { economy?: EconomicPreview }
/** Keep display and comparison on the same settled kind, output and amplifier terms. */
export function productionAnalysis(geometry: SigilAnalysis, detail?: EconomicDetail): ProductionAnalysis {
  const economy = detail?.economy, root = detail?.inspection?.nodes[0]
  return economy ? { ...geometry, economy, kind: root?.kind ?? (new Decimal(economy.total).gt(0) ? 'generator' : geometry.kind),
    m: root?.m ?? geometry.m, T: root?.T ?? geometry.T } : geometry
}
/** Economy output per second of one instance of a design (generators), per element (exact). */
export function designRates(a: Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour'> & { economy?: EconomicPreview }, g: Game): Record<ElementId, Decimal> {
  const u = g.flowUnit()
  const r = generatorRates({ stats: g.stats, k: g.stats.get('k'), analysis: a, ...u })
  return Object.fromEntries(ELEMENTS.map(e => [e, (e === 'aether' ? u.aetherUnit : u.unit).mul(r[e])])) as Record<ElementId, Decimal>
}
export function designRate(a: SigilAnalysis, g: Game): Decimal {
  const r = designRates(a, g)
  return ELEMENTS.reduce((s, e) => s.add(r[e]), new Decimal(0))
}
