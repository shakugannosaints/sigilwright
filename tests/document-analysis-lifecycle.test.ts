import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { ANALYSIS_IDLE_TIMEOUT } from '../src/core/performance'
import { packPreview } from '../src/ui/studio/preview'
import { useDocumentAnalysis } from '../src/ui/studio/useDocumentAnalysis'

// The hook only needs one state slot and one effect; keep lifecycle assertions in
// the Node suite without introducing a browser DOM or a second React renderer.
const hook = vi.hoisted(() => ({ state: undefined as unknown, effect: undefined as (() => void | (() => void)) | undefined }))
vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(),
  useState: () => [hook.state, (value: unknown) => { hook.state = value }],
  useEffect: (effect: () => void | (() => void)) => { hook.effect = effect },
}))

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: ErrorEvent) => void
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
  emit(data: unknown) { this.onmessage?.({ data }) }
}
const doc = { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .5 } }] }
let cleanup: void | (() => void)
beforeEach(() => { vi.useFakeTimers(); hook.state = undefined; hook.effect = undefined; FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker) })
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); vi.unstubAllGlobals() })
const start = (g: Game) => { expect(useDocumentAnalysis(g, doc)).toBeUndefined(); cleanup = hook.effect!(); return FakeWorker.instances.at(-1)! }

it('isolates a completed local analysis between Games even when their keys match', () => {
  const first = new Game(), second = new Game(), worker = start(first)
  worker.emit({ type: 'analysis', ...packPreview(1, first.analyzeDoc(doc)) })
  expect(useDocumentAnalysis(first, doc)).toBeDefined()
  cleanup?.()
  expect(second.geometryContextKey()).toBe(first.geometryContextKey())
  expect(second.designsKey()).toBe(first.designsKey())
  start(second)
  expect(FakeWorker.instances).toHaveLength(2)
})

it('rejects a reply after the Game state owner changes without a key change', () => {
  const g = new Game(), worker = start(g), result = packPreview(1, g.analyzeDoc(doc))
  g.state = new Game().state
  worker.emit({ type: 'analysis', ...result })
  expect(hook.state).toBeUndefined()
  expect(worker.terminate).toHaveBeenCalled()
})

it('renews the idle watchdog on progress and releases failed jobs immediately', () => {
  const worker = start(new Game())
  vi.advanceTimersByTime(ANALYSIS_IDLE_TIMEOUT - 1)
  worker.emit({ type: 'progress', id: 1, ms: 100 })
  vi.advanceTimersByTime(2)
  expect(worker.terminate).not.toHaveBeenCalled()
  worker.emit({ type: 'error', id: 1, message: 'failed' })
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  expect(hook.state).toBeUndefined()
})
