import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { newState } from '../src/core/economy/state'
import { importSave, serialize } from '../src/core/save/save'
import { journalKey,mergeSave,SavePartsBuilder,type SaveImage,type SavePatch } from '../src/core/save/parts'
const fixture=vi.hoisted(()=>({transport:{} as {send:(patch?:SavePatch)=>Promise<Record<number,SaveImage>|void>;dispose:()=>void}}))
vi.mock('../src/ui/saveTransport',()=>({saveTransport:()=>fixture.transport,directSaveTransport:()=>fixture.transport}))
let runtime:typeof import('../src/ui/runtime'),paused=false,failed=false,readFailed=false,quota=false,selectionFailed=false
let values:Map<string,string>,images:Record<number,SaveImage>,gates:Array<()=>void>,reload:ReturnType<typeof vi.fn>
beforeEach(async()=>{
  vi.resetModules();paused=false;failed=false;readFailed=false;quota=false;selectionFailed=false;values=new Map();images={};gates=[];reload=vi.fn()
  fixture.transport={async send(patch){
    if(!patch){if(readFailed)throw new Error('database unavailable');return structuredClone(images)}
    if(failed)throw new Error('database quota')
    if(paused)await new Promise<void>(resolve=>gates.push(resolve))
    images[patch.slot]=mergeSave(images[patch.slot],patch)
  },dispose:()=>{}}
  vi.stubGlobal('indexedDB',{})
  vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{if((quota&&k.startsWith('sigilwright.save.journal.'))||(selectionFailed&&k==='sigilwright.save.active.v1'))throw new DOMException('quota','QuotaExceededError');values.set(k,v)},removeItem:(k:string)=>{values.delete(k)}})
  vi.stubGlobal('window',{clearInterval:vi.fn(),addEventListener:vi.fn(),removeEventListener:vi.fn(),location:{reload}})
  vi.stubGlobal('document',{hidden:false})
  vi.spyOn(console,'error').mockImplementation(()=>{})
  const state=newState();state.lastSeen=Date.now()-1000;state.res.mana=new Decimal(77);state.flags.started=1
  images[1]={...new SavePartsBuilder().capture(state),seq:1}
  images[2]={...new SavePartsBuilder().capture({...state,res:{...state.res,mana:new Decimal(222)}}),seq:2}
  runtime=await import('../src/ui/runtime')
})
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
describe('runtime save recovery and durable transitions',()=>{
  it('permanently blocks old writes, slot changes and retries after clearing is requested',async()=>{
    await runtime.initializeSaves()
    const dispose=vi.spyOn(fixture.transport,'dispose')
    Object.assign(document,{removeEventListener:vi.fn()})
    runtime.stopForSiteDataClear()
    expect(dispose).toHaveBeenCalled()
    expect(runtime.saveNow()).toBe(false);expect(await runtime.retrySave()).toBe(false)
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:false,reason:'storage'})
    expect(runtime.saveIsBusy()).toBe(true)
  })
  it('gates the first title controls without starting database reads or allowing a blank save to overwrite progress',async()=>{
    const read=vi.spyOn(fixture.transport,'send'),before=structuredClone(images)
    runtime.markSavesLoading()
    expect(runtime.saveStatus().phase).toBe('loading')
    expect(runtime.canPlaySave()).toBe(false);expect(runtime.canCreateActiveSave()).toBe(false)
    expect(runtime.saveNow()).toBe(false);expect(read).not.toHaveBeenCalled();expect(images).toEqual(before)
    await runtime.initializeSaves()
    expect(runtime.canPlaySave()).toBe(true);expect(runtime.game.state.res.mana.eq(77)).toBe(true)
  })
  it('retries a migration after a matching external file backup without waiving later saves or other errors',async()=>{
    const backups=await import('../src/core/save/retiredBackup')
    const old=JSON.parse(serialize(newState()));old.schema=13;old.flags={started:1};old.res.mana='321'
    delete images[1]
    const raw=JSON.stringify(old);values.set('sigilwright.save.v1',raw)
    const backup=vi.spyOn(backups,'backupRetiredStage').mockImplementation(async(raw,required)=>{if(required)throw new backups.MigrationBackupError(raw,'fixture denied')})
    await runtime.initializeSaves()
    expect(runtime.canPlaySave()).toBe(false)
    expect(runtime.migrationBackupToDownload()).toBe(raw)
    expect(values.get('sigilwright.save.v1')).toBe(raw)
    expect(await runtime.retrySaveAfterExternalBackup(raw+' ')).toBe(false)
    expect(await runtime.retrySaveAfterExternalBackup(raw)).toBe(true)
    expect(runtime.canPlaySave()).toBe(true);expect(runtime.game.state.res.mana.toNumber()).toBe(321)
    expect(runtime.migrationBackupToDownload()).toBeUndefined()
    // A later, unrelated load still requires its own backup.
    const {createSaveLoader}=await import('../src/ui/saveLoader'),loader=createSaveLoader()
    await expect(loader.read(raw)).rejects.toThrow('fixture denied');loader.dispose()
    expect(backup).toHaveBeenCalled()
  })
  it('protects local-only slot switches from synchronous offline geometry when workers are unavailable',async()=>{
    vi.stubGlobal('indexedDB',undefined);vi.stubGlobal('Worker',undefined)
    const {Game}=await import('../src/core/economy/game')
    const source=new Game();source.state.res.mana=new Decimal(77);source.state.flags.started=1
    const target=new Game()
    target.state.designs.d2={id:'d2',name:'离线法阵',rev:1,created:1,updated:1,history:[],
      doc:{shapes:[{id:'s1',seq:1,prim:'tri',p:{cx:0,cy:0,R:.6,rot:0}}],nextSeq:2}}
    target.state.designOrder=['d2'];target.state.nextId=3;target.state.lastSeen=Date.now()-3600_000
    const raw=serialize(target.state)
    values.set('sigilwright.save.v1',serialize(source.state));values.set('sigilwright.save.slot2.v1',raw)
    await runtime.initializeSaves()
    const current=runtime.game,tick=vi.spyOn(Game.prototype,'tick')
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:true})
    expect(runtime.game).not.toBe(current);expect(runtime.activeSaveSlot()).toBe(2)
    expect(await runtime.enterPreparedGame()).toBe(false)
    expect(runtime.getEntryProgress()?.phase).toBe('error');expect(tick).not.toHaveBeenCalled()
    expect(values.get('sigilwright.save.slot2.v1')).toBe(raw)
  })
  it('keeps recovery controls available during geometry preparation and retains saved progress when cancelled',async()=>{
    const {readSaveSynchronously}=await import('../src/ui/saveLoader')
    const {SaveSimulationEngine}=await import('../src/ui/saveSimulation')
    type Request=import('../src/ui/saveSimulation').SimulationRequest
    const workers:ControlledWorker[]=[]
    let hold=true
    class ControlledWorker {
      onmessage:((e:{data:unknown})=>void)|null=null
      onerror:(()=>void)|null=null
      onmessageerror:(()=>void)|null=null
      terminate=vi.fn()
      requests:Request[]=[]
      engine=new SaveSimulationEngine()
      constructor(readonly url:URL){workers.push(this)}
      postMessage(request:Request&{kind?:string}) {
        if(['prepare','tick','handoff','begin','advance'].includes(request.kind!)) {
          this.requests.push(request)
          if(!hold)queueMicrotask(()=>this.onmessage?.({data:this.engine.compute(request)}))
        } else queueMicrotask(()=>this.onmessage?.({data:{id:request.id,raw:serialize(readSaveSynchronously(request.raw!))}}))
      }
    }
    vi.stubGlobal('Worker',ControlledWorker)
    const before=structuredClone(images)
    await runtime.initializeSaves()
    expect(workers.every(w=>!w.requests.length)).toBe(true)
    const boot=runtime.enterPreparedGame()
    await vi.waitFor(()=>expect(runtime.saveStatus().phase).toBe('preparing'))
    expect(runtime.canPlaySave()).toBe(false);expect(runtime.saveIsBusy()).toBe(true)
    expect(runtime.saveNow()).toBe(false)
    const stalled=workers.find(w=>w.requests.length)!,late=stalled.onmessage!
    runtime.cancelSaveLoading();await boot
    expect(stalled.terminate).toHaveBeenCalledOnce()
    expect(runtime.saveStatus().phase).toBe('saved');expect(images).toEqual(before)
    hold=false
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:true})
    expect(runtime.game.state.res.mana.eq(222)).toBe(true)
    late({data:stalled.engine.compute(stalled.requests[0])})
    expect(runtime.activeSaveSlot()).toBe(2);expect(runtime.game.state.res.mana.eq(222)).toBe(true)
    expect(images[1]).toEqual(before[1])
    Object.assign(document,{removeEventListener:vi.fn()})
    runtime.stopLoop()
  })
  it('never migrates local legacy bytes during module import and isolates an incompatible active slot',async()=>{
    delete images[1]
    const state=JSON.parse(serialize(newState()))
    const raw=JSON.stringify({...state,schema:1,upgrades:{'u.echo':1e9}})
    values.set('sigilwright.save.v1',raw)
    vi.resetModules();runtime=await import('../src/ui/runtime')
    expect(runtime.game.state.res.mana.eq(0)).toBe(true)
    await runtime.initializeSaves()
    expect(runtime.canPlaySave()).toBe(false)
    expect(runtime.saveStatus().phase).toBe('blocked')
    expect(runtime.saveNow()).toBe(false)
    expect(values.get('sigilwright.save.v1')).toBe(raw)
    expect(images[1]).toBeUndefined()
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:true})
    expect(runtime.game.state.res.mana.eq(222)).toBe(true)
    expect(values.get('sigilwright.save.v1')).toBe(raw)
  })
  it('isolates an incompatible inactive legacy slot while retaining playable active progress',async()=>{
    delete images[2]
    const state=JSON.parse(serialize(newState())),raw=JSON.stringify({...state,research:{obsolete:true}})
    values.set('sigilwright.save.slot2.v1',raw)
    await runtime.initializeSaves()
    expect(runtime.canPlaySave()).toBe(true)
    expect(runtime.game.state.res.mana.eq(77)).toBe(true)
    expect(runtime.saveSlotInfos()[1]).toMatchObject({exists:true,deferred:true,damaged:false})
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:false,reason:'unreadable'})
    expect(runtime.saveSlotInfos()[1]).toMatchObject({damaged:true,deferred:false})
    expect(values.get('sigilwright.save.slot2.v1')).toBe(raw)
    expect(images[2]).toBeUndefined()
  })
  it('loads a healthy active slot even when an inactive journal is malformed',async()=>{
    values.set(journalKey(2),'{broken');await runtime.initializeSaves()
    expect(runtime.canPlaySave()).toBe(true);expect(runtime.game.state.res.mana.toNumber()).toBe(77)
    expect(runtime.saveSlotInfos()[1]).toMatchObject({exists:true,deferred:true,damaged:false})
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:false,reason:'unreadable'})
    expect(runtime.saveSlotInfos()[1]).toMatchObject({damaged:true,deferred:false})
    await runtime.deleteSaveSlotPersisted(2)
    expect(values.has(journalKey(2))).toBe(false);expect(runtime.game.state.res.mana.toNumber()).toBe(77)
  })
  it('replays startup damage to the persistent status and can switch away without touching it',async()=>{
    values.set(journalKey(1),'{broken');await runtime.initializeSaves()
    expect(runtime.saveStatus().phase).toBe('blocked');expect(runtime.canPlaySave()).toBe(false)
    const before=serialize(runtime.game.state)
    expect(runtime.applyOffline()).toBeNull();expect(serialize(runtime.game.state)).toBe(before)
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:true})
    expect(runtime.canPlaySave()).toBe(true);expect(runtime.game.state.res.mana.toNumber()).toBe(222)
    expect(values.get(journalKey(1))).toBe('{broken')
  })
  it('does not advance lastSeen or claim success until a database-only job is acknowledged',async()=>{
    await runtime.initializeSaves();await runtime.enterPreparedGame();quota=true;paused=true
    const oldSeen=runtime.game.state.lastSeen,oldGame=runtime.game
    oldGame.state.res.mana=new Decimal(999)
    const before=JSON.parse(serialize(oldGame.state))
    expect(runtime.saveNow()).toBe(false)
    expect(runtime.saveStatus().phase).toBe('saving');expect(oldGame.state.lastSeen).toBe(oldSeen)
    await vi.waitFor(()=>expect(gates).toHaveLength(1))
    gates.shift()!();await runtime.flushSaves()
    expect(runtime.saveStatus().phase).toBe('saved');expect(oldGame.state.lastSeen).toBeGreaterThan(oldSeen)
    const after=JSON.parse(serialize(oldGame.state));after.lastSeen=before.lastSeen
    expect(after).toEqual(before);expect(runtime.game).toBe(oldGame)
  })
  it('retains the game and old timestamp when both stores fail, then retries the same in-memory progress',async()=>{
    await runtime.initializeSaves();await runtime.enterPreparedGame();quota=true;failed=true
    const oldGame=runtime.game,oldSeen=oldGame.state.lastSeen
    oldGame.state.res.mana=new Decimal(999)
    expect(runtime.saveNow()).toBe(false);await expect(runtime.flushSaves()).rejects.toThrow('database quota')
    expect(runtime.saveStatus().phase).toBe('error');expect(runtime.game).toBe(oldGame);expect(oldGame.state.lastSeen).toBe(oldSeen)
    failed=false
    expect(await runtime.retrySave()).toBe(true);expect(runtime.game).toBe(oldGame)
    expect(JSON.parse(images[1].root).res.mana).toBe('999')
  })
  it('waits before switching and preserves each slot’s own resources',async()=>{
    await runtime.initializeSaves();await runtime.enterPreparedGame();quota=true;paused=true
    runtime.game.state.res.mana=new Decimal(888)
    const changing=runtime.switchSaveSlotPersisted(2)
    expect(runtime.activeSaveSlot()).toBe(1);expect(runtime.saveIsBusy()).toBe(true)
    await vi.waitFor(()=>expect(gates).toHaveLength(1))
    gates.shift()!()
    expect(await changing).toEqual({ok:true});expect(runtime.activeSaveSlot()).toBe(2)
    expect(JSON.parse(images[1].root).res.mana).toBe('888');expect(runtime.game.state.res.mana.toNumber()).toBe(222)
    await runtime.flushSaves()
  })
  it('does not reload for active deletion before its tombstone commits',async()=>{
    await runtime.initializeSaves();paused=true
    const slot2=structuredClone(images[2]),deleting=runtime.deleteSaveSlotPersisted(1)
    await vi.waitFor(()=>expect(gates).toHaveLength(1));expect(reload).not.toHaveBeenCalled()
    gates.shift()!();expect(await deleting).toBe(true);expect(reload).toHaveBeenCalledOnce()
    expect(images[1].deleted).toBe(true);expect(images[2]).toEqual(slot2)
  })
  it('retains the current slot and game when persisting the selected slot fails',async()=>{
    await runtime.initializeSaves();selectionFailed=true
    const source=runtime.game,slot2=structuredClone(images[2])
    expect(await runtime.switchSaveSlotPersisted(2)).toEqual({ok:false,reason:'storage'})
    expect(runtime.activeSaveSlot()).toBe(1);expect(runtime.game).toBe(source)
    expect(source.state.res.mana.toNumber()).toBe(77);expect(images[2]).toEqual(slot2)
  })
  it('keeps the healthy active game ticking while an inactive deletion waits for storage',async()=>{
    await runtime.initializeSaves();await runtime.enterPreparedGame();paused=true
    const callbacks:Array<()=>void>=[]
    Object.assign(window,{setInterval:(fn:()=>void)=>{callbacks.push(fn);return callbacks.length}})
    Object.assign(document,{addEventListener:vi.fn(),removeEventListener:vi.fn()})
    runtime.startLoop()
    const tick=vi.spyOn(runtime.game,'tick'),deleting=runtime.deleteSaveSlotPersisted(2)
    await vi.waitFor(()=>expect(gates).toHaveLength(1))
    expect(runtime.saveIsBusy()).toBe(true);expect(runtime.canPlaySave()).toBe(true)
    callbacks[0]();expect(tick).toHaveBeenCalledOnce()
    gates.shift()!();expect(await deleting).toBe(true);runtime.stopLoop()
  })
  it('exports a healthy inactive slot and restores a damaged slot without replacing the active game',async()=>{
    values.set(journalKey(2),'{broken');await runtime.initializeSaves()
    const source=runtime.game,slot3=structuredClone(images[3])
    expect(importSave(runtime.exportSlotSave(1)).res.mana.toNumber()).toBe(77)
    const {Game}=await import('../src/core/economy/game')
    const replacement=new Game();replacement.state.res.mana=new Decimal(555)
    expect(await runtime.replaceSaveSlotPersisted(2,replacement)).toBe(true)
    expect(runtime.game).toBe(source);expect(source.state.res.mana.toNumber()).toBe(77)
    expect(runtime.saveSlotInfos()[1].damaged).toBe(false);expect(values.has(journalKey(2))).toBe(false)
    expect(importSave(runtime.exportSlotSave(2)).res.mana.toNumber()).toBe(555)
    expect(images[3]).toEqual(slot3)
  })
  it('protects an unreadable database and makes retry available after startup',async()=>{
    readFailed=true;await runtime.initializeSaves()
    expect(runtime.canPlaySave()).toBe(false);expect(runtime.saveStatus().phase).toBe('blocked')
    expect(runtime.migrationBackupToDownload()).toBeUndefined()
    expect(await runtime.retrySaveAfterExternalBackup('unreadable database')).toBe(false)
    expect(runtime.saveSlotInfos().every(s=>s.damaged&&s.exists&&s.unavailable)).toBe(true)
    const backup=await runtime.rawSaveBackup(1)
    expect(backup.diagnostics.activeSlot).toBe(1)
    expect(backup.diagnostics.status).toMatchObject({phase:'blocked',detail:expect.stringContaining('database unavailable')})
    expect(backup.diagnostics.slot).toMatchObject({id:1,unavailable:true})
    readFailed=false;expect(await runtime.retrySave()).toBe(true)
    expect(backup.diagnostics.status.phase).toBe('blocked')
    expect(runtime.game.state.res.mana.toNumber()).toBe(77);expect(runtime.canPlaySave()).toBe(true)
  })
  it('still exports failure diagnostics when slot metadata storage becomes inaccessible',async()=>{
    await runtime.initializeSaves()
    vi.stubGlobal('localStorage',{getItem:()=>{throw new DOMException('storage denied','SecurityError')}})
    const backup=await runtime.rawSaveBackup(1)
    expect(backup.diagnostics.status.phase).toBe('saved')
    expect(backup.diagnostics.slotReadError).toContain('storage denied')
    expect(Object.values(backup.errors)).toContain('SecurityError: storage denied')
    expect(runtime.canPlaySave()).toBe(true)
  })
})


