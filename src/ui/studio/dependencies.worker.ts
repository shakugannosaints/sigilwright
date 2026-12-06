import '../../content'
import { completeDesignSolve, Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { economicDetail, type EconomicDetail } from '../sigil/economicPreview'
import { solvedProduction } from './metrics'
import { packPreview, pointTransfers, type PreviewResult } from './preview'

export interface DependencyResult {
  id: string
  context: string
  economyContext: string
  version: string
  preview: PreviewResult
  detail: EconomicDetail
}

export function* prepareDependencies(g: Game, ids: readonly string[]): Generator<DependencyResult> {
  for (const id of ids) {
    const { doc } = g.state.designs[id]
    const context = g.geometryContextKey(), economyContext = g.economicContextKey(), version = g.designsKey()
    const analysis = g.analyzeDoc(doc, id)
    analysis.curveQuality = g.curveQuality(doc)
    const detail = economicDetail(g, doc, id)
    if (!completeDesignSolve(g, id, doc, analysis, context, version, solvedProduction(analysis, detail))) {
      throw new Error('Dependency solve inputs changed')
    }
    yield { id, context, economyContext, version, preview: packPreview(0, analysis), detail }
  }
}
export type DependencyReply = DependencyResult | { error: string }

export function installDependencyWorker() {
  self.onmessage = ({ data }: MessageEvent<{ snapshot: string; ids: string[] }>) => {
    try {
      const g = new Game(deserialize(data.snapshot))
      for (const result of prepareDependencies(g, data.ids)) self.postMessage(result, { transfer: pointTransfers(result.preview.points) })
    } catch (error) { self.postMessage({ error: String(error) }) }
  }
}
