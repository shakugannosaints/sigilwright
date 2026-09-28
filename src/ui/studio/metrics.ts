import type { SigilAnalysis } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { generatorRates } from '../../content/economy/nodes'
import { game } from '../runtime'

/** Economy output per second of one instance of a design (generators). */
export function designRates(a: SigilAnalysis) {
  return generatorRates({ stats: game.stats, k: game.stats.get('k'), analysis: a })
}

export function designRate(a: SigilAnalysis): number {
  const r = designRates(a)
  return ELEMENTS.reduce((s, e) => s + r[e], 0)
}
