import { pack } from './save'
import { checkSaveText, SYNCHRONOUS_SAVE_LIMIT } from './limits'
import { RETIRED_BACKUP_DATABASE } from './storageNames'

const DB=RETIRED_BACKUP_DATABASE,LOCAL='sigilwright.retired-stage-backup.v1'
interface Backup { id:string;raw:string;created:number }
/** Only this failure permits an explicitly confirmed external backup of these exact bytes. */
export class MigrationBackupError extends Error {
  constructor(readonly raw:string,detail:string) {super(`migration backup failed; ${detail}`);this.name='MigrationBackupError'}
}
function localRecords():Backup[] {
  const raw=localStorage.getItem(LOCAL);if(!raw)return []
  if(raw.trim().startsWith('SW1.'))return [{id:'local',raw,created:0}]
  const value=JSON.parse(raw)
  if(value?.version!==2||!Array.isArray(value.records)||value.records.some((b:any)=>typeof b?.raw!=='string'||typeof b.id!=='string'||!Number.isFinite(b.created)))throw new Error('invalid legacy backup index')
  return value.records
}
function database():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    let failed=false
    const fail=(error:unknown)=>{failed=true;reject(error)}
    const r=indexedDB.open(DB,1),timer=setTimeout(()=>fail(new Error('legacy backup database timeout')),10000)
    r.onupgradeneeded=()=>r.result.createObjectStore('backups',{keyPath:'id'})
    r.onsuccess=()=>{clearTimeout(timer);if(failed)r.result.close();else resolve(r.result)};r.onerror=()=>{clearTimeout(timer);fail(r.error)}
    r.onblocked=()=>{clearTimeout(timer);fail(new Error('legacy backup database blocked'))}
  })
}
function backupLocally(text:string,preparedCode?:string):void {
  if(preparedCode!==undefined&&!preparedCode.trim().startsWith('SW1.'))throw new Error('invalid prepared backup')
  // Large originals are compressed by the owned migration worker. A storage
  // denial must never introduce a new unbounded UI-thread compression job.
  if(preparedCode===undefined&&!text.trim().startsWith('SW1.'))checkSaveText(text,SYNCHRONOUS_SAVE_LIMIT)
  const records=localRecords(),encoded=preparedCode??(text.trim().startsWith('SW1.')?text:pack('SW1.',text))
  if(records.some(b=>b.raw===encoded))return
  // Preserve earlier full backups when the previous migration is upgraded.
  const value=records.length?JSON.stringify({version:2,records:[...records,{id:`local-${Date.now()}-${records.length}`,raw:encoded,created:Date.now()}]}):encoded
  localStorage.setItem(LOCAL,value)
  if(localStorage.getItem(LOCAL)!==value)throw new Error('legacy backup was not persisted')
}
/** Durable original bytes are committed before adoption. preparedCode, when supplied,
 * must be the owned migration worker's compression of these exact original bytes. */
export async function backupRetiredStage(raw:string,required=false,preparedCode?:string):Promise<void> {
  if(!required)return
  const text=raw
  if(typeof indexedDB==='undefined') {
    try {backupLocally(text,preparedCode);return} catch(error) {throw new MigrationBackupError(raw,`localStorage: ${String(error)}`)}
  }
  try {
    const bytes=new TextEncoder().encode(text),hash=await crypto.subtle.digest('SHA-256',bytes)
    const id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),db=await database()
    try {await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('backups','readwrite'),store=tx.objectStore('backups'),r=store.get(id)
      r.onsuccess=()=>{if(r.result){if(r.result.raw!==text)tx.abort()}else store.put({id,raw:text,created:Date.now()} satisfies Backup)}
      tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('legacy backup transaction aborted'))
    })}finally{db.close()}
  } catch(databaseError) {
    // A denied backup database or unavailable Web Crypto must not block a readable
    // save when the existing compressed local backup format can still be persisted.
    try {backupLocally(text,preparedCode)} catch(localError) {
      throw new MigrationBackupError(raw,`IndexedDB: ${String(databaseError)}; localStorage: ${String(localError)}`)
    }
  }
}
export async function readRetiredBackups():Promise<Backup[]> {
  const local=localRecords()
  if(typeof indexedDB==='undefined')return local
  try {
    const db=await database()
    try{return await new Promise((resolve,reject)=>{const tx=db.transaction('backups','readonly'),r=tx.objectStore('backups').getAll();r.onsuccess=()=>resolve([...local,...r.result]);r.onerror=()=>reject(r.error)})}
    finally{db.close()}
  } catch(error) {if(local.length)return local;throw error}
}
export async function downloadRetiredBackup():Promise<boolean> {
  const records=await readRetiredBackups(),last=records.sort((a,b)=>b.created-a.created)[0];if(!last)return false
  const url=URL.createObjectURL(new Blob([last.raw.trim().startsWith('SW1.')?last.raw:pack('SW1.',last.raw)],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download=`sigilwright-before-dimension-${last.created}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true
}
