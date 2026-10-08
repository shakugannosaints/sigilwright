import { pointTransfers, PreviewEngine, type PreviewReply, type PreviewRequest } from './preview'
import { observePerformance } from '../../core/performance'

export function installAnalysisWorker() {
  const worker = self as unknown as { onmessage: (e: MessageEvent<PreviewRequest>) => void; postMessage(reply: PreviewReply, transfer?: Transferable[]): void }
  const engine = new PreviewEngine()
  let latest: PreviewRequest | undefined
  observePerformance(s => { if (latest) worker.postMessage({ type: 'performance', id: latest.id, ms: s.ms }) })
  worker.onmessage = ({ data }) => {
    latest = data
    try {
      const started = performance.now()
      const result = engine.compute(data)
      const ms = performance.now() - started
      if (ms >= 250) worker.postMessage({ type: 'performance', id: data.id, ms })
      worker.postMessage({ type: 'analysis', ...result }, pointTransfers(result.points))
      // Yield between diagnostic passes. A newer geometry request supersedes the
      // old hint search instead of waiting behind all of its bisection passes.
      const steps = engine.hintSteps(data, result.analysis)
      const resume = () => {
        if (latest !== data) return
        try {
          const step = steps.next()
          if (step.done) worker.postMessage({ type: 'hints', id: data.id, hints: step.value })
          else setTimeout(resume, 0)
        } catch (error) { worker.postMessage({ type: 'error', id: data.id, message: String(error) }) }
      }
      setTimeout(resume, 0)
    } catch (error) {
      worker.postMessage({ type: 'error', id: data.id, message: String(error) })
    }
  }
}
