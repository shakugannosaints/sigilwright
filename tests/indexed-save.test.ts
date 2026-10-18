import { afterEach, describe, expect, it, vi } from 'vitest'
import { strToU8,zlibSync } from 'fflate'
import { readRawSaveSlot,readSaveImages } from '../src/core/save/indexed'
import { joinSave,SavePartsBuilder } from '../src/core/save/parts'
import { newState } from '../src/core/economy/state'
import { deserialize } from '../src/core/save/save'
import { recoverSave } from '../src/core/save/compatibility'

// Only adapts IDB event delivery; compression, manifests and byte export are real.
function reader(heads:unknown[],records:unknown[]) {
  return {transaction(){
    const tx={objectStore(name:string){return {getAll(){return deliver(name==='slots'?heads:records)},get(){return deliver(heads[0])}}}}
    function deliver(result:unknown){const r={result} as IDBRequest;queueMicrotask(()=>r.onsuccess?.({} as Event));return r}
    queueMicrotask(()=>queueMicrotask(()=>(tx as unknown as IDBTransaction).oncomplete?.({} as Event)))
    return tx
  }} as unknown as IDBDatabase
}
afterEach(()=>vi.unstubAllGlobals())
describe('database corruption isolation and original backups',()=>{
  it('reads the independent archive record after a real compression and manifest round trip',async()=>{
    const state=recoverSave(JSON.stringify(newState()),'restart'),image={...new SavePartsBuilder().capture(state),seq:1}
    const records=Object.entries(image.records).map(([key,value])=>({key:[1,key],data:zlibSync(strToU8(value))}))
    const images=await readSaveImages(reader([{...image,slot:1}],records))
    expect(deserialize(joinSave(images[1])!).heritage).toEqual(state.heritage)
  })
  it('isolates a damaged referenced record and still reads a healthy slot',async()=>{
    const state=newState();state.studioDraft={name:'草稿',doc:{nextSeq:1,shapes:[]}}
    const image={...new SavePartsBuilder().capture(state),seq:1}
    const records=[{key:[1,'draft'],data:zlibSync(strToU8(image.records.draft))},{key:[2,'draft'],data:new Uint8Array([0,1,2,3])}]
    const images=await readSaveImages(reader([{...image,slot:1},{...image,slot:2}],records))
    expect(deserialize(joinSave(images[1])!).studioDraft?.name).toBe('草稿')
    expect(()=>joinSave(images[2])).toThrow('unreadable compressed')
  })
  it('ignores obsolete corrupt records without removing their original bytes',async()=>{
    const image={...new SavePartsBuilder().capture(newState()),seq:1}
    const images=await readSaveImages(reader([{...image,slot:1}],[{key:[1,'design:obsolete'],data:new Uint8Array([0,1,2])}]))
    expect(images[1].damage).toBeUndefined()
    expect(deserialize(joinSave(images[1])!).designOrder).toEqual([])
  })
  it('rejects a malformed manifest locally rather than rejecting the database read',async()=>{
    const image={...new SavePartsBuilder().capture(newState()),seq:1}
    const images=await readSaveImages(reader([{...image,slot:1},{slot:2,designs:null}],[]))
    expect(joinSave(images[1])).not.toBeNull();expect(()=>joinSave(images[2])).toThrow('manifest')
    expect(()=>joinSave({...image,album:Number.MAX_SAFE_INTEGER})).toThrow('missing save records')
  })
  it('exports compressed bytes exactly, including corrupt and obsolete records',async()=>{
    vi.stubGlobal('IDBKeyRange',{bound:()=>({})})
    const bytes=new Uint8Array([0,1,2,254,255]),view=new Uint8Array(new Uint8Array([99,...bytes,99]).buffer,1,bytes.length)
    const head={slot:2,root:'{broken',seq:9},record={key:[2,'design:old'],data:view}
    const raw=await readRawSaveSlot(reader([head],[record]),2)
    expect(raw.head).toEqual(head)
    expect(Uint8Array.from(atob(raw.records[0].data),c=>c.charCodeAt(0))).toEqual(bytes)
    expect(raw.records[0].encoding).toBe('base64-zlib')
  })
})


it('queries only the selected slot records while returning all slot manifests',async()=>{
  const image={...new SavePartsBuilder().capture(newState()),seq:1},bound=vi.fn(()=>({slot:3}))
  vi.stubGlobal('IDBKeyRange',{bound})
  const db=reader([{...image,slot:1},{...image,slot:3}],[]),transaction=db.transaction.bind(db)
  const getAll=vi.fn()
  db.transaction=((...args:Parameters<IDBDatabase['transaction']>)=>{
    const tx=transaction(...args),store=tx.objectStore.bind(tx)
    tx.objectStore=(name:string)=>{const value=store(name),original=value.getAll.bind(value);if(name==='records')value.getAll=(query,count)=>{getAll(query);return original(query,count)};return value}
    return tx
  }) as IDBDatabase['transaction']
  const images=await readSaveImages(db,3)
  expect(bound).toHaveBeenCalledWith([3,''],[3,'\uffff'])
  expect(getAll).toHaveBeenCalledWith({slot:3});expect(Object.keys(images)).toEqual(['1','3'])
})
