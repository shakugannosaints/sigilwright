import Decimal from 'break_eternity.js'
import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize, deserialize } from '../src/core/save/save'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { ShellPreviewEngine, packShell, unpackShell, shellFrame, shellPreviewKey, adoptShellCaches, knownShellCaches, shellTransfers, shellCacheSeed, type ShellRequest, type ShellDisplay } from '../src/ui/shell/shellPreview'
import { SnapshotPreviewClient } from '../src/ui/snapshotPreviewClient'
import { prepareOnlineCaches, releaseOnlineCaches } from '../src/ui/shell/shellPreviewClient'
import { computeBlueprintPreview, unpackBlueprintPreview, blueprintPreviewKey } from '../src/ui/blueprint/blueprintPreview'
import { curveScoresFor } from '../src/ui/stars/curveScores'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
function setup() {
  const g = new Game(), id = g.createDesign('source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: id, x: 0, y: 0 })
  g.state.blueprint.links.push({ id: 'flow', from: 'source', fromPort: 'fire', to: 'n1', toPort: 'in' })
  g.state.run.manaTotal = new Decimal('1e20'); g.invalidate()
  return g
}
it('seeds a new display worker without solving live or detaching authority geometry, with identical displays', () => {
  const g = setup(), key = shellPreviewKey(g), snapshot = serialize(g.state)
  const cold = new ShellPreviewEngine(Game).evaluate({seq:1,key,snapshot})
  adoptShellCaches(g,unpackShell<ShellDisplay>(cold.preview))
  const geometry = g.peekAnalysis(g.state.designOrder[0])
  Object.defineProperty(g,'flow',{get(){throw new Error('seed must not solve live')}})
  const {fields,transfers} = shellCacheSeed(g)
  const request = structuredClone({seq:2,key,snapshot,...fields},{transfer:transfers}) as ShellRequest
  expect(g.peekAnalysis(g.state.designOrder[0])).toBe(geometry)
  expect(serialize(g.state)).toBe(snapshot)
  const remember = vi.spyOn(Game.prototype,'rememberProductionCache')
  const seeded = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate(request).preview)
  expect(remember).toHaveBeenCalled()
  const expected = unpackShell<ShellDisplay>(cold.preview)
  for(const field of ['rates','blueprint','reforge','ascend','unity','forecasts'] as const)
    expect(packShell(seeded[field])).toBe(packShell(expected[field]))
  expect(seeded.geometry).toEqual([])
})
it('rejects mismatched seed envelopes and changed same-revision drawing bodies', () => {
  const g = setup(), snapshot = serialize(g.state), key = shellPreviewKey(g)
  adoptShellCaches(g,unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate({seq:1,key,snapshot}).preview))
  const {fields} = shellCacheSeed(g)
  const request = {seq:2,key,snapshot,...fields} as ShellRequest
  const stale = new Game(deserialize(snapshot)), id = stale.state.designOrder[0]
  stale.state.designs[id].doc = addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.4}).doc
  stale.invalidate()
  request.key = shellPreviewKey(stale); request.snapshot = serialize(stale.state)
  // Force matching envelope to exercise the independent body verification.
  request.seed!.key = request.key; delete request.knownCaches
  const actual = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate(request).preview)
  const expected = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate({seq:3,key:request.key,snapshot:request.snapshot}).preview)
  expect(packShell(actual.rates)).toBe(packShell(expected.rates))
  const remember = vi.spyOn(Game.prototype,'rememberProductionCache')
  request.seed!.key = 'wrong context'
  new ShellPreviewEngine(Game).evaluate(request)
  expect(remember).not.toHaveBeenCalled()
})
it('only packs seeds for new owners or restarted workers, retaining inventory-only warm requests', () => {
  vi.useFakeTimers()
  const workers: {postMessage:ReturnType<typeof vi.fn>;onmessage?: (e:{data:unknown})=>void}[] = []
  class FakeWorker { postMessage=vi.fn();terminate=vi.fn();onmessage?: (e:{data:unknown})=>void;constructor(){workers.push(this)} }
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup(), key=shellPreviewKey(g), seed=vi.fn(()=>shellCacheSeed(g))
  const client=new SnapshotPreviewClient(g,{role:'shell',key:shellPreviewKey,unpack:unpackShell<ShellDisplay>,inventory:shellFrame,seed})
  const off=client.subscribe(vi.fn())
  client.request(key);vi.advanceTimersByTime(40)
  const request=workers[0].postMessage.mock.calls[0][0]
  workers[0].onmessage?.({data:{seq:request.seq,key,preview:packShell({rates:{},forecasts:{}})}})
  client.request(key,1);vi.advanceTimersByTime(40)
  const warm=workers[0].postMessage.mock.calls[1][0]
  expect(warm.inventory).toBeDefined();expect(warm.seed).toBeUndefined();expect(seed).toHaveBeenCalledTimes(1)
  workers[0].onmessage?.({data:{seq:warm.seq,key,preview:packShell({rates:{},forecasts:{}})}})
  client.retry();vi.advanceTimersByTime(40)
  expect(seed).toHaveBeenCalledTimes(2)
  g.state=deserialize(serialize(g.state));client.request(key,2)
  const retried=workers[1].postMessage.mock.calls[0][0]
  workers[1].onmessage?.({data:{seq:retried.seq,key,preview:packShell({rates:{wrong:new Decimal(1)},forecasts:{}})}})
  expect(client.current(key)).toBeUndefined()
  vi.advanceTimersByTime(40);expect(seed).toHaveBeenCalledTimes(3)
  off()
})
it('matches native settled rates, payouts and previews without mutating the live save', () => {
  const g = setup(), key = shellPreviewKey(g), before = serialize(g.state)
  const wire = new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot: before }).preview
  const d = unpackShell<ShellDisplay>(wire)
  expect(serialize(g.state)).toBe(before)
  for (const [id,n] of Object.entries(g.produce)) expect(d.rates[id].eq(n)).toBe(true)
  expect(d.reforge!.gain.eq(g.reforgeGain())).toBe(true)
  expect(d.reforge!.can).toBe(g.canReforge())
  expect(d.unity!.p).toBe(g.bestCurveP())
  for (const layer of ['reforge', 'ascend', 'unity'] as const) {
    const p = g.prestigePreview(layer, { recovery: false })
    expect(d.forecasts[layer]!.targetCost.eq(p.targetCost)).toBe(true)
    expect(d.forecasts[layer]!.affordable).toEqual(p.affordable)
  }
})
it('updates warm balance and run frames while retaining drawings and refreshing payouts', () => {
  const g = setup(), key = shellPreviewKey(g), engine = new ShellPreviewEngine(Game)
  const first = unpackShell<ShellDisplay>(engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) }).preview)
  g.state.run.manaTotal = new Decimal('1e1000'); g.state.run.time = 10; g.state.life.playTime = 10
  const snapshot = serialize(g.state)
  const d = unpackShell<ShellDisplay>(engine.evaluate({ seq: 2, key, inventory: shellFrame(g) }).preview)
  expect(d.reforge!.gain.gt(first.reforge!.gain)).toBe(true)
  expect(d.reforge!.gain.eq(g.reforgeGain())).toBe(true)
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
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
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
  releaseOnlineCaches(g);curveScoresFor(g).dispose()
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
it('publishes native rates and authority caches before entering the expensive payout pass', () => {
  const g=setup(),key=shellPreviewKey(g,'base'),before=serialize(g.state),engine=new ShellPreviewEngine(Game)
  const payout=vi.spyOn(Game.prototype,'reforgeGain').mockImplementation(()=>{throw new Error('payout pass')})
  const steps=engine.evaluateSteps({seq:1,key,snapshot:before,demand:'base'})
  const rates=unpackShell<ShellDisplay>(steps.next().value!.preview)
  expect(Object.keys(rates.rates).length).toBeGreaterThan(0);expect(rates.reforge).toBeUndefined()
  expect(payout).not.toHaveBeenCalled()
  const caches=unpackShell<ShellDisplay>(steps.next().value!.preview)
  expect(caches.production!.length).toBeGreaterThan(0);expect(payout).not.toHaveBeenCalled()
  let geometry = 0
  expect(() => {
    for (const step of steps) {
      expect(step.cacheOnly).toBe(true); expect(payout).not.toHaveBeenCalled()
      geometry += unpackShell<ShellDisplay>(step.preview).geometry?.length ?? 0
    }
  }).toThrow('payout pass')
  expect(geometry).toBeGreaterThan(0)
  const prior=JSON.parse(before),after=JSON.parse(serialize(g.state))
  expect(Object.fromEntries(Object.keys(after).filter(k=>JSON.stringify(prior[k])!==JSON.stringify(after[k])).map(k=>[k,{before:prior[k],after:after[k]}]))).toEqual({})
})
it('requests only visible forecasts and keeps payouts identical to native calculations', () => {
  const g=setup(),engine=new ShellPreviewEngine(Game),preview=vi.spyOn(Game.prototype,'prestigePreview')
  for(const demand of ['base','ascend','full'] as const){
    preview.mockClear()
    const display=unpackShell<ShellDisplay>(engine.evaluate({seq:1,key:shellPreviewKey(g,demand),snapshot:serialize(g.state),demand}).preview)
    expect(Object.keys(display.forecasts)).toEqual(demand==='base'?[]:demand==='ascend'?['ascend']:['reforge','ascend','unity'])
    expect(preview.mock.calls.map(c=>c[0])).toEqual(Object.keys(display.forecasts))
    expect(display.reforge!.gain.eq(g.reforgeGain())).toBe(true)
    if(demand==='base'){expect(display.unity).toBeUndefined();expect(display.requirements).toBeUndefined()}
    if(demand==='full')expect(display.unity!.p).toBe(g.bestCurveP())
  }
})
it('keeps warm inventory updates atomic, including their requested forecasts', () => {
  const g=setup(),engine=new ShellPreviewEngine(Game),key=shellPreviewKey(g)
  engine.evaluate({seq:1,key,snapshot:serialize(g.state)})
  const replies=[...engine.evaluateSteps({seq:2,key,inventory:shellFrame(g)})]
  expect(replies).toHaveLength(1);expect(replies[0].partial).toBe(false)
  expect(Object.keys(unpackShell<ShellDisplay>(replies[0].preview).forecasts)).toEqual(['reforge','ascend','unity'])
  g.saveDesign(g.state.designOrder[0],addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.7,rot:0}).doc)
  const edit=[...engine.evaluateSteps({seq:3,key:shellPreviewKey(g),snapshot:serialize(g.state)})]
  const visible=edit.filter(r=>!r.cacheOnly)
  expect(visible).toHaveLength(1);expect(visible[0].partial).toBe(false)
  expect(Object.keys(unpackShell<ShellDisplay>(visible[0].preview).forecasts)).toEqual(['reforge','ascend','unity'])
  expect(edit.some(r=>unpackShell<ShellDisplay>(r.preview).production?.length)).toBe(true)
  expect(edit.filter(r=>typeof r.preview!=='string').every(r=>r.cacheOnly && unpackShell<ShellDisplay>(r.preview).geometry!.length===1)).toBe(true)
})
it('does not release native ticks with production alone while cold curve scores are missing', () => {
  class FakeWorker {onmessage?:unknown;onerror?:unknown;postMessage=vi.fn();terminate=vi.fn()}
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup();g.state.ward=4;g.invalidate();g.productionShape(g.state.designOrder[0])
  expect(g.pendingCurveScores().length).toBeGreaterThan(0)
  expect(prepareOnlineCaches(g)).toBe(false)
  g.bestCurveP();expect(prepareOnlineCaches(g)).toBe(true)
  releaseOnlineCaches(g);curveScoresFor(g).dispose()
})
it('retains partial rates until completion, queues latest inventory and rejects an old-owner stage', () => {
  vi.useFakeTimers()
  let worker:{onmessage?:(e:{data:unknown})=>void;postMessage:ReturnType<typeof vi.fn>;terminate:ReturnType<typeof vi.fn>}
  // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
  class FakeWorker {onmessage?:(e:{data:unknown})=>void;postMessage=vi.fn();terminate=vi.fn();constructor(){worker=this}}
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup(),key=shellPreviewKey(g),engine=new ShellPreviewEngine(Game)
  const client=new SnapshotPreviewClient(g,{role:'shell',key:shellPreviewKey,unpack:unpackShell<ShellDisplay>,inventory:shellFrame,adopt:adoptShellCaches})
  const off=client.subscribe(()=>{});client.request(key,1);vi.advanceTimersByTime(40)
  const steps=engine.evaluateSteps(worker!.postMessage.mock.calls[0][0])
  worker!.onmessage?.({data:steps.next().value})
  expect(client.current(key)!.complete).toBe(false);expect(client.current(key)!.display!.rates.mana).toBeDefined()
  client.request(key,2);vi.advanceTimersByTime(40);expect(worker!.postMessage).toHaveBeenCalledOnce()
  g.state=deserialize(serialize(g.state));g.invalidate();client.request(key,3)
  worker!.onmessage?.({data:steps.next().value});expect(g.peekProductionShape(g.state.designOrder[0])).toBeUndefined()
  for(const step of steps)worker!.onmessage?.({data:step})
  vi.advanceTimersByTime(40)
  expect(worker!.postMessage).toHaveBeenCalledTimes(2);expect(client.current(key)).toBeUndefined()
  off()
})
it('keeps the valid early resource display when a later stage fails', () => {
  vi.useFakeTimers()
  let worker:{onmessage?:(e:{data:unknown})=>void;postMessage:ReturnType<typeof vi.fn>;terminate:ReturnType<typeof vi.fn>}
  // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
  class FakeWorker {onmessage?:(e:{data:unknown})=>void;postMessage=vi.fn();terminate=vi.fn();constructor(){worker=this}}
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup(),key=shellPreviewKey(g),client=new SnapshotPreviewClient(g,{role:'shell',key:shellPreviewKey,unpack:unpackShell<ShellDisplay>,inventory:shellFrame})
  const off=client.subscribe(()=>{});client.request(key);vi.advanceTimersByTime(40)
  const reply=new ShellPreviewEngine(Game).evaluateSteps(worker!.postMessage.mock.calls[0][0]).next().value!
  worker!.onmessage?.({data:reply});const display=client.current(key)!.display
  worker!.onmessage?.({data:{seq:reply.seq,key,error:'late failure'}})
  expect(client.current(key)!.display).toBe(display);expect(client.current(key)!.error).toBe(true)
  client.request(key);vi.advanceTimersByTime(40);expect(worker!.postMessage).toHaveBeenCalledOnce();off()
})

