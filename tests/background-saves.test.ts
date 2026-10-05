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
    g.state.studioDraft={name:'未发布',designId:id,doc:{...triangle(),ins:{text:'ABC'}}}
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
      if(value.length>12000)throw new DOMException('storage quota','QuotaExceededError')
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
    expect(()=>saves.write(1,s)).toThrow('quota')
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
    await expect(new BackgroundSaves(storage,failed).initialize()).rejects.toThrow('quota')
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
    s.studioDraft={name:'最新',doc:triangle()};expect(()=>saves.write(1,s)).toThrow('blocked')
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
})
