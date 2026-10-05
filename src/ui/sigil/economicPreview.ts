import type { Game } from '../../core/economy/game'
import type { SigilDoc, ElementId } from '../../core/sigil/types'
import type { SigilEconomy } from '../../core/sigil/economy'

/** Strings survive worker cloning and remain separate from geometric P. */
export interface EconomicPreview { output: Record<ElementId, string>; geometricFour: string; total: string }
export function packEconomy(e?: SigilEconomy): EconomicPreview | undefined {
  return e && { output: Object.fromEntries(Object.entries(e.output).map(([id, value]) => [id, value.toString()])) as EconomicPreview['output'],
    geometricFour: e.geometricFour.toString(), total: e.total.toString() }
}
export const economicContext = (g: Game) => `${g.geometryContextKey()}|${g.economicSubDepth()}|${g.stats.get('sub.full')}|${g.stats.get('sub.cycles')}`
export const economicPreview = (g: Game, doc: SigilDoc, id?: string) => packEconomy(g.economicForDoc(doc, id))
