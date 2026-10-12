import type { Game } from '../../core/economy/game'
import { libraryAnalysis, type LibraryAnalysis } from '../sigil/presentation'
import { savedEconomicPreview } from '../sigil/economicPreview'
import { packPreview, unpackPreview, type PreviewResult } from '../studio/preview'
import { canCachePackedPreview, previewKey, previewsFor } from '../studio/previewCache'
import { settleInscription } from '../../core/sigil/inscription-settle'

export interface SummaryRequest { id: string; key: string }
export interface SummaryResult extends SummaryRequest { analysis: LibraryAnalysis; preview?: PreviewResult }

/** One compact entry per saved design. Full production analyses are never inserted or evicted. */
export class LibrarySummaries {
  private entries = new Map<string, SummaryResult>()
  private listeners = new Set<() => void>()
  private revision = 0
  private owner?: Game['state']
  private syncOwner(g: Game) {
    if (this.owner !== g.state) { this.owner = g.state; this.entries.clear() }
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.revision
  key(g: Game, id: string, context = g.geometryContextKey()): string {
    const d = g.state.designs[id]
    return `${context}|${g.economicContextKey()}|${d.rev}|${g.referencedDesignKey(d.doc)}`
  }
  pending(g: Game, ids: readonly string[] = g.state.designOrder): SummaryRequest[] {
    this.syncOwner(g)
    const context = g.geometryContextKey(), live = new Set(g.state.designOrder)
    for (const id of this.entries.keys()) if (!live.has(id)) this.entries.delete(id)
    return ids.filter(id => g.designReady(id)).flatMap(id => {
      const key = this.key(g, id, context)
      return this.entries.get(id)?.key === key ? [] : [{ id, key }]
    })
  }
  get(id: string): LibraryAnalysis | undefined { return this.entries.get(id)?.analysis }
  current(g: Game, id: string, context = g.geometryContextKey()): LibraryAnalysis | undefined {
    this.syncOwner(g)
    const entry = this.entries.get(id)
    return g.designReady(id) && entry?.key === this.key(g, id, context) ? entry.analysis : undefined
  }
  accept(g: Game, result: SummaryResult): boolean {
    this.syncOwner(g)
    if (!g.designReady(result.id) || this.key(g, result.id) !== result.key) return false
    g.rememberDesignQuality(result.id, g.savedAnalysisKey(result.id)!, result.analysis.kind, result.analysis.P)
    if (result.preview) {
      const doc = g.state.designs[result.id].doc
      const key = previewKey(doc, g.geometryContextKey(), g.referencedDesignKey(doc), result.id)
      if (canCachePackedPreview(key, result.preview, true)) {
        const base = settleInscription(unpackPreview(result.preview), { ...doc, ins: undefined }, g.ctx())
        previewsFor(g).putCurrent(key, base)
      }
    }
    // Keep only the compact row here; full previews have a separate bounded cache.
    this.entries.set(result.id, { id: result.id, key: result.key, analysis: result.analysis })
    this.revision++; for (const listener of this.listeners) listener()
    return true
  }
}

export function computeSummary(g: Game, request: SummaryRequest, includePreview = true): SummaryResult {
  if (!g.designReady(request.id)) throw new Error('Unsolved design')
  const doc = g.state.designs[request.id].doc, full = g.analyzeDoc(doc, request.id), analysis = libraryAnalysis(full)
  const economy = savedEconomicPreview(g, request.id)
  if (economy) { analysis.economy = economy; if (economy.total !== '0') analysis.kind = 'generator' }
  // A list needs its summary, not an editor's complete intersection graph.
  // Full previews are still prepared by the focused editor channel on demand.
  return { ...request, analysis, ...(includePreview ? { preview: packPreview(0, full) } : {}) }
}
const caches = new WeakMap<Game, LibrarySummaries>()
export function summariesFor(g: Game): LibrarySummaries {
  let cache = caches.get(g)
  if (!cache) { cache = new LibrarySummaries(); caches.set(g, cache) }
  return cache
}

/** Startup already solved deployed designs. Populate their compact rows before
 * the library queues work, without filling either full-analysis cache. */
export function rememberProductionSummary(g: Game, id: string): boolean {
  const full = g.peekAnalysis(id), production = g.peekProductionShape(id)
  if (!full || !production) return false
  const cache = summariesFor(g), analysis = libraryAnalysis(full), economy = savedEconomicPreview(g, id)
  if (economy) { analysis.economy = economy; if (economy.total !== '0') analysis.kind = 'generator' }
  return cache.accept(g, { id, key: cache.key(g, id), analysis })
}
