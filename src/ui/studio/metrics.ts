import Decimal from 'break_eternity.js'
import type { ElementId, SigilAnalysis } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { generatorRates } from '../../content/economy/nodes'
import { game } from '../runtime'
import type { EconomicPreview } from '../sigil/economicPreview'
/** Economy output per second of one instance of a design (generators), per element (exact). */
export function designRates(a: Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour'> & { economy?: EconomicPreview }): Record<ElementId, Decimal> {
  const u = game.flowUnit()
  const r = generatorRates({ stats: game.stats, k: game.stats.get('k'), analysis: a, ...u })
  return Object.fromEntries(ELEMENTS.map(e => [e, (e === 'aether' ? u.aetherUnit : u.unit).mul(r[e])])) as Record<ElementId, Decimal>
}
export function designRate(a: SigilAnalysis): Decimal {
  const r = designRates(a)
  return ELEMENTS.reduce((s, e) => s.add(r[e]), new Decimal(0))
}
