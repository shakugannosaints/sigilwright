import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { ANALYSIS_IDLE_TIMEOUT } from '../src/core/performance'
import { computeSummary, summariesFor } from '../src/ui/blueprint/librarySummaries'
import { librarySummariesFor } from '../src/ui/blueprint/librarySummaryClient'

class FakeWorker {
  static all: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: ErrorEvent) => void
  postMessage = vi.fn()
  terminate = vi.fn()
  game?: Game
  constructor() { FakeWorker.all.push(this) }
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); FakeWorker.all = [] })
function setup() {
  vi.useFakeTimers(); vi.stubGlobal('Worker', FakeWorker)
  const g = new Game(), id = g.createDesign('one', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc)
  return { g, id, client: librarySummariesFor(g), cache: summariesFor(g) }
}
function respond(worker: FakeWorker, done = true) {
  const request = worker.postMessage.mock.calls.at(-1)![0]
  if(request.snapshot)worker.game=new Game(deserialize(request.snapshot))
  const game=worker.game!
  const results = request.requests.map((row: { id: string; key: string }) => computeSummary(game, row, false))
  worker.onmessage?.({ data: { seq: request.seq, results, done } })
  return results
}
it('shares one warm Worker across five consumers and batches row notifications', () => {
  const { client, cache, g } = setup(), changed = vi.fn(), off = client.subscribe(changed)
  const releases = Array.from({ length: 5 }, () => client.watch())
  vi.advanceTimersByTime(40)
  expect(FakeWorker.all).toHaveLength(1)
  const worker = FakeWorker.all[0]
  expect(worker.postMessage).toHaveBeenCalledOnce()
  respond(worker); expect(cache.pending(g)).toEqual([]); expect(changed).not.toHaveBeenCalled()
  vi.advanceTimersByTime(100); expect(changed).toHaveBeenCalledOnce()
  releases[0](); vi.advanceTimersByTime(100); expect(worker.terminate).not.toHaveBeenCalled()
  g.createDesign('two', emptyDoc()); client.request(); vi.advanceTimersByTime(40)
  expect(FakeWorker.all).toHaveLength(1); expect(worker.postMessage).toHaveBeenCalledTimes(2)
  respond(worker)
  releases.slice(1).forEach(release => release()); vi.advanceTimersByTime(100)
  expect(worker.terminate).toHaveBeenCalledOnce(); off()
})
it('rejects old-owner messages even for identical keys and clears owner-bound compact rows', () => {
  const { client, cache, g, id } = setup(), release = client.watch()
  vi.advanceTimersByTime(40); const worker = FakeWorker.all[0]
  const request = worker.postMessage.mock.calls[0][0], result = computeSummary(new Game(deserialize(request.snapshot)), request.requests[0], false)
  g.state = deserialize(serialize(g.state)); g.invalidate()
  worker.onmessage?.({ data: { seq: request.seq, results: [result], done: true } })
  expect(cache.current(g, id)).toBeUndefined()
  vi.advanceTimersByTime(40); expect(worker.terminate).toHaveBeenCalledOnce()
  respond(FakeWorker.all[1]); expect(cache.current(g, id)).toBeDefined()
  g.state = deserialize(serialize(g.state)); g.invalidate(); expect(cache.current(g, id)).toBeUndefined()
  release(); vi.advanceTimersByTime(100)
})
it('rejects edited rows and sends the latest missing rows after the active batch', () => {
  const { client, cache, g, id } = setup(), release = client.watch()
  vi.advanceTimersByTime(40); const worker = FakeWorker.all[0]
  g.saveDesign(id, emptyDoc()); client.request()
  respond(worker); expect(cache.current(g, id)).toBeUndefined()
  vi.advanceTimersByTime(40); expect(worker.postMessage).toHaveBeenCalledTimes(2)
  respond(worker); expect(cache.current(g, id)).toBeDefined()
  release(); vi.advanceTimersByTime(100)
})
it('requires explicit retry after timeout and refuses late output', () => {
  const { client, cache, g, id } = setup(), release = client.watch()
  vi.advanceTimersByTime(40); const worker = FakeWorker.all[0]
  vi.advanceTimersByTime(ANALYSIS_IDLE_TIMEOUT)
  expect(client.error).toBe(true); expect(worker.terminate).toHaveBeenCalledOnce()
  respond(worker); expect(cache.current(g, id)).toBeUndefined()
  client.request(); vi.advanceTimersByTime(40); expect(FakeWorker.all).toHaveLength(1)
  client.retry(); vi.advanceTimersByTime(40); respond(FakeWorker.all[1]); expect(cache.current(g, id)).toBeDefined()
  release(); vi.advanceTimersByTime(100)
})
it('contains a library Worker failure and allows an explicit retry', () => {
  const { client, cache, g, id } = setup(), release = client.watch(), before = serialize(g.state)
  vi.advanceTimersByTime(40)
  const worker = FakeWorker.all[0], event = new Event('error', { cancelable: true }) as ErrorEvent
  worker.onerror?.(event)
  expect(event.defaultPrevented).toBe(true)
  expect(client.error).toBe(true)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(cache.current(g, id)).toBeUndefined()
  expect(serialize(g.state)).toBe(before)
  client.retry(); vi.advanceTimersByTime(40); respond(FakeWorker.all[1])
  expect(client.error).toBe(false)
  expect(cache.current(g, id)).toBeDefined()
  release(); vi.advanceTimersByTime(100)
})
it('keeps the no-Worker fallback sliced and cancels before the next allocation', () => {
  const { client, g, cache } = setup(); vi.stubGlobal('Worker', undefined)
  g.createDesign('two', emptyDoc())
  const release = client.watch(); vi.advanceTimersByTime(40)
  expect(cache.pending(g).length).toBeGreaterThan(0)
  vi.advanceTimersByTime(10); expect(cache.pending(g)).toEqual([])
  g.createDesign('three', emptyDoc()); const analyze=vi.spyOn(g,'analyzeDoc')
  client.request(); release(); vi.advanceTimersByTime(100)
  expect(analyze).not.toHaveBeenCalled(); expect(cache.pending(g)).toHaveLength(1)
})

