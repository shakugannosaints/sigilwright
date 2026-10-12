import Decimal from 'break_eternity.js'
import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize, deserialize } from '../src/core/save/save'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { ShellPreviewEngine, packShell, unpackShell, shellFrame, shellPreviewKey, adoptShellCaches, knownShellCaches, type ShellDisplay } from '../src/ui/shell/shellPreview'
import { SnapshotPreviewClient } from '../src/ui/snapshotPreviewClient'
import { prepareOnlineCaches, releaseOnlineCaches } from '../src/ui/shell/shellPreviewClient'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
function setup() {
  const g = new Game(), id = g.createDesign('source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: id, x: 0, y: 0 })
  g.state.blueprint.links.push({ id: 'flow', from: 'source', fromPort: 'fire', to: 'n1', toPort: 'in' })
  g.state.run.manaTotal = new Decimal('1e20'); g.invalidate()
  return g
}
it('matches native settled rates, payouts and previews without mutating the live save', () => {
  const g = setup(), key = shellPreviewKey(g), before = serialize(g.state)
  const wire = new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot: before }).preview
  const d = unpackShell<ShellDisplay>(wire)
  expect(serialize(g.state)).toBe(before)
  for (const [id,n] of Object.entries(g.produce)) expect(d.rates[id].eq(n)).toBe(true)
  expect(d.reforge.gain.eq(g.reforgeGain())).toBe(true)
  expect(d.reforge.can).toBe(g.canReforge())
  expect(d.unity.p).toBe(g.bestCurveP())
  for (const layer of ['reforge', 'ascend', 'unity'] as const) {
    const p = g.prestigePreview(layer, { recovery: false })
    expect(d.forecasts[layer].targetCost.eq(p.targetCost)).toBe(true)
    expect(d.forecasts[layer].affordable).toEqual(p.affordable)
  }
})
it('updates warm balance and run frames while retaining drawings and refreshing payouts', () => {
  const g = setup(), key = shellPreviewKey(g), engine = new ShellPreviewEngine(Game)
  const first = unpackShell<ShellDisplay>(engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) }).preview)
  g.state.run.manaTotal = new Decimal('1e1000'); g.state.run.time = 10; g.state.life.playTime = 10
  const snapshot = serialize(g.state)
  const d = unpackShell<ShellDisplay>(engine.evaluate({ seq: 2, key, inventory: shellFrame(g) }).preview)
  expect(d.reforge.gain.gt(first.reforge.gain)).toBe(true)
  expect(d.reforge.gain.eq(g.reforgeGain())).toBe(true)
  expect(d.rates.mana.eq(first.rates.mana)).toBe(true)
  expect(serialize(g.state)).toBe(snapshot)
  expect(shellFrame(g)).not.toContain('source')
})
it('encodes Decimal extremes and nonfinite forecast numbers without loss', () => {
  const d = unpackShell<{ huge: Decimal; negative: Decimal; wait: number; zero: Decimal }>(packShell({ huge: new Decimal('1e1000'), negative: new Decimal('-1e500'), wait: Infinity, zero: new Decimal(0) }))
  expect(d.huge.eq('1e1000')).toBe(true); expect(d.negative.eq('-1e500')).toBe(true)
  expect(d.wait).toBe(Infinity); expect(d.zero.eq(0)).toBe(true)
})
it('invalidates on pin, target, investment and drawing changes but not on wallet growth', () => {
  const g = setup(), key = shellPreviewKey(g)
  g.state.res.insight = new Decimal('1e100'); expect(shellPreviewKey(g)).toBe(key)
  g.state.pin = 'r.precision'; expect(shellPreviewKey(g)).not.toBe(key)
  const engine = new ShellPreviewEngine(Game)
  expect(() => engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) })).toThrow('context mismatch')
  const pinned = shellPreviewKey(g); g.state.automation.unityTarget = 'u.law.aether'; expect(shellPreviewKey(g)).not.toBe(pinned)
  const target = shellPreviewKey(g); g.state.upgrades['u.ink'] = 2; g.invalidate(); expect(shellPreviewKey(g)).not.toBe(target)
  const invested = shellPreviewKey(g); g.state.designs[g.state.designOrder[0]].rev++; g.invalidate(); expect(shellPreviewKey(g)).not.toBe(invested)
})
it('adopts only body-verified immutable production caches, preserving wallet and native flow authority', () => {
  const g = setup(), key = shellPreviewKey(g), snapshot = serialize(g.state)
  const d = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot }).preview)
  const rates = d.rates, id = g.state.designOrder[0]
  expect(g.peekFlow()).toBeUndefined()
  adoptShellCaches(g, d)
  expect(g.peekFlow()).toBeUndefined(); expect(serialize(g.state)).toBe(snapshot)
  expect(g.peekProductionShape(id)).toBeDefined()
  for (const [res,n] of Object.entries(g.produce)) expect(n.eq(rates[res])).toBe(true)
  const stale = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot }).preview)
  const other = new Game(deserialize(snapshot))
  other.state.designs[id].doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, R: .4 }).doc
  other.invalidate(); adoptShellCaches(other, stale)
  expect(other.peekProductionShape(id)).toBeUndefined()
})
it('does not run a live solver when Worker is absent, and requires explicit retry', () => {
  vi.useFakeTimers(); vi.stubGlobal('Worker', undefined)
  const g = setup(), key = shellPreviewKey(g)
  Object.defineProperty(g, 'flow', { get() { throw new Error('live flow') } })
  const client = new SnapshotPreviewClient(g, { role: 'shell', key: shellPreviewKey, unpack: unpackShell<ShellDisplay>, inventory: shellFrame })
  const off = client.subscribe(vi.fn()); client.request(key); vi.advanceTimersByTime(40)
  expect(client.current(key)?.error).toBe(true)
  client.request(key, 2); vi.advanceTimersByTime(40); expect(client.current(key)?.error).toBe(true)
  off()
})
it('defers cold foreground work until body-checked caches arrive without settling any game time', () => {
  vi.useFakeTimers()
  let worker: { onmessage?: (e: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> }
  class FakeWorker {
    onmessage?: (e: { data: unknown }) => void
    postMessage = vi.fn(); terminate = vi.fn()
    constructor() { worker = this }
  }
  vi.stubGlobal('Worker', FakeWorker)
  const g = setup(), key = shellPreviewKey(g), before = serialize(g.state)
  Object.defineProperty(g, 'flow', { get() { throw new Error('must not compute live') } })
  expect(prepareOnlineCaches(g)).toBe(false)
  vi.advanceTimersByTime(40)
  const request = worker!.postMessage.mock.calls[0][0]
  const response = new ShellPreviewEngine(Game).evaluate(request)
  expect(response.key).toBe(key)
  worker!.onmessage?.({ data: response })
  expect(prepareOnlineCaches(g)).toBe(true)
  expect(serialize(g.state)).toBe(before)
  expect(worker!.terminate).toHaveBeenCalled()
  releaseOnlineCaches(g)
})
it('sends only missing cache entries, retains geometry on unrelated edits and replenishes an evicted entry', () => {
  const g = setup(), source = g.state.designOrder[0], spare = g.createDesign('spare', emptyDoc()), engine = new ShellPreviewEngine(Game)
  const initial = unpackShell<ShellDisplay>(engine.evaluate({ seq: 1, key: shellPreviewKey(g), snapshot: serialize(g.state) }).preview)
  expect(initial.geometry!.some(r => r.id === source)).toBe(true); adoptShellCaches(g, initial)
  const before = serialize(g.state), geometry = g.peekAnalysis(source), production = g.peekProductionShape(source)
  g.state.designs[spare].doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .4 }).doc
  g.state.designs[spare].rev++; g.invalidate()
  const known = knownShellCaches(g), key = shellPreviewKey(g), snapshot = serialize(g.state)
  const delta = unpackShell<ShellDisplay>(engine.evaluate({ seq: 2, key, snapshot, knownCaches: known }).preview)
  expect(delta.production!.some(r => r.id === source)).toBe(false)
  expect(delta.geometry!.some(r => r.id === source)).toBe(false)
  const full = unpackShell<ShellDisplay>(engine.evaluate({ seq: 3, key, snapshot }).preview)
  expect(full.geometry!.some(r => r.id === source)).toBe(true)
  expect(packShell(delta).length).toBeLessThan(packShell(full).length)
  adoptShellCaches(g, delta)
  expect(g.peekAnalysis(source)).toBe(geometry); expect(g.peekProductionShape(source)).toBe(production)
  expect(serialize(g.state)).toBe(snapshot); expect(snapshot).not.toBe(before)
  delete known.geometry[source]
  const replacement = unpackShell<ShellDisplay>(engine.evaluate({ seq: 4, key, snapshot, knownCaches: known }).preview)
  expect(replacement.geometry!.some(r => r.id === source)).toBe(true)
  known.geometry[source] = { key: g.savedAnalysisKey(source)!, recognized: false }
  const recognized = unpackShell<ShellDisplay>(engine.evaluate({ seq: 5, key, snapshot, knownCaches: known }).preview)
  expect(recognized.geometry!.some(r => r.id === source && r.recognized)).toBe(true)
})
it('does not acknowledge changed drawing or referenced-child keys', () => {
  const g = setup(), child = g.state.designOrder[0]
  g.state.research.push('r.sub');g.invalidate()
  const parent = g.createDesign('parent', addShape(emptyDoc(),'sub',{did:Number(child.slice(1)),cx:0,cy:0,r:.7,rot:0}).doc)
  g.state.blueprint.nodes.push({id:'nested',type:'sigil',design:parent,x:0,y:0})
  const engine = new ShellPreviewEngine(Game)
  adoptShellCaches(g, unpackShell<ShellDisplay>(engine.evaluate({seq:1,key:shellPreviewKey(g),snapshot:serialize(g.state)}).preview))
  g.state.designs[child].doc = addShape(g.state.designs[child].doc,'circle',{cx:.2,cy:0,r:.3}).doc
  g.state.designs[child].rev++;g.invalidate()
  const known = knownShellCaches(g)
  expect(known.geometry[child]).toBeUndefined();expect(known.geometry[parent]).toBeUndefined()
  const delta = unpackShell<ShellDisplay>(engine.evaluate({seq:2,key:shellPreviewKey(g),snapshot:serialize(g.state),knownCaches:known}).preview)
  expect(delta.geometry!.map(r=>r.id)).toEqual(expect.arrayContaining([child,parent]))
  adoptShellCaches(g,delta)
  for(const [id,n] of Object.entries(g.produce))expect(n.eq(delta.rates[id])).toBe(true)
})
it('acknowledges same-owner edits but resets acknowledgements on owner replacement and worker retry', () => {
  vi.useFakeTimers()
  const workers: {onmessage?:(e:{data:unknown})=>void;postMessage:ReturnType<typeof vi.fn>;terminate:ReturnType<typeof vi.fn>}[]=[]
  class FakeWorker {onmessage?:(e:{data:unknown})=>void;postMessage=vi.fn();terminate=vi.fn();constructor(){workers.push(this)}}
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup(),known=vi.fn(knownShellCaches),client=new SnapshotPreviewClient(g,{role:'shell',key:shellPreviewKey,
    unpack:unpackShell<ShellDisplay>,inventory:shellFrame,knownCaches:known,adopt:adoptShellCaches})
  const off=client.subscribe(()=>{}),engine=new ShellPreviewEngine(Game)
  const run=()=>{client.request(shellPreviewKey(g));vi.advanceTimersByTime(40);const worker=workers.at(-1)!,request=worker.postMessage.mock.calls.at(-1)![0];worker.onmessage?.({data:engine.evaluate(request)});return request}
  expect(run().knownCaches).toBeUndefined();expect(known).not.toHaveBeenCalled()
  const display=client.current(shellPreviewKey(g))!.display,worker=workers.at(-1)
  client.refreshCaches(shellPreviewKey(g));client.refreshCaches(shellPreviewKey(g))
  expect(client.current(shellPreviewKey(g))!.display).toBe(display)
  vi.advanceTimersByTime(40)
  const refill=worker!.postMessage.mock.calls.at(-1)![0]
  expect(refill.snapshot).toBeDefined();expect(refill.knownCaches).toBeUndefined();expect(workers.at(-1)).toBe(worker)
  worker!.onmessage?.({data:engine.evaluate(refill)})
  g.state.designs[g.state.designOrder[0]].rev++;g.invalidate()
  expect(run().knownCaches).toBeDefined();expect(known).toHaveBeenCalledOnce()
  g.state=deserialize(serialize(g.state));g.invalidate()
  g.state.designs[g.state.designOrder[0]].doc=addShape(emptyDoc(),'square',{cx:0,cy:0,R:.4,rot:0}).doc
  expect(run().knownCaches).toBeUndefined();expect(known).toHaveBeenCalledOnce()
  const native=new Game(deserialize(serialize(g.state)))
  for(const [id,n] of Object.entries(native.produce))expect(client.current(shellPreviewKey(g))!.display!.rates[id].eq(n)).toBe(true)
  client.retry();vi.advanceTimersByTime(40)
  expect(workers.at(-1)!.postMessage.mock.calls.at(-1)![0].knownCaches).toBeUndefined()
  off()
})
