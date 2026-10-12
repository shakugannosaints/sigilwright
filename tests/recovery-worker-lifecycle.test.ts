import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'
import { recoveryEstimatesFor, type RecoveryContext } from '../src/ui/shell/recoveryEstimates'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
  emit(data: unknown) { this.onmessage?.({ data }) }
}
const disposers: (() => void)[] = []
beforeEach(() => { vi.useFakeTimers(); FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker) })
afterEach(() => { for (const off of disposers.splice(0)) off(); vi.useRealTimers(); vi.unstubAllGlobals() })
const context = (g: Game, key = 'target:true:1'): RecoveryContext => ({ stats: g.stats, flow: g.flow, key })
const setup = () => {
  const g = new Game(), service = recoveryEstimatesFor(g, 'reforge')
  const off = service.subscribe(vi.fn()); disposers.push(off)
  const want = context(g); service.request(want); vi.advanceTimersByTime(80)
  const worker = FakeWorker.instances[FakeWorker.instances.length - 1]
  const request = worker.postMessage.mock.calls[0][0]
  return { g, service, off, want, worker, request }
}

it('shares the panel and confirmation job and keeps it running until the last subscriber leaves', () => {
  const { g, service, off, want, worker, request } = setup()
  const before = serialize(g.state)
  const confirmation = recoveryEstimatesFor(g, 'reforge')
  expect(confirmation).toBe(service)
  const close = confirmation.subscribe(vi.fn()); disposers.push(close)
  confirmation.request({ ...want }); vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(worker.postMessage).toHaveBeenCalledTimes(1)
  off(); expect(worker.terminate).not.toHaveBeenCalled()
  worker.emit({ id: request.id, seconds: 12, missing: [] })
  expect(confirmation.pending(want)).toBe(false)
  expect(confirmation.estimate(want)?.seconds).toBe(12)
  expect(serialize(g.state)).toBe(before)
  close(); expect(worker.terminate).toHaveBeenCalledOnce()
})

it('keeps forecasts for different reset layers independent', () => {
  const { g, service, want } = setup()
  const ascent = recoveryEstimatesFor(g, 'ascend')
  expect(ascent).not.toBe(service)
  disposers.push(ascent.subscribe(vi.fn()))
  ascent.request(want); vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(2)
  expect(FakeWorker.instances[0].postMessage.mock.calls[0][0].layer).toBe('reforge')
  expect(FakeWorker.instances[1].postMessage.mock.calls[0][0].layer).toBe('ascend')
})

it('cancels changed economic contexts and rejects their queued replies', () => {
  const { g, service, want, worker, request } = setup()
  g.invalidate('flow')
  const current = context(g); service.request(current)
  expect(worker.terminate).toHaveBeenCalledOnce()
  worker.emit({ id: request.id, seconds: 999 })
  expect(service.estimate(want)).toBeUndefined()
  vi.advanceTimersByTime(80)
  const next = FakeWorker.instances[1], nextRequest = next.postMessage.mock.calls[0][0]
  next.emit({ id: nextRequest.id, seconds: Infinity, missing: ['fire', 42] })
  expect(service.pending(current)).toBe(false)
  expect(service.estimate(current)?.missing).toEqual(['fire'])
  expect(service.estimate(want)).toBeUndefined()
})

it('finishes one payout bucket then computes only the latest requested bucket', () => {
  const { g, service, worker, request } = setup()
  service.request(context(g, 'target:true:2'))
  const latest = context(g, 'target:true:3'); service.request(latest)
  expect(worker.terminate).not.toHaveBeenCalled()
  worker.emit({ id: request.id, seconds: 20 })
  expect(service.pending(latest)).toBe(true)
  expect(service.estimate(latest)?.seconds).toBe(20)
  vi.advanceTimersByTime(200)
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  worker.emit({ id: worker.postMessage.mock.calls[1][0].id, seconds: 10 })
  expect(service.pending(latest)).toBe(false)
})

it('isolates replaced games and ignores replies after the last subscriber leaves', () => {
  const { service, off, want, worker, request } = setup()
  off()
  worker.emit({ id: request.id, seconds: 999 })
  expect(service.estimate(want)).toBeUndefined()
  const next = setup()
  expect(next.service).not.toBe(service)
  expect(next.service.pending(next.want)).toBe(true)
  expect(next.service.estimate(next.want)).toBeUndefined()
})

it('preserves completed forecasts across remount and permits retry after timeout', () => {
  const { g, service, off, want, worker, request } = setup()
  worker.emit({ id: request.id, seconds: 5 }); off()
  const remount = service.subscribe(vi.fn()); disposers.push(remount)
  service.request(want); vi.advanceTimersByTime(100)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(service.pending(want)).toBe(false)
  service.request(context(g, 'target:true:2')); vi.advanceTimersByTime(30080)
  expect(service.error).toBe(true)
  expect(FakeWorker.instances[1].terminate).toHaveBeenCalledOnce()
  service.retry(); vi.advanceTimersByTime(80)
  expect(service.error).toBe(false)
  expect(FakeWorker.instances).toHaveLength(3)
})

it.each(['error', 'timeout'])('continues the latest payout bucket after an obsolete job %s', failure => {
  const { g, service, worker, request } = setup()
  const latest = context(g, 'target:true:3')
  service.request(context(g, 'target:true:2')); service.request(latest)
  if (failure === 'error') worker.onerror?.()
  else vi.advanceTimersByTime(30000)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(service.error).toBe(false)
  expect(service.pending(latest)).toBe(true)
  worker.emit({ id: request.id, seconds: 999 })
  expect(service.estimate(latest)).toBeUndefined()
  vi.advanceTimersByTime(80)
  const replacement = FakeWorker.instances[1], next = replacement.postMessage.mock.calls[0][0]
  replacement.emit({ id: next.id, seconds: 4 })
  expect(service.pending(latest)).toBe(false)
  expect(service.estimate(latest)?.seconds).toBe(4)
})

it('uses owner and semantic tokens without asking the UI to read a live graph', () => {
  const { g, service, worker, request } = setup()
  const want = { owner: g.state, semantic: 'context-a', key: 'target:true:1' }
  service.request(want); vi.advanceTimersByTime(80)
  const next = FakeWorker.instances.at(-1)!, job = next.postMessage.mock.calls[0][0]
  worker.emit({ id: request.id, seconds: 999 })
  expect(service.estimate(want)).toBeUndefined()
  next.emit({ id: job.id, seconds: 7 })
  expect(service.estimate(want)?.seconds).toBe(7)
  const replaced = { owner: { ...g.state }, semantic: 'context-a', key: want.key }
  service.request(replaced)
  expect(service.estimate(replaced)).toBeUndefined()
})