it('exports a deferred slot asynchronously without replacing the active game',async()=>{
  await runtime.initializeSaves()
  const current=runtime.game
  expect(runtime.saveSlotInfos()[1].deferred).toBe(true)
  const code=await runtime.exportSlotSavePersisted(2),state=importSave(code)
  expect(state.res.mana.eq(222)).toBe(true)
  expect(runtime.activeSaveSlot()).toBe(1);expect(runtime.game).toBe(current)
  expect(runtime.saveSlotInfos()[1].deferred).toBe(false)
  expect(runtime.canPlaySave()).toBe(true);expect(runtime.saveStatus().phase).toBe('saved')
})


it('cancels a deferred slot migration and restores the healthy active status',async()=>{
  const {readSaveSynchronously}=await import('../src/ui/saveLoader')
  const {SaveSimulationEngine}=await import('../src/ui/saveSimulation')
  const workers:ControlledWorker[]=[]
  class ControlledWorker {
    onmessage:((e:{data:unknown})=>void)|null=null
    onerror:(()=>void)|null=null
    terminate=vi.fn()
    engine=new SaveSimulationEngine()
    held=false
    constructor(){workers.push(this)}
    postMessage(request:import('../src/ui/saveSimulation').SimulationRequest&{raw?:string}) {
      if(['prepare','tick','handoff'].includes(request.kind))queueMicrotask(()=>this.onmessage?.({data:this.engine.compute(request)}))
      else if(JSON.parse(request.raw!).schema===1)this.held=true
      else queueMicrotask(()=>this.onmessage?.({data:{id:request.id,raw:serialize(readSaveSynchronously(request.raw!))}}))
    }
  }
  vi.stubGlobal('Worker',ControlledWorker)
  delete images[2]
  const raw=JSON.stringify({...JSON.parse(serialize(newState())),schema:1,upgrades:{'u.echo':1e9}})
  values.set('sigilwright.save.slot2.v1',raw)
  await runtime.initializeSaves()
  const pending=runtime.switchSaveSlotPersisted(2)
  await vi.waitFor(()=>expect(workers.some(w=>w.held)).toBe(true))
  expect(runtime.saveStatus().phase).toBe('loading')
  runtime.cancelSaveLoading()
  expect(await pending).toEqual({ok:false,reason:'unreadable'})
  expect(workers.find(w=>w.held)!.terminate).toHaveBeenCalled()
  expect(runtime.saveStatus().phase).toBe('saved');expect(runtime.canPlaySave()).toBe(true)
  expect(values.get('sigilwright.save.slot2.v1')).toBe(raw)
  expect(runtime.saveSlotInfos()[1]).toMatchObject({deferred:true,damaged:false})
})


