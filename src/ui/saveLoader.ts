import type { GameState } from '../core/economy/types'
import { Game } from '../core/economy/game'
import { cloneSaveState, deserialize, restoreSaveSnapshot, unpack } from '../core/save/save'
import { saveHeader } from '../core/save/slots'
import { validateSynchronousMigration } from '../core/save/validate'
import { checkSaveText, SAVE_TEXT_LIMIT, SYNCHRONOUS_SAVE_LIMIT } from '../core/save/limits'
import type { SavePatch } from '../core/save/parts'
import { t } from '../i18n'
import { backupRetiredStage } from '../core/save/retiredBackup'
import { needsChapterMigrationBackup } from '../core/save/chapterMigration'
import { recoverSave, type RecoveryMode } from '../core/save/compatibility'

export const SAVE_LOAD_TIMEOUT_MS = 10_000
export const SAVE_FILE_ACCEPT = '.txt,.json,.save,text/plain,application/json,application/octet-stream'
export async function readTextFile(file: Pick<File, 'size' | 'text'>): Promise<string> {
  // UTF-8 may use three bytes per UTF-16 unit in historical JSON saves.
  // Keep their established text limit while bounding allocation before reading.
  if (file.size > SAVE_TEXT_LIMIT * 3) throw new Error('save file exceeds loading limit')
  const text = await file.text()
  checkSaveText(text)
  return text
}

/** The synchronous compatibility path is bounded even when Worker construction is denied. */
export function readSaveSynchronously(raw: string, backupPrepared=false): GameState {
  checkSaveText(raw,SYNCHRONOUS_SAVE_LIMIT)
  if (raw.trim().startsWith('SW1.')) raw = unpack('SW1.', raw,SYNCHRONOUS_SAVE_LIMIT)
  if(!backupPrepared&&typeof window!=='undefined'&&needsChapterMigrationBackup(JSON.parse(raw)))throw new Error('legacy stage requires durable backup before migration')
  validateSynchronousMigration(JSON.parse(raw))
  saveHeader(raw)
  try{return new Game(deserialize(raw)).state}catch(error){
    if(String(error).includes('save.unsupported3d')){
      // eslint-disable-next-line preserve-caught-error -- Compatibility consumers receive the established translated sentinel Error.
      throw new Error(t('save.unsupported3d'))
    }
    throw error
  }
}

