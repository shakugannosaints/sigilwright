import type { Game } from '../../core/economy/game'
import type { SigilDoc, ElementId } from '../../core/sigil/types'
import type { SigilEconomy } from '../../core/sigil/economy'
import type { SubInspection } from '../../core/sigil/sub-inspection'
import type { AmplifierInkBonus } from '../../core/ink/types'
import { sameDoc } from '../../core/sigil/ops'
import { finishSteps } from '../../core/steps'

/** Strings survive worker cloning and remain separate from geometric P. */
export interface EconomicPreview { output: Record<ElementId, string>; geometricFour: string; total: string; paint?:SigilEconomy['paint']; amplifierInk?: AmplifierInkBonus }
export interface EconomicDetail {
  economy?: EconomicPreview
  inspection?: SubInspection
}
export function packEconomy(e?: SigilEconomy): EconomicPreview | undefined {
  return e && { output: Object.fromEntries(Object.entries(e.output).map(([id, value]) => [id, value.toString()])) as EconomicPreview['output'],
    geometricFour: e.geometricFour.toString(), total: e.total.toString(), ...(e.paint ? {paint:e.paint}:{}), ...(e.amplifierInk ? { amplifierInk: e.amplifierInk } : {}) }
}
export const economicContext = (g: Game) => g.economicContextKey()
/** Legacy callers without a target still use a whole-library version. Editor
 * jobs depend only on the current draft's reachable saved bodies. */
export function economicVersion(g: Game, doc?: SigilDoc, baselineId?: string) {
  const base = baselineId && g.state.designs[baselineId]
  return `${economicContext(g)}|${doc ? g.referencedDesignKey(doc) : g.designsKey()}${base ? `|base:${base.id}:${base.rev}:${g.referencedDesignKey(base.doc)}` : ''}`
}
/** Saved roots share their bounded reference program; drafts need their own overlay. */
export function savedEconomicPreview(g: Game, id: string): EconomicPreview | undefined {
  const doc = g.state.designs[id]?.doc
  if (!doc) return
  const cached = g.peekProductionShape(id)
  if (cached) return packEconomy(cached.economy)
  return packEconomy(g.economicForDoc(doc, id))
}

export function economicPreview(g: Game, doc: SigilDoc, id?: string): EconomicPreview | undefined {
  const saved = id && g.state.designs[id]
  return saved && sameDoc(saved.doc, doc) ? savedEconomicPreview(g, id)
    : packEconomy(g.economicForDoc(doc, id))
}
export function economicDetail(g: Game, doc: SigilDoc, id?: string, compare = false): EconomicDetail & { baseline?: EconomicDetail } {
  return finishSteps(economicDetailSteps(g, doc, id, compare))
}
export function* economicDetailSteps(g: Game, doc: SigilDoc, id?: string, compare = false): Generator<void, EconomicDetail & { baseline?: EconomicDetail }> {
  const saved = compare && id && g.state.designs[id]
  const changed = saved && !sameDoc(saved.doc, doc)
  // On the first edit the saved drawing still occupies the worker's single
  // draft slot. Settle the comparison before the new draft replaces it.
  const base = changed ? yield* g.inspectEconomicBaselineSteps(saved.doc, id) : undefined
  const result = yield* g.inspectEconomicDocSteps(doc, id)
  return { economy: packEconomy(result?.economy), inspection: result?.inspection,
    ...(changed ? { baseline: { economy: packEconomy(base?.economy), inspection: base?.inspection } } : {}) }
}
