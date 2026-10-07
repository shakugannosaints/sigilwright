import { openSaveDatabase, readSaveImages, writeSavePatch } from '../core/save/indexed'
import type { SavePatch } from '../core/save/parts'

const worker=self as unknown as {onmessage:(e:MessageEvent<{id:number;patch?:SavePatch;slot?:number}>)=>void;postMessage(value:unknown):void}
let db: Promise<IDBDatabase> | undefined,tail=Promise.resolve()
worker.onmessage=({data})=>{
  tail=tail.then(async()=>{
    try {
      db??=openSaveDatabase()
      const connection=await db
      const result=data.patch ? await writeSavePatch(connection,data.patch) : await readSaveImages(connection,data.slot)
      worker.postMessage({id:data.id,result})
    } catch(error) {void db?.then(connection=>connection.close(),()=>{});db=undefined;worker.postMessage({id:data.id,error:String(error)})}
  })
}
