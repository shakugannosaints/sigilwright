import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { blueprintPreviewKey, cachedBlueprintDisplay, unpackBlueprintPreview } from '../src/ui/blueprint/blueprintPreview'
import { BlueprintPreviewEngine, type BlueprintPreviewRequest } from '../src/ui/blueprint/blueprintPreviewEngine'
import { BlueprintPreviewClient } from '../src/ui/blueprint/blueprintPreviewClient'
import { ANALYSIS_IDLE_TIMEOUT } from '../src/core/performance'

const drawing = (r = .6) => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: r, rot: 0 }).doc
const setupGame = () => {
  const g = new Game(), id = g.createDesign('source', drawing())
  const node = g.addNode('sigil', 0, 0, id)!
  g.connect(node, 'fire', 'n1', 'in')
  return { g, id, node }
}
class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  postMessage = vi.fn<(r: BlueprintPreviewRequest) => void>()
  terminate = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
  emit(data: unknown) { this.onmessage?.({ data }) }
}
const disposers: (() => void)[] = []
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('Worker', FakeWorker); FakeWorker.instances = [] })
afterEach(() => { for (const off of disposers.splice(0)) off(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const setupClient = () => {
  const { g, id, node } = setupGame(), client = new BlueprintPreviewClient(g)
  const off = client.subscribe(vi.fn()); disposers.push(off)
  const key = blueprintPreviewKey(g); client.request(key); vi.advanceTimersByTime(40)
  const worker = FakeWorker.instances[0], request = worker.postMessage.mock.calls[0][0]
  return { g, id, node, client, worker, request, key, off }
}

it('computes canonical delivery on an isolated snapshot, preserves Decimal channels and never edits live state', () => {
  const { g, node } = setupGame(), snapshot = serialize(g.state)
  const response = new BlueprintPreviewEngine().evaluate({ seq: 1, key: blueprintPreviewKey(g), snapshot })
  expect(serialize(g.state)).toBe(snapshot)
  const cloned = structuredClone(response.preview!)
  cloned.nodes[0][1].info.extreme = '1e1000'
  const display = unpackBlueprintPreview(cloned)
  expect(new Decimal(display.nodes.get(cloned.nodes[0][0])!.info.extreme).eq('1e1000')).toBe(true)
  for (const [id, flow] of g.flow.links) for (const e of Object.keys(flow))
    expect(new Decimal(display.links.get(id)![e as keyof typeof flow] as number).eq(flow[e as keyof typeof flow] as number)).toBe(true)
  expect(display.designs[g.state.blueprint.nodes.find(n => n.id === node)!.design!].kind).toBe('generator')
  expect(display.slotsUsed).toBe(g.slotsUsed())
})
it('ignores dragging but invalidates delivery for edits, investments and save ownership', () => {
  const { g, id, node } = setupGame(), key = blueprintPreviewKey(g)
  g.state.blueprint.nodes.find(n => n.id === node)!.x = 123
  expect(blueprintPreviewKey(g)).toBe(key)
  g.saveDesign(id, drawing(.7)); expect(blueprintPreviewKey(g)).not.toBe(key)
  const next = blueprintPreviewKey(g)
  g.state.upgrades['u.ink'] = 10; g.invalidate()
  expect(blueprintPreviewKey(g)).not.toBe(next)
})
it('keeps positive queue changes on the inventory cadence but invalidates empty/running transitions', () => {
  const { g, node } = setupGame()
  const n = g.state.blueprint.nodes.find(n => n.id === node)!
  n.cfg = { queued: 10 }
  const key = blueprintPreviewKey(g)
  n.cfg.queued = 9
  expect(blueprintPreviewKey(g)).toBe(key)
  n.cfg.queued = 0
  expect(blueprintPreviewKey(g)).not.toBe(key)
})
it('cache-only display misses do not solve geometry or the graph', () => {
  const g = new Game()
  Object.defineProperty(g, 'flow', { get: () => { throw new Error('synchronous graph solve') } })
  vi.spyOn(g, 'analysisFor').mockImplementation(() => { throw new Error('synchronous geometry') })
  expect(cachedBlueprintDisplay(g)).toBeUndefined()
})
it('reads only a completed canonical cache and loses it on invalidation', () => {
  const { g } = setupGame()
  expect(g.peekFlow()).toBeUndefined()
  const flow = g.flow
  expect(g.peekFlow()).toBe(flow)
  expect(cachedBlueprintDisplay(g)?.links).toBe(flow.links)
  g.invalidate()
  expect(g.peekFlow()).toBeUndefined()
})
it('refuses a snapshot labeled with another delivery context', () => {
  const { g } = setupGame()
  expect(() => new BlueprintPreviewEngine().evaluate({ seq: 1, key: 'wrong', snapshot: serialize(g.state) })).toThrow('context mismatch')
})
it('updates only inventory on an unchanged warm engine without serializing the drawing library again', () => {
  const { g } = setupGame(), engine = new BlueprintPreviewEngine(), key = blueprintPreviewKey(g)
  engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) })
  const resources = Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))
  resources.mana = '1e1000'
  const result = engine.evaluate({ seq: 2, key, inventory: { resources, queued: {} } })
  expect(result.preview?.nodes).toHaveLength(2)
  expect(g.state.res.mana.eq(0)).toBe(true)
})
it('refreshes ink material availability through inventory frames without mutating the live wallet', () => {
  const g = new Game()
  g.state.flags['ink.0'] = 1
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.research = ['r.ink.foundation', 'r.ink.fire']
  g.invalidate()
  const id = g.createDesign('feed', drawing()), source = g.addNode('sigil', 0, 0, id)!
  const dyer = g.addNode('ink-dyer', 200, 0, undefined, { color: 0, queued: 1 })!
  expect(g.connect(source, 'fire', dyer, 'in')).toBeTruthy()
  const engine = new BlueprintPreviewEngine(), key = blueprintPreviewKey(g)
  const first = unpackBlueprintPreview(engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) }).preview!)
  const resources = Object.fromEntries(Object.entries(g.state.res).map(([res, n]) => [res, n.toString()]))
  resources['ink.raw'] = '1000'; resources.fire = '1e1000'
  const next = unpackBlueprintPreview(engine.evaluate({ seq: 2, key, inventory: { resources, queued: { [dyer]: .5 } } }).preview!)
  expect(next.devices![dyer].rate.gte(first.devices![dyer].rate)).toBe(true)
  expect(next.devices![dyer].rate.gt(0)).toBe(true)
  expect(g.state.res['ink.raw'].eq(0)).toBe(true)
  expect(g.state.blueprint.nodes.find(n => n.id === dyer)!.cfg!.queued).toBe(1)
})
it('coalesces edits, rejects old and duplicate replies, and keeps the Worker warm', () => {
  const { g, id, client, worker, request, key } = setupClient()
  g.saveDesign(id, drawing(.7)); client.request(blueprintPreviewKey(g))
  g.saveDesign(id, drawing(.8)); const latest = blueprintPreviewKey(g); client.request(latest)
  worker.emit(new BlueprintPreviewEngine().evaluate(request))
  expect(client.current(key)).toBeUndefined()
  vi.advanceTimersByTime(40)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  const current = worker.postMessage.mock.calls[1][0]
  worker.emit(new BlueprintPreviewEngine().evaluate(current))
  expect(client.current(latest)?.display).toBeDefined()
  worker.emit({ seq: request.seq, key, error: 'old' })
  expect(client.current(latest)?.error).toBeUndefined()
})
it('rejects a matching key from another state owner even before the next render', () => {
  const { g, client, worker, request, key } = setupClient()
  g.state = { ...g.state }
  worker.emit(new BlueprintPreviewEngine().evaluate(request))
  expect(client.current(key)).toBeUndefined()
  client.request(key); vi.advanceTimersByTime(40)
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
})
it('refreshes inventory frames without restarting a warm Worker or exposing an older semantic context', () => {
  const { client, worker, request, key } = setupClient()
  const engine = new BlueprintPreviewEngine()
  worker.emit(engine.evaluate(request))
  const designs = client.current(key)!.display!.designs
  client.request(key, 1); vi.advanceTimersByTime(40)
  expect(client.current(key)?.display).toBeDefined()
  expect(worker.postMessage).toHaveBeenCalledTimes(2)
  expect(FakeWorker.instances).toHaveLength(1)
  expect(worker.postMessage.mock.calls[1][0].snapshot).toBeUndefined()
  expect(worker.postMessage.mock.calls[1][0].inventory).toBeDefined()
  worker.emit(engine.evaluate(worker.postMessage.mock.calls[1][0]))
  expect(client.current(key)!.display!.designs).toBe(designs)
})
it('cancels on hide/unsubscribe and never falls back to a synchronous solve on failure or timeout', () => {
  const { g, client, worker, request, key, off } = setupClient()
  Object.defineProperty(g, 'flow', { get: () => { throw new Error('must not solve live graph') } })
  vi.advanceTimersByTime(ANALYSIS_IDLE_TIMEOUT)
  expect(client.current(key)?.error).toBe(true)
  expect(worker.terminate).toHaveBeenCalledOnce()
  client.request(key, 1); vi.advanceTimersByTime(40)
  expect(FakeWorker.instances).toHaveLength(1)
  client.retry(); vi.advanceTimersByTime(40)
  expect(FakeWorker.instances).toHaveLength(2)
  client.request(undefined)
  worker.emit(new BlueprintPreviewEngine().evaluate(request))
  off(); expect(FakeWorker.instances[1].terminate).toHaveBeenCalled()
})
