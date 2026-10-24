import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { CurveScores } from '../src/ui/stars/curveScores'
import { ANALYSIS_IDLE_TIMEOUT } from '../src/core/performance'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: ErrorEvent) => void
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
  emit(data: unknown) { this.onmessage?.({ data }) }
}
beforeEach(() => { vi.useFakeTimers(); FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const setup = () => {
  const g = new Game(); g.state.ward = 4
  const id = g.createDesign('circle', { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .5 } }] })
  return { g, id, cache: new CurveScores(g) }
}

it('does not traverse tool permissions again for completed curve scores', () => {
  const { g, cache } = setup()
  for (const request of g.pendingCurveScores()) expect(g.rememberCurveScore({ ...request, q: 0 })).toBe(true)
  const permissions = vi.spyOn(g, 'isUnlocked')
  for (let i = 0; i < 20; i++) expect(g.pendingCurveScores()).toEqual([])
  expect(permissions).not.toHaveBeenCalled()
  cache.dispose()
})

it('keeps scored works excluded while a required tool is revoked and rechecks edited bodies', () => {
  const g = new Game(); g.state.ward = 4; g.state.research.push('r.rose'); g.invalidate()
  const id = g.createDesign('rose', { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'rose', p: { cx: 0, cy: 0, R: .4, rot: 0, n: 6 } }] })
  const request = g.pendingCurveScores().find(row => row.id === id)!
  expect(request).toBeDefined()
  g.rememberCurveScore({ ...request, q: 17 })
  expect(g.bestCurveP()).toBe(17)
  g.state.research = []; g.invalidate()
  expect(g.pendingCurveScores()).toEqual([])
  expect(g.bestCurveP()).toBe(0)
  g.state.research.push('r.rose'); g.invalidate()
  expect(g.bestCurveP()).toBe(17)
  const edited = { ...g.state.designs[id].doc, shapes: [{ ...g.state.designs[id].doc.shapes[0], p: { cx: 0, cy: 0, R: .5, rot: 0, n: 6 } }] }
  g.saveDesign(id, edited)
  expect(g.pendingCurveScores().map(row => row.id)).toContain(id)
})

it('shares a single in-flight job and adopts only current design revisions', () => {
  const { g, id, cache } = setup()
  cache.start(); cache.start()
  expect(FakeWorker.instances).toHaveLength(1)
  const worker = FakeWorker.instances[0], request = worker.postMessage.mock.calls[0][0].requests[0]
  g.saveDesign(id, { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .6 } }] })
  worker.emit({ result: { ...request, q: 12 } })
  expect(g.pendingCurveScores()).toHaveLength(1)
  worker.emit({ done: true }); vi.runOnlyPendingTimers()
  expect(FakeWorker.instances).toHaveLength(2)
  const next = FakeWorker.instances[1], fresh = next.postMessage.mock.calls[0][0].requests[0]
  next.emit({ result: { ...fresh, q: 0 } }); next.emit({ done: true })
  expect(g.pendingCurveScores()).toEqual([])
  cache.dispose()
})

it('ignores queued replies from a disposed game and supports timeout retry', () => {
  const { g, cache } = setup()
  cache.start()
  const worker = FakeWorker.instances[0], request = worker.postMessage.mock.calls[0][0].requests[0]
  cache.dispose(); worker.emit({ result: { ...request, q: 12 } }); worker.emit({ done: true })
  vi.runOnlyPendingTimers()
  expect(FakeWorker.instances).toHaveLength(1)
  expect(g.pendingCurveScores()).toHaveLength(1)
  cache.start(); vi.advanceTimersByTime(ANALYSIS_IDLE_TIMEOUT)
  expect(cache.error).toBe(true)
  expect(FakeWorker.instances[1].terminate).toHaveBeenCalled()
  cache.retry(); expect(FakeWorker.instances).toHaveLength(3)
  expect(cache.error).toBe(false)
  cache.dispose()
})

it('keeps native Worker failures local and ignores replies queued after completion', () => {
  const { g, cache } = setup()
  cache.start()
  const worker = FakeWorker.instances[0], fail = worker.onerror!, message = worker.onmessage!
  const request = worker.postMessage.mock.calls[0][0].requests[0]
  message({ data: { result: { ...request, q: 0 }, done: true } })
  const revision = cache.snapshot()
  const event = new Event('error', { cancelable: true }) as ErrorEvent
  fail(event)
  message({ data: { error: 'late failure' } })
  expect(event.defaultPrevented).toBe(true)
  expect(cache.error).toBe(false)
  expect(cache.snapshot()).toBe(revision)
  expect(g.pendingCurveScores()).toEqual([])
  vi.runOnlyPendingTimers()
  expect(FakeWorker.instances).toHaveLength(1)
  cache.dispose()
})

it('consumes a current native Worker error and retries with a fresh job', () => {
  const { cache } = setup()
  cache.start()
  const event = new Event('error', { cancelable: true }) as ErrorEvent
  FakeWorker.instances[0].onerror!(event)
  expect(event.defaultPrevented).toBe(true)
  expect(cache.error).toBe(true)
  cache.retry()
  expect(FakeWorker.instances).toHaveLength(2)
  expect(cache.error).toBe(false)
  cache.dispose()
})

it('prioritizes deployed production and avoids a redundant cold curve job after handoff', () => {
  const {g,id,cache}=setup()
  g.state.blueprint.nodes.push({id:'source',type:'sigil',design:id,x:0,y:0})
  cache.watch(true);vi.advanceTimersByTime(500)
  expect(FakeWorker.instances).toHaveLength(0)
  g.productionShape(id)
  for(const request of g.pendingCurveScores())g.rememberCurveScore({...request,q:0})
  vi.advanceTimersByTime(250);expect(FakeWorker.instances).toHaveLength(0)
  cache.dispose()
})

it('starts curve certification after production readiness when curve facts are still missing', () => {
  const {g,id,cache}=setup()
  g.state.blueprint.nodes.push({id:'source',type:'sigil',design:id,x:0,y:0})
  cache.watch(true);vi.advanceTimersByTime(250)
  expect(FakeWorker.instances).toHaveLength(0)
  g.productionShape(id);vi.advanceTimersByTime(250)
  expect(FakeWorker.instances).toHaveLength(1)
  cache.dispose()
})
