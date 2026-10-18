import { PreviewEngine, type PreviewReply, type PreviewRequest } from './preview'
import { sliceSteps } from '../../core/steps'

export type HintsReply = { type: 'progress'; id: number } | Extract<PreviewReply, { type: 'hints' | 'error' }>

export function installHintsWorker() {
  const engine = new PreviewEngine()
  let latest: PreviewRequest | undefined
  const post = (reply: HintsReply) => self.postMessage(reply)
  self.onmessage = async ({ data }: MessageEvent<PreviewRequest>) => {
    latest = data
    try {
      const base = engine.hintBase(data)
      const result = await sliceSteps(engine.hintSteps(data, base), () => latest === data,
        () => post({ type: 'progress', id: data.id }))
      if (result) post({ type: 'hints', id: data.id, hints: result.value })
    } catch (error) { if (latest === data) post({ type: 'error', id: data.id, message: String(error) }) }
  }
}
