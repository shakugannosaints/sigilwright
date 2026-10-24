import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'
import { EconomicPreviewClient, type EconomicPreviewDesired } from '../src/ui/studio/economicPreviewClient'
import { economicDetail, economicPreview, economicVersion } from '../src/ui/sigil/economicPreview'
import type { EconomicPreviewRequest } from '../src/ui/studio/economicPreviewEngine'
import { DisplayActivity } from '../src/ui/kit/DisplayActivity'
import { useEconomicPreview } from '../src/ui/studio/useEconomicPreview'
import { ANALYSIS_IDLE_TIMEOUT } from '../src/core/performance'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: ErrorEvent) => void
  postMessage = vi.fn<(request: EconomicPreviewRequest) => void>()
  terminate = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
  emit(data: unknown) { this.onmessage?.({ data }) }
}
const disposers: (() => void)[] = []
beforeEach(() => { vi.useFakeTimers(); FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker) })
afterEach(() => { for (const off of disposers.splice(0)) off(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const desired = (g: Game, radius = .5): EconomicPreviewDesired => {
  const doc = { nextSeq: 2,
    shapes: [{ id: 's1', seq: 1, prim: 'sub', p: { did: 2, cx: 0, cy: 0, r: radius } }] }
  const context = economicVersion(g, doc)
  return { key: `${context}|d1|${JSON.stringify(doc)}`, context, doc, id: 'd1' }
}
const setup = () => {
  const g = new Game(), client = new EconomicPreviewClient(g)
  const off = client.subscribe(vi.fn()); disposers.push(off)
  const want = desired(g); client.request(want); vi.advanceTimersByTime(80)
  const worker = FakeWorker.instances.at(-1)!, request = worker.postMessage.mock.calls[0][0]
  return { g, client, off, want, worker, request }
}

it('keeps the Worker warm and sends the snapshot only for its first request', () => {
  const { g, client, want, worker, request } = setup(), before = serialize(g.state)
  expect(typeof request.snapshot).toBe('string')
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)?.error).toBeUndefined()
  const next = desired(g, .6); client.request(next); vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(worker.terminate).not.toHaveBeenCalled()
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  expect(worker.postMessage.mock.calls[1][0].snapshot).toBeUndefined()
  expect(serialize(g.state)).toBe(before)
})

it('seeds a saved amplifier with prepared geometry without solving it again on the input thread', () => {
  const g = new Game(), doc = { nextSeq: 2, shapes: [
    { id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .7 } },
  ] }, id = g.createDesign('增幅阵', doc)
  g.analysisFor(id)
  const before = serialize(g.state), analysis = vi.spyOn(g, 'analyzeDoc'), client = new EconomicPreviewClient(g)
  disposers.push(client.subscribe(vi.fn()))
  const want = { key: 'saved-amplifier', context: economicVersion(g, doc), doc, id }
  client.request(want); vi.advanceTimersByTime(80)
  const request = FakeWorker.instances[0].postMessage.mock.calls[0][0]
  expect(request.geometry?.id).toBe(id)
  expect(request.geometry?.preview.analysis.kind).toBe('amplifier')
  expect(request.snapshot).toBeDefined()
  expect(g.peekAnalysis(id)).toBeDefined()
  expect(analysis).not.toHaveBeenCalled()
  expect(serialize(g.state)).toBe(before)
})

it('does not transfer a nested root that the economic reference graph cannot reuse', () => {
  const g = new Game(); g.state.ward = 3; g.state.research.push('r.sub'); g.invalidate()
  const child = g.createDesign('内环', { nextSeq: 2, shapes: [
    { id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .7 } },
  ] })
  const doc = { nextSeq: 2, shapes: [
    { id: 's1', seq: 1, prim: 'sub', p: { cx: 0, cy: 0, r: .5, rot: 0, did: Number(child.slice(1)) } },
  ] }, id = g.createDesign('嵌套增幅阵', doc)
  g.analysisFor(id)
  const client = new EconomicPreviewClient(g)
  disposers.push(client.subscribe(vi.fn()))
  client.request({ key: 'nested-amplifier', context: economicVersion(g, doc), doc, id }); vi.advanceTimersByTime(80)
  const request = FakeWorker.instances[0].postMessage.mock.calls[0][0]
  expect(request.snapshot).toBeDefined(); expect(request.geometry).toBeUndefined()
})