it('persists a partial offline cursor before cancelling and resumes without duplicate income',async()=>{
  const {readSaveSynchronously}=await import('../src/ui/saveLoader')
  const {SaveSimulationEngine}=await import('../src/ui/saveSimulation')
  const workers:ControlledWorker[]=[]
  let hold=true,clock=0
  vi.spyOn(performance,'now').mockImplementation(()=>clock+=101)
  class ControlledWorker {
    onmessage:((e:{data:unknown})=>void)|null=null
    onerror:(()=>void)|null=null
    terminate=vi.fn()
    engine=new SaveSimulationEngine()
    advances=0;held=false
    constructor(){workers.push(this)}
    postMessage(request:import('../src/ui/saveSimulation').SimulationRequest) {
      if(['prepare','tick','handoff','begin','advance'].includes(request.kind)) {
        if(request.kind==='advance'&&++this.advances===2&&hold){this.held=true;return}
        queueMicrotask(()=>this.onmessage?.({data:this.engine.compute(request)}))
      } else queueMicrotask(()=>this.onmessage?.({data:{id:request.id,raw:serialize(readSaveSynchronously(request.raw!))}}))
    }
  }
  vi.stubGlobal('Worker',ControlledWorker)
  const {Game}=await import('../src/core/economy/game'),{deserialize}=await import('../src/core/save/save')
  const initial=new Game(newState(Date.now()-3600_000))
  initial.createDesign('离线三角',{shapes:[{id:'s1',seq:1,prim:'tri',p:{cx:0,cy:0,R:.6,rot:0}}],nextSeq:2})
  vi.spyOn(Date,'now').mockReturnValue(Date.now())
  initial.state.flags.started=1
  initial.state.blueprint.nodes.push({id:'n2',type:'sigil',design:initial.state.designOrder[0],x:0,y:0,cfg:{combined:1}})
  initial.state.blueprint.links.push({id:'l1',from:'n2',fromPort:'out',to:'n1',toPort:'in'})
  images[1]={...new SavePartsBuilder().capture(initial.state),seq:3}
  await runtime.initializeSaves()
  const entering=runtime.enterPreparedGame()
  await vi.waitFor(()=>expect(workers.some(w=>w.held)).toBe(true))
  const checkpoint=runtime.game.state.offlineProgress!
  expect(checkpoint.remaining).toBeGreaterThan(0);expect(checkpoint.remaining).toBeLessThan(checkpoint.total)
  expect(JSON.parse(images[1].root).offlineProgress.remaining).toBe(checkpoint.remaining)
  runtime.cancelSaveLoading();expect(await entering).toBe(false)
  expect(runtime.game.state.offlineProgress?.remaining).toBe(checkpoint.remaining)
  const expected=new Game(deserialize(serialize(initial.state)));expected.simulate(checkpoint.total)
  hold=false
  expect(await runtime.enterPreparedGame()).toBe(true)
  expect(runtime.game.state.offlineProgress).toBeUndefined()
  expect(runtime.game.state.res.mana.eq(expected.state.res.mana)).toBe(true)
  expect(runtime.game.state.life.playTime).toBe(expected.state.life.playTime)
})
