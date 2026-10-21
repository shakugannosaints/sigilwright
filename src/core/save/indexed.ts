import { strFromU8, strToU8, zlibSync } from 'fflate'
import { decodeSaveBytes, SAVE_TEXT_LIMIT } from './limits'
import { validSaveManifest, type SaveImage, type SavePatch } from './parts'

import { SAVE_DATABASE } from './storageNames'
export { SAVE_DATABASE } from './storageNames'
const request = <T>(r: IDBRequest<T>) => new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
const finished = (tx: IDBTransaction) => new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('save transaction aborted'));tx.onerror=()=>{/* onabort is authoritative */}})

export async function openSaveDatabase(): Promise<IDBDatabase> {
  const r=indexedDB.open(SAVE_DATABASE,1)
  r.onupgradeneeded=()=>{r.result.createObjectStore('slots',{keyPath:'slot'});r.result.createObjectStore('records',{keyPath:'key'})}
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    let expired=false
    const timer=setTimeout(()=>{expired=true;reject(new Error('save database open timed out'))},8000)
    r.onsuccess=()=>{clearTimeout(timer);if(expired){r.result.close();return};resolve(r.result)}
    r.onerror=()=>{clearTimeout(timer);reject(r.error)}
    r.onblocked=()=>{expired=true;clearTimeout(timer);reject(new Error('save database is blocked by another page'))}
  })
  db.onversionchange=()=>db.close()
  return db
}

export async function readSaveImages(db: IDBDatabase, slot?: number): Promise<Record<number,SaveImage>> {
  const tx=db.transaction(['slots','records'],'readonly'),done=finished(tx)
  const [heads,records]=await Promise.all([request(tx.objectStore('slots').getAll()),request(tx.objectStore('records').getAll(slot===undefined?undefined:IDBKeyRange.bound([slot,''],[slot,'\uffff'])))])
  await done
  const images: Record<number,SaveImage> = {}
  for(const head of heads) images[head.slot]={...head,records:{},...(!validSaveManifest(head)?{damage:'unreadable save manifest'}:{})}
  const designs=new Map(Object.entries(images).filter(([,image])=>validSaveManifest(image)).map(([id,image])=>[Number(id),new Set(image.designs.map(id=>`design:${id}`))]))
  const sizes=new Map(Object.entries(images).map(([slot,image])=>[Number(slot),image.root?.length??0]))
  for(const r of records) {
    const image=images[r.key?.[0]],key=r.key?.[1]
    if(!image || image.deleted || !designs.has(r.key[0]) || !referenced(image,key,designs.get(r.key[0])!))continue
    try {
      const text=strFromU8(decodeSaveBytes(r.data))
      const total=(sizes.get(r.key[0])??0)+text.length
      if(total>SAVE_TEXT_LIMIT)throw new Error('save records exceed loading limit')
      image.records[key]=text
      sizes.set(r.key[0],total)
    }
    catch {image.damage=`unreadable compressed save record ${key}`}
  }
  return images
}

function referenced(image:SaveImage,key:unknown,designs:Set<string>):key is string {
  if(typeof key!=='string')return false
  if(key==='draft')return image.draft
  if(key==='heritage')return image.heritage===true
  if(key==='world-ending')return image.worldEnding===true
  if(key==='draft:2'||key==='draft:3')return image.drafts?.includes(Number(key.slice(6)))===true
  if(key.startsWith('design:'))return designs.has(key)
  const match=/^(album|step):(0|[1-9]\d*)$/.exec(key)
  return !!match && Number(match[2])<(match[1]==='album'?image.album:image.steps)
}

/** Export the stored bytes without decompressing or repairing them. */
export async function readRawSaveSlot(db:IDBDatabase,slot:number) {
  const tx=db.transaction(['slots','records'],'readonly'),done=finished(tx)
  const [head,records]=await Promise.all([request(tx.objectStore('slots').get(slot)),request(tx.objectStore('records').getAll(IDBKeyRange.bound([slot,''],[slot,'\uffff'])))])
  await done
  return {head:head??null,records:records.map(r=>{
    const bytes=new Uint8Array(r.data.buffer??r.data,r.data.byteOffset??0,r.data.byteLength)
    let text=''
    for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return {...r,data:btoa(text),encoding:'base64-zlib'}
  })}
}

/** Compression happens before opening the transaction, on the save Worker. */
export async function writeSavePatch(db: IDBDatabase, patch: SavePatch): Promise<void> {
  const encoded=Object.entries(patch.records).map(([key,value])=>({key:[patch.slot,key],data:zlibSync(strToU8(value),{level:1})}))
  const tx=db.transaction(['slots','records'],'readwrite'),done=finished(tx)
  const heads=tx.objectStore('slots'),records=tx.objectStore('records')
  const old=heads.get(patch.slot)
  old.onsuccess=()=>{
    // A delete/import committed by another request cannot be overwritten by an old job.
    if(validSaveManifest(old.result) && old.result.seq >= patch.seq) return
    const {records:_records,damage:_damage,...head}=patch
    heads.put(head)
    if(patch.deleted) {
      const cursor=records.openCursor(IDBKeyRange.bound([patch.slot,''],[patch.slot,'\uffff']))
      cursor.onsuccess=()=>{const c=cursor.result;if(c){c.delete();c.continue()}}
    } else {
      for(const r of encoded) records.put(r)
      // Remove obsolete entities after import/deletion; keep only the current manifest.
      const designs=new Set(patch.designs.map(id=>`design:${id}`))
      const prior=old.result as SavePatch | undefined
      if(prior && (!validSaveManifest(prior) || prior.designs.some(id=>!designs.has(`design:${id}`)) || prior.album>patch.album || prior.steps>patch.steps || (prior.draft&&!patch.draft)||prior.drafts?.some(d=>!patch.drafts?.includes(d))||prior.worldEnding&&!patch.worldEnding||prior.heritage&&!patch.heritage)) {
        const cursor=records.openCursor(IDBKeyRange.bound([patch.slot,''],[patch.slot,'\uffff']))
        cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;const key=c.key as [number,string],k=key[1]
          if((k.startsWith('design:')&&!designs.has(k))||(k.startsWith('album:')&&Number(k.slice(6))>=patch.album)||(k.startsWith('step:')&&Number(k.slice(5))>=patch.steps)||(k==='draft'&&!patch.draft)||((k==='draft:2'||k==='draft:3')&&!patch.drafts?.includes(Number(k.slice(6))))||(k==='world-ending'&&!patch.worldEnding)||(k==='heritage'&&!patch.heritage))c.delete()
          c.continue()}
      }
    }
  }
  await done
}
