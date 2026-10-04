import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate'
import type { SaveImage, SavePatch } from './parts'

export const SAVE_DATABASE = 'sigilwright.saves.v1'
const request = <T>(r: IDBRequest<T>) => new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
const finished = (tx: IDBTransaction) => new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('save transaction aborted'));tx.onerror=()=>{/* onabort is authoritative */}})

export async function openSaveDatabase(): Promise<IDBDatabase> {
  const r=indexedDB.open(SAVE_DATABASE,1)
  r.onupgradeneeded=()=>{r.result.createObjectStore('slots',{keyPath:'slot'});r.result.createObjectStore('records',{keyPath:'key'})}
  const db=await request(r)
  db.onversionchange=()=>db.close()
  return db
}

export async function readSaveImages(db: IDBDatabase): Promise<Record<number,SaveImage>> {
  const tx=db.transaction(['slots','records'],'readonly'),done=finished(tx)
  const [heads,records]=await Promise.all([request(tx.objectStore('slots').getAll()),request(tx.objectStore('records').getAll())])
  await done
  const images: Record<number,SaveImage> = {}
  for(const head of heads) images[head.slot]={...head,records:{}}
  for(const r of records) if(images[r.key[0]]) images[r.key[0]].records[r.key[1]]=strFromU8(unzlibSync(r.data))
  return images
}

/** Compression happens before opening the transaction, on the save Worker. */
export async function writeSavePatch(db: IDBDatabase, patch: SavePatch): Promise<void> {
  const encoded=Object.entries(patch.records).map(([key,value])=>({key:[patch.slot,key],data:zlibSync(strToU8(value),{level:1})}))
  const tx=db.transaction(['slots','records'],'readwrite'),done=finished(tx)
  const heads=tx.objectStore('slots'),records=tx.objectStore('records')
  const old=heads.get(patch.slot)
  old.onsuccess=()=>{
    // A delete/import committed by another request cannot be overwritten by an old job.
    if(old.result && old.result.seq >= patch.seq) return
    const {records:_records,...head}=patch
    heads.put(head)
    if(patch.deleted) {
      const cursor=records.openCursor(IDBKeyRange.bound([patch.slot,''],[patch.slot,'\uffff']))
      cursor.onsuccess=()=>{const c=cursor.result;if(c){c.delete();c.continue()}}
    } else {
      for(const r of encoded) records.put(r)
      // Remove obsolete entities after import/deletion; keep only the current manifest.
      const designs=new Set(patch.designs.map(id=>`design:${id}`))
      const prior=old.result as SavePatch | undefined
      if(prior && (prior.designs.some(id=>!designs.has(`design:${id}`)) || prior.album>patch.album || prior.steps>patch.steps || (prior.draft&&!patch.draft))) {
        const cursor=records.openCursor(IDBKeyRange.bound([patch.slot,''],[patch.slot,'\uffff']))
        cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;const key=c.key as [number,string],k=key[1]
          if((k.startsWith('design:')&&!designs.has(k))||(k.startsWith('album:')&&Number(k.slice(6))>=patch.album)||(k.startsWith('step:')&&Number(k.slice(5))>=patch.steps)||(k==='draft'&&!patch.draft))c.delete()
          c.continue()}
      }
    }
  }
  await done
}
