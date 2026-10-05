import type { Game } from '../../core/economy/game'
import { libraryAnalysis, type LibraryAnalysis } from '../sigil/presentation'
import { economicPreview } from '../sigil/economicPreview'

export interface SummaryRequest { id: string; key: string }
export interface SummaryResult extends SummaryRequest { analysis: LibraryAnalysis }

/** One compact entry per saved design. Full production analyses are never inserted or evicted. */
export class LibrarySummaries {
  private entries = new Map<string, SummaryResult>()
  key(g: Game, id: string, context = g.geometryContextKey()): string {
    const d = g.state.designs[id]
    return `${context}|${g.economicSubDepth()}|${g.stats.get('sub.full')}|${g.stats.get('sub.cycles')}|${d.rev}|${g.referencedDesignKey(d.doc)}`
  }
  pending(g: Game): SummaryRequest[] {
    const context = g.geometryContextKey(), live = new Set(g.state.designOrder)
    for (const id of this.entries.keys()) if (!live.has(id)) this.entries.delete(id)
    return g.state.designOrder.filter(id => g.state.designs[id]).flatMap(id => {
      const key = this.key(g, id, context)
      return this.entries.get(id)?.key === key ? [] : [{ id, key }]
    })
  }
  get(id: string): LibraryAnalysis | undefined { return this.entries.get(id)?.analysis }
  current(g: Game, id: string, context = g.geometryContextKey()): LibraryAnalysis | undefined {
    const entry = this.entries.get(id)
    return g.state.designs[id] && entry?.key === this.key(g, id, context) ? entry.analysis : undefined
  }
  accept(g: Game, result: SummaryResult): boolean {
    if (!g.state.designs[result.id] || this.key(g, result.id) !== result.key) return false
    g.rememberDesignQuality(result.id, g.savedAnalysisKey(result.id)!, result.analysis.kind, result.analysis.P)
    this.entries.set(result.id, result); return true
  }
}

export function computeSummary(g: Game, request: SummaryRequest): SummaryResult {
  const doc = g.state.designs[request.id].doc, analysis = libraryAnalysis(g.analyzeDoc(doc, request.id))
  const economy = economicPreview(g, doc, request.id)
  if (economy) { analysis.economy = economy; if (economy.total !== '0') analysis.kind = 'generator' }
  return { ...request, analysis }
}
const caches = new WeakMap<Game, LibrarySummaries>()
export function summariesFor(g: Game): LibrarySummaries {
  let cache = caches.get(g)
  if (!cache) { cache = new LibrarySummaries(); caches.set(g, cache) }
  return cache
}
