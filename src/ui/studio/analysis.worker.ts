import { pointTransfers, PreviewEngine, type PreviewMessage, type PreviewReply, type PreviewRequest } from './preview'
import { observePerformance } from '../../core/performance'
import { sliceSteps } from '../../core/steps'

export function installAnalysisWorker() {
  const worker = self as unknown as { onmessage: (e: MessageEvent<PreviewMessage>) => void; postMessage(reply: PreviewReply, transfer?: Transferable[]): void }
  const engine = new PreviewEngine()
  let latest: PreviewRequest | undefined
  observePerformance(s => { if (latest) worker.postMessage({ type: 'performance', id: latest.id, ms: s.ms }) })
  worker.onmessage = async ({ data }) => {
    if ('type' in data) { if (latest?.id === data.id) latest = undefined; return }
    latest = data
    try {
      const started = performance.now()
      const completed = await sliceSteps(engine.computeSteps(data), () => latest === data,
        ms => worker.postMessage({ type: 'progress', id: data.id, ms }))
      if (!completed) { worker.postMessage({ type: 'cancelled', id: data.id }); return }
      const result = completed.value
      const ms = performance.now() - started
      if (ms >= 250) worker.postMessage({ type: 'performance', id: data.id, ms })
      worker.postMessage({ type: 'analysis', ...result }, pointTransfers(result.points))
      // Yield between diagnostic passes. A newer geometry request supersedes the
      // old hint search instead of waiting behind all of its bisection passes.
      const steps = engine.hintSteps(data, result.analysis)
      const resume = async () => {
        if (latest !== data) return
        try {
          const result = await sliceSteps(steps, () => latest === data,
            ms => worker.postMessage({ type: 'progress', id: data.id, ms }))
          if (result) worker.postMessage({ type: 'hints', id: data.id, hints: result.value })
        } catch (error) { if (latest === data) worker.postMessage({ type: 'error', id: data.id, message: String(error) }) }
      }
      setTimeout(resume, 0)
    } catch (error) {
      worker.postMessage({ type: 'error', id: data.id, message: String(error) })
    }
  }
}
