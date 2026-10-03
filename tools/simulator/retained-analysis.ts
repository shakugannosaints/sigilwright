import type { Game } from '../../src/core/economy/game'
import type { SigilAnalysis } from '../../src/core/sigil/types'

const installed = new WeakSet<Game>()

/** The CLI revisits a larger candidate library than the editor. Retain exact
 * semantic analyses without giving the strategy fewer evaluation opportunities. */
export function retainCandidateAnalyses(g: Game): void {
  if (installed.has(g)) return
  installed.add(g)
  const rows = new Map<string, { analysis: SigilAnalysis; weight: number }>()
  let weight = 0
  const remember = (key: string, analysis: SigilAnalysis) => {
    const size = key.length * 2 + analysis.features.points.length * 64 + analysis.features.shapes.reduce((n, s) =>
      n + 256 + s.geom.curves.length * 128 + s.geom.vertices.length * 32, 0)
    rows.set(key, { analysis, weight: size }); weight += size
    while (rows.size > 1 && (rows.size > 512 || weight > 64 * 1024 * 1024)) {
      const oldest = rows.keys().next().value!
      weight -= rows.get(oldest)!.weight; rows.delete(oldest)
    }
    return analysis
  }
  const read = (key: string) => {
    const row = rows.get(key)
    if (row) { rows.delete(key); rows.set(key, row) }
    return row?.analysis
  }
  const saved = g.analysisFor.bind(g), document = g.analyzeDoc.bind(g)
  g.analysisFor = id => {
    const semantic = g.savedAnalysisKey(id)
    if (!semantic) return undefined
    const key = `saved:${id}:${semantic}`, cached = read(key)
    if (cached) return cached
    const analysis = saved(id)
    return analysis ? remember(key, analysis) : undefined
  }
  g.analyzeDoc = (doc, selfId) => {
    const key = `document:${selfId ?? ''}:${g.geometryContextKey()}:${g.referencedDesignKey(doc)}:${JSON.stringify(doc)}`
    return read(key) ?? remember(key, document(doc, selfId))
  }
}
