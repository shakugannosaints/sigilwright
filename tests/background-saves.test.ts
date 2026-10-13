import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import Decimal from 'break_eternity.js'
import { deserialize, serialize, readStoredSpeedrun } from '../src/core/save/save'
import { BackgroundSaves, type SaveTransport } from '../src/core/save/background'
import { journalKey, joinSave, mergeSave, SavePartsBuilder, type SaveImage, type SavePatch } from '../src/core/save/parts'
import { saveSlotKey } from '../src/core/save/slots'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

function memory() {
  const values=new Map<string,string>()
  return {values,getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v)},removeItem:(k:string)=>{values.delete(k)}}
}
function transport() {
  const images:Record<number,SaveImage>={},calls:SavePatch[]=[],gates:(()=>void)[]=[]
  let paused=false,failed=false
  const send:SaveTransport['send']=async patch=>{
    if(!patch)return structuredClone(images)
    calls.push(patch)
    if(failed)throw new Error('quota')
    const apply=()=>{if(patch.seq>(images[patch.slot]?.seq??0))images[patch.slot]=mergeSave(images[patch.slot],patch)}
    if(paused)await new Promise<void>(resolve=>gates.push(()=>{apply();resolve()}));else apply()
  }
  return {images,calls,gates,send,dispose:()=>{},pause:()=>{paused=true},fail:()=>{failed=true}}
}
const triangle=()=>addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.7,rot:0}).doc

describe('incremental save records',()=>{
  it('round trips designs, histories, drafts, albums, Decimal resources and raw operation steps',()=>{
    const g=new Game(newState(Date.now(),'speedrun')),id=g.createDesign('测试',triangle())
    g.state.res.mana=new Decimal('1e200')
    g.state.studioDraft={name:'未发布',designId:id,doc:{...triangle(),ins:{text:'ABC'}},solveEnabled:true}
    g.state.studioDrafts={'2':g.state.studioDraft}
    g.state.album.push({id:'a1',did:id,name:'作品',doc:triangle(),P:1,sig:[],named:[],at:10})
    g.recordAction('design-save',{id})
    const builder=new SavePartsBuilder(),image={...builder.capture(g.state),seq:1}
    const restored=deserialize(joinSave(image)!)
    expect(JSON.parse(serialize(restored))).toEqual(JSON.parse(serialize(g.state)))
    expect(readStoredSpeedrun(JSON.parse(joinSave(image)!).speedrun)?.steps).toEqual(g.state.speedrun?.steps)
    expect(restored.studioDraft?.doc.ins?.text).toBe('ABC')
  })
  it('does not rescan immutable designs or old append-only steps when only currency/time changes',()=>{
    const g=new Game(newState(Date.now(),'speedrun')),id=g.createDesign('阵图',triangle())
    const b=new SavePartsBuilder();b.capture(g.state)
    g.state.res.mana=new Decimal(5);g.state.speedrun!.elapsed++
    expect(b.capture(g.state).records).toEqual({})
    g.renameDesign(id,'改名')
    g.recordAction('design-save',{id})
    const renamed=b.capture(g.state)
    expect(Object.keys(renamed.records)).toContain(`design:${id}`)
    expect(Object.keys(renamed.records).filter(k=>k.startsWith('step:'))).toHaveLength(1)
    expect(b.capture(g.state).records).toEqual({})
  })
  it('replaces a shorter operation history and rejects missing referenced records',()=>{
    const s=newState(Date.now(),'speedrun'),b=new SavePartsBuilder()
    const initial={...b.capture(s),seq:1}
    s.speedrun!.steps=[{seq:1,at:0,ward:1,source:'player',actions:[]}]
    const merged=mergeSave(initial,{...b.capture(s),seq:2})
    expect(JSON.parse(joinSave(merged)!).speedrun.steps).toHaveLength(1)
    expect(()=>joinSave({...merged,records:{}})).toThrow('missing save record')
    s.speedrun!.steps=[]
    expect(JSON.parse(joinSave(mergeSave(merged,{...b.capture(s),seq:3}))!).speedrun.steps).toEqual([])
  })
})

