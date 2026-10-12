import { regionCacheEntries, restoreRegionCache, type RegionCacheEntry } from '../core/geometry/regions'

// Disposable optimization storage, separate from player saves. One record per
// origin bounds old versions too. The hashed production worker URL versions all
// solver/content dependencies; development builds never trust persisted facts.
const DB = 'sigilwright.geometry-cache.v1'
const MAX_TEXT_BYTES = 32 * 1024 * 1024
interface StoredRegions { version: string; text: string; digest: string; count: number }
export interface RegionStorageResult { ms: number; rows: number; status: 'hit'|'miss'|'saved'|'unavailable' }
const encode = (value: unknown) => JSON.stringify(value, (_key,v) => typeof v === 'number' && !Number.isFinite(v) ? {$regionNumber:String(v)} : v)
const decode = (text:string):unknown => JSON.parse(text, (_key,v) => v && typeof v === 'object' && '$regionNumber' in v ? Number(v.$regionNumber) : v)
async function digest(text:string) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function packStoredRegions(version:string, entries=regionCacheEntries()):Promise<StoredRegions|undefined> {
  const parts:string[]=[]
  let bytes=4
  for(const row of entries.slice(0,64)) {
    const part=encode(row),size=part.length*2+2
    if(bytes+size>MAX_TEXT_BYTES)continue
    parts.push(part);bytes+=size
  }
  if(!parts.length)return undefined
  const text='['+parts.join(',')+']'
  return {version,text,digest:await digest(text),count:parts.length}
}
export async function unpackStoredRegions(version:string, stored:unknown):Promise<RegionCacheEntry[]> {
  if(!stored||typeof stored!=='object')return []
  const row=stored as Partial<StoredRegions>
  if(row.version!==version||typeof row.text!=='string'||row.text.length*2>MAX_TEXT_BYTES||typeof row.digest!=='string')return []
  if(await digest(row.text)!==row.digest)return []
  try {
    const entries=decode(row.text)
    if(!Array.isArray(entries)||entries.length>64)return []
    // SHA protects accidental damage; structural checks also reject incomplete
    // records. These are local derived data, not a trust boundary against save editing.
    if(!entries.every(r=>r && typeof r.signature==='string' && Number.isFinite(r.solveMs) && r.solveMs>=0
      && r.geometry && Array.isArray(r.geometry.edges) && Array.isArray(r.geometry.regions)
      && Array.isArray(r.geometry.relations) && Array.isArray(r.geometry.outlines) && Number.isFinite(r.geometry.area)))return []
    return entries
  } catch {return []}
}

/** Bounded wait: blocked/unavailable/quota failures must never block entry.
 * Late opens close themselves; timed-out writes are aborted. */
function storage(write?:StoredRegions):Promise<unknown> {
  return new Promise((resolve,reject)=>{
    let db:IDBDatabase|undefined,tx:IDBTransaction|undefined,done=false
    const finish=(error?:unknown,value?:unknown)=>{
      if(done)return
      done=true;clearTimeout(timer);db?.close()
      if(error)reject(error);else resolve(value)
    }
    const timer=setTimeout(()=>{try{tx?.abort()}catch{/* already complete */}finish(new Error('Geometry cache storage timeout'))},1000)
    try {
      const open=indexedDB.open(DB,1)
      open.onupgradeneeded=()=>open.result.createObjectStore('facts')
      open.onerror=()=>finish(open.error)
      open.onblocked=()=>finish(new Error('Geometry cache storage blocked'))
      open.onsuccess=()=>{
        db=open.result
        if(done){db.close();return}
        try {
        db.onversionchange=()=>db?.close()
        tx=db.transaction('facts',write?'readwrite':'readonly')
        const request=write?tx.objectStore('facts').put(write,'physical'):tx.objectStore('facts').get('physical')
        let value:unknown
        request.onsuccess=()=>{value=request.result}
        tx.oncomplete=()=>finish(undefined,value)
        tx.onabort=()=>finish(tx?.error??new Error('Geometry cache transaction aborted'))
        tx.onerror=()=>finish(tx?.error??new Error('Geometry cache transaction failed'))
        }catch(error){finish(error)}
      }
    }catch(error){finish(error)}
  })
}
export class RegionCacheStorage {
  private loaded=false
  constructor(private version:string|undefined){}
  async restore():Promise<RegionStorageResult> {
    const start=performance.now()
    if(this.loaded||!this.version)return {ms:0,rows:0,status:'miss'}
    this.loaded=true
    try {
      const rows=await unpackStoredRegions(this.version,await storage())
      restoreRegionCache(rows)
      return {ms:performance.now()-start,rows:rows.length,status:rows.length?'hit':'miss'}
    }catch{return {ms:performance.now()-start,rows:0,status:'unavailable'}}
  }
  async persist():Promise<RegionStorageResult> {
    const start=performance.now()
    if(!this.version)return {ms:0,rows:0,status:'miss'}
    try {
      const rows=regionCacheEntries(),record=await packStoredRegions(this.version,rows)
      if(!record)return {ms:performance.now()-start,rows:0,status:'miss'}
      await storage(record)
      return {ms:performance.now()-start,rows:record.count,status:'saved'}
    }catch{return {ms:performance.now()-start,rows:0,status:'unavailable'}}
  }
}
