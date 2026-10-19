import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { newState, SCHEMA } from '../src/core/economy/state'
import { deserialize, exportSave, serialize } from '../src/core/save/save'
import { createSaveLoader, readSaveCodeInBackground, readSaveSynchronously, SAVE_LOAD_TIMEOUT_MS } from '../src/ui/saveLoader'
import * as backups from '../src/core/save/retiredBackup'
import { Game } from '../src/core/economy/game'

const rawSave = () => JSON.parse(serialize(newState()))
class LoaderWorker {
  static instances: LoaderWorker[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  onerror: (() => void) | null = null
  requests: { id: number; raw: string; kind?:string }[] = []
  terminate = vi.fn()
  constructor() { LoaderWorker.instances.push(this) }
  postMessage(request: { id: number; raw: string; kind?:string }) { this.requests.push(request) }
  finish(index: number, raw: string) { this.onmessage?.({ data: { id: this.requests[index].id, raw } }) }
}
beforeEach(() => { LoaderWorker.instances = []; vi.stubGlobal('Worker', LoaderWorker) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('legacy save compatibility', () => {
  it('adopts a fully repaired worker state without scanning references again, while retaining event handlers',()=>{
    const source=new Game(deserialize(JSON.stringify({...rawSave(),schema:1,upgrades:{'u.echo':3}})))
    const design=source.createDesign('prepared',{shapes:[],nextSeq:1})
    const state=source.state
    state.blueprint.nodes.push({id:'n2',type:'sigil',design,x:0,y:0,cfg:{}})
    const before=serialize(state),scan=vi.spyOn(Game.prototype,'designReady').mockImplementation(()=>{throw new Error('unexpected reference scan')})
    try {
      const game=Game.fromPreparedSave(state)
      expect(serialize(game.state)).toBe(before)
      const record=vi.spyOn(game,'recordAction')
      game.bus.emit('ward:advance',{tier:2})
      expect(record).toHaveBeenCalledWith('ward',{tier:2})
    }finally{scan.mockRestore()}
  })
  it('validates resumable offline cursors without restricting legitimate large resource values', () => {
    const p={total:3600,remaining:3599,until:Date.now(),started:true,capped:false,before:{mana:'1e400'}}
    expect(deserialize(JSON.stringify({...rawSave(),offlineProgress:p})).offlineProgress).toEqual(p)
    for(const change of [{remaining:3601},{remaining:-1},{total:'3600'},{until:null},{started:1},{before:{mana:'NaN'}}]) {
      expect(()=>deserialize(JSON.stringify({...rawSave(),offlineProgress:{...p,...change}}))).toThrow('offlineProgress')
    }
    expect(()=>deserialize(JSON.stringify({...rawSave(),offlineProgress:p,speedrun:{}}))).toThrow('offlineProgress.speedrun')
  })
  it.each([0, -1e99, 1.5, SCHEMA + 1])('rejects schema %s before any migration', schema => {
    expect(() => deserialize(JSON.stringify({ ...rawSave(), schema }))).toThrow('schema')
  })
  it('rejects an overflowing negative schema rather than entering an endless version loop', () => {
    expect(() => deserialize('{"schema":-1e309}')).toThrow('schema')
  })
  it('rejects malformed collections, geometry and non-finite upgrade levels', () => {
    for (const change of [{ research: {} }, { upgrades: { 'u.echo': null } }, { res: { mana: 'NaN' } },
      { designs: { d1: { name: '旧图', doc: { shapes: [null], nextSeq: 2 } } } }, { blueprint: { nodes: [null], links: [] } }]) {
      expect(() => deserialize(JSON.stringify({ ...rawSave(), ...change }))).toThrow('incompatible save')
    }
    expect(() => deserialize(JSON.stringify(rawSave()).replace('"upgrades":{}', '"upgrades":{"u.echo":1e309}'))).toThrow('upgrades')
  })
  it('keeps ordinary old-schema refunds and very large finite resources unchanged', () => {
    const old = { ...rawSave(), schema: 1, research: ['r.rotcopy'], upgrades: { 'u.echo': 3 }, res: { mana: '1e400', water: '123', fire: '10', insight: '0' } }
    const state = readSaveSynchronously(JSON.stringify(old))
    expect(state.schema).toBe(SCHEMA)
    expect(state.res.mana.eq('1e400')).toBe(true)
    expect(state.res.water.eq(123)).toBe(true)
    expect(state.res.fire.eq(10 + 400 + 1400 + 4900)).toBe(true)
    expect(state.res.insight.eq(150)).toBe(true)
    expect(state.techniques).toContain('t.rotate')
  })
  it('rejects unbounded curve sampling, fractional counts and invalid automation phases before geometry runs', () => {
    const base = rawSave(), shape = { id: 's1', seq: 1, prim: 'cycloid', p: { cx: 0, cy: 0, R: .5, rot: 0, n: 1e9 } }
    for (const change of [{ n: 1e9 }, { n: -1 }, { n: 3.5 }]) {
      const state = { ...base, designs: { d1: { name: '损坏', doc: { nextSeq: 2, shapes: [{ ...shape, p: { ...shape.p, ...change } }] } } } }
      expect(() => deserialize(JSON.stringify(state))).toThrow('.n')
    }
    for (const automationPhase of [-1, .5, 1e9, '0.1']) expect(() => deserialize(JSON.stringify({ ...base, automationPhase }))).toThrow('automationPhase')
  })
  it('keeps legitimate large shapes and historic clockwise spirals, but discards an unsafe draft', () => {
    const base = rawSave(), shape = { id: 's1', seq: 1, prim: 'spiral', p: { cx: 0, cy: 0, R: 10, rot: 0, q: 12 } }
    const raw = JSON.stringify({ ...base, designs: { d1: { name: '旧螺线', doc: { nextSeq: 2, shapes: [shape] } } },
      studioDraft: { name: '损坏草稿', doc: { nextSeq: 2, shapes: [{ ...shape, p: { ...shape.p, q: 1e9 } }] } } })
    const state = readSaveSynchronously(raw)
    expect(state.designs.d1.doc.shapes[0].p).toEqual(shape.p)
    expect(state.studioDraft).toBeUndefined()
  })
  it('bounds old album review loops and preserves completed entries without a stage', async () => {
    const entry = { id: 'a1', did: 'd1', name: '旧图', doc: { shapes: [], nextSeq: 1 }, P: 1, sig: [], named: [], at: 0, slot: 0 }
    for (const stage of [0, 1.5, 1e9]) {
      expect(() => readSaveSynchronously(JSON.stringify({ ...rawSave(), schema: 7, album: [{ ...entry, stage }] }))).toThrow('album.stage')
    }
    expect(readSaveSynchronously(JSON.stringify({ ...rawSave(), schema: 7, album: [entry] })).flags['album.0.3']).toBe(1)
    vi.stubGlobal('Worker', undefined)
    const loader = createSaveLoader()
    await expect(loader.read(JSON.stringify({ ...rawSave(), schema: 7, album: [{ ...entry, stage: 1e9 }] }))).rejects.toThrow('album.stage')
    loader.dispose()
  })
  it('requires background loading for an expensive legacy refund when Workers are unavailable', async () => {
    vi.stubGlobal('Worker', undefined)
    const loader = createSaveLoader(), raw = JSON.stringify({ ...rawSave(), schema: 1, upgrades: { 'u.echo': 1e9 } })
    await expect(loader.read(raw)).rejects.toThrow('requires background loading')
    loader.dispose()
  })
})

describe('bounded save loading worker', () => {
  it.each([false,true])('bounds a stalled migration backup with worker unavailable=%s',async(noWorker)=>{
    vi.useFakeTimers()
    if(noWorker)vi.stubGlobal('Worker',undefined)
    let release:()=>void=()=>{}
    const backup=vi.spyOn(backups,'backupRetiredStage').mockImplementation(()=>new Promise<void>(resolve=>{release=resolve}))
    const loader=createSaveLoader(),raw=serialize(newState())
    try {
      const pending=loader.read(raw),failed=expect(pending).rejects.toThrow('超时')
      if(!noWorker)LoaderWorker.instances[0].finish(0,raw)
      await vi.advanceTimersByTimeAsync(SAVE_LOAD_TIMEOUT_MS)
      await failed
      release();await Promise.resolve();await Promise.resolve()
      backup.mockResolvedValue()
      const retry=loader.read(raw)
      if(!noWorker)LoaderWorker.instances.at(-1)!.finish(0,raw)
      expect((await retry).schema).toBe(SCHEMA)
    }finally{loader.dispose();backup.mockRestore()}
  })
  it('does not run legacy migrations on a worker response on the UI thread',async()=>{
    const loader=createSaveLoader(),raw=serialize(newState()),pending=loader.read(raw)
    const failed=expect(pending).rejects.toThrow('Snapshot version mismatch')
    LoaderWorker.instances[0].finish(0,JSON.stringify({...JSON.parse(raw),schema:1,upgrades:{'u.echo':3}}))
    await failed;loader.dispose()
  })
  it('accepts an external migration backup only for the exact original bytes and still validates the save',async()=>{
    vi.stubGlobal('Worker',undefined)
    const raw=JSON.stringify({...rawSave(),schema:13,flags:{started:1}})
    const backup=vi.spyOn(backups,'backupRetiredStage').mockRejectedValue(new Error('backup unavailable'))
    const loader=createSaveLoader(raw)
    try {
      expect((await loader.read(raw)).schema).toBe(SCHEMA)
      expect(backup).not.toHaveBeenCalled()
      await expect(loader.read(raw+' ')).rejects.toThrow('backup unavailable')
      const malformed=JSON.stringify({...rawSave(),schema:13,designs:{broken:null}}),invalid=createSaveLoader(malformed)
      try {await expect(invalid.read(malformed)).rejects.toThrow('incompatible save')}
      finally {invalid.dispose()}
    } finally {loader.dispose();backup.mockRestore()}
  })
  it('rejects an interrupted migration while its durable backup is still committing, and retries without a cached reset',async()=>{
    let release:()=>void=()=>{}
    const backup=vi.spyOn(backups,'backupRetiredStage').mockImplementation(()=>new Promise<void>(resolve=>{release=resolve}))
    const loader=createSaveLoader(),old=JSON.stringify({...rawSave(),schema:13,flags:{'ink.0':1}}),fresh=serialize(newState())
    try {
      const pending=loader.read(old),failed=expect(pending).rejects.toThrow('取消'),worker=LoaderWorker.instances[0]
      worker.onmessage?.({data:{id:worker.requests[0].id,raw:fresh,retiredStage:true}})
      expect(backup).toHaveBeenCalledWith(old,true)
      loader.cancel();release();await failed
      backup.mockResolvedValue()
      const next=loader.read(old)
      expect(LoaderWorker.instances).toHaveLength(2)
      LoaderWorker.instances[1].finish(0,fresh)
      expect((await next).schema).toBe(SCHEMA)
    }finally{loader.dispose();backup.mockRestore()}
  })
  it('decodes recovery journals in the same cancellable worker, independently of save-state cache entries', async () => {
    const loader=createSaveLoader(), pending=loader.journal('SWJ1.compressed-test'), worker=LoaderWorker.instances[0]
    expect(worker.requests[0].kind).toBe('journal')
    const patch={slot:1,seq:1,root:'{}',records:{},designs:[],album:0,steps:0,draft:false}
    worker.onmessage?.({data:{id:worker.requests[0].id,patch}})
    expect(await pending).toEqual(patch)
    const cancelled=loader.journal('SWJ1.other'), rejected=expect(cancelled).rejects.toThrow('取消')
    loader.dispose();await rejected
  })
  it('keeps the UI task free, times out a nonresponding job, then loads the next slot in a fresh worker', async () => {
    vi.useFakeTimers()
    const loader = createSaveLoader(), old = JSON.stringify({ ...rawSave(), schema: 1, upgrades: { 'u.echo': 1e9 } })
    const pending = loader.read(old), failed = expect(pending).rejects.toThrow('超时')
    expect(LoaderWorker.instances[0].requests[0].raw).toBe(old)
    await vi.advanceTimersByTimeAsync(SAVE_LOAD_TIMEOUT_MS)
    await failed
    expect(LoaderWorker.instances[0].terminate).toHaveBeenCalledOnce()
    const healthy = loader.read(serialize(newState()))
    expect(LoaderWorker.instances).toHaveLength(2)
    LoaderWorker.instances[1].finish(0, serialize(newState()))
    expect((await healthy).schema).toBe(SCHEMA)
    loader.dispose()
  })
  it('cancels only the pending read and ignores late responses without discarding other successful reads', async () => {
    const loader = createSaveLoader(), raw = serialize(newState())
    const pending = loader.read(raw), failed = expect(pending).rejects.toThrow('取消')
    const stale = LoaderWorker.instances[0].onmessage!
    loader.cancel(); await failed
    expect(LoaderWorker.instances[0].terminate).toHaveBeenCalledOnce()
    stale({ data: { id: 1, raw } })
    const next = loader.read(raw)
    LoaderWorker.instances[1].finish(0, raw)
    expect((await next).schema).toBe(SCHEMA)
    loader.dispose()
  })
  it('does not confuse the cached states of different slots', async () => {
    const loader = createSaveLoader(), one = newState(), two = newState()
    one.res.mana = new Decimal(111); two.res.mana = new Decimal(222)
    const firstRaw = serialize(one), secondRaw = serialize(two)
    const first = loader.read(firstRaw)
    LoaderWorker.instances[0].finish(0, firstRaw)
    expect((await first).res.mana.eq(111)).toBe(true)
    const second = loader.read(secondRaw)
    LoaderWorker.instances[0].finish(1, secondRaw)
    expect((await second).res.mana.eq(222)).toBe(true)
    expect((await loader.read(firstRaw)).res.mana.eq(111)).toBe(true)
    expect((await loader.read(secondRaw)).res.mana.eq(222)).toBe(true)
    expect(LoaderWorker.instances[0].requests).toHaveLength(2)
    loader.dispose()
  })
  it('uses bounded compatibility after a CSP or module-load failure', async () => {
    const loader = createSaveLoader(), raw = serialize(newState()), pending = loader.read(raw)
    LoaderWorker.instances[0].onerror!()
    expect((await pending).schema).toBe(SCHEMA)
    await expect(loader.read(JSON.stringify({ ...rawSave(), schema: 1, upgrades: { 'u.echo': 1e9 } }))).rejects.toThrow('requires background loading')
    loader.dispose()
  })
  it('keeps imported save codes on the same bounded path', async () => {
    const pending = readSaveCodeInBackground(exportSave(newState()))
    expect(LoaderWorker.instances[0].requests[0].raw).toMatch(/^SW1\./)
    LoaderWorker.instances[0].finish(0, serialize(newState()))
    expect((await pending).schema).toBe(SCHEMA)
    await expect(readSaveCodeInBackground('bad code')).rejects.toThrow('prefix')
  })
})


it('isolates cached validated collections and preserves Decimal methods without re-parsing',async()=>{
  const loader=createSaveLoader(),state=newState()
  state.starCosts.test=new Decimal('1e400');state.res.mana=new Decimal(111)
  state.guide.done=['original'];state.run.manaTotal=new Decimal(222)
  const raw=serialize(state),pending=loader.read(raw)
  LoaderWorker.instances[0].finish(0,raw)
  const first=await pending
  first.res.mana=new Decimal(999);first.starCosts.test=new Decimal(1);first.guide.done.push('changed')
  const second=await loader.read(raw)
  expect(second.res.mana.eq(111)).toBe(true);expect(second.starCosts.test.eq('1e400')).toBe(true)
  expect(second.run.manaTotal.eq(222)).toBe(true);expect(second.guide.done).toEqual(['original'])
  second.guide.done.push('again')
  expect((await loader.read(raw)).guide.done).toEqual(['original'])
  expect(LoaderWorker.instances[0].requests).toHaveLength(1)
  loader.dispose()
})


it('copies validated snapshots on older browsers without structuredClone',async()=>{
  vi.stubGlobal('structuredClone',undefined)
  const loader=createSaveLoader(),raw=serialize(newState()),pending=loader.read(raw)
  LoaderWorker.instances[0].finish(0,raw)
  ;(await pending).guide.done.push('changed')
  const state=await loader.read(raw)
  expect(state.guide.done).toEqual([]);expect(state.res.mana.eq(0)).toBe(true)
  loader.dispose()
})
