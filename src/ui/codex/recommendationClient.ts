import type { Game } from '../../core/economy/game'
import { recommendationContext, recommendationSnapshot, type RecommendationResult, type RecommendationTarget } from './recommendationEngine'

export interface RecommendationRequest { snapshot: string; target: RecommendationTarget }
export type RecommendationReply = { tested: number } | { result: RecommendationResult } | { error: true }

/** One explicit, disposable search. Every exit terminates its independent compute Worker. */
export function requestRecommendation(g: Game, target: RecommendationTarget, signal: AbortSignal, progress: (tested: number) => void): Promise<RecommendationResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('recommend.cancelled')); return }
    if (typeof Worker === 'undefined') { reject(new Error('recommend.unsupported')); return }
    const owner = g.state, context = recommendationContext(g)
    let worker: Worker | undefined, timer: ReturnType<typeof setTimeout> | undefined, settled = false
    const finish = (result?: RecommendationResult, error = 'recommend.error') => {
      if (settled) return
      settled = true; clearTimeout(timer); signal.removeEventListener('abort', abort); worker?.terminate()
      if (!result) reject(new Error(error))
      else if (g.state !== owner || recommendationContext(g) !== context || result.context !== context) reject(new Error('recommend.stale'))
      else resolve(result)
    }
    const abort = () => finish(undefined, 'recommend.cancelled')
    signal.addEventListener('abort', abort, { once: true })
    try {
      worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'recommendation' })
      worker.onmessage = ({ data }: MessageEvent<RecommendationReply>) => {
        if (settled) return
        if ('tested' in data) progress(data.tested)
        else if ('result' in data) finish(data.result)
        else finish()
      }
      worker.onerror = event => { event.preventDefault(); finish() }
      worker.onmessageerror = () => finish()
      timer = setTimeout(() => finish(undefined, 'recommend.timeout'), 30_000)
      worker.postMessage({ snapshot: recommendationSnapshot(g), target } satisfies RecommendationRequest)
    } catch { finish() }
  })
}
