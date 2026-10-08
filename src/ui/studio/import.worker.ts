import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { packPreview, pointTransfers } from './preview'
import { libraryAnalysis } from '../sigil/presentation'
import { savedEconomicPreview } from '../sigil/economicPreview'
import { summariesFor } from '../blueprint/librarySummaries'
import type { ImportReply, ImportRequest } from './designImport'

export function installImportWorker() {
  const post = (data: ImportReply, transfer: Transferable[] = []) => self.postMessage(data, { transfer })
  self.onmessage = ({ data }: MessageEvent<ImportRequest>) => {
    try {
      const g = new Game(deserialize(data.snapshot))
      const prepared = { context: g.geometryContextKey(), economy: g.economicContextKey(), research: g.state.research.join(','),
        version: g.designsKey(), nextId: g.state.nextId, curves: [] as typeof data.curves }
      for (const curve of data.curves) g.rememberCurveScore(curve)
      const before = g.state.designOrder.length
      if ('legacy' in data.bundle) g.createDesign(data.bundle.legacy.name, data.bundle.legacy.doc)
      else g.importDesignBundle(data.bundle)
      const imported = g.state.designOrder.slice(before), total = imported.length
      for (let i = 0; i < total; i++) {
        const id = imported[i], doc = g.state.designs[id].doc
        post({ type: 'progress', progress: { index: i + 1, total, phase: 'geometry' } })
        const analysis = g.analysisFor(id)!
        post({ type: 'progress', progress: { index: i + 1, total, phase: 'curve' } })
        analysis.curveQuality = g.curveQuality(doc)
        const quality = analysis.curveQuality
        g.rememberCurveScore({ id, key: g.curveScoreKey(id), q: quality.eligible ? quality.contribution : 0, quality })
        const summary = libraryAnalysis(analysis), economy = savedEconomicPreview(g, id)
        if (economy) { summary.economy = economy; if (economy.total !== '0') summary.kind = 'generator' }
        const preview = packPreview(i, analysis)
        post({ type: 'result', source: 'legacy' in data.bundle ? 1 : data.bundle.designs[i].id, preview,
          summary: { id, key: summariesFor(g).key(g, id), analysis: summary } },
        pointTransfers(preview.points))
      }
      for (const request of g.pendingCurveScores()) {
        post({ type: 'progress', progress: { index: total, total, phase: 'curve' } })
        const quality = g.curveQuality(g.state.designs[request.id].doc)
        g.rememberCurveScore({ ...request, q: quality.eligible ? quality.contribution : 0, quality })
      }
      prepared.curves = g.curveScoreSnapshot()
      post({ type: 'done', prepared })
    } catch (error) { post({ type: 'error', error: String(error) }) }
  }
}
