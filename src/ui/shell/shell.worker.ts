import '../../content'
import { Game } from '../../core/economy/game'
import { observePerformance } from '../../core/performance'
import { ShellPreviewEngine, shellTransfers, type ShellRequest } from './shellPreview'
export function installShellWorker() {
  const engine = new ShellPreviewEngine(Game)
  self.onmessage = ({ data }: MessageEvent<ShellRequest>) => {
    const off = observePerformance(sample => self.postMessage({ seq: data.seq, key: data.key, performanceMs: sample.ms }))
    try { for (const reply of engine.evaluateSteps(data)) self.postMessage(reply,{transfer:shellTransfers(reply.preview)}) }
    catch (error) { self.postMessage({ seq: data.seq, key: data.key, error: String(error) }) }
    finally { off() }
  }
}
