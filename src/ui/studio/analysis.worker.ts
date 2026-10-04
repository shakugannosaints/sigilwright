import { PreviewEngine, type PreviewReply, type PreviewRequest } from './preview'

const worker = self as unknown as { onmessage: (e: MessageEvent<PreviewRequest>) => void; postMessage(reply: PreviewReply, transfer?: Transferable[]): void }
const engine = new PreviewEngine()
let latest: PreviewRequest | undefined
worker.onmessage = ({ data }) => {
  latest = data
  try {
    const result = engine.compute(data)
    worker.postMessage({ type: 'analysis', ...result }, [result.points.xy.buffer, result.points.offsets.buffer, result.points.ids.buffer])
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
