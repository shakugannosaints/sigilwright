import type { SaveSlotId } from '../core/save/slots'
import type { SaveTransport } from '../core/save/background'
import type { SaveImage, SavePatch } from '../core/save/parts'
import { openSaveDatabase, readSaveImages, writeSavePatch } from '../core/save/indexed'

/** Compatibility when Workers are blocked: retain async transactions and incremental records. */
export function directSaveTransport(): SaveTransport {
  let db:Promise<IDBDatabase>|undefined,tail:Promise<unknown>=Promise.resolve()
  return {send(patch,slot){
    const job=tail.then(async()=>{db??=openSaveDatabase();const connection=await db;return patch?writeSavePatch(connection,patch):readSaveImages(connection,slot)})
    tail=job.catch(()=>{void db?.then(connection=>connection.close(),()=>{});db=undefined})
    return job
  },dispose(){void db?.then(connection=>connection.close(),()=>{})}}
}

/** Lazy Worker; a crash/timeout rejects the job, preserving its recovery journal. */
export function saveTransport(): SaveTransport {
  let worker:Worker|undefined,seq=0
  let fallback:SaveTransport|undefined,stopped=false
  const jobs=new Map<number,{resolve:(value:Record<number,SaveImage>|void)=>void;reject:(error:unknown)=>void;timer:ReturnType<typeof setTimeout>}>()
  const dispose=()=>{
    if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate();worker=undefined}
    for(const job of jobs.values()){clearTimeout(job.timer);job.reject(new Error('save worker stopped'))}
    jobs.clear()
  }
  const send=(patch?:SavePatch,slot?:SaveSlotId)=>new Promise<Record<number,SaveImage>|void>((resolve,reject)=>{
    if(!worker) {
      worker=new Worker(new URL('./save.worker.ts',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{const job=jobs.get(data.id);if(!job)return;clearTimeout(job.timer);jobs.delete(data.id);if(data.error)job.reject(new Error(data.error));else job.resolve(data.result)}
      worker.onerror=dispose
    }
    const id=++seq,timer=setTimeout(dispose,30000)
    jobs.set(id,{resolve,reject,timer})
    try {worker.postMessage({id,patch,slot})} catch(error){clearTimeout(timer);jobs.delete(id);reject(error)}
  })
  return {async send(patch,slot){
    if(stopped)throw new Error('save transport stopped')
    if(fallback)return fallback.send(patch,slot)
    try {return await send(patch,slot)} catch(error) {
      if(stopped)throw error
      // A worker/CSP failure must not strand otherwise usable database storage.
      fallback??=directSaveTransport();dispose()
      return fallback.send(patch,slot)
    }
  },dispose(){stopped=true;dispose();fallback?.dispose()}}
}
