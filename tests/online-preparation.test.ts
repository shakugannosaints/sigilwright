import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game, PREPARED_PRODUCTION_LIMIT } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { serialize, deserialize } from '../src/core/save/save'
import { executeTestCode } from '../src/content/testing/cheats'
import { newSpeedrun } from '../src/core/economy/speedrun'
import { OnlinePreparationEngine, unpackOnlinePreparation, onlinePreparationWire, applyOnlineTick, type OnlinePreparationRequest } from '../src/ui/onlinePreparation'
import { OnlinePreparationClient, ONLINE_PREPARATION_TIMEOUT } from '../src/ui/onlinePreparationClient'
import { packShell, ShellPreviewEngine, shellPreviewKey } from '../src/ui/shell/shellPreview'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import Decimal from 'break_eternity.js'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })
function source() {
  const g = new Game(), id = g.createDesign('source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: id, x: 0, y: 0 })
  g.state.blueprint.links.push({ id: 'flow', from: 'source', fromPort: 'fire', to: 'n1', toPort: 'in' })
  g.invalidate(); return g
}
it.each([false, true])('keeps the complete real save and ordered events identical with speculative caches, speedrun=%s', speedrun => {
  vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
  const seed = new Game(); executeTestCode(seed, 'whosyourdaddy')
  if (speedrun) seed.state.speedrun = newSpeedrun()
  const a = new Game(deserialize(serialize(seed.state))), b = new Game(deserialize(serialize(seed.state))), engine = new OnlinePreparationEngine()
  const events = [[], []] as unknown[][]
  for (const [i, g] of [a, b].entries()) for (const type of ['upgrade:bought', 'research:done', 'reforge', 'ascend', 'unity', 'ward:advance', 'ending', 'blueprint:change'] as const)
    g.bus.on(type, payload => events[i].push({ type, payload }))
  let revision = -1, rows: ReturnType<typeof unpackOnlinePreparation> = []
  for (let step = 0; step < 40; step++) {
    const before = serialize(b.state)
    if (b.revision !== revision) {
      revision = b.revision
      rows = unpackOnlinePreparation(engine.prepare({ id: step, raw: before, horizon: 1 }).wire!)
    }
    expect(serialize(b.state)).toBe(before)
    a.tick(.1, .1); b.withPreparedProductionCaches(rows, () => b.tick(.1, .1))
    expect(serialize(b.state)).toBe(serialize(a.state))
  }
  expect(events[1]).toEqual(events[0])
  expect(b.rate('mana').gt(0)).toBe(true)
}, 30000)
it.each([[false, false], [true, false], [false, true], [true, true]])('keeps complete ticks and every emitted event identical across the patch wire, speedrun=%s mixed=%s', (speedrun, mixed) => {
  vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
  const seed = new Game(); executeTestCode(seed, 'whosyourdaddy')
  if (speedrun) seed.state.speedrun = newSpeedrun()
  const a = new Game(deserialize(serialize(seed.state))), b = new Game(deserialize(serialize(seed.state))), engine = new OnlinePreparationEngine()
  const observed = [[], []] as unknown[][]
  for (const [i, g] of [a, b].entries()) {
    const emit = g.bus.emit.bind(g.bus)
    g.bus.emit = (type, payload) => { observed[i].push({ type, payload }); return emit(type, payload) }
  }
  const owner = b.state, library = b.state.designs, steps = b.state.speedrun?.steps
  for (const dt of [.1, .5, 1.7, .1, .8, 2, .3, .5]) {
    const before = serialize(b.state), reply = engine.prepare({ id: 1, raw: before, kind: 'tick', horizon: dt, onlineSeconds: dt + .07 })
    expect(serialize(b.state)).toBe(before)
    a.tick(dt, dt + .07)
    if (mixed && dt < .5) b.withPreparedProductionCaches(unpackOnlinePreparation(reply.wire!), () => b.tick(dt, dt + .07))
    else applyOnlineTick(b, reply.tick!, unpackOnlinePreparation(reply.wire!))
    expect(JSON.parse(serialize(b.state))).toEqual(JSON.parse(serialize(a.state)))
  }
  expect(b.state).toBe(owner); expect(b.state.designs).toBe(library)
  if (speedrun) expect(b.state.speedrun!.steps).toBe(steps)
  expect(observed[1]).toEqual(observed[0])
}, 30000)
it('clears a completed research pin across an online tick so the star forecast still matches', () => {
  const g = source(), id = 'r.sub.depth2'
  g.state.ward = 3
  g.state.stars.push('s2.scribe')
  g.state.familiars['fam.scribe'] = true
  g.state.research.push('r.pent', 'r.sub', 'r.sub.bandwidth')
  g.state.flags['ability.subSource'] = 1
  g.state.pin = id
  g.state.res.aether = new Decimal('1e22')
  g.invalidate()
  const reply = new OnlinePreparationEngine().prepare({ id: 1, raw: serialize(g.state), kind: 'tick', horizon: .5, onlineSeconds: .5 })
  applyOnlineTick(g, reply.tick!, unpackOnlinePreparation(reply.wire!))
  expect(g.researchMaxed(id)).toBe(true)
  expect(g.state.pin).toBeUndefined()
  const request = { seq: 1, key: shellPreviewKey(g), snapshot: analysisSnapshot(g) }
  expect(() => new ShellPreviewEngine(Game).evaluate(request)).not.toThrow()
})
it('rejects changed same-revision bodies and always clears scoped preparation after an exception', () => {
  const g = source(), id = g.state.designOrder[0]
  const rows = g.collectProductionCaches(() => { g.productionShape(id) })
  const changed = new Game(deserialize(serialize(g.state)))
  changed.state.designs[id].doc = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .8, rot: .1 }).doc
  const expected = changed.productionShape(id)!, fresh = new Game(deserialize(serialize(changed.state)))
  expect(fresh.withPreparedProductionCaches(rows, () => fresh.productionShape(id))).toEqual(expected)
  expect(() => fresh.withPreparedProductionCaches(rows, () => { throw new Error('cancel') })).toThrow('cancel')
  expect((fresh as unknown as { preparedProduction: unknown }).preparedProduction).toBeUndefined()
})
it('bounds a collected preparation even for a much larger library', () => {
  const g = new Game(), doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc
  const ids = Array.from({ length: PREPARED_PRODUCTION_LIMIT + 4 }, (_, i) => g.createDesign(String(i), doc))
  const rows = g.collectProductionCaches(() => { for (const id of ids) g.productionShape(id) })
  expect(rows).toHaveLength(PREPARED_PRODUCTION_LIMIT)
})
it('omits optional cache rows over the wire budget while leaving real production complete', () => {
  const g = source(), rows = g.collectProductionCaches(() => { void g.produce }), before = serialize(g.state)
  expect(unpackOnlinePreparation(onlinePreparationWire(rows, 4))).toEqual([])
  g.withPreparedProductionCaches([], () => { expect(g.rate('mana').gt(0)).toBe(true) })
  expect(serialize(g.state)).toBe(before)
})
it('records a real nested action triggered by a replay observer without recording the replay twice', () => {
  const g = new Game(); g.state.speedrun = newSpeedrun()
  const prepared = { gain: new Decimal(1) }
  g.bus.on('reforge', event => { if (event === prepared) g.bus.emit('reforge', { gain: new Decimal(2) }) })
  g.replayEvents([{ type: 'reforge', payload: prepared }])
  expect(g.state.speedrun.steps).toHaveLength(2)
  expect(g.state.speedrun.steps[1].actions).toEqual([{ type: 'reforge', data: { gain: '2' } }])
  g.bus.emit('reforge', { gain: new Decimal(3) })
  expect(g.state.speedrun.steps).toHaveLength(3)
})
class FakeWorker {
  static all: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  onmessageerror?: () => void
  stopped = false
  messages: OnlinePreparationRequest[] = []
  constructor() { FakeWorker.all.push(this) }
  postMessage(message: FakeWorker['messages'][number]) { this.messages.push(message) }
  terminate() { this.stopped = true }
  reply(wire = packShell([])) { this.onmessage?.({ data: { id: this.messages.at(-1)!.id, wire } }) }
}
it('keeps one job, ignores an edited input and late disposed replies, and accepts only the replacement', () => {
  vi.stubGlobal('Worker', FakeWorker); FakeWorker.all = []
  const g = source(), client = new OnlinePreparationClient(g), before = serialize(g.state)
  expect(client.prepare()).toBe(false); const worker = FakeWorker.all[0]
  expect(client.prepare()).toBe(false); expect(worker.messages).toHaveLength(1)
  expect(serialize(g.state)).toBe(before)
  g.invalidate(); worker.reply(); expect(client.prepare()).toBe(false)
  expect(FakeWorker.all).toHaveLength(1); expect(worker.messages).toHaveLength(2)
  worker.reply(); expect(client.prepare()).toBe(true)
  client.dispose(); expect(worker.stopped).toBe(true)
  expect(client.prepare()).toBe(false); worker.reply(); expect(client.prepare()).toBe(false)
  FakeWorker.all[1].reply(); expect(client.prepare()).toBe(true)
  client.dispose()
})
it('rejects a stale authoritative tick and only commits once, advancing the clock before observers run', () => {
  vi.stubGlobal('Worker', FakeWorker); FakeWorker.all = []
  const g = source(), client = new OnlinePreparationClient(g), engine = new OnlinePreparationEngine(), before = serialize(g.state)
  expect(client.settle(.8, .8, 100)).toBeUndefined()
  const worker = FakeWorker.all[0], reply = engine.prepare(worker.messages[0])
  g.state.res.mana = g.state.res.mana.add(7)
  worker.onmessage?.({ data: reply })
  expect(client.settle(.9, .9, 200)).toBeUndefined()
  expect(serialize(g.state)).not.toBe(before)
  const valid = engine.prepare(worker.messages.at(-1)!), clock = vi.fn()
  worker.onmessage?.({ data: valid })
  g.bus.on('tick', () => expect(clock).toHaveBeenCalledWith(200))
  expect(client.settle(1, 1, 300, clock)).toBe(200)
  const after = serialize(g.state)
  expect(client.settle(.1, .1, 400)).toBeUndefined()
  expect(serialize(g.state)).toBe(after)
  client.dispose()
})
it('reuses published drawings for consecutive ticks and rejects a replaced body before committing', () => {
  vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
  vi.stubGlobal('Worker', FakeWorker); FakeWorker.all = []
  const g = source(), client = new OnlinePreparationClient(g), engine = new OnlinePreparationEngine()
  const d = g.state.designs[g.state.designOrder[0]]
  const expected = new Game(deserialize(serialize(g.state)))
  expect(g.analysisFor(d.id)).toBeDefined()
  expect(g.productionShape(d.id)).toBeDefined()
  client.settle(.5, .5, 100)
  const worker = FakeWorker.all[0]
  const geometry = (index: number) => {
    const seed = worker.messages[index]?.seed
    return typeof seed === 'object' ? seed.geometry.map(row => row.id) : []
  }
  const finish = () => {
    const data = engine.prepare(worker.messages.at(-1)!)
    worker.onmessage?.({ data })
    return unpackOnlinePreparation(data.wire!)
  }
  expect(geometry(0)).toEqual([d.id])
  expect(finish()).toEqual([]); expect(client.settle(.5, .5, 101)).toBe(100)
  client.settle(.5, .5, 200)
  expect(worker.messages.at(-1)?.reuseDesigns).toBe(true)
  expect(JSON.parse(worker.messages.at(-1)!.raw).designs).toEqual({})
  expect(geometry(1)).toEqual([])
  finish(); expect(client.settle(.5, .5, 201)).toBe(200)
  expected.tick(.5, .5); expected.tick(.5, .5)
  expect(JSON.parse(serialize(g.state))).toEqual(JSON.parse(serialize(expected.state)))
  client.settle(.5, .5, 300); finish()
  d.doc = addShape(d.doc, 'square', { cx: 0, cy: 0, R: .4, rot: 0 }).doc
  expect(client.settle(.5, .5, 400)).toBeUndefined()
  expect(JSON.parse(worker.messages.at(-1)!.raw).designs[d.id].doc).toEqual(d.doc)
  client.dispose(); client.settle(.5, .5, 500)
  expect(FakeWorker.all[1].messages[0].reuseDesigns).toBe(false)
  client.dispose()
})
it('reports failure without running live settlement, allows retry, and releases timeout resources', () => {
  vi.useFakeTimers(); vi.stubGlobal('Worker', FakeWorker); FakeWorker.all = []
  const g = source(), tick = vi.spyOn(g, 'tick'), client = new OnlinePreparationClient(g)
  expect(client.prepare()).toBe(false); FakeWorker.all[0].onerror?.()
  expect(client.error()).toBeTruthy(); expect(client.prepare()).toBe(false); expect(tick).not.toHaveBeenCalled()
  client.retry(); expect(client.error()).toBeUndefined(); expect(client.prepare()).toBe(false)
  vi.advanceTimersByTime(ONLINE_PREPARATION_TIMEOUT)
  expect(client.error()).toContain('timed out'); expect(FakeWorker.all[1].stopped).toBe(true)
  client.dispose()
})