/** Owns migration workers independently from database writes; a stuck job is never retried on the UI thread. */
export function createSaveLoader(externalBackupRaw?:string) {
  let worker: Worker | undefined, sequence = 0, stopped = false, unavailable = false, cancelEpoch=0
  type Kind='save'|'journal'
  const ensureBackup=(raw:string,required:boolean,code?:string)=>raw===externalBackupRaw?Promise.resolve():code===undefined?backupRetiredStage(raw,required):backupRetiredStage(raw,required,code)
  const compatibilityRead=(raw:string,kind:Kind):GameState|SavePatch=>{
    if(kind==='save')return readSaveSynchronously(raw,true)
    checkSaveText(raw,SYNCHRONOUS_SAVE_LIMIT)
    return JSON.parse(raw.startsWith('SWJ1.')?unpack('SWJ1.',raw,SYNCHRONOUS_SAVE_LIMIT):raw) as SavePatch
  }
  const preparedCompatibilityRead=async(raw:string,kind:Kind)=>{
    const epoch=cancelEpoch
    if(kind==='save'){checkSaveText(raw,SYNCHRONOUS_SAVE_LIMIT);const text=raw.trim().startsWith('SW1.')?unpack('SW1.',raw,SYNCHRONOUS_SAVE_LIMIT):raw;await ensureBackup(raw,needsChapterMigrationBackup(JSON.parse(text)))}
    if(stopped||epoch!==cancelEpoch)throw new Error(t('save.load.cancelled'))
    return compatibilityRead(raw,kind)
  }
  type Job = { raw: string; kind:Kind; received?:boolean; compatibility?:boolean; resolve: (state: GameState|SavePatch) => void; reject: (error: unknown) => void; timer: ReturnType<typeof setTimeout> }
  const jobs = new Map<number, Job>()
  const finish=(id:number,job:Job,result:{value:GameState|SavePatch}|{error:unknown})=>{
    if(jobs.get(id)!==job)return
    jobs.delete(id);clearTimeout(job.timer)
    if('error' in result)job.reject(result.error);else job.resolve(result.value)
  }
  const compatible=(id:number,job:Job)=>{
    if(job.compatibility||job.received)return
    job.compatibility=true
    void preparedCompatibilityRead(job.raw,job.kind).then(value=>finish(id,job,{value}),error=>finish(id,job,{error}))
  }
  // Initialization checks the same image several times before clearing recovery bytes.
  const cache = new Map<string, GameState>()
  const fail = (error: Error, compatibility = false) => {
    if(!compatibility)cancelEpoch++
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = undefined }
    for (const [id,job] of jobs) {
      if (compatibility) compatible(id,job)
      else finish(id,job,{error})
    }
  }
  const task = async (raw: string,kind:Kind): Promise<GameState|SavePatch> => {
    checkSaveText(raw)
    if (stopped) throw new Error(t('save.load.cancelled'))
    const cached = kind==='save'?cache.get(raw):undefined
    if (cached !== undefined) return cloneSaveState(cached)
    const id=++sequence
    let job:Job
    const result=new Promise<GameState|SavePatch>((resolve,reject)=>{
      job={raw,kind,resolve,reject,timer:setTimeout(()=>fail(new Error(t('save.load.timeout'))),SAVE_LOAD_TIMEOUT_MS)}
      jobs.set(id,job)
    })
    if (typeof Worker === 'undefined' || unavailable) {compatible(id,job!);return result}
    if (!worker) {
      try { worker = new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module', name: 'saveLoad' }) }
      catch { unavailable = true; compatible(id,job!);return result }
      worker.onmessage = async ({ data }: MessageEvent<{ id: number; raw?: string; patch?:SavePatch; error?: string;retiredStage?:boolean;backupCode?:string }>) => {
        const job = jobs.get(data.id)
        if (!job||job.received||job.compatibility) return
        job.received=true
        const epoch=cancelEpoch
        if(data.error) {finish(data.id,job,{error:new Error(data.error.includes('save.unsupported3d')?t('save.unsupported3d'):data.error)});return}
        if(job.kind==='journal') {if(data.patch&&typeof data.patch==='object')finish(data.id,job,{value:data.patch});else finish(data.id,job,{error:new Error('bad journal worker response')});return}
        if (typeof data.raw !== 'string') { finish(data.id,job,{error:new Error('bad save worker response')}); return }
        try {
          await ensureBackup(job.raw,data.retiredStage===true,data.backupCode)
          if(stopped||epoch!==cancelEpoch)throw new Error(t('save.load.cancelled'))
          // The owned worker already validated, migrated and repaired this state.
          // Crossing back must not repeat migrations or archive compression on the UI thread.
          const state = restoreSaveSnapshot(data.raw)
          cache.set(job.raw, cloneSaveState(state))
          while (cache.size > 3) cache.delete(cache.keys().next().value!)
          finish(data.id,job,{value:state})
        } catch (error) { finish(data.id,job,{error}) }
      }
      worker.onerror = () => { unavailable = true; fail(new Error('save loading worker failed'), true) }
      worker.onmessageerror = () => fail(new Error('save loading worker failed'))
    }
    try { worker!.postMessage({ id, raw, kind }) }
    catch { unavailable = true; fail(new Error('save loading worker failed'), true) }
    return result
  }
  return { read:async(raw:string)=>await task(raw,'save') as GameState, journal:async(raw:string)=>await task(raw,'journal') as SavePatch,
    cancel() { fail(new Error(t('save.load.cancelled'))) }, dispose() { stopped = true; cache.clear(); fail(new Error(t('save.load.cancelled'))) } }
}

/** Short sessions also protect later slot switches and recovery imports. */
export async function readSaveInBackground(raw: string): Promise<GameState> {
  const loader = createSaveLoader()
  try { return await loader.read(raw) } finally { loader.dispose() }
}

export function readSaveCodeInBackground(code: string): Promise<GameState> {
  if (!code.trim().startsWith('SW1.')) return Promise.reject(new Error('prefix'))
  return readSaveInBackground(code)
}

/** Explicit consent path; bypasses historical progress migrations and isolates bad entries. */
export async function readRecoveryInBackground(raw:string,mode:RecoveryMode):Promise<GameState> {
  checkSaveText(raw)
  let worker:Worker|undefined
  try {if(typeof Worker!=='undefined')worker=new Worker(new URL('./compute.worker.ts',import.meta.url),{type:'module',name:'saveLoad'})} catch {/* Bounded worker-less fallback below. */}
  if(!worker) {
    checkSaveText(raw,SYNCHRONOUS_SAVE_LIMIT)
    return new Game(recoverSave(raw,mode)).state
  }
  const active=worker
  try {return await new Promise<GameState>((resolve,reject)=>{
    const timer=setTimeout(()=>{active.terminate();reject(new Error(t('save.load.timeout')))},SAVE_LOAD_TIMEOUT_MS*3)
    active.onmessage=({data})=>{clearTimeout(timer);if(data.error)reject(new Error(data.error));else try{resolve(restoreSaveSnapshot(data.raw))}catch(e){reject(e)}}
    active.onerror=()=>{clearTimeout(timer);reject(new Error('save recovery worker failed'))}
    active.onmessageerror=()=>{clearTimeout(timer);reject(new Error('save recovery worker failed'))}
    active.postMessage({id:1,kind:'recover',raw,mode})
  })} finally {active.terminate()}
}