it('coalesces edits into the latest draft and refuses superseded and duplicate replies', () => {
  const { g, client, want, worker, request } = setup()
  client.request(desired(g, .6)); vi.advanceTimersByTime(40)
  const latest = desired(g, .7); client.request(latest)
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)).toBeUndefined()
  expect(client.current(latest.key)).toBeUndefined()
  expect(worker.postMessage.mock.calls[1][0]).toEqual({ cancel: request.seq })
  vi.advanceTimersByTime(79); expect(worker.postMessage).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(1); expect(worker.postMessage).toHaveBeenCalledTimes(3)
  const next = worker.postMessage.mock.calls[2][0]
  expect(next.doc).toEqual(latest.doc)
  worker.emit({ seq: request.seq, error: true })
  expect(client.current(latest.key)).toBeUndefined()
  worker.emit({ seq: next.seq, economy: undefined })
  expect(client.current(latest.key)).toEqual({ key: latest.key, economy: undefined })
})

it('rejects changed references before the next render, then refreshes the same Worker', () => {
  const { g, client, want, worker, request } = setup()
  expect(g.createDesign('new', { nextSeq: 1, shapes: [] })).toBe('d2')
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)).toBeUndefined()
  const latest = desired(g); client.request(latest)
  expect(worker.terminate).not.toHaveBeenCalled()
  vi.advanceTimersByTime(80)
  const replacement = worker, next = replacement.postMessage.mock.calls[1][0]
  expect(typeof next.snapshot).toBe('string')
  worker.emit({ seq: request.seq, error: true })
  replacement.emit({ seq: next.seq, economy: undefined })
  expect(client.current(latest.key)?.error).toBeUndefined()
  expect(client.current(latest.key)).toBeDefined()
})

it('accepts an in-flight result after an unrelated library edit without submitting it again', () => {
  const { g, client, want, worker, request } = setup()
  g.state.nextId = 20; g.createDesign('unrelated', { nextSeq: 1, shapes: [] })
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)).toBeDefined()
  const next = desired(g); expect(next.key).toBe(want.key)
  client.request(next); vi.advanceTimersByTime(80)
  expect(worker.postMessage).toHaveBeenCalledOnce(); expect(worker.terminate).not.toHaveBeenCalled()
})

it('keeps only the latest changed references behind the in-flight job', () => {
  const { g, client, worker, request } = setup()
  g.createDesign('referenced', { nextSeq: 1, shapes: [] })
  const next = desired(g); client.request(next); vi.advanceTimersByTime(80)
  expect(worker.postMessage).toHaveBeenCalledOnce()
  worker.emit({ seq: request.seq, economy: undefined }); vi.advanceTimersByTime(1)
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  expect(worker.postMessage.mock.calls[1][0].snapshot).toBeDefined()
  expect(worker.terminate).not.toHaveBeenCalled()
})

it('renews the idle watchdog when a slow solve reports progress', () => {
  const { client, want, worker, request } = setup()
  vi.advanceTimersByTime(ANALYSIS_IDLE_TIMEOUT - 1)
  worker.emit({ seq: request.seq, performanceMs: 500 })
  vi.advanceTimersByTime(2)
  expect(worker.terminate).not.toHaveBeenCalled()
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)?.error).toBeUndefined()
})

it('isolates replacement Games, disabled previews and unmounted clients', () => {
  const { client, off, want, worker, request } = setup()
  client.request(undefined)
  expect(worker.terminate).toHaveBeenCalledOnce()
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)).toBeUndefined()
  client.request(want); vi.advanceTimersByTime(80)
  const remounted = FakeWorker.instances[1], current = remounted.postMessage.mock.calls[0][0]
  off(); remounted.emit({ seq: current.seq, economy: undefined })
  expect(remounted.terminate).toHaveBeenCalledOnce()
  expect(client.current(want.key)).toBeUndefined()
  const replacement = setup()
  expect(replacement.want.key).toBe(want.key)
  expect(replacement.client.current(want.key)).toBeUndefined()
})

it('cancels changed economic contexts while keeping the saved library unchanged', () => {
  const { g, client, worker, request } = setup(), designs = g.designsKey()
  g.state.flags['legacy.subDepth'] = 5; g.invalidate()
  const latest = desired(g); client.request(latest)
  expect(g.designsKey()).toBe(designs)
  expect(worker.terminate).toHaveBeenCalledOnce()
  worker.emit({ seq: request.seq, economy: undefined })
  vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(2)
  expect(typeof FakeWorker.instances[1].postMessage.mock.calls[0][0].snapshot).toBe('string')
})

it('finishes one geometry job across income changes, then delivers only the latest economic snapshot', () => {
  const { g, client, want, worker, request } = setup()
  g.state.upgrades['u.aff.fire'] = 1; g.invalidate()
  const context = economicVersion(g, want.doc), next = { ...want, context, key: `${context}|d1|${JSON.stringify(want.doc)}` }
  expect(context).not.toBe(want.context)
  client.request(next); vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(worker.terminate).not.toHaveBeenCalled()
  expect(worker.postMessage).toHaveBeenCalledOnce()
  worker.emit({ seq: request.seq, economy: undefined })
  expect(client.current(want.key)).toBeUndefined()
  vi.advanceTimersByTime(1)
  const latest = worker.postMessage.mock.calls[1][0]
  expect(typeof latest.snapshot).toBe('string')
  worker.emit({ seq: latest.seq, economy: undefined })
  expect(client.current(next.key)).toBeDefined()
  expect(FakeWorker.instances).toHaveLength(1)
})

