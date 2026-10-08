import '../../content'
import { EconomicPreviewEngine, type EconomicPreviewRequest } from './economicPreviewEngine'
import { observePerformance } from '../../core/performance'

export function installEconomyWorker() {
  const engine = new EconomicPreviewEngine()
  let seq = 0
  observePerformance(s => self.postMessage({ seq, performanceMs: s.ms }))

  self.onmessage = ({ data }: MessageEvent<EconomicPreviewRequest>) => {
    seq = data.seq
    try { self.postMessage(engine.evaluate(data)) }
    catch { self.postMessage({ seq, error: true }) }
  }
}
