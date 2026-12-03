import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { SavePartsBuilder } from '../src/core/save/parts'
import { savedPreview } from '../src/ui/studio/previewCache'
import { adoptSimulation, createSaveSimulation, SaveSimulationEngine, SAVE_SIMULATION_TIMEOUT_MS, type SimulationReply, type SimulationRequest } from '../src/ui/saveSimulation'

function deployed() {
  const g = new Game(newState(1_000_000))
  g.state.flags.started = 1
  g.state.designs.d2 = { id: 'd2', name: '三角', rev: 1, created: 1, updated: 1, history: [],
    doc: { shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .6, rot: 0 } }], nextSeq: 2 } }
  g.state.designOrder = ['d2']; g.state.nextId = 3
  g.state.blueprint.nodes.push({ id: 'n2', type: 'sigil', design: 'd2', x: 0, y: 0, cfg: { combined: 1 } })
  g.state.blueprint.links.push({ id: 'l1', from: 'n2', fromPort: 'out', to: 'n1', toPort: 'in' })
  return g
}
function amplified(disabled = false) {
  const g = deployed()
  g.state.research.push('r.amplifier'); g.state.upgrades['u.slots'] = 1
  g.state.designs.d3 = { id: 'd3', name: '增幅', rev: 1, created: 1, updated: 1, history: [],
    doc: { shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .5 } }], nextSeq: 2 } }
  g.state.designOrder.push('d3'); g.state.nextId = 4
  g.state.blueprint.nodes.push({ id: 'n3', type: 'sigil', design: 'd3', x: 100, y: 0,
    ...(disabled ? { cfg: { disabled: 1 } } : {}) })
  g.state.blueprint.links = [
    { id: 'l2', from: 'n2', fromPort: 'out', to: 'n3', toPort: 'in' },
    { id: 'l3', from: 'n3', fromPort: 'out', to: 'n1', toPort: 'in' },
  ]
  g.invalidate()
  return g
}
class SimulationWorker {
  static instances: SimulationWorker[] = []
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  requests: SimulationRequest[] = []
  terminate = vi.fn()
  constructor() { SimulationWorker.instances.push(this) }
  postMessage(request: SimulationRequest) { this.requests.push(request) }
  finish(reply: SimulationReply) { this.onmessage?.({ data: reply }) }
}
beforeEach(() => { SimulationWorker.instances = []; vi.stubGlobal('Worker', SimulationWorker) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('startup settlement keeps game semantics', () => {
  it('hands off the curve benchmark needed to reuse a curved amplifier in the workshop', () => {
    const g = amplified(), doc = g.state.designs.d3.doc
    doc.shapes.push({ id: 's2', seq: 2, prim: 'arc', p: { x1: -.5, y1: 0, x2: .5, y2: 0, h: .25 } })
    doc.nextSeq = 3
    g.state.research.push('r.arc'); g.invalidate()
    const engine = new SaveSimulationEngine(), now = g.state.lastSeen
    engine.compute({ id: 1, kind: 'begin', raw: serialize(g.state), now })
    adoptSimulation(g, engine.compute({ id: 2, kind: 'handoff', now }))
    expect(savedPreview(g, doc, 'd3')?.curveQuality).toEqual(new Game().curveQuality(doc))
  })

  it.each([false, true])('preserves amplifier power and warm caches after offline settlement (disabled: %s)', disabled => {
    const g = amplified(disabled), engine = new SaveSimulationEngine(), now = g.state.lastSeen + 3600_000
    const expected = new Game(deserialize(serialize(g.state))), expectedGains = expected.simulate(3600)
    let reply = engine.compute({ id: 1, kind: 'begin', raw: serialize(g.state), now, offline: true })
    for (let i = 0; reply.progress && i < 100; i++) reply = engine.compute({ id: i + 2, kind: 'advance', now })
    expect(reply.progress).toBeUndefined()
    expect(reply.report?.gains).toEqual(Object.fromEntries(Object.entries(expectedGains).map(([id, n]) => [id, n.toString()])))
    const handoff = engine.compute({ id: 102, kind: 'handoff', now })
    expect(handoff.production.map(row => row.id)).toContain('d3')
    expect(handoff.geometry?.map(row => row.id)).toContain('d3')
    adoptSimulation(g, handoff)
    const geometry = vi.spyOn(g as unknown as { geometryAnalysis: (...args: unknown[]) => unknown }, 'geometryAnalysis')
    const amp = g.state.blueprint.nodes.find(n => n.id === 'n3')!
    expect(g.designReady('d3')).toBe(true)
    expect(g.peekAnalysis('d3')?.kind).toBe('amplifier')
    expect(g.peekProductionShape('d3')?.kind).toBe('amplifier')
    expect(amp.cfg?.disabled === 1).toBe(disabled)
    expect(g.sigilEnabled(amp)).toBe(!disabled)
    expect(amp.cfg?.solveHeld).not.toBe(1)
    expect(g.flow.nodes.get('n3')?.active).toBe(!disabled)
    expect(g.rate('mana').toString()).toBe(expected.rate('mana').toString())
    g.analysisFor('d3')
    expect(geometry).not.toHaveBeenCalled()
  })

  it('preserves an old planar stage and queues its legitimate waiting time without creating a template run',()=>{
    const g=deployed(),engine=new SaveSimulationEngine(),now=g.state.lastSeen,ids=[...g.state.designOrder],created=g.state.created
    g.state.flags['ink.0']=1;g.state.flags['ink.entryPending']=1;g.state.res['ink.raw']=new Decimal(1)
    const prepared=engine.compute({id:1,kind:'begin',raw:serialize(g.state),now,offline:true,waiting:3600}),state=deserialize(prepared.raw)
    expect(prepared.progress?.total).toBe(3600)
    expect(prepared.report).toBeUndefined();expect(state.life.playTime).toBe(g.state.life.playTime)
    expect(state.designOrder).toEqual(ids);expect(state.created).toBe(created)
    expect(state.res['ink.raw']).toBeUndefined();expect(state.flags['ink.entryPending']).toBeUndefined()
  })

  it('preserves exact offline gains, automatic purchases and unlocks, including the offline cap', () => {
    const original = deployed(); original.state.stars = ['s.ink', 's.ring', 's.condense']; original.state.res.mana = new Decimal(1e8)
    const raw = serialize(original.state), now = 1_000_000 + 24 * 3600_000
    const expected = new Game(deserialize(raw)), seconds = Math.min(24 * 3600, expected.stats.get('offline.cap') * 3600)
    const gains = expected.simulate(seconds)
    expect(expected.state.upgrades['u.ink']).toBeGreaterThan(0)
    expect(expected.state.upgrades['u.capacity']).toBeGreaterThan(0)
    const engine = new SaveSimulationEngine(), reply = engine.compute({ id: 1, kind: 'prepare', raw, now, offline: true })
    expect(reply.report).toEqual({ seconds, capped: true, gains: Object.fromEntries(Object.entries(gains).map(([id, n]) => [id, n.toString()])) })
    expect(JSON.parse(reply.raw)).toEqual(JSON.parse(serialize(expected.state)))
    const before = deserialize(reply.raw).life.playTime
    const handoff = engine.compute({ id: 2, kind: 'handoff', now })
    expect(deserialize(handoff.raw).life.playTime).toBe(before)
  })
  it('keeps normal title production and automation in the original tick order', () => {
    const initial = deployed(); initial.state.res.mana = new Decimal(1e8)
    initial.state.stars=['s.ink','s.ring','s.condense']
    const raw = serialize(initial.state), expected = new Game(deserialize(raw)), engine = new SaveSimulationEngine()
    engine.compute({ id: 1, kind: 'prepare', raw, now: 1_000_001 })
    let reply: SimulationReply | undefined
    for (const [i, dt] of [.1, .4, 2, 5, .1].entries()) {
      expected.tick(dt, dt)
      reply = engine.compute({ id: i + 2, kind: 'tick', now: 1_000_000 + i * 1000, dt, onlineSeconds: dt })
      expect(JSON.parse(reply.raw)).toEqual(JSON.parse(serialize(expected.state)))
    }
    expect(deserialize(reply!.raw).life.playTime).toBeCloseTo(7.6)
    expect(deserialize(reply!.raw).run.manaTotal.gt(0)).toBe(true)
    expect(deserialize(reply!.raw).upgrades['u.ink']).toBeGreaterThan(0)
  })
  it('never credits absent time, title time or recorded actions to a speedrun', () => {
    const g = deployed(); g.state.speedrun = newState(1_000_000, 'speedrun').speedrun
    const raw = serialize(g.state), engine = new SaveSimulationEngine()
    const prepared = engine.compute({ id: 1, kind: 'prepare', raw, now: 100_000_000, offline: true })
    const tick = engine.compute({ id: 2, kind: 'tick', now: 100_000_100, dt: 5, onlineSeconds: 1000 })
    expect(prepared.report).toBeUndefined(); expect(tick.report).toBeUndefined()
    const expected = new Game(deserialize(raw)); void expected.produce
    expect(JSON.parse(tick.raw)).toEqual(JSON.parse(serialize(expected.state)))
  })
  it('hands off warm production and geometry without repeating the cold solve', () => {
    const g = deployed(), engine = new SaveSimulationEngine()
    const first = engine.compute({ id: 1, kind: 'prepare', raw: serialize(g.state), now: 1_000_000 })
    adoptSimulation(g, first)
    const geometry = vi.spyOn(g as unknown as { geometryAnalysis: (...args: unknown[]) => unknown }, 'geometryAnalysis')
    expect(g.rate('mana').gt(0)).toBe(true); expect(geometry).not.toHaveBeenCalled()
    adoptSimulation(g, engine.compute({ id: 2, kind: 'handoff', now: 1_000_001 }))
    g.analysisFor('d2'); expect(geometry).not.toHaveBeenCalled()
    const before = g.productionShape('d2')!.quality
    g.state.designs.d2 = { ...g.state.designs.d2, doc: { ...g.state.designs.d2.doc, shapes: [] }, rev: 2 }
    g.invalidate()
    expect(g.productionShape('d2')!.quality).not.toBe(before); expect(geometry).toHaveBeenCalled()
  })
  it('retains verified geometry and delivery when skipping from the displayed checkpoint', () => {
    const g = deployed(), engine = new SaveSimulationEngine(), now = 1_000_000 + 3600_000
    const displayed = engine.compute({ id: 1, kind: 'begin', raw: serialize(g.state), now, offline: true })
    const expected = new Game(deserialize(displayed.raw))
    expected.settleAtCurrentRates(3600)
    const geometry = vi.spyOn(Game.prototype as unknown as { geometryAnalysis: (...args: unknown[]) => unknown }, 'geometryAnalysis')
    const skipped = engine.compute({ id: 2, kind: 'skip', raw: displayed.raw, now })
    expect(geometry).not.toHaveBeenCalled()
    expect(deserialize(skipped.raw).res.mana.toString()).toBe(expected.state.res.mana.toString())
    const handoff = engine.compute({ id: 3, kind: 'handoff', now })
    expect(handoff.geometry?.some(row => row.id === 'd2')).toBe(true)
    expect(geometry).not.toHaveBeenCalled()
  })
  it('rejects cache entries for different documents or changed geometric contexts', () => {
    const source = deployed(); void source.produce
    const row = source.productionCacheEntries()[0], next = new Game(deserialize(serialize(source.state)))
    expect(next.rememberProductionCache(row)).toBe(true)
    next.state.designs.d2.doc.shapes[0].p.R = .8
    expect(next.rememberProductionCache(row)).toBe(false)
    next.state.designs.d2.doc.shapes[0].p.R = .6
    next.state.rules['st.echo'] = 'mastered'; next.invalidate()
    expect(next.rememberProductionCache(row)).toBe(false)
  })
  it('does not reuse curve scores when another snapshot has the same revision and a different body', () => {
    const g = deployed(), engine = new SaveSimulationEngine(), now = g.state.lastSeen
    engine.compute({ id: 1, kind: 'begin', raw: serialize(g.state), now })
    engine.compute({ id: 2, kind: 'handoff', now })
    g.state.designs.d2.doc.shapes[0].p.R = .8
    const quality = vi.spyOn(Game.prototype, 'curveQuality')
    engine.compute({ id: 3, kind: 'begin', raw: serialize(g.state), now })
    engine.compute({ id: 4, kind: 'handoff', now })
    expect(quality).toHaveBeenCalledWith(g.state.designs.d2.doc)
  })
  it('rejects production handoffs created before area-scaled sub-sigil load', () => {
    const g = deployed(); g.productionShape('d2')
    const row = g.productionCacheEntries()[0], next = new Game(deserialize(serialize(g.state)))
    expect(row.key).toContain('sub-area-load:1|')
    expect(next.rememberProductionCache({ ...row, key: row.key.replace('sub-area-load:1|', '') })).toBe(false)
    expect(next.rememberProductionCache(row)).toBe(true)
  })
  it('rejects a nested cache when another save reuses child revisions for different geometry', () => {
    const g=deployed();g.state.ward=3;g.state.research=['r.sub']
    const child=g.state.designs.d2
    g.state.designs.d3={...child,id:'d3',doc:{shapes:[{id:'s1',seq:1,prim:'sub',p:{cx:0,cy:0,r:.5,rot:0,did:2}}],nextSeq:2}}
    g.state.designOrder.push('d3');g.invalidate();g.productionShape('d3')
    const row=g.productionCacheEntries().find(r=>r.id==='d3')!,next=new Game(deserialize(serialize(g.state)))
    expect(next.rememberProductionCache(row)).toBe(true)
    next.state.designs.d2.doc.shapes[0].p.R=.8
    expect(next.rememberProductionCache(row)).toBe(false)
  })
  it('preserves immutable save records, edited guide preferences and confirmed timestamps while adopting progress', () => {
    const g = deployed(), engine = new SaveSimulationEngine()
    engine.compute({ id: 1, kind: 'prepare', raw: serialize(g.state), now: 1_000_000 })
    const builder = new SavePartsBuilder(); builder.capture(g.state)
    const design = g.state.designs.d2
    g.state.guide.done = ['player-setting']; g.state.lastSeen = 1_000_001
    adoptSimulation(g, engine.compute({ id: 2, kind: 'tick', now: 1_000_002, dt: .1 }))
    expect(g.state.designs.d2).toBe(design); expect(g.state.guide.done).toEqual(['player-setting'])
    expect(g.state.lastSeen).toBe(1_000_001)
    expect(builder.capture(g.state).records).toEqual({})
  })
})

describe('cancellable startup simulation', () => {
  it('lets a delayed worker remain pending without running Game.tick on the UI thread', async () => {
    const tick = vi.spyOn(Game.prototype, 'tick'), session = createSaveSimulation()
    const raw = serialize(newState()), pending = session.send({ kind: 'prepare', now: 1, raw })
    expect(tick).not.toHaveBeenCalled()
    const worker = SimulationWorker.instances[0], request = worker.requests[0]
    worker.finish({ id: request.id, raw, at: 1, production: [], events: [] })
    expect((await pending).raw).toBe(raw); session.dispose()
  })
  it('times out, terminates the worker, and never retries its tick synchronously', async () => {
    vi.useFakeTimers()
    const session = createSaveSimulation(), tick = vi.spyOn(Game.prototype, 'tick')
    const pending = session.send({ kind: 'prepare', now: 1, raw: serialize(newState()) })
    const rejected = expect(pending).rejects.toThrow('超时')
    await vi.advanceTimersByTimeAsync(SAVE_SIMULATION_TIMEOUT_MS); await rejected
    expect(SimulationWorker.instances[0].terminate).toHaveBeenCalledOnce(); expect(tick).not.toHaveBeenCalled()
  })
  it('ignores late and mismatched replies after cancellation', async () => {
    const raw = serialize(newState()), session = createSaveSimulation(), pending = session.send({ kind: 'prepare', now: 1, raw })
    const worker = SimulationWorker.instances[0], stale = worker.onmessage!
    worker.finish({ id: 999, raw, at: 1, production: [], events: [] })
    const rejected = expect(pending).rejects.toThrow('取消'); session.dispose(); await rejected
    stale({ data: { id: 1, raw, at: 1, production: [], events: [] } })
    await expect(session.send({ kind: 'tick', now: 2, dt: 1 })).rejects.toThrow('取消')
  })
  it('requires background calculation for dense or long-offline saves when workers are denied', async () => {
    vi.stubGlobal('Worker', undefined)
    const g = deployed(), raw = serialize(g.state)
    const recent = createSaveSimulation()
    expect((await recent.send({ kind: 'prepare', now: 1_000_000, raw })).production).toHaveLength(1)
    const handoff = await recent.send({ kind: 'handoff', now: 1_000_000, reuseDesigns: true })
    expect(Object.keys(JSON.parse(handoff.raw).designs)).toEqual(g.state.designOrder)
    recent.dispose()
    const offline = createSaveSimulation()
    await expect(offline.send({ kind: 'prepare', now: 10_000_000, raw, offline: true })).rejects.toThrow('requires background loading')
    offline.dispose()
    g.state.designs.d2.doc.shapes[0].prim = 'cycloid'; g.state.designs.d2.doc.shapes[0].p = { cx: 0, cy: 0, R: .5, rot: 0, n: 12 }
    const dense = createSaveSimulation()
    await expect(dense.send({ kind: 'prepare', now: 1_000_000, raw: serialize(g.state) })).rejects.toThrow('requires background loading')
    dense.dispose()
  })
})


it('splits the original offline iterator without changing purchases, resources or final state',()=>{
  const initial=deployed();initial.state.res.mana=new Decimal(1e8);initial.state.stars=['s.ink','s.ring','s.condense']
  const raw=serialize(initial.state),seconds=3600,now=initial.state.lastSeen+seconds*1000
  const expected=new Game(deserialize(raw)),gains=expected.simulate(seconds);expected.state.lastSeen=now
  let clock=0;vi.spyOn(performance,'now').mockImplementation(()=>clock+=101)
  const engine=new SaveSimulationEngine()
  let reply=engine.compute({id:1,kind:'begin',raw,now,offline:true}),chunks=0
  expect(reply.progress).toEqual({total:seconds,done:0});expect(deserialize(reply.raw).res.mana.eq(1e8)).toBe(true)
  while(reply.progress){reply=engine.compute({id:++chunks+1,kind:'advance',now});expect(chunks).toBeLessThan(100)}
  expect(chunks).toBeGreaterThan(1)
  expect(JSON.parse(reply.raw)).toEqual(JSON.parse(serialize(expected.state)))
  expect(reply.report?.gains).toEqual(Object.fromEntries(Object.entries(gains).map(([id,n])=>[id,n.toString()])))
})

it('resumes an unfinished cursor from a saved checkpoint without re-running interval setup',()=>{
  const initial=deployed(),raw=serialize(initial.state),now=initial.state.lastSeen+3600_000
  const expected=new Game(deserialize(raw));expected.simulate(3600);expected.state.lastSeen=now
  let clock=0;vi.spyOn(performance,'now').mockImplementation(()=>clock+=101)
  let engine=new SaveSimulationEngine()
  adoptSimulation(initial,engine.compute({id:1,kind:'begin',raw,now,offline:true}))
  const library=initial.state.designs
  let reply=engine.compute({id:2,kind:'advance',now,reuseDesigns:true});expect(reply.progress!.done).toBeGreaterThan(0)
  expect(reply.reuseDesigns).toBe(true);expect(JSON.parse(reply.raw).designs).toEqual({})
  adoptSimulation(initial,reply)
  expect(initial.state.designs).toBe(library)
  const completed=reply.progress!.done,saved=serialize(initial.state)
  engine=new SaveSimulationEngine();reply=engine.compute({id:3,kind:'begin',raw:saved,now:now+5000,offline:true})
  expect(reply.progress!.done).toBe(completed)
  for(let i=4;reply.progress;i++){reply=engine.compute({id:i,kind:'advance',now});expect(i).toBeLessThan(100)}
  expect(JSON.parse(reply.raw)).toEqual(JSON.parse(serialize(expected.state)))
})

it('batches offline automation and keeps the selected mode through a saved checkpoint', () => {
  const initial = deployed()
  initial.state.res.mana = new Decimal(1e8)
  initial.state.stars = ['s.ink', 's.ring', 's.condense']
  const raw = serialize(initial.state), seconds = 3600, now = initial.state.lastSeen + seconds * 1000
  const expected = new Game(deserialize(raw))
  expected.simulate(seconds, true)
  expected.state.lastSeen = now
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock += 101)

  const precise = new SaveSimulationEngine()
  precise.compute({ id: 1, kind: 'begin', raw, now, offline: true })
  const preciseStep = precise.compute({ id: 2, kind: 'advance', now }).progress!.done

  const fast = new SaveSimulationEngine()
  fast.compute({ id: 1, kind: 'begin', raw, now, offline: true, fastOffline: true })
  const checkpoint = fast.compute({ id: 2, kind: 'advance', now })
  expect(checkpoint.progress!.done).toBeGreaterThan(preciseStep)
  expect(deserialize(checkpoint.raw).offlineProgress?.fast).toBe(true)

  const resumed = new SaveSimulationEngine()
  let reply = resumed.compute({ id: 3, kind: 'begin', raw: checkpoint.raw, now, offline: true, fastOffline: false })
  for (let id = 4; reply.progress; id++) {
    expect(id).toBeLessThan(100)
    reply = resumed.compute({ id, kind: 'advance', now })
  }
  expect(JSON.parse(reply.raw)).toEqual(JSON.parse(serialize(expected.state)))
})

it('sends a changed drawing even when its numeric revision stays the same',()=>{
  const g=deployed(),engine=new SaveSimulationEngine(),now=g.state.lastSeen+3600_000
  adoptSimulation(g,engine.compute({id:1,kind:'begin',raw:serialize(g.state),now,offline:true}))
  const previous=g.state.designs.d2
  const replace=(owner:Game)=>{
    const design=owner.state.designs.d2
    design.doc={...design.doc,nextSeq:design.doc.nextSeq+1}
  }
  Game.unlockChecks.push(replace)
  try {
    const reply=engine.compute({id:2,kind:'advance',now,reuseDesigns:true})
    expect(reply.reuseDesigns).toBe(false)
    adoptSimulation(g,reply)
    expect(g.state.designs.d2.rev).toBe(previous.rev)
    expect(g.state.designs.d2.doc.nextSeq).toBeGreaterThan(previous.doc.nextSeq)
    const handoff=engine.compute({id:3,kind:'handoff',now,reuseDesigns:true})
    expect(handoff.reuseDesigns).toBe(true)
    adoptSimulation(g,handoff)
    expect(JSON.parse(serialize(g.state)).designs).toEqual(JSON.parse(reply.raw).designs)
  } finally { Game.unlockChecks.splice(Game.unlockChecks.indexOf(replace),1) }
})

it('never creates an offline cursor or counts preparation time for speedruns',()=>{
  const initial=deployed();initial.state.speedrun=newState(1_000_000,'speedrun').speedrun
  const engine=new SaveSimulationEngine(),raw=serialize(initial.state)
  const reply=engine.compute({id:1,kind:'begin',raw,now:100_000_000,offline:true})
  expect(reply.progress).toBeUndefined();expect(reply.report).toBeUndefined()
  expect(deserialize(reply.raw).speedrun!.elapsed).toBe(0)
})

it('skips the whole capped interval at current rates without automation, then resumes automation live',()=>{
  const initial=deployed()
  initial.state.rules['core.tri']='mastered'
  initial.state.stars=['s.ink','s.ring','s.condense'];initial.state.res.mana=new Decimal(1e8)
  const engine=new SaveSimulationEngine(),now=initial.state.lastSeen+24*3600_000
  const begin=engine.compute({id:1,kind:'begin',raw:serialize(initial.state),now,offline:true})
  const before=new Game(deserialize(begin.raw)),seconds=before.state.offlineProgress!.remaining,rate=before.rate('mana')
  expect(rate.gt(0)).toBe(true)
  const tick=vi.spyOn(Game.prototype,'tick'),steps=vi.spyOn(Game.prototype,'tickSteps'),automation=vi.spyOn(Game.prototype,'runFamiliars')
  const reply=engine.compute({id:2,kind:'skip',now}),after=new Game(deserialize(reply.raw))
  expect(after.state.res.mana.eq(before.state.res.mana.add(rate.mul(seconds)))).toBe(true)
  expect(after.state.run.manaTotal.eq(before.state.run.manaTotal.add(rate.mul(seconds)))).toBe(true)
  expect(after.state.life.manaTotal.eq(before.state.life.manaTotal.add(rate.mul(seconds)))).toBe(true)
  expect(after.state.run.time).toBe(before.state.run.time+seconds)
  expect(after.state.upgrades).toEqual(before.state.upgrades)
  expect(after.state.research).toEqual(before.state.research)
  expect(after.state.offlineProgress).toBeUndefined();expect(reply.progress).toBeUndefined()
  expect(reply.report).toMatchObject({seconds,capped:true,skippedSeconds:seconds})
  expect(tick).not.toHaveBeenCalled();expect(steps).not.toHaveBeenCalled();expect(automation).not.toHaveBeenCalled()
  const repeated=engine.compute({id:3,kind:'skip',now})
  expect(repeated.raw).toBe(reply.raw);expect(repeated.report).toBeUndefined()
  after.tick(.5,0)
  expect(after.state.upgrades['u.ink']).toBeGreaterThan(before.state.upgrades['u.ink']??0)
})

it('keeps completed gains when skipping a restored partial interval and reports the entire reward',()=>{
  const initial=deployed(),now=initial.state.lastSeen+3600_000
  initial.state.rules['core.tri']='mastered'
  let clock=0;vi.spyOn(performance,'now').mockImplementation(()=>clock+=101)
  let engine=new SaveSimulationEngine()
  engine.compute({id:1,kind:'begin',raw:serialize(initial.state),now,offline:true})
  let reply=engine.compute({id:2,kind:'advance',now})
  expect(reply.progress!.done).toBeGreaterThan(0)
  const checkpoint=new Game(deserialize(reply.raw)),pending=checkpoint.state.offlineProgress!,rate=checkpoint.rate('mana')
  engine=new SaveSimulationEngine();engine.compute({id:3,kind:'begin',raw:reply.raw,now,offline:true})
  reply=engine.compute({id:4,kind:'skip',now})
  const after=deserialize(reply.raw),expected=checkpoint.state.res.mana.add(rate.mul(pending.remaining))
  expect(after.res.mana.eq(expected)).toBe(true)
  expect(new Decimal(reply.report!.gains.mana).eq(expected.sub(initial.state.res.mana))).toBe(true)
  expect(reply.report).toMatchObject({seconds:3600,skippedSeconds:pending.remaining})
  expect(after.offlineProgress).toBeUndefined();expect(after.lastSeen).toBe(now)
  const handoff=engine.compute({id:5,kind:'handoff',now})
  expect(deserialize(handoff.raw).res.mana.eq(expected)).toBe(true)
})

it('discards an in-flight batch completed after the skip click and freezes the displayed checkpoint rates',()=>{
  const initial=deployed(),now=initial.state.lastSeen+3600_000
  initial.state.rules['core.tri']='mastered'
  initial.state.stars=['s.ink','s.ring','s.condense'];initial.state.res.mana=new Decimal(1e8)
  const engine=new SaveSimulationEngine()
  const displayed=engine.compute({id:1,kind:'begin',raw:serialize(initial.state),now,offline:true})
  const frozen=new Game(deserialize(displayed.raw)),remaining=frozen.state.offlineProgress!.remaining,rate=frozen.rate('mana')
  const late=engine.compute({id:2,kind:'advance',now})
  expect(deserialize(late.raw).upgrades['u.ink']).toBeGreaterThan(0)
  const skipped=engine.compute({id:3,kind:'skip',raw:displayed.raw,now}),after=deserialize(skipped.raw)
  expect(after.upgrades).toEqual(frozen.state.upgrades)
  expect(after.res.mana.eq(frozen.state.res.mana.add(rate.mul(remaining)))).toBe(true)
  expect(skipped.events).toEqual([])
})
