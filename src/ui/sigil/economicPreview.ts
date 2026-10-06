import type { Game } from '../../core/economy/game'
import type { SigilDoc, ElementId } from '../../core/sigil/types'
import { EconomicSigils, type SigilEconomy } from '../../core/sigil/economy'
import { sameDoc } from '../../core/sigil/ops'

/** Strings survive worker cloning and remain separate from geometric P. */
export interface EconomicPreview { output: Record<ElementId, string>; geometricFour: string; total: string }
export function packEconomy(e?: SigilEconomy): EconomicPreview | undefined {
  return e && { output: Object.fromEntries(Object.entries(e.output).map(([id, value]) => [id, value.toString()])) as EconomicPreview['output'],
    geometricFour: e.geometricFour.toString(), total: e.total.toString() }
}
export const economicContext = (g: Game) => g.economicContextKey()
export const economicVersion = (g: Game) => `${economicContext(g)}|${g.designsKey()}`

const savedEngines = new WeakMap<Game, {
  key: string; state: Game['state']; designs: Game['state']['designs']; engine: EconomicSigils
}>()
/** Saved roots share their bounded reference program; drafts need their own overlay. */
export function savedEconomicPreview(g: Game, id: string): EconomicPreview | undefined {
  const doc = g.state.designs[id]?.doc
  if (!doc || !g.hasResearch('r.sub') || !doc.shapes.some(s => !s.guide && s.prim === 'sub')) return
  const key = economicVersion(g)
  let cached = savedEngines.get(g)
  if (cached?.key !== key || cached.state !== g.state || cached.designs !== g.state.designs) {
    cached = { key, state: g.state, designs: g.state.designs, engine: new EconomicSigils(g.state.designs, g.ctx(), g.economicSubDepth(),
      g.stats.get('sub.cycles') >= 1, g.subTransfer()) }
    savedEngines.set(g, cached)
  }
  return packEconomy(cached.engine.evaluate(id)?.economy)
}

export function economicPreview(g: Game, doc: SigilDoc, id?: string): EconomicPreview | undefined {
  const saved = id && g.state.designs[id]
  return saved && sameDoc(saved.doc, doc) ? savedEconomicPreview(g, id)
    : packEconomy(g.economicForDoc(doc, id))
}
