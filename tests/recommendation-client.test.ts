import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { recommendationContext, type RecommendationResult } from '../src/ui/codex/recommendationEngine'
import { requestRecommendation } from '../src/ui/codex/recommendationClient'

class FakeWorker {
  static latest: FakeWorker
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: { preventDefault: () => void }) => void
  onmessageerror?: () => void
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.latest = this }
  reply(data: unknown) { this.onmessage?.({ data }) }
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
const target = { kind: 'generator' as const, elements: ['fire' as const] }
function search() {
  vi.stubGlobal('Worker', FakeWorker)
  const g = new Game(), abort = new AbortController(), progress = vi.fn()
  const promise = requestRecommendation(g, target, abort.signal, progress), worker = FakeWorker.latest
  const result: RecommendationResult = { context: recommendationContext(g), target, candidates: [], tested: 1, elapsedMs: 1 }
  return { g, abort, promise, worker, result, progress }
}

it('returns only native results for the matching owner/context, then releases the worker', async () => {
  const { promise, worker, result, progress } = search()
  worker.reply({ tested: 2 }); expect(progress).toHaveBeenCalledWith(2)
  worker.reply({ result })
  await expect(promise).resolves.toBe(result)
  expect(worker.terminate).toHaveBeenCalledOnce()
  worker.reply({ tested: 3 }); expect(progress).toHaveBeenCalledTimes(1)
})
it('cancels and ignores late results', async () => {
  const { abort, promise, worker, result } = search()
  const check = expect(promise).rejects.toThrow('recommend.cancelled')
  abort.abort(); worker.reply({ result })
  await check
  expect(worker.terminate).toHaveBeenCalledOnce()
})
it.each(['owner', 'capabilities'] as const)('rejects a late reply after changing %s', async change => {
  const { g, promise, worker, result } = search()
  if (change === 'owner') g.state = new Game().state
  else { g.state.rules['st.chamber'] = 'mastered'; g.invalidate() }
  worker.reply({ result })
  await expect(promise).rejects.toThrow('recommend.stale')
  expect(worker.terminate).toHaveBeenCalledOnce()
})
it.each(['startup', 'runtime', 'message', 'timeout', 'unsupported'] as const)('handles %s failure without a main-thread search', async failure => {
  vi.useFakeTimers()
  if (failure === 'startup' || failure === 'unsupported') {
    vi.stubGlobal('Worker', failure === 'unsupported' ? undefined : class { constructor() { throw new Error('denied') } })
    await expect(requestRecommendation(new Game(), target, new AbortController().signal, () => {})).rejects.toThrow(failure === 'unsupported' ? 'recommend.unsupported' : 'recommend.error')
    return
  }
  const { promise, worker } = search(), check = expect(promise).rejects.toThrow(failure === 'timeout' ? 'recommend.timeout' : 'recommend.error')
  if (failure === 'runtime') worker.onerror?.({ preventDefault: () => {} })
  if (failure === 'message') worker.onmessageerror?.()
  if (failure === 'timeout') vi.advanceTimersByTime(30_001)
  await check
  expect(worker.terminate).toHaveBeenCalledOnce()
})