describe('background persistence and recovery',()=>{
  it('compresses a quota-limited large journal and recovers it before database acknowledgement',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),s=newState()
    const write=storage.setItem
    storage.setItem=(key,value)=>{
      // Leave room for the current manifest's resource/rule fields; the 1500-shape
      // raw journal is still an order of magnitude larger than this quota.
      if(value.length>13000)throw new DOMException('storage quota','QuotaExceededError')
      write(key,value)
    }
    await saves.initialize();saves.write(1,s);await saves.flush();db.pause()
    s.studioDraft={name:'大阵图',doc:{nextSeq:1501,shapes:Array.from({length:1500},(_,i)=>({id:`s${i+1}`,seq:i+1,prim:'circle',p:{cx:0,cy:0,r:.5}}))}}
    saves.write(1,s)
    expect(storage.getItem(journalKey(1))).toMatch(/^SWJ1\./)
    const recovered=new BackgroundSaves(storage,{...db,send:async patch=>{
      if(!patch)return structuredClone(db.images)
      db.images[patch.slot]=mergeSave(db.images[patch.slot],patch)
    }})
    await recovered.initialize()
    expect(deserialize(recovered.read(1)!).studioDraft?.doc.shapes).toHaveLength(1500)
    expect(storage.getItem(journalKey(1))).toBeNull()
    db.gates.shift()!();await saves.flush()
  })
  it('clears a compressed journal only after its matching database acknowledgement',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),s=newState()
    const write=storage.setItem
    storage.setItem=(key,value)=>{
      if(key===journalKey(1) && !value.startsWith('SWJ1.'))throw new DOMException('quota','QuotaExceededError')
      write(key,value)
    }
    await saves.initialize();db.pause();saves.write(1,s)
    const first=storage.getItem(journalKey(1))
    s.res.mana=new Decimal(12);saves.write(1,s)
    const latest=storage.getItem(journalKey(1))
    expect(latest).not.toBe(first)
    db.gates.shift()!();await vi.waitFor(()=>expect(db.gates).toHaveLength(1))
    expect(storage.getItem(journalKey(1))).toBe(latest)
    db.gates.shift()!();await saves.flush()
    expect(storage.getItem(journalKey(1))).toBeNull()
    expect(deserialize(joinSave(db.images[1])!).res.mana.toNumber()).toBe(12)
  })
  it('retains the previous journal and snapshot when compressed retry also exceeds quota',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),s=newState()
    await saves.initialize();db.pause();saves.write(1,s)
    const journal=storage.getItem(journalKey(1)),snapshot=saves.read(1)
    const spy=vi.spyOn(storage,'setItem').mockImplementation(()=>{throw new DOMException('quota','QuotaExceededError')})
    s.studioDraft={name:'新草稿',doc:triangle()}
    expect(saves.write(1,s)).toBe(false)
    expect(spy).toHaveBeenCalledTimes(2)
    expect(storage.getItem(journalKey(1))).toBe(journal)
    expect(saves.read(1)).toBe(snapshot)
    spy.mockRestore();saves.write(1,s)
    db.gates.shift()!();await vi.waitFor(()=>expect(db.gates).toHaveLength(1))
    db.gates.shift()!();await saves.flush()
    expect(deserialize(joinSave(db.images[1])!).studioDraft?.name).toBe('新草稿')
  })
  it('migrates legacy storage only after a successful database commit',async()=>{
    const storage=memory(),db=transport(),s=newState();s.res.mana=new Decimal(77)
    const raw=serialize(s);storage.setItem(saveSlotKey(1),raw)
    db.pause();const saves=new BackgroundSaves(storage,db),init=saves.initialize()
    await vi.waitFor(()=>expect(db.gates).toHaveLength(1))
    expect(storage.getItem(saveSlotKey(1))).toBe(raw)
    db.gates.shift()!();await init
    expect(storage.getItem(saveSlotKey(1))).toBeNull()
    expect(deserialize(saves.read(1)!).res.mana.toNumber()).toBe(77)
    const failed=transport();failed.fail();storage.setItem(saveSlotKey(2),raw)
    const errors=vi.fn(),retry=new BackgroundSaves(storage,failed,errors)
    await retry.initialize()
    expect(errors).toHaveBeenCalled()
    expect(deserialize(retry.read(2)!).res.mana.toNumber()).toBe(77)
    expect(storage.getItem(saveSlotKey(2))).toBe(raw)
  })
  it('keeps malformed legacy bytes and reports the slot as damaged',async()=>{
    const storage=memory();storage.setItem(saveSlotKey(2),'{broken')
    const saves=new BackgroundSaves(storage,transport());await saves.initialize()
    expect(saves.read(2)).toBe('{broken');expect(saves.infos(()=>'' )[1].damaged).toBe(true)
    expect(storage.getItem(saveSlotKey(2))).toBe('{broken')
  })
  it('coalesces queued writes and does not clear a newer recovery journal on an old acknowledgement',async()=>{
    const storage=memory(),db=transport(),s=newState(),saves=new BackgroundSaves(storage,db)
    await saves.initialize();db.pause()
    saves.write(1,s);s.res.mana=new Decimal(2);saves.write(1,s);s.res.mana=new Decimal(3);saves.write(1,s)
    expect(db.calls).toHaveLength(1)
    db.gates.shift()!()
    await vi.waitFor(()=>expect(db.calls).toHaveLength(2))
    expect(storage.getItem(journalKey(1))).not.toBeNull()
    db.gates.shift()!();await saves.flush()
    expect(storage.getItem(journalKey(1))).toBeNull()
    expect(deserialize(joinSave(db.images[1])!).res.mana.toNumber()).toBe(3)
  })
  it('recovers a newer unsent draft after shutdown and leaves another slot independent',async()=>{
    const storage=memory(),db=transport(),s=newState(),saves=new BackgroundSaves(storage,db)
    await saves.initialize();saves.write(1,s);saves.write(2,s);await saves.flush()
    db.pause();s.studioDraft={name:'断电草稿',doc:triangle()};saves.write(1,s)
    const restored=new BackgroundSaves(storage,{...db,send:async patch=>{if(!patch)return structuredClone(db.images);db.images[patch.slot]=mergeSave(db.images[patch.slot],patch)}})
    await restored.initialize()
    expect(deserialize(restored.read(1)!).studioDraft?.name).toBe('断电草稿')
    expect(deserialize(restored.read(2)!).studioDraft).toBeUndefined()
    expect(storage.getItem(journalKey(1))).toBeNull()
    db.gates.shift()!();await saves.flush()
  })
  it('keeps the recovery journal on worker failure and can recover deletion before its acknowledgement',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),errors=vi.fn()
    await saves.initialize();saves.write(1,newState());await saves.flush()
    const bad=transport();Object.assign(bad.images,db.images);bad.fail()
    const failed=new BackgroundSaves(storage,bad,errors);await failed.initialize()
    failed.write(1,newState());await expect(failed.flush()).rejects.toThrow('quota')
    expect(errors).toHaveBeenCalled();expect(storage.getItem(journalKey(1))).not.toBeNull()
    const resumed=new BackgroundSaves(storage,db);await resumed.initialize();db.pause();resumed.remove(1)
    expect(resumed.read(1)).toBeNull()
    const recovered=new BackgroundSaves(storage,{...db,send:async patch=>{if(!patch)return structuredClone(db.images);db.images[patch.slot]=patch}})
    await recovered.initialize();expect(recovered.read(1)).toBeNull()
    db.gates.shift()!();await resumed.flush()
    expect(joinSave(db.images[1])).toBeNull()
  })
  it('rejects a journal write failure without adopting new identity signatures',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),s=newState()
    await saves.initialize();saves.write(1,s);await saves.flush()
    const write=vi.spyOn(storage,'setItem').mockImplementation(()=>{throw new Error('blocked')})
    s.studioDraft={name:'最新',doc:triangle()};expect(()=>saves.write(1,s,false,false)).toThrow('blocked')
    expect(deserialize(saves.read(1)!).studioDraft).toBeUndefined()
    write.mockRestore();saves.write(1,s);await saves.flush()
    expect(deserialize(joinSave(db.images[1])!).studioDraft?.name).toBe('最新')
  })
  it('does not clear a journal that another page replaced while its old job was running',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),s=newState()
    await saves.initialize();db.pause();saves.write(1,s)
    const original=JSON.parse(storage.getItem(journalKey(1))!) as SavePatch
    const other={...original,seq:original.seq+1,root:serialize({...s,res:{...s.res,mana:new Decimal(55)}})}
    storage.setItem(journalKey(1),JSON.stringify(other))
    db.gates.shift()!();await saves.flush()
    expect(JSON.parse(storage.getItem(journalKey(1))!).seq).toBe(other.seq)
  })
  it('does not replace the current snapshot if a durable import transaction fails',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),s=newState()
    await saves.initialize();saves.write(1,s);await saves.flush()
    const before=saves.read(1);db.fail()
    const next=newState();next.res.mana=new Decimal(999)
    await expect(saves.replace(1,next)).rejects.toThrow('quota')
    expect(saves.read(1)).toBe(before)
  })
  it('isolates a malformed journal, preserves every original byte and allows scoped deletion',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),state=newState()
    state.res.mana=new Decimal(123)
    db.images[1]={...new SavePartsBuilder().capture(state),seq:1}
    storage.setItem(journalKey(2),'{broken');storage.setItem(saveSlotKey(2),'original legacy')
    await saves.initialize()
    expect(deserialize(saves.read(1)!).res.mana.toNumber()).toBe(123)
    expect(()=>saves.read(2)).toThrow()
    expect(saves.infos(()=>'' ).map(s=>s.damaged)).toEqual([false,true,false])
    expect(storage.getItem(journalKey(2))).toBe('{broken')
    expect(storage.getItem(saveSlotKey(2))).toBe('original legacy')
    await saves.removePersisted(2)
    expect(saves.read(2)).toBeNull();expect(saves.has(2)).toBe(false)
    expect(storage.getItem(journalKey(2))).toBeNull()
    expect(deserialize(saves.read(1)!).res.mana.toNumber()).toBe(123)
  })
  it('waits for a database-only acknowledgement, coalesces pending records, and retains the previous valid journal',async()=>{
    const storage=memory(),db=transport(),events=vi.fn(),saves=new BackgroundSaves(storage,db,()=>{},events),g=new Game()
    const id=g.createDesign('不变的阵图',triangle())
    await saves.initialize();saves.write(1,g.state);await saves.flush();db.pause()
    g.state.lastSeen=10;saves.write(1,g.state)
    const journal=storage.getItem(journalKey(1)),before=saves.read(1)
    const write=vi.spyOn(storage,'setItem').mockImplementation(()=>{throw new DOMException('quota','QuotaExceededError')})
    g.state.lastSeen=20;g.state.studioDraft={name:'最终草稿',doc:triangle()}
    expect(saves.write(1,g.state)).toBe(false)
    g.state.lastSeen=30;g.state.res.mana=new Decimal(88)
    expect(saves.write(1,g.state)).toBe(false)
    expect(storage.getItem(journalKey(1))).toBe(journal);expect(saves.read(1)).toBe(before)
    expect(events.mock.lastCall?.[0]).toMatchObject({phase:'saving'})
    db.gates.shift()!();await vi.waitFor(()=>expect(db.gates).toHaveLength(1))
    expect(events.mock.lastCall?.[0]).toMatchObject({phase:'saving',lastSaved:10})
    expect(db.calls.at(-1)!.records['design:'+id]).toBeUndefined()
    db.gates.shift()!();await saves.flush()
    expect(events.mock.lastCall?.[0]).toMatchObject({phase:'saved',lastSaved:30})
    const loaded=deserialize(saves.read(1)!)
    expect(loaded.studioDraft?.name).toBe('最终草稿');expect(loaded.res.mana.toNumber()).toBe(88)
    expect(loaded.designs[id].doc).toEqual(g.state.designs[id].doc)
    expect(storage.getItem(journalKey(1))).toBeNull();write.mockRestore()
  })
  it('keeps all pending data on double storage failure and retries without rescanning unchanged designs',async()=>{
    const storage=memory(),db=transport(),errors=vi.fn(),saves=new BackgroundSaves(storage,db,errors),g=new Game()
    const id=g.createDesign('阵图',triangle())
    await saves.initialize();saves.write(1,g.state);await saves.flush()
    const before=saves.read(1)
    db.fail()
    const write=vi.spyOn(storage,'setItem').mockImplementation(()=>{throw new DOMException('quota','QuotaExceededError')})
    g.state.studioDraft={name:'未丢失',doc:triangle()}
    expect(saves.write(1,g.state)).toBe(false)
    await expect(saves.flush(1)).rejects.toThrow('quota')
    expect(errors).toHaveBeenCalled();expect(saves.read(1)).toBe(before)
    write.mockRestore();saves.write(1,g.state)
    const patch=JSON.parse(storage.getItem(journalKey(1))!) as SavePatch
    expect(patch.records['design:'+id]).toBeUndefined()
    expect(JSON.parse(patch.records.draft).name).toBe('未丢失')
    expect(deserialize(saves.read(1)!).studioDraft?.name).toBe('未丢失')
  })
  it('replaces a damaged slot without flushing a failed unrelated slot',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db)
    storage.setItem(journalKey(2),'{broken');await saves.initialize()
    const send=db.send
    db.send=async patch=>{if(patch?.slot===1)throw new Error('slot 1 write failed');return send(patch)}
    saves.write(1,newState());await expect(saves.flush(1)).rejects.toThrow('slot 1')
    const replacement=newState();replacement.res.mana=new Decimal(456)
    await saves.replace(2,replacement)
    expect(deserialize(saves.read(2)!).res.mana.toNumber()).toBe(456)
    expect(saves.infos(()=>'' )[1].damaged).toBe(false)
    expect(storage.getItem(journalKey(2))).toBeNull()
    expect(storage.getItem(journalKey(1))).not.toBeNull()
  })
  it('flushes an explicit replacement only after its transaction commits',async()=>{
    const storage=memory(),db=transport(),updates=vi.fn(),saves=new BackgroundSaves(storage,db,()=>{},updates)
    await saves.initialize();db.pause()
    const replacing=saves.replace(1,newState()),done=vi.fn(),flushing=saves.flush(1).then(done)
    await vi.waitFor(()=>expect(db.gates).toHaveLength(1))
    expect(updates.mock.lastCall?.[0].phase).toBe('saving');expect(done).not.toHaveBeenCalled()
    db.gates.shift()!();await replacing;await flushing
    expect(done).toHaveBeenCalledOnce();expect(updates.mock.lastCall?.[0].phase).toBe('saved')
  })
})