it('times out a stuck job and lets a subsequent edit create a fresh Worker', () => {
  const { g, client, want, worker } = setup()
  vi.advanceTimersByTime(ANALYSIS_IDLE_TIMEOUT)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(client.current(want.key)?.error).toBe(true)
  const latest = desired(g, .8); client.request(latest); vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(2)
  expect(typeof FakeWorker.instances[1].postMessage.mock.calls[0][0].snapshot).toBe('string')
})

it('recovers from a failed obsolete job without losing the latest draft', () => {
  const { g, client, worker } = setup()
  const latest = desired(g, .8); client.request(latest)
  const event = new Event('error', { cancelable: true }) as ErrorEvent
  worker.onerror?.(event); vi.advanceTimersByTime(80)
  expect(event.defaultPrevented).toBe(true)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(client.current(latest.key)).toBeUndefined()
  expect(FakeWorker.instances).toHaveLength(2)
  expect(FakeWorker.instances[1].postMessage.mock.calls[0][0].doc).toEqual(latest.doc)
})

it('keeps an economic Worker failure local and preserves the player state', () => {
  const { g, client, want, worker } = setup(), before = serialize(g.state)
  const event = new Event('error', { cancelable: true }) as ErrorEvent
  worker.onerror?.(event)
  expect(event.defaultPrevented).toBe(true)
  expect(client.current(want.key)?.error).toBe(true)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(serialize(g.state)).toBe(before)
})

it('keeps the existing no-Worker fallback read-only and equivalent', () => {
  vi.stubGlobal('Worker', undefined)
  const g = new Game(), client = new EconomicPreviewClient(g), want = desired(g)
  disposers.push(client.subscribe(vi.fn()))
  const before = serialize(g.state)
  client.request(want); vi.advanceTimersByTime(80)
  expect(client.current(want.key)).toEqual({ key: want.key, ...economicDetail(g, want.doc, want.id) })
  expect(client.current(want.key)?.economy).toEqual(economicPreview(g, want.doc, want.id))
  expect(serialize(g.state)).toBe(before)
})

it('does not inspect economic context or schedule preview work in hidden display panels', () => {
  const g = new Game(), doc = desired(g).doc
  g.state.research.push('r.sub'); g.invalidate()
  const context = vi.spyOn(g, 'economicContextKey')
  function Probe() { const preview = useEconomicPreview(g, doc, 'd1'); return createElement('output', null, String(preview.pending)) }
  expect(renderToStaticMarkup(createElement(DisplayActivity, { active: false, children: createElement(Probe) })))
    .toContain('false')
  expect(context).not.toHaveBeenCalled()
  expect(FakeWorker.instances).toHaveLength(0)
})

it('rejects a stale saved baseline after the draft removed its reference, on the same warm Worker', () => {
  const g = new Game(), child = g.createDesign('child', { nextSeq: 1, shapes: [] })
  const id = g.createDesign('base', { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'sub', p: { did: +child.slice(1), cx: 0, cy: 0, r: .5 } }] })
  const doc = { nextSeq: 1, shapes: [] }
  const want = () => {
    const context = economicVersion(g, doc, id)
    return { key: `${context}|${id}|${JSON.stringify(doc)}`, context, doc, id, compare: true }
  }
  const client = new EconomicPreviewClient(g)
  disposers.push(client.subscribe(vi.fn()))
  const first = want(); client.request(first); vi.advanceTimersByTime(80)
  const worker = FakeWorker.instances[0], request = worker.postMessage.mock.calls[0][0]
  expect(request.compare).toBe(true)
  g.saveDesign(child, { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .6 } }] })
  worker.emit({ seq: request.seq, economy: undefined, baseline: {} })
  expect(client.current(first.key)).toBeUndefined()
  const next = want(); client.request(next); vi.advanceTimersByTime(80)
  expect(FakeWorker.instances).toHaveLength(1)
  const replacement = worker.postMessage.mock.calls[1][0]
  expect(replacement.snapshot).toBeDefined()
  worker.emit({ seq: replacement.seq, economy: undefined, baseline: {} })
  expect(client.current(next.key)?.baseline).toEqual({})
})

it('still requests the saved nested baseline when the current draft has no references', () => {
  const g = new Game(), id = g.createDesign('base', desired(g).doc)
  g.state.research.push('r.sub'); g.invalidate()
  function Probe() { return createElement('output', null, String(useEconomicPreview(g, { nextSeq: 1, shapes: [] }, id, true, true).pending)) }
  expect(renderToStaticMarkup(createElement(Probe))).toContain('true')
})