it('transfers fresh geometry buffers, preserves feature Maps and keeps warm engine caches usable', () => {
  const g=setup(),engine=new ShellPreviewEngine(Game),key=shellPreviewKey(g)
  let geometry=0
  for(const reply of engine.evaluateSteps({seq:1,key,snapshot:serialize(g.state)})){
    const buffers=shellTransfers(reply.preview)
    const received=structuredClone(reply,{transfer:buffers})
    for(const buffer of buffers)expect((buffer as ArrayBuffer).byteLength).toBe(0)
    const display=unpackShell<ShellDisplay>(received.preview)
    for(const row of display.geometry??[]){
      geometry++
      expect(row.preview.analysis.features.src).toBeInstanceOf(Map)
      expect(row.preview.analysis.features.applied).toBeInstanceOf(Set)
    }
    adoptShellCaches(g,display)
  }
  expect(geometry).toBeGreaterThan(0)
  const native=setup(),id=g.state.designOrder[0]
  expect(g.analysisFor(id)!.features.src).toEqual(native.analysisFor(id)!.features.src)
  const warm=unpackShell<ShellDisplay>(engine.evaluate({seq:2,key,inventory:shellFrame(g)}).preview)
  for(const [resource,rate] of Object.entries(native.produce))expect(warm.rates[resource].eq(rate)).toBe(true)
  expect(warm.reforge!.gain.eq(native.reforgeGain())).toBe(true)
})
it('round trips legacy JSON Maps and Sets with nested numeric values', () => {
  const value={map:new Map([[3,{amount:new Decimal('1e500'),points:new Float64Array([Infinity,.25])}]]),set:new Set(['a',7])}
  const restored=unpackShell<typeof value>(packShell(value))
  expect(restored.map).toBeInstanceOf(Map);expect(restored.set).toEqual(value.set)
  expect(restored.map.get(3)!.amount.eq('1e500')).toBe(true)
  expect(restored.map.get(3)!.points).toEqual(value.map.get(3)!.points)
})
it('adopts cache-only packets without notifying subscribers or replacing the visible display', () => {
  vi.useFakeTimers()
  let worker:{onmessage?:(e:{data:unknown})=>void;postMessage:ReturnType<typeof vi.fn>}
  // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
  class FakeWorker {onmessage?:(e:{data:unknown})=>void;postMessage=vi.fn();terminate=vi.fn();constructor(){worker=this}}
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup(),key=shellPreviewKey(g),changed=vi.fn(),adopt=vi.fn(adoptShellCaches)
  const client=new SnapshotPreviewClient(g,{role:'shell',key:shellPreviewKey,unpack:unpackShell<ShellDisplay>,inventory:shellFrame,adopt})
  const off=client.subscribe(changed);client.request(key);vi.advanceTimersByTime(40)
  const steps=new ShellPreviewEngine(Game).evaluateSteps(worker!.postMessage.mock.calls[0][0])
  worker!.onmessage?.({data:steps.next().value})
  const visible=client.current(key)!.display;changed.mockClear();adopt.mockClear()
  for(const reply of steps){
    worker!.onmessage?.({data:reply})
    if(reply.cacheOnly){expect(client.current(key)!.display).toBe(visible);expect(changed).not.toHaveBeenCalled()}
  }
  expect(adopt.mock.calls.length).toBeGreaterThan(1);expect(changed).toHaveBeenCalledOnce()
  expect(client.current(key)!.complete).toBe(true);off()
})

it('shares the native blueprint flow with the early rates and refreshes exact inventory displays', () => {
  const g=setup(),engine=new ShellPreviewEngine(Game),key=shellPreviewKey(g,'base')
  const first=engine.evaluateSteps({seq:1,key,snapshot:serialize(g.state),demand:'base'}).next().value!
  const display=unpackShell<ShellDisplay>(first.preview)
  expect(display.blueprint!.key).toBe(blueprintPreviewKey(g))
  expect(display.blueprint!.display).toEqual(unpackBlueprintPreview(computeBlueprintPreview(new Game(deserialize(serialize(g.state))))))
  expect(display.blueprint!.display.nodes).toBeInstanceOf(Map)
  expect(g.peekFlow()).toBeUndefined()
  g.state.res.mana=new Decimal('1e30')
  const warm=unpackShell<ShellDisplay>(engine.evaluate({seq:2,key,inventory:shellFrame(g),demand:'base'}).preview)
  expect(warm.blueprint!.display).toEqual(unpackBlueprintPreview(computeBlueprintPreview(new Game(deserialize(serialize(g.state))))))
})