describe('active-first loading and validated snapshots',()=>{
  it('does not migrate inactive legacy saves, and only validates a recovered image once',async()=>{
    const storage=memory(),db=transport(),state=newState(),decode=vi.fn(async(raw:string)=>deserialize(raw))
    storage.values.set(saveSlotKey(2),'{expensive old save}')
    storage.values.set(journalKey(1),JSON.stringify({...new SavePartsBuilder().capture(state),slot:1,seq:10}))
    const saves=new BackgroundSaves(storage,db,()=>{},()=>{},decode)
    await saves.initialize(1)
    expect(decode).toHaveBeenCalledOnce()
    expect(storage.values.get(saveSlotKey(2))).toBe('{expensive old save}')
    expect(saves.infos(()=>'' )[1]).toMatchObject({exists:true,deferred:true,damaged:false})
    expect(()=>saves.read(2)).toThrow('requires background')
    const loaded=await saves.load(1)
    expect(decode).toHaveBeenCalledOnce()
    loaded!.flags.changed=1;loaded!.res.mana=new Decimal(999)
    const again=await saves.load(1)
    expect(again!.flags.changed).toBeUndefined();expect(again!.res.mana.eq(0)).toBe(true)
    expect(decode).toHaveBeenCalledTimes(2)
  })
  it('loads each inactive slot on demand, preserving its journal until validation and commit',async()=>{
    const storage=memory(),db=transport(),queries:Array<number|undefined>=[]
    const image={...new SavePartsBuilder().capture(newState()),slot:2,seq:20}
    storage.values.set(journalKey(2),JSON.stringify(image))
    const wire:SaveTransport={send:async(patch,slot)=>{if(!patch)queries.push(slot);return db.send(patch)},dispose:()=>{}}
    const decode=vi.fn(async(raw:string)=>deserialize(raw)),saves=new BackgroundSaves(storage,wire,()=>{},()=>{},decode)
    await saves.initialize(3)
    expect(queries).toEqual([3]);expect(storage.values.has(journalKey(2))).toBe(true)
    const loaded=await saves.load(2)
    expect(loaded).not.toBeNull();expect(queries).toEqual([3,2]);expect(decode).toHaveBeenCalledOnce()
    expect(storage.values.has(journalKey(2))).toBe(false)
    expect(saves.infos(()=>'' )[1].deferred).toBe(false)
    await saves.removePersisted(2);expect(await saves.load(2)).toBeNull()
    const replacement=newState();replacement.res.mana=new Decimal(12)
    await saves.replace(2,replacement)
    expect((await saves.load(2))!.res.mana.eq(12)).toBe(true)
  })
  it('invalidates assembled and validated content after incremental writes even when records are reused',async()=>{
    const storage=memory(),db=transport(),saves=new BackgroundSaves(storage,db),g=new Game()
    const id=g.createDesign('before',triangle())
    db.images[1]={...new SavePartsBuilder().capture(g.state),seq:1}
    await saves.initialize(1);saves.read(1)
    g.renameDesign(id,'after');saves.write(1,g.state)
    expect((await saves.load(1))!.designs[id].name).toBe('after')
    await saves.flush()
  })
})


