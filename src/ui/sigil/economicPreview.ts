import type { Game } from '../../core/economy/game'
import type { SigilDoc, ElementId } from '../../core/sigil/types'
import type { SigilEconomy } from '../../core/sigil/economy'
import { sameDoc } from '../../core/sigil/ops'

/** Strings survive worker cloning and remain separate from geometric P. */
export interface EconomicPreview { output: Record<ElementId, string>; geometricFour: string; total: string }
export function packEconomy(e?: SigilEconomy): EconomicPreview | undefined {
  return e && { output: Object.fromEntries(Object.entries(e.output).map(([id, value]) => [id, value.toString()])) as EconomicPreview['output'],
    geometricFour: e.geometricFour.toString(), total: e.total.toString() }
}
export const economicContext = (g: Game) => g.economicContextKey()
/** Legacy callers without a target still use a whole-library version. Editor
 * jobs depend only on the current draft's reachable saved bodies. */
export const economicVersion = (g: Game, doc?: SigilDoc) => `${economicContext(g)}|${doc ? g.referencedDesignKey(doc) : g.designsKey()}`
/** Saved roots share their bounded reference program; drafts need their own overlay. */
export function savedEconomicPreview(g: Game, id: string): EconomicPreview | undefined {
  const doc = g.state.designs[id]?.doc
  if (!doc || !g.hasResearch('r.sub') || !doc.shapes.some(s => !s.guide && s.prim === 'sub')) return
  return packEconomy(g.economicForDesign(id))
}

export function economicPreview(g: Game, doc: SigilDoc, id?: string): EconomicPreview | undefined {
  const saved = id && g.state.designs[id]
  return saved && sameDoc(saved.doc, doc) ? savedEconomicPreview(g, id)
    : packEconomy(g.economicForDoc(doc, id))
}
export function economicDetail(g: Game, doc: SigilDoc, id?: string) {
  const result = g.inspectEconomicDoc(doc, id)
  return { economy: packEconomy(result?.economy), inspection: result?.inspection }
}
