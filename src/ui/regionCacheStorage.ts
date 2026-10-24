import { regionCacheEntries, restoreRegionCache, type RegionCacheEntry } from '../core/geometry/regions'
import type { CurveProofCacheEntry } from '../core/economy/game'
import { GEOMETRY_CACHE_DATABASE } from '../core/save/storageNames'

// Disposable optimization storage, separate from player saves. Independently
// bounded physical/curve records replace old versions. The hashed worker URL versions all
// solver/content dependencies; development builds never trust persisted facts.
const DB = GEOMETRY_CACHE_DATABASE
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
  return packRows(version,entries,MAX_TEXT_BYTES,64)
}
async function packRows(version:string, entries:unknown[], budget:number,limit:number):Promise<StoredRegions|undefined> {
  const parts:string[]=[]
  let bytes=4
  for(const row of entries.slice(0,limit)) {
    const part=encode(row),size=part.length*2+2
    if(bytes+size>budget)continue
    parts.push(part);bytes+=size
  }
  if(!parts.length)return undefined
  const text='['+parts.join(',')+']'
  return {version,text,digest:await digest(text),count:parts.length}
}
export async function unpackStoredRegions(version:string, stored:unknown):Promise<RegionCacheEntry[]> {
  const entries=await unpackRows(version,stored,MAX_TEXT_BYTES,64)
  if(!entries.every(r=>record(r) && typeof r.signature==='string' && nonnegative(r.solveMs)
    && record(r.geometry) && Array.isArray(r.geometry.edges) && Array.isArray(r.geometry.regions)
    && Array.isArray(r.geometry.relations) && Array.isArray(r.geometry.outlines) && Number.isFinite(r.geometry.area)))return []
  return entries as RegionCacheEntry[]
}
async function unpackRows(version:string, stored:unknown,budget:number,limit:number):Promise<unknown[]> {
  if(!stored||typeof stored!=='object')return []
  const row=stored as Partial<StoredRegions>
  if(row.version!==version||typeof row.text!=='string'||row.text.length*2>budget||typeof row.digest!=='string')return []
  if(await digest(row.text)!==row.digest)return []
  try {
    const entries=decode(row.text)
    if(!Array.isArray(entries)||entries.length>limit)return []
    // SHA protects accidental damage; structural checks also reject incomplete
    // records. These are local derived data, not a trust boundary against save editing.
    return entries
  } catch {return []}
}

/** Bounded wait: blocked/unavailable/quota failures must never block entry.
 * Late opens close themselves; timed-out writes are aborted. */
function storage(write?:StoredRegions,key='physical'):Promise<unknown> {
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
        const request=write?tx.objectStore('facts').put(write,key):tx.objectStore('facts').get(key)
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
const CURVE_TEXT_BYTES=2*1024*1024
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'
const nonnegative=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0
export const packStoredCurveProofs=(version:string,rows:CurveProofCacheEntry[])=>packRows(version,rows,CURVE_TEXT_BYTES,256)
export async function unpackStoredCurveProofs(version:string,stored:unknown):Promise<CurveProofCacheEntry[]> {
  const rows=await unpackRows(version,stored,CURVE_TEXT_BYTES,256)
  const doc=(d:unknown)=>record(d) && Array.isArray(d.shapes) && Number.isFinite(d.nextSeq)
  if(!rows.every(r=>record(r) && typeof r.id==='string' && typeof r.key==='string' && typeof r.context==='string'
    && nonnegative(r.q) && doc(r.doc) && record(r.references)
    && !Array.isArray(r.references) && Object.values(r.references).every(d=>d===null||doc(d))
    && record(r.quality) && [r.quality.contribution,r.quality.share,r.quality.total].every(nonnegative)
    && typeof r.quality.eligible==='boolean' && r.q===(r.quality.eligible?r.quality.contribution:0)))return []
  return rows as CurveProofCacheEntry[]
}
/** Small, independently validated proof record: a bad physical cache cannot
 * suppress good curves, nor can curve failures block ordinary preparation. */
export class CurveProofStorage {
  private loaded=false
  constructor(private version:string|undefined){}
  async restore():Promise<{ms:number;rows:CurveProofCacheEntry[]}> {
    const start=performance.now()
    if(this.loaded||!this.version)return {ms:0,rows:[]}
    this.loaded=true
    try {
      const rows=await unpackStoredCurveProofs(this.version,await storage(undefined,'curves'))
      return {ms:performance.now()-start,rows}
    }
    catch{return {ms:performance.now()-start,rows:[]}}
  }
  async persist(rows:CurveProofCacheEntry[]):Promise<RegionStorageResult> {
    const start=performance.now()
    if(!this.version)return {ms:0,rows:0,status:'miss'}
    try {
      const record=await packStoredCurveProofs(this.version,rows)
      if(!record)return {ms:performance.now()-start,rows:0,status:'miss'}
      await storage(record,'curves')
      return {ms:performance.now()-start,rows:record.count,status:'saved'}
    }catch{return {ms:performance.now()-start,rows:0,status:'unavailable'}}
  }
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