it('allows retry after an inactive migration is cancelled without marking its bytes damaged',async()=>{
  const storage=memory(),db=transport(),raw=serialize(newState())
  storage.values.set(saveSlotKey(2),raw)
  const saves=new BackgroundSaves(storage,db)
  await saves.initialize(1)
  await expect(saves.load(2,async()=>{throw new Error('save loading cancelled')})).rejects.toThrow('cancelled')
  expect(storage.values.get(saveSlotKey(2))).toBe(raw)
  expect(saves.infos(()=>'' )[1]).toMatchObject({deferred:true,damaged:false})
  expect(await saves.load(2)).not.toBeNull()
})

it('round trips both dimension drafts and records a solve-only change without resaving drawings',()=>{
  const s=newState(),b=new SavePartsBuilder()
  const two={name:'二维草稿',doc:triangle(),solveEnabled:true},three={name:'三维草稿',doc:{dimension:3 as const,shapes:[],nextSeq:1,spatial:{objects:[],nextSeq:1,workPlane:{x:0,y:0,z:0}}},solveEnabled:true}
  s.studioDrafts={'2':two,'3':three};s.studioDraft=three
  const base={...b.capture(s),seq:1}
  s.studioDrafts['2']={...two,solveEnabled:false}
  const patch={...b.capture(s),seq:2}
  expect(Object.keys(patch.records)).toEqual(['draft:2'])
  const restored=deserialize(joinSave(mergeSave(base,patch))!)
  expect(restored.studioDrafts?.['2']?.solveEnabled).toBe(false)
  expect(restored.studioDrafts?.['3']?.name).toBe('三维草稿')
  expect(restored.studioDraft?.doc.dimension).toBe(3)
})
