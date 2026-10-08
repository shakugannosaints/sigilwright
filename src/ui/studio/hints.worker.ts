import { PreviewEngine, type PreviewReply, type PreviewRequest } from './preview'

export type HintsReply = { type: 'progress'; id: number } | Extract<PreviewReply, { type: 'hints' | 'error' }>

export function installHintsWorker() {
  const engine = new PreviewEngine()
  let latest: PreviewRequest | undefined
  const post = (reply: HintsReply) => self.postMessage(reply)
  self.onmessage = ({ data }: MessageEvent<PreviewRequest>) => {
    latest = data
    try {
      const base = engine.hintBase(data), steps = engine.hintSteps(data, base)
      const resume = () => {
        if (latest !== data) return
        try {
          post({ type: 'progress', id: data.id })
          const step = steps.next()
          if (step.done) post({ type: 'hints', id: data.id, hints: step.value })
          else setTimeout(resume, 0)
        } catch (error) { post({ type: 'error', id: data.id, message: String(error) }) }
      }
      setTimeout(resume, 0)
    } catch (error) { post({ type: 'error', id: data.id, message: String(error) }) }
  }
}
