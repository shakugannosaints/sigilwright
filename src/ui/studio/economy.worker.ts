import '../../content'
import { EconomicPreviewEngine, type EconomicPreviewMessage } from './economicPreviewEngine'
import { observePerformance } from '../../core/performance'
import { sliceSteps } from '../../core/steps'

export function installEconomyWorker() {
  const engine = new EconomicPreviewEngine()
  let seq = 0
  observePerformance(s => self.postMessage({ seq, performanceMs: s.ms }))

  self.onmessage = async ({ data }: MessageEvent<EconomicPreviewMessage>) => {
    if ('cancel' in data) { if (seq === data.cancel) seq = -1; return }
    seq = data.seq
    try {
      const result = await sliceSteps(engine.evaluateSteps(data), () => seq === data.seq,
        ms => self.postMessage({ seq: data.seq, performanceMs: ms }))
      if (result) self.postMessage(result.value)
    }
    catch { if (seq === data.seq) self.postMessage({ seq: data.seq, error: true }) }
  }
}
