import { PreviewEngine, type PreviewReply, type PreviewRequest } from './preview'

const worker = self as unknown as { onmessage: (e: MessageEvent<PreviewRequest>) => void; postMessage(reply: PreviewReply, transfer?: Transferable[]): void }
const engine = new PreviewEngine()
worker.onmessage = ({ data }) => {
  try {
    const result = engine.compute(data)
    worker.postMessage({ type: 'analysis', ...result }, [result.points.xy.buffer, result.points.offsets.buffer, result.points.ids.buffer])
    // Hints can arrive later; geometry and input do not wait for the looser pass.
    worker.postMessage({ type: 'hints', id: data.id, hints: engine.hints(data, result.analysis) })
  } catch (error) {
    worker.postMessage({ type: 'error', id: data.id, message: String(error) })
  }
}