it('bounds batches and reuses the warm snapshot until an edit changes its context', () => {
  const {client,g,cache}=setup()
  for(let i=0;i<6;i++)g.createDesign(`extra-${i}`,emptyDoc())
  const release=client.watch();vi.advanceTimersByTime(40)
  const worker=FakeWorker.all[0],first=worker.postMessage.mock.calls[0][0]
  expect(first.requests).toHaveLength(4);expect(first.snapshot).toBeDefined()
  respond(worker);vi.advanceTimersByTime(40)
  const next=worker.postMessage.mock.calls[1][0]
  expect(next.requests).toHaveLength(3);expect(next.snapshot).toBeUndefined()
  const id=next.requests[0].id;g.saveDesign(id,addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.3}).doc);client.request()
  respond(worker);vi.advanceTimersByTime(40)
  expect(worker.postMessage.mock.calls[2][0].snapshot).toBeDefined()
  respond(worker);expect(cache.pending(g)).toEqual([])
  release();vi.advanceTimersByTime(100)
})

it('unions scoped leases without analyzing other saved drawings', () => {
  const {client,g,cache,id}=setup(), second=g.createDesign('two',emptyDoc()), hidden=g.createDesign('hidden',emptyDoc())
  const releaseOne=client.watch([id]),releaseTwo=client.watch([second,id]),releaseEmpty=client.watch([])
  vi.advanceTimersByTime(40)
  const worker=FakeWorker.all[0]
  expect(worker.postMessage.mock.calls[0][0].requests.map((row:{id:string})=>row.id)).toEqual([id,second])
  respond(worker);vi.advanceTimersByTime(200)
  expect(cache.pending(g).map(row=>row.id)).toEqual([hidden])
  expect(worker.postMessage).toHaveBeenCalledOnce()
  releaseOne();releaseTwo();releaseEmpty();vi.advanceTimersByTime(100)
})

it('prioritizes a visible drawing and interrupts an unrelated catalog batch', () => {
  const {client,g,cache}=setup()
  for(let i=0;i<6;i++)g.createDesign(`extra-${i}`,emptyDoc())
  const releaseCatalog=client.watch();vi.advanceTimersByTime(40)
  const stale=FakeWorker.all[0],target=g.state.designOrder.at(-1)!
  const releaseVisible=client.watch([target]);vi.advanceTimersByTime(40)
  expect(stale.terminate).toHaveBeenCalledOnce()
  respond(stale);expect(cache.current(g,target)).toBeUndefined()
  const worker=FakeWorker.all[1]
  expect(worker.postMessage.mock.calls[0][0].requests[0].id).toBe(target)
  respond(worker);expect(cache.current(g,target)).toBeDefined()
  releaseVisible();releaseCatalog();vi.advanceTimersByTime(100)
})

it('cancels work after its last scoped request is released while another lease stays mounted', () => {
  const {client,id,cache,g}=setup()
  const releaseEmpty=client.watch([]),release=client.watch([id])
  vi.advanceTimersByTime(40);const worker=FakeWorker.all[0]
  release();expect(worker.terminate).toHaveBeenCalledOnce()
  respond(worker);expect(cache.current(g,id)).toBeUndefined()
  vi.advanceTimersByTime(200);expect(FakeWorker.all).toHaveLength(1)
  releaseEmpty();vi.advanceTimersByTime(100)
})
