import { pack } from './save'

const DB='sigilwright.retired-stage-backups.v1',LOCAL='sigilwright.retired-stage-backup.v1'
interface Backup { id:string;raw:string;created:number }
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
/** Durable original bytes are committed before any migration result can be adopted. Failure blocks replacement. */
export async function backupRetiredStage(raw:string,required=false):Promise<void> {
  if(!required)return
  const text=raw
  if(typeof indexedDB==='undefined') {
    const old=localStorage.getItem(LOCAL),encoded=text.trim().startsWith('SW1.')?text.trim():pack('SW1.',text)
    if(old&&old!==encoded)throw new Error('an existing legacy backup must be exported before another migration')
    localStorage.setItem(LOCAL,encoded)
    if(localStorage.getItem(LOCAL)!==encoded)throw new Error('legacy backup was not persisted')
    return
  }
  const bytes=new TextEncoder().encode(text),hash=await crypto.subtle.digest('SHA-256',bytes)
  const id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),db=await database()
  try {await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('backups','readwrite'),store=tx.objectStore('backups'),r=store.get(id)
    r.onsuccess=()=>{if(r.result){if(r.result.raw!==text)tx.abort()}else store.put({id,raw:text,created:Date.now()} satisfies Backup)}
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('legacy backup transaction aborted'))
  })}finally{db.close()}
}
export async function readRetiredBackups():Promise<Backup[]> {
  if(typeof indexedDB==='undefined'){const raw=localStorage.getItem(LOCAL);return raw?[{id:'local',raw,created:0}]:[]}
  const db=await database()
  try{return await new Promise((resolve,reject)=>{const tx=db.transaction('backups','readonly'),r=tx.objectStore('backups').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
  finally{db.close()}
}
export async function downloadRetiredBackup():Promise<boolean> {
  const records=await readRetiredBackups(),last=records.sort((a,b)=>b.created-a.created)[0];if(!last)return false
  const url=URL.createObjectURL(new Blob([last.raw.trim().startsWith('SW1.')?last.raw.trim():pack('SW1.',last.raw)],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download=`sigilwright-before-dimension-${last.created}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true
}
