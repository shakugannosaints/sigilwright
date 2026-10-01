import Decimal from 'break_eternity.js'
import type { ElementId, SigilAnalysis } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { generatorRates } from '../../content/economy/nodes'
import { game } from '../runtime'
/** Economy output per second of one instance of a design (generators), per element (exact). */
export function designRates(a: SigilAnalysis): Record<ElementId, Decimal> {
  const u = game.flowUnit()
  const r = generatorRates({ stats: game.stats, k: game.stats.get('k'), analysis: a, unit: u.unit, inv: u.inv })
  return Object.fromEntries(ELEMENTS.map(e => [e, e === 'aether' ? new Decimal(r[e]) : u.unit.mul(r[e])])) as Record<ElementId, Decimal>
}
export function designRate(a: SigilAnalysis): Decimal {
  const r = designRates(a)
  return ELEMENTS.reduce((s, e) => s.add(r[e]), new Decimal(0))
}
