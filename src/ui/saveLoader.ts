import type { GameState } from '../core/economy/types'
import { Game } from '../core/economy/game'
import { cloneSaveState, deserialize, unpack } from '../core/save/save'
import { saveHeader } from '../core/save/slots'
import { validateSynchronousMigration } from '../core/save/validate'
import { checkSaveText, SYNCHRONOUS_SAVE_LIMIT } from '../core/save/limits'
import type { SavePatch } from '../core/save/parts'
import { t } from '../i18n'
import { backupRetiredStage } from '../core/save/retiredBackup'
import { needsChapterMigrationBackup } from '../core/save/chapterMigration'
import { recoverSave, type RecoveryMode } from '../core/save/compatibility'

export const SAVE_LOAD_TIMEOUT_MS = 10_000

/** The synchronous compatibility path is bounded even when Worker construction is denied. */
export function readSaveSynchronously(raw: string, backupPrepared=false): GameState {
  checkSaveText(raw,SYNCHRONOUS_SAVE_LIMIT)
  if (raw.trim().startsWith('SW1.')) raw = unpack('SW1.', raw,SYNCHRONOUS_SAVE_LIMIT)
  if(!backupPrepared&&typeof window!=='undefined'&&needsChapterMigrationBackup(JSON.parse(raw)))throw new Error('legacy stage requires durable backup before migration')
  validateSynchronousMigration(JSON.parse(raw))
  saveHeader(raw)
  try{return new Game(deserialize(raw)).state}catch(error){if(String(error).includes('save.unsupported3d'))throw new Error(t('save.unsupported3d'));throw error}
}

/** Owns migration workers independently from database writes; a stuck job is never retried on the UI thread. */
export function createSaveLoader(externalBackupRaw?:string) {
  let worker: Worker | undefined, sequence = 0, stopped = false, unavailable = false, cancelEpoch=0
  type Kind='save'|'journal'
  const ensureBackup=(raw:string,required:boolean)=>raw===externalBackupRaw?Promise.resolve():backupRetiredStage(raw,required)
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
  const jobs = new Map<number, { raw: string; kind:Kind; resolve: (state: GameState|SavePatch) => void; reject: (error: unknown) => void; timer: ReturnType<typeof setTimeout> }>()
  // Initialization checks the same image several times before clearing recovery bytes.
  const cache = new Map<string, GameState>()
  const fail = (error: Error, compatibility = false) => {
    if(!compatibility)cancelEpoch++
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.terminate(); worker = undefined }
    for (const job of jobs.values()) {
      clearTimeout(job.timer)
      if (compatibility) {
        void preparedCompatibilityRead(job.raw,job.kind).then(job.resolve,job.reject)
      } else job.reject(error)
    }
    jobs.clear()
  }
  const task = async (raw: string,kind:Kind): Promise<GameState|SavePatch> => {
    checkSaveText(raw)
    if (stopped) throw new Error(t('save.load.cancelled'))
    const cached = kind==='save'?cache.get(raw):undefined
    if (cached !== undefined) return cloneSaveState(cached)
    if (typeof Worker === 'undefined' || unavailable) {
      return preparedCompatibilityRead(raw,kind)
    }
    if (!worker) {
      try { worker = new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module', name: 'saveLoad' }) }
      catch { unavailable = true; return preparedCompatibilityRead(raw,kind) }
      worker.onmessage = async ({ data }: MessageEvent<{ id: number; raw?: string; patch?:SavePatch; error?: string;retiredStage?:boolean }>) => {
        const job = jobs.get(data.id)
        if (!job) return
        const epoch=cancelEpoch
        clearTimeout(job.timer); jobs.delete(data.id)
        if(data.error) {job.reject(new Error(data.error.includes('save.unsupported3d')?t('save.unsupported3d'):data.error));return}
        if(job.kind==='journal') {if(data.patch&&typeof data.patch==='object')job.resolve(data.patch);else job.reject(new Error('bad journal worker response'));return}
        if (typeof data.raw !== 'string') { job.reject(new Error('bad save worker response')); return }
        try {
          await ensureBackup(job.raw,data.retiredStage===true)
          if(stopped||epoch!==cancelEpoch)throw new Error(t('save.load.cancelled'))
          const state = deserialize(data.raw)
          cache.set(job.raw, cloneSaveState(state))
          while (cache.size > 3) cache.delete(cache.keys().next().value!)
          job.resolve(state)
        } catch (error) { job.reject(error) }
      }
      worker.onerror = () => { unavailable = true; fail(new Error('save loading worker failed'), true) }
      worker.onmessageerror = () => fail(new Error('save loading worker failed'))
    }
    return new Promise<GameState|SavePatch>((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => fail(new Error(t('save.load.timeout'))), SAVE_LOAD_TIMEOUT_MS)
      jobs.set(id, { raw, kind, resolve, reject, timer })
      try { worker!.postMessage({ id, raw, kind }) }
      catch { unavailable = true; fail(new Error('save loading worker failed'), true) }
    })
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
    active.onmessage=({data})=>{clearTimeout(timer);if(data.error)reject(new Error(data.error));else try{resolve(deserialize(data.raw))}catch(e){reject(e)}}
    active.onerror=()=>{clearTimeout(timer);reject(new Error('save recovery worker failed'))}
    active.onmessageerror=()=>{clearTimeout(timer);reject(new Error('save recovery worker failed'))}
    active.postMessage({id:1,kind:'recover',raw,mode})
  })} finally {active.terminate()}
}
