import '../../content'
import { observePerformance } from '../../core/performance'
import { BlueprintPreviewEngine, type BlueprintPreviewRequest } from './blueprintPreviewEngine'

export function installBlueprintWorker() {
  const engine = new BlueprintPreviewEngine()
  let seq = 0, key = ''
  observePerformance(s => self.postMessage({ seq, key, performanceMs: s.ms }))
  self.onmessage = ({ data }: MessageEvent<BlueprintPreviewRequest>) => {
    seq = data.seq; key = data.key
    try { self.postMessage(engine.evaluate(data)) }
    catch (error) { self.postMessage({ seq, key, error: String(error) }) }
  }
}
