import '../content'
import Decimal from 'break_eternity.js'
import { validateRegistry } from '../core/registry'
import { Game } from '../core/economy/game'
import { newState } from '../core/economy/state'
import type { SaveMode } from '../core/economy/speedrun'
import { exportSave, serialize } from '../core/save/save'
import { SaveSlots, guideSlotKey, isSaveSlotId, saveHeader, saveSlotKey, type SaveSlotId, type SaveSlotInfo } from '../core/save/slots'
import { setDesignLookup } from './sigil/render'
import { curveScoresFor } from './stars/curveScores'
import { prepareOnlineCaches, releaseOnlineCaches } from './shell/shellPreviewClient'
import { onlinePreparationFor } from './onlinePreparationClient'
import { BackgroundSaves, type SaveUpdate } from '../core/save/background'
import { openSaveDatabase, readRawSaveSlot } from '../core/save/indexed'
import { BACKEND_KEY, journalKey } from '../core/save/parts'
import { MigrationBackupError } from '../core/save/retiredBackup'
import { SAVE_SLOT_IDS } from '../core/save/slots'
import { directSaveTransport, saveTransport } from './saveTransport'
import { createSaveLoader, readSaveSynchronously } from './saveLoader'
import { adoptSimulation, emitSimulationEvents, createSaveSimulation, type SimulationReply } from './saveSimulation'
import { restoreSteamCloud } from './steamCloud'
import { syncSteamAchievements } from './steamAchievements'

const slots = new SaveSlots({
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
})
let loadBlocked = false
let backgroundSaves: BackgroundSaves | undefined
let saveTransition = false
let saveMaintenance = false
let saveStorageBlocked = false
let saveLoading = false
let erasingSiteData = false
let awaitingEntry = false
let waitingSince=Date.now()
let entryCancelled = false
export const saveIsBusy = () => saveTransition || saveMaintenance || saveLoading || erasingSiteData || !!weeklyCampaign
export interface SaveStatus { phase:'loading'|'preparing'|'saving'|'journal'|'saved'|'error'|'blocked'; lastSaved:number; detail?:string }
const statuses=new Map<SaveSlotId,SaveStatus>()
const migrationBackupFailures=new Map<SaveSlotId,string>()
let externalMigrationBackup:{slot:SaveSlotId;raw:string}|undefined
const statusListeners=new Set<()=>void>()
const emptyStatus:SaveStatus={phase:'saved',lastSaved:0}
export const saveStatus=()=>statuses.get(slots.active)??emptyStatus
export const onSaveStatusChanged=(fn:()=>void)=>{statusListeners.add(fn);return()=>{statusListeners.delete(fn)}}
function setSaveStatus(id:SaveSlotId,status:SaveStatus):void {statuses.set(id,status);for(const fn of statusListeners)fn()}
const pendingGames=new Map<SaveSlotId,Game>()
function saveUpdated(update:SaveUpdate):void {
  const lastSaved=Math.max(statuses.get(update.slot)?.lastSaved??0,update.lastSaved??0)
  setSaveStatus(update.slot,{phase:update.slot===slots.active&&saveLoading?saveStatus().phase:update.phase,lastSaved})
  if(update.lastSaved && pendingGames.get(update.slot)===game && slots.active===update.slot)game.state.lastSeen=Math.max(game.state.lastSeen,update.lastSaved)
}
const saveFailures = new Set<() => void>()
export const onSaveFailure = (fn:()=>void) => {saveFailures.add(fn);return()=>{saveFailures.delete(fn)}}
const saveFailed = (error:unknown,id=slots.active) => {
  if(error instanceof MigrationBackupError)migrationBackupFailures.set(id,error.raw)
  console.error('[save]',error)
  setSaveStatus(id,{phase:'error',lastSaved:statuses.get(id)?.lastSaved??0,detail:String(error)})
  if(id===slots.active)for(const fn of saveFailures)fn()
}
const readSlot = (id=slots.active) => backgroundSaves ? backgroundSaves.read(id) : slots.read(id)
/** Reads an incompatible slot without accepting or overwriting it. */
export async function readCompatibilitySource(id:SaveSlotId):Promise<string> {
  const loader=createSaveLoader()
  try {
    let raw:string|null
    try{raw=backgroundSaves?await backgroundSaves.recoveryRaw(id,loader.read,loader.journal):slots.read(id)}
    catch{return JSON.stringify(await rawSaveBackup(id))}
    if(raw===null)throw new Error('save slot empty')
    return raw
  } finally {loader.dispose()}
}
const TICK_MS = 100

export interface OfflineReport {
  seconds: number
  capped: boolean
  gains: Record<string, Decimal>
  skippedSeconds?: number
}

const problems = validateRegistry()
if (problems.length) console.warn('[registry]', problems)

// Importing the app must never migrate a legacy save before its recovery UI exists.
export let game = new Game()
let weeklyCampaign: { owner: Game; awaitingEntry: boolean; saveDraft: () => boolean } | undefined
export const isWeeklyWorkshop = () => !!weeklyCampaign
setDesignLookup(id => game.state.designs[id]?.doc, () => game.designsKey())
export const activeSaveSlot = () => slots.active
export const saveSlotName = (id = slots.active) => slots.name(id)
export const saveSlotInfos = ():SaveSlotInfo[] => saveLoading ? SAVE_SLOT_IDS.map(id=>({id,name:slots.name(id),exists:true,damaged:false,loading:true,ward:1,playTime:0,designs:0,lastSeen:0})) : backgroundSaves ? backgroundSaves.infos(id=>slots.name(id)) : slots.list().map(info=>saveStorageBlocked?{...info,exists:true,damaged:true,unavailable:true,damage:saveStatus().detail??'save database unavailable'}:info)
export const guideSaveKey = () => guideSlotKey(slots.active)
export const canPlaySave = () => !erasingSiteData && !loadBlocked && !saveTransition && !saveLoading
export const hasSave = () => { try { return backgroundSaves ? backgroundSaves.has(slots.active) : slots.read() !== null } catch { return false } }
/** A waiting, empty first slot may be initialized even if its idle title screen was autosaved. */
export function canCreateActiveSave(): boolean {
  const s = game.state
  return !erasingSiteData && !loadBlocked && !saveLoading && !s.flags.started && !s.speedrun && s.ward === 1 && !s.designOrder.length && !s.studioDraft?.doc.shapes.length &&
    !s.research.length && !s.techniques.length && !s.stars.length && !Object.keys(s.named).length && !Object.keys(s.upgrades).length &&
    !s.guide.done.length && !s.life.shapesPlaced && !s.life.reforges && !s.life.ascensions && !s.life.unities &&
    Object.values(s.res).every(v => v.eq(0)) && s.blueprint.nodes.length === 1 && s.blueprint.nodes[0].type === 'condenser' && !s.blueprint.links.length &&
    !s.ley.lines.length && !s.leyPresets.length && !s.album.length
}

type Listener = () => void
const slotListeners = new Set<Listener>()
export const onSaveSlotsChanged = (fn: Listener) => { slotListeners.add(fn); return () => { slotListeners.delete(fn) } }
const slotsChanged = () => { for (const fn of slotListeners) fn() }
export function renameSaveSlot(id: SaveSlotId, name: string): boolean {
  try { slots.rename(id, name) } catch (e) { console.error('[save] name failed', e); return false }
  slotsChanged()
  return true
}

export function saveNow(): boolean {
  if (weeklyCampaign) return weeklyCampaign.saveDraft()
  if(erasingSiteData||saveTransition)return false
  if(awaitingEntry)return !saveLoading&&!loadBlocked&&!saveStorageBlocked
  if (wiping || loadBlocked || saveStorageBlocked || saveLoading) return false
  try {
    // A worker snapshot only contains progress through its completed interval.
    // Never timestamp a pending calculation as already settled (including beforeunload).
    const now = titleActive && simulation ? Math.min(Date.now(), simulationAt || game.state.lastSeen)
      : onlinePreparing ? Date.now() - Math.max(0, performance.now() - last) : Date.now()
    const state={...game.state,lastSeen:now}
    if(backgroundSaves) {
      pendingGames.set(slots.active,game)
      if(!backgroundSaves.write(slots.active,state))return false
    } else {slots.write(serialize(state));setSaveStatus(slots.active,{phase:'saved',lastSaved:now})}
    game.state.lastSeen = now
    syncSteamAchievements(game)
    return true
  } catch (e) {
    saveFailed(e)
    return false
  }
}

/** Finish migration/recovery before adopting a save or simulating offline progress. */
let saveInitialization:Promise<void>|undefined
let loadingSession:ReturnType<typeof createSaveLoader>|undefined
let loadingStorage:BackgroundSaves|undefined
let loadingCancelled=false
export function cancelSaveLoading():void {
  if(entryProgress?.phase==='error'){setEntryProgress(null);return}
  if(!saveLoading&&!saveTransition&&!saveMaintenance&&!simulationWork)return
  loadingCancelled=true
  if(entryProgress)entryCancelled=true
  loadingSession?.dispose()
  loadingStorage?.dispose()
  simulation?.dispose()
}
const checkLoadingCancelled=()=>{if(loadingCancelled)throw new Error('save loading cancelled')}
export const initializeSaves = () => saveInitialization ??= initializeSavesOnce()
/** Gate the first rendered controls without reading or migrating any save yet. */
export function markSavesLoading():void {
  if(saveInitialization||backgroundSaves)return
  saveLoading=true
  setSaveStatus(slots.active,{phase:'loading',lastSaved:saveStatus().lastSaved})
}
async function initializeSavesOnce(): Promise<void> {
  if(backgroundSaves)return
  saveLoading=true
  loadingCancelled=false
  migrationBackupFailures.delete(slots.active)
  const loader=createSaveLoader(externalMigrationBackup?.slot===slots.active?externalMigrationBackup.raw:undefined)
  loadingSession=loader
  setSaveStatus(slots.active,{phase:'loading',lastSaved:saveStatus().lastSaved})
  const storage={getItem:(key:string)=>localStorage.getItem(key),setItem:(key:string,value:string)=>localStorage.setItem(key,value),removeItem:(key:string)=>localStorage.removeItem(key)}
  const protectedData=()=>{try{return !!storage.getItem(BACKEND_KEY)||SAVE_SLOT_IDS.some(id=>storage.getItem(journalKey(id))!==null)}catch{return true}}
  if(typeof indexedDB==='undefined') {
    try {
      if(protectedData()) {loadBlocked=true;saveStorageBlocked=true;throw new Error('save database unavailable')}
      const raw=slots.read()
      const next=raw===null?new Game():Game.fromPreparedSave(await loader.read(raw))
      checkLoadingCancelled()
      installGame(next,false,true)
      setSaveStatus(slots.active,{phase:'saved',lastSaved:raw===null?0:game.state.lastSeen})
    } catch(error) {stopTitleSimulation();loadBlocked=true;saveFailed(error);setSaveStatus(slots.active,{...saveStatus(),phase:'blocked'})}
    finally {saveLoading=false;loader.dispose();loadingSession=undefined;slotsChanged();if(!loadBlocked&&preparedReport)saveNow()}
    return
  }
  let service:BackgroundSaves|undefined
  try {
    await restoreSteamCloud(loader.read)
    checkLoadingCancelled()
    if(typeof Worker!=='undefined') {
      service=new BackgroundSaves(storage,saveTransport(),saveFailed,saveUpdated,loader.read,loader.journal)
      loadingStorage=service
      try {await service.initialize(slots.active)} catch {service.dispose();service=undefined;checkLoadingCancelled()}
    }
    if(!service) {service=new BackgroundSaves(storage,directSaveTransport(),saveFailed,saveUpdated,loader.read,loader.journal);loadingStorage=service;await service.initialize(slots.active)}
    checkLoadingCancelled()
    backgroundSaves=service
    saveStorageBlocked=false
    try {
      const info=service.infos(id=>slots.name(id)).find(info=>info.id===slots.active)
      if(info?.damaged)throw new Error(info.damage??'unreadable save')
      const state=await service.load(slots.active,loader.read,loader.journal)
      const next=state!==null?Game.fromPreparedSave(state):new Game()
      checkLoadingCancelled()
      installGame(next,false,true)
      service.prime(slots.active,game.state)
      if(['loading','preparing'].includes(saveStatus().phase))setSaveStatus(slots.active,{phase:'saved',lastSaved:state===null?0:game.state.lastSeen})
    } catch(error) {stopTitleSimulation();loadBlocked=true;saveFailed(error);setSaveStatus(slots.active,{...saveStatus(),phase:'blocked'})}
  } catch(error) {
    service?.dispose()
    // A failed database read must never be interpreted as an empty database.
    loadBlocked=true;saveStorageBlocked=true
    backgroundSaves=undefined
    saveFailed(error)
    setSaveStatus(slots.active,{...saveStatus(),phase:'blocked'})
  } finally {saveLoading=false;loader.dispose();loadingSession=undefined;loadingStorage=undefined;slotsChanged();if(!loadBlocked&&preparedReport)saveNow()}
}
export const flushSaves = async () => {
  if ((weeklyCampaign || !backgroundSaves) && !saveNow()) throw new Error('save failed')
  await backgroundSaves?.flush()
}

async function reconnectSaves():Promise<boolean> {
  if(saveIsBusy())return false
  if(backgroundSaves&&!loadBlocked)return true
  backgroundSaves?.dispose();backgroundSaves=undefined;saveInitialization=undefined
  await initializeSaves()
  return !!backgroundSaves
}

/** Retry persistence without reloading or replacing a healthy in-memory game. */
export async function retrySave():Promise<boolean> {
  if(saveIsBusy())return false
  if((saveStorageBlocked || loadBlocked)&&!await reconnectSaves())return false
  if(loadBlocked)return false
  try {
    const durable=saveNow()
    if(backgroundSaves)await backgroundSaves.flush(slots.active)
    else if(!durable)return false
    return true
  } catch(error){saveFailed(error);return false}
}

/** Only a failed migration backup, never a parse/database-read error, may use this exit. */
export const migrationBackupToDownload=():string|undefined=>loadBlocked&&!saveStorageBlocked?migrationBackupFailures.get(slots.active):undefined
export async function retrySaveAfterExternalBackup(raw:string):Promise<boolean> {
  const expected=migrationBackupToDownload()
  if(saveIsBusy()||expected===undefined||raw!==expected)return false
  externalMigrationBackup={slot:slots.active,raw}
  try {return await retrySave()} finally {externalMigrationBackup=undefined}
}

/** Original local bytes and compressed database records, including damaged data. */
export async function rawSaveBackup(id:SaveSlotId) {
  // Capture the failure before backup I/O; storage reads alone cannot explain a
  // failed migration, worker timeout or the blocked title screen.
  const status={...(statuses.get(id)??emptyStatus)}
  let slot:SaveSlotInfo|undefined,slotReadError:string|undefined
  try {slot=saveSlotInfos().find(info=>info.id===id)} catch(error) {slotReadError=String(error)}
  const diagnostics={activeSlot:slots.active,status,slot,...(slotReadError?{slotReadError}:{})}
  const storage:Record<string,string|null>={},errors:Record<string,string>={}
  for(const key of [saveSlotKey(id),journalKey(id),guideSlotKey(id),BACKEND_KEY,'sigilwright.save.active.v1','sigilwright.save.names.v1']) {
    try {storage[key]=localStorage.getItem(key)} catch(error){errors[key]=String(error)}
  }
  let database:unknown
  try {
    const db=await openSaveDatabase()
    try {database={available:true,...await readRawSaveSlot(db,id)}} finally {db.close()}
  } catch(error) {database={available:false,error:String(error)}}
  return {format:'sigilwright-raw-save-v1',slot:id,at:new Date().toISOString(),diagnostics,storage,errors,database}
}

export async function exportSlotSavePersisted(id:SaveSlotId):Promise<string> {
  if(saveIsBusy())throw new Error('save slot busy')
  const loader=createSaveLoader()
  const previousStatus=saveStatus()
  loadingSession=loader;loadingCancelled=false
  saveMaintenance=true;setSaveStatus(slots.active,{...previousStatus,phase:'loading'});slotsChanged()
  try {
    if(id===slots.active&&!loadBlocked&&!saveStorageBlocked)return exportSave(game.state)
    const state=backgroundSaves?await backgroundSaves.load(id,loader.read,loader.journal):await loader.read(readSlot(id)??'')
    checkLoadingCancelled()
    if(!state)throw new Error('save slot empty')
    return exportSave(state)
  }
  finally {loader.dispose();loadingSession=undefined;saveMaintenance=false;if(saveStatus().phase==='loading')setSaveStatus(slots.active,previousStatus);slotsChanged()}
}

export function exportSlotSave(id:SaveSlotId):string {
  if(id===slots.active&&!loadBlocked&&!saveStorageBlocked)return exportSave(game.state)
  const raw=readSlot(id)
  if(raw===null)throw new Error('save slot empty')
  saveHeader(raw)
  return exportSave(readSaveSynchronously(raw))
}

type GameReplaceListener = (scope?: 'workshop') => void
const replaceListeners = new Set<GameReplaceListener>()
export const onGameReplaced = (fn: GameReplaceListener) => { replaceListeners.add(fn); return () => replaceListeners.delete(fn) }

function installGame(next: Game, prepared=false, deferred=false): void {
  releaseOnlineCaches(game)
  onlinePreparationFor(game).dispose()
  clockHolds.clear()
  onlinePreparing = false
  if(!prepared){stopTitleSimulation();awaitingEntry=deferred;waitingSince=Date.now();setEntryProgress(null)}
  curveScoresFor(game).dispose()
  game = next
  syncSteamAchievements(next)
  if (!awaitingEntry&&!titleActive && typeof Worker !== 'undefined') curveScoresFor(game).watch(true)
  loadBlocked = false
  migrationBackupFailures.delete(slots.active)
  pendingGames.delete(slots.active)
  if(!statuses.has(slots.active))setSaveStatus(slots.active,{phase:'saved',lastSaved:next.state.lastSeen})
  last = performance.now()
  hiddenAt = typeof document !== 'undefined' && document.hidden ? Date.now() : 0
  clockHidden = !!hiddenAt
  for (const fn of replaceListeners) fn()
  slotsChanged()
}

/** Import replaces only the active slot, after the new save has been written successfully. */
export function replaceGame(next: Game): boolean {
  if(saveIsBusy()||saveStorageBlocked||simulationWork)return false
  const now = Date.now()
  try {
    const state={...next.state,lastSeen:now}
    if(backgroundSaves)backgroundSaves.write(slots.active,state,true,false)
    else {slots.write(serialize(state));setSaveStatus(slots.active,{phase:'saved',lastSaved:now})}
  }
  catch (e) { console.error('[save] import failed', e); return false }
  next.state.lastSeen = now
  installGame(next)
  return true
}

/** Player import waits for durable storage; ordinary autosaves never block the game loop. */
export async function replaceGamePersisted(next:Game):Promise<boolean> {
  if(saveIsBusy())return false
  if(saveStorageBlocked)await reconnectSaves()
  if(simulation&&!await settleTitleSimulation(false))return false
  if(saveTransition)return false
  saveTransition=true
  slotsChanged()
  try {
    const now=Date.now()
    next.state.lastSeen=now
    loadingCancelled=false
    if(backgroundSaves)await backgroundSaves.replace(slots.active,next.state)
    else {slots.write(serialize(next.state));setSaveStatus(slots.active,{phase:'saved',lastSaved:now})}
    installGame(next,false,true);return true
  } catch(error) {stopTitleSimulation();saveFailed(error);return false} finally {saveTransition=false;slotsChanged()}
}

/** File recovery can target a damaged inactive slot without replacing the healthy active game. */
export async function replaceSaveSlotPersisted(id:SaveSlotId,next:Game):Promise<boolean> {
  if(saveIsBusy())return false
  if(saveStorageBlocked&&!await reconnectSaves())return false
  if(id===slots.active)return replaceGamePersisted(next)
  saveMaintenance=true;slotsChanged()
  try {
    const state={...next.state,lastSeen:Date.now()}
    if(backgroundSaves)await backgroundSaves.replace(id,state)
    else {slots.write(serialize(state),id);setSaveStatus(id,{phase:'saved',lastSaved:state.lastSeen})}
    return true
  } catch(error){saveFailed(error,id);return false}
  finally {saveMaintenance=false;slotsChanged()}
}

export type SlotResult = { ok: true } | { ok: false; reason: 'storage' | 'unreadable' | 'occupied' }
export const createSaveSlot = (id: SaveSlotId, mode: SaveMode): SlotResult => switchSaveSlot(id, mode)
export function switchSaveSlot(id: SaveSlotId, newMode?: SaveMode): SlotResult {
  if(saveIsBusy()||saveStorageBlocked||simulationWork)return {ok:false,reason:'storage'}
  if (!isSaveSlotId(id)) return { ok: false, reason: 'unreadable' }
  if (id === slots.active && newMode === undefined) return loadBlocked ? { ok: false, reason: 'unreadable' } : { ok: true }
  let next: Game, raw: string | null
  try { raw = readSlot(id) }
  catch (e) { console.error('[save] read failed', e); return { ok: false, reason: 'storage' } }
  try {
    if (newMode !== undefined && raw !== null && !(id === slots.active && canCreateActiveSave())) return { ok: false, reason: 'occupied' }
    if (newMode !== undefined && id === slots.active && !canCreateActiveSave()) return { ok: false, reason: 'occupied' }
    if (raw !== null) saveHeader(raw)
    next = newMode !== undefined ? new Game(newState(Date.now(), newMode)) : raw === null ? new Game() : Game.fromPreparedSave(readSaveSynchronously(raw))
    if (newMode !== undefined) next.state.flags.started = 1
  } catch (e) { console.error('[save] slot unreadable; data retained', e); return { ok: false, reason: 'unreadable' } }
  // A damaged source stays untouched; a healthy source is saved before leaving it.
  if (!loadBlocked && !saveNow()) return { ok: false, reason: 'storage' }
  try {
    if (raw === null || newMode !== undefined) {
      if(backgroundSaves)backgroundSaves.write(id,next.state,true,false)
      else slots.write(serialize(next.state),id)
    }
    slots.select(id)
  } catch (e) { console.error('[save] switch failed', e); return { ok: false, reason: 'storage' } }
  installGame(next)
  if(backgroundSaves&&raw!==null&&newMode===undefined)backgroundSaves.prime(id,next.state)
  // Preserve the loaded lastSeen until its own offline interval has been simulated.
  const report = applyOffline()
  if (!report) saveNow()
  if (report && Object.keys(report.gains).length) reportListeners.forEach(fn => fn(report))
  return { ok: true }
}

/** UI transitions wait for database-only saves before leaving the current game. */
export async function switchSaveSlotPersisted(id:SaveSlotId,newMode?:SaveMode):Promise<SlotResult> {
  if(saveIsBusy())return {ok:false,reason:'storage'}
  if(saveStorageBlocked&&!await reconnectSaves())return {ok:false,reason:'storage'}
  if(simulation) {
    saveTransition=true;slotsChanged()
    try {if(!await settleTitleSimulation(false))return {ok:false,reason:'unreadable'}}
    finally {saveTransition=false;slotsChanged()}
  }
  if(!isSaveSlotId(id))return {ok:false,reason:'unreadable'}
  if(id===slots.active&&newMode===undefined)return loadBlocked?{ok:false,reason:'unreadable'}:{ok:true}
  let raw:string|null,next:Game
  saveTransition=true;slotsChanged()
  const loader=createSaveLoader()
  loadingSession=loader;loadingCancelled=false
  const previousStatus=saveStatus()
  setSaveStatus(slots.active,{...previousStatus,phase:'loading'})
  try {
    const state=backgroundSaves?await backgroundSaves.load(id,loader.read,loader.journal):undefined
    checkLoadingCancelled()
    raw=readSlot(id)
    if(newMode!==undefined && raw!==null && !(id===slots.active&&canCreateActiveSave()))return {ok:false,reason:'occupied'}
    if(newMode!==undefined && id===slots.active&&!canCreateActiveSave())return {ok:false,reason:'occupied'}
    next=newMode!==undefined?new Game(newState(Date.now(),newMode)):raw===null?new Game():Game.fromPreparedSave(state??await loader.read(raw))
    if(newMode!==undefined)next.state.flags.started=1
  } catch(error){console.error('[save] slot unreadable; data retained',error);return {ok:false,reason:'unreadable'}}
  finally {loader.dispose();loadingSession=undefined;saveTransition=false;if(saveStatus().phase==='loading')setSaveStatus(slots.active,previousStatus);slotsChanged()}
  if(!loadBlocked)saveNow()
  saveTransition=true;slotsChanged()
  try {
    if(!loadBlocked&&backgroundSaves)await backgroundSaves.flush(slots.active)
    loadingCancelled=false
    if(raw===null || newMode!==undefined) {
      if(backgroundSaves)await backgroundSaves.replace(id,next.state)
      else {slots.write(serialize(next.state),id);setSaveStatus(id,{phase:'saved',lastSaved:next.state.lastSeen})}
    }
    slots.select(id)
    // Only an existing save can have offline work to prepare. A newly written
    // starting state is ready for the studio as soon as the slot is durable.
    installGame(next,false,newMode === undefined && raw !== null)
    if(raw!==null&&newMode===undefined)backgroundSaves?.prime(id,next.state)
  } catch(error){stopTitleSimulation();saveFailed(error);return {ok:false,reason:'storage'}}
  finally {saveTransition=false;slotsChanged()}
  saveNow()
  return {ok:true}
}

export async function deleteSaveSlotPersisted(id:SaveSlotId):Promise<boolean> {
  if(saveIsBusy())return false
  if(saveStorageBlocked&&!await reconnectSaves())return false
  if(!backgroundSaves)return deleteSaveSlot(id)
  const active=id===slots.active
  if(active&&!await settleTitleSimulation(false))return false
  if(active)saveTransition=true;else saveMaintenance=true
  slotsChanged()
  try {
    await backgroundSaves.removePersisted(id)
    try {localStorage.removeItem(guideSlotKey(id))} catch { /* Progress deletion is already committed. */ }
    if(id===slots.active)finishWipe()
    return true
  } catch(error){saveFailed(error,id);return false}
  finally {saveTransition=false;saveMaintenance=false;slotsChanged()}
}

export function deleteSaveSlot(id: SaveSlotId): boolean {
  if(saveIsBusy()||saveStorageBlocked)return false
  if (id === slots.active) return wipeSave()
  try { if(backgroundSaves){backgroundSaves.remove(id);localStorage.removeItem(guideSlotKey(id))}else slots.remove(id) }
  catch (e) { console.error('[save] delete failed', e); return false }
  slotsChanged()
  return true
}

/**
 * Delete the active slot and start over: removes its game save and tutorial UI state, restores the
 * one-time prompts, then reloads so every in-memory view starts fresh. Audio and display
 * settings stay as they are.
 */
export function wipeSave(): boolean {
  if(saveIsBusy()||saveStorageBlocked)return false
  try { if(backgroundSaves){backgroundSaves.remove(slots.active);localStorage.removeItem(guideSlotKey(slots.active))}else slots.remove(slots.active) }
  catch (e) { console.error('[save] delete failed', e); return false }
  finishWipe()
  return true
}
function finishWipe():void {
  stopTitleSimulation()
  wiping = true
  if (saveId) window.clearInterval(saveId)
  window.removeEventListener('beforeunload', saveNow)
  try {
    const raw = localStorage.getItem('sigilwright.settings.v1')
    if (raw) localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ ...JSON.parse(raw), guide: true, promptKindChange: true }))
  } catch { /* settings stay */ }
  window.location.reload()
}
let wiping = false
let preciseOfflineSettlement = false
export function setPreciseOfflineSettlement(enabled: boolean): void { preciseOfflineSettlement = enabled }

/** Simulate a stretch of absent time, capped by the offline stat (hours). */
function catchUp(elapsed: number): OfflineReport | null {
  if (game.state.speedrun || game.state.flags['ink.entryPending']) return null
  if (!(elapsed > 0) || game.state.designOrder.length === 0) return null
  const cap = game.stats.get('offline.cap') * 3600
  const seconds = Math.min(elapsed, cap)
  const gains = game.simulate(seconds, !preciseOfflineSettlement)
  saveNow()
  return { seconds, capped: elapsed > cap, gains }
}

/** Offline progress since the last save. */
export function applyOffline(): OfflineReport | null {
  if(awaitingEntry || loadBlocked || saveLoading || saveStorageBlocked)return null
  if(simulation||preparedGame===game) {preparedGame=undefined;const report=preparedReport;preparedReport=null;return report}
  if (game.state.speedrun) { saveNow(); return null }
  const elapsed = (Date.now() - game.state.lastSeen) / 1000
  return elapsed > 60 ? catchUp(elapsed) : null
}

type ReportListener = (r: OfflineReport) => void
const reportListeners = new Set<ReportListener>()
/** Fires when the page returns from a long stay in the background. */
export const onOfflineReport = (fn: ReportListener) => { reportListeners.add(fn); return () => { reportListeners.delete(fn) } }

let last = performance.now()
let onlinePreparing = false
const clockHolds = new Set<symbol>()
/** Stage a game change without racing the ordinary timer. Other real actions
 * remain available; the caller must reject its result if that input changed. */
export function holdOnlineClock(): () => void {
  const token = Symbol()
  clockHolds.add(token); onlinePreparing = true
  return () => { clockHolds.delete(token) }
}
let hiddenAt = 0
let clockHidden = false
let speedrunPaused = true
let cinematicPaused = false
/** Presentation time is outside both the production and the speedrun clock. */
export function setCinematicPaused(paused: boolean): void {
  onlinePreparationFor(game).dispose(); onlinePreparing = false
  cinematicPaused = paused
  last = performance.now(); hiddenAt = 0; clockHidden = document.hidden
}
let loopId: number | undefined
let saveId: number | undefined

let titleActive=true
let simulation:ReturnType<typeof createSaveSimulation>|undefined
let simulationWork:Promise<boolean>|undefined
let simulationAt=0
let simulationPaused=false
let simulationEpoch=0
let simulationQueue:Promise<void>=Promise.resolve()
let preparedReport:OfflineReport|null=null
let preparedGame:Game|undefined
function stopTitleSimulation():void {
  simulationEpoch++;simulationQueue=Promise.resolve()
  simulation?.dispose();simulation=undefined;simulationAt=0;simulationPaused=false
  // Late jobs check their owner before adopting a snapshot.
  simulationWork=undefined
}
function deliverPreparedReport(reply:SimulationReply,replay=true):void {
  if(replay)emitSimulationEvents(game,reply)
  if(!reply.report)return
  preparedReport={...reply.report,gains:Object.fromEntries(Object.entries(reply.report.gains).map(([id,n])=>[id,new Decimal(n)]))}
  if(Object.keys(preparedReport.gains).length)reportListeners.forEach(fn=>fn(preparedReport!))
}
function runTitleTick(dt:number,elapsed:number,absent?:number,queued=false):void {
  if(simulationWork||simulationPaused&&!queued)return
  const current=game,owner=simulation??(simulation=createSaveSimulation()),now=Date.now()
  const first=!simulationAt
  const fastOffline=!preciseOfflineSettlement
  simulationWork=(async()=>{
    try {
      const reply=await owner.send(first?{kind:'prepare',raw:serialize(current.state),now,offline:false,dt,onlineSeconds:elapsed,absent,fastOffline}
        :{kind:'tick',now,dt,onlineSeconds:elapsed,absent,fastOffline})
      if(simulation!==owner||game!==current)return false
      adoptSimulation(current,reply);simulationAt=reply.at
      if(absent!==undefined&&absent>60&&reply.report)deliverPreparedReport(reply,false)
      slotsChanged()
      return true
    } catch(error) {
      if(simulation!==owner||game!==current)return false
      stopTitleSimulation();loadBlocked=true;saveFailed(error);setSaveStatus(slots.active,{...saveStatus(),phase:'blocked'});slotsChanged()
      return false
    } finally {if(simulation===owner)simulationWork=undefined}
  })()
}
/** Visibility intervals are ordered behind pending work, never dropped or applied to a different save. */
function queueTitleInterval(dt:number,elapsed:number,absent?:number):void {
  const current=game,epoch=simulationEpoch
  simulationQueue=simulationQueue.then(async()=>{
    if(simulationWork)await simulationWork
    if(game!==current||epoch!==simulationEpoch||!titleActive||loadBlocked)return
    runTitleTick(dt,elapsed,absent,true)
    if(simulationWork)await simulationWork
  })
}
/** Await the last interval before any active-save transition; it must not overwrite new player actions. */
async function settleTitleSimulation(geometry:boolean):Promise<boolean> {
  if(!simulation)return true
  simulationPaused=true
  const owner=simulation,current=game,previousStatus=saveStatus()
  if(geometry) {
    saveLoading=true;loadingCancelled=false
    setSaveStatus(slots.active,{phase:'preparing',lastSaved:previousStatus.lastSaved});slotsChanged()
  }
  try {
    await simulationQueue
    if(simulationWork&&!await simulationWork)return false
    if(simulation!==owner)return !loadBlocked
    if(geometry) {
      const reply=await owner.send({kind:'handoff',now:simulationAt})
      if(simulation!==owner)throw new Error('save loading cancelled')
      adoptSimulation(current,reply)
    }
    stopTitleSimulation();last=performance.now()
    if(!loadBlocked)setSaveStatus(slots.active,{...previousStatus,lastSaved:Math.max(previousStatus.lastSaved,saveStatus().lastSaved)})
    return !loadBlocked
  } catch(error) {
    loadBlocked=true;saveFailed(error);setSaveStatus(slots.active,{...saveStatus(),phase:'blocked'});stopTitleSimulation();return false
  } finally {if(geometry)saveLoading=false;slotsChanged()}
}
export interface EntryProgress {phase:'analysis'|'offline'|'handoff'|'error';done:number;total:number;startedAt:number;detail?:string;skipRequested?:boolean}
let entrySkipRequested=false
let entrySkipSnapshot:string|undefined
let entryProgress:EntryProgress|null=null
const entryListeners=new Set<()=>void>()
export const getEntryProgress=()=>entryProgress
export const onEntryProgress=(fn:()=>void)=>{entryListeners.add(fn);return()=>{entryListeners.delete(fn)}}
function setEntryProgress(progress:EntryProgress|null):void {entryProgress=progress;for(const fn of entryListeners)fn()}
export function skipOfflineSettlement():void {
  if(!entryProgress||entrySkipRequested||entryProgress.phase==='error'||entryProgress.phase==='handoff')return
  // Freeze the last displayed checkpoint, including rates-affecting purchases and remaining time.
  // A Worker batch that finishes after this click must not add further automation or rewards.
  if(game.state.offlineProgress)entrySkipSnapshot=serialize(game.state)
  entrySkipRequested=true
  setEntryProgress({...entryProgress,skipRequested:true})
}

/** The already displayed game stays inert until its real offline interval and caches are complete. */
export async function enterPreparedGame():Promise<boolean> {
  if(!awaitingEntry)return canPlaySave()&&await settleTitleSimulation(true)
  if(loadBlocked||saveStorageBlocked||saveLoading||saveTransition)return false
  saveLoading=true;entryCancelled=false;loadingCancelled=false;entrySkipRequested=false;entrySkipSnapshot=undefined
  const startedAt=Date.now(),entryAt=startedAt,current=game
  const fastOffline=!preciseOfflineSettlement
  const waiting=()=>Math.max(0,(entryAt-Math.max(waitingSince,current.state.lastSeen))/1000)
  let finalReport:SimulationReply['report']
  preparedReport=null
  setEntryProgress({phase:'analysis',done:0,total:0,startedAt})
  setSaveStatus(slots.active,{phase:'preparing',lastSaved:saveStatus().lastSaved});slotsChanged()
  stopTitleSimulation();simulation=createSaveSimulation()
  const owner=simulation
  const checkpoint=async(reply:SimulationReply)=>{
    if(simulation!==owner||game!==current||entryCancelled)throw new Error('save loading cancelled')
    adoptSimulation(current,reply);simulationAt=reply.at
    // Timestamp only consumed time. A pending interval is stored together with its exact cursor.
    if(backgroundSaves) {if(!backgroundSaves.write(slots.active,current.state))await backgroundSaves.flush(slots.active)}
    else slots.write(serialize(current.state))
  }
  try {
    let reply=await owner.send({kind:'begin',raw:serialize(current.state),now:entryAt,offline:true,waiting:waiting(),fastOffline})
    await checkpoint(reply)
    let rounds=0
    while(true) {
      while(reply.progress) {
        setEntryProgress({phase:'offline',...reply.progress,startedAt,skipRequested:entrySkipRequested})
        const skipping=entrySkipRequested
        reply=await owner.send({kind:skipping?'skip':'advance',raw:skipping?entrySkipSnapshot:undefined,now:entryAt,reuseDesigns:!skipping})
        if(!skipping&&entrySkipSnapshot)reply=await owner.send({kind:'skip',raw:entrySkipSnapshot,now:entryAt})
        await checkpoint(reply)
        if(entrySkipRequested)entrySkipSnapshot=undefined
        if(reply.report) {
          const r=reply.report
          finalReport={seconds:(finalReport?.seconds??0)+r.seconds,capped:!!finalReport?.capped||r.capped,skippedSeconds:(finalReport?.skippedSeconds??0)+(r.skippedSeconds??0),gains:Object.fromEntries([...new Set([...Object.keys(finalReport?.gains??{}),...Object.keys(r.gains)])].map(id=>[id,new Decimal(finalReport?.gains[id]??0).add(r.gains[id]??0).toString()]))}
        }
      }
      // After a reload, finish the older durable interval before accounting for newly absent time.
      if(!current.state.speedrun&&current.state.designOrder.length&&(entryAt-current.state.lastSeen>60_000||waiting()>0)&&rounds++<1) {
        reply=await owner.send({kind:'begin',raw:serialize(current.state),now:entryAt,offline:true,waiting:waiting(),fastOffline})
        await checkpoint(reply);continue
      }
      break
    }
    setEntryProgress({phase:'handoff',done:1,total:1,startedAt})
    reply=await owner.send({kind:'handoff',now:entryAt,reuseDesigns:true})
    await checkpoint(reply)
    current.state.lastSeen=entryAt
    awaitingEntry=false;preparedGame=current
    saveLoading=false
    if(!saveNow()) {awaitingEntry=true;throw new Error('save checkpoint failed')}
    stopTitleSimulation();last=performance.now();hiddenAt=0;clockHidden=document.hidden
    setSaveStatus(slots.active,{phase:'saved',lastSaved:current.state.lastSeen})
    setEntryProgress(null);if(finalReport)deliverPreparedReport({...reply,report:finalReport},false);if(!titleActive&&typeof Worker!=='undefined')curveScoresFor(game).watch(true);return true
  } catch(error) {
    stopTitleSimulation()
    if(entryCancelled||loadingCancelled) {setEntryProgress(null);setSaveStatus(slots.active,{phase:'saved',lastSaved:current.state.lastSeen})}
    else {saveFailed(error);setEntryProgress({phase:'error',done:entryProgress?.done??0,total:entryProgress?.total??0,startedAt,detail:String(error)})}
    return false
  } finally {saveLoading=false;slotsChanged()}
}
export const needsPreparedGame=()=>awaitingEntry||!!simulation||!!simulationWork

/** Change the editor's owner without installing a campaign save or touching its slot. */
function changeWorkshopOwner(next: Game): void {
  releaseOnlineCaches(game)
  onlinePreparationFor(game).dispose()
  curveScoresFor(game).dispose()
  clockHolds.clear()
  onlinePreparing = false
  game = next
  last = performance.now()
  clockHidden = document.hidden
  hiddenAt = clockHidden ? Date.now() : 0
  for (const fn of replaceListeners) fn('workshop')
}

export async function enterWeeklyWorkshop(next: Game, saveDraft: () => boolean): Promise<boolean> {
  if (saveIsBusy() || !canPlaySave()) return false
  if (simulation) {
    saveTransition = true
    try { if (!await settleTitleSimulation(false)) return false }
    finally { saveTransition = false }
  }
  if (!canPlaySave() || !saveNow()) return false
  weeklyCampaign = { owner: game, awaitingEntry, saveDraft }
  awaitingEntry = false
  changeWorkshopOwner(next)
  return true
}

export function leaveWeeklyWorkshop(): boolean {
  const previous = weeklyCampaign
  if (!previous) return false
  saveNow()
  awaitingEntry = previous.awaitingEntry
  weeklyCampaign = undefined
  changeWorkshopOwner(previous.owner)
  saveNow()
  return true
}
export function setTitleActive(active:boolean):void {
  if(active===titleActive)return
  // The title Worker must receive any ordinary interval still being prepared.
  const carry = active && onlinePreparing
  onlinePreparationFor(game).dispose(); onlinePreparing=false
  titleActive=active;if(!carry)last=performance.now();simulationPaused=false
  if(active)curveScoresFor(game).dispose()
  else {if(!awaitingEntry&&typeof Worker!=='undefined')curveScoresFor(game).watch(true)}
}

/** Title and management views pause speedrun time, production and automation together. */
export function setSpeedrunPaused(paused: boolean): void {
  if (paused === speedrunPaused) return
  const now = performance.now()
  if (game.state.speedrun) {
    if (!awaitingEntry&&!saveLoading&&paused && loopId !== undefined && !document.hidden && !clockHidden) {
      const elapsed = Math.max(0, (now - last) / 1000)
      if (elapsed > 0) game.tick(Math.min(5, elapsed), elapsed)
    }
    last = now
    onlinePreparationFor(game).dispose(); onlinePreparing = false
  }
  speedrunPaused = paused
}

export function startLoop(): void {
  if (loopId !== undefined) return
  last = performance.now()
  clockHidden = document.hidden
  hiddenAt = clockHidden ? Date.now() : 0
  loopId = window.setInterval(() => {
    const now = performance.now()
    if (weeklyCampaign || cinematicPaused || game.state.flags['ink.entryPending'] || awaitingEntry || loadBlocked || saveStorageBlocked || saveLoading || saveTransition || clockHidden || document.hidden || (game.state.speedrun && speedrunPaused)) { last = now; return }
    if (clockHolds.size) { onlinePreparing = true; return }
    if(titleActive&&typeof Worker!=='undefined') {
      if(simulationWork||simulationPaused)return
      const elapsed=Math.max(0,(now-last)/1000)
      last=now;runTitleTick(Math.min(5,elapsed),elapsed);return
    }
    // Preserve last until background drawing caches are ready. Game.tick still
    // owns all income and actions, with the existing elapsed/catch-up policy.
    if (!prepareOnlineCaches(game)) { onlinePreparing = true; return }
    const accumulated = Math.max(0, (now - last) / 1000)
    if (!(accumulated > 0)) return
    if (accumulated >= .5 || game.state.automationPhase + accumulated >= .5 - 1e-7) {
      onlinePreparing = true
      onlinePreparationFor(game).settle(Math.min(5, accumulated), accumulated, now, settledAt => { last = settledAt })
      return
    }
    if (!onlinePreparationFor(game).prepare((now - last) / 1000 + .5)) { onlinePreparing = true; return }
    onlinePreparing = false
    const elapsed = Math.max(0, (now - last) / 1000)
    const dt = Math.min(5, elapsed)
    last = now
    onlinePreparationFor(game).tick(dt, elapsed)
  }, TICK_MS)
  saveId = window.setInterval(saveNow, 15000)
  window.addEventListener('beforeunload', saveNow)
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
}

function onPageHide(): void {
  if (weeklyCampaign || wiping || cinematicPaused || game.state.flags['ink.entryPending'] || awaitingEntry || loadBlocked || saveStorageBlocked || saveLoading || saveTransition) { saveNow(); return }
  if (!clockHidden) suspendPage(); else saveNow()
}
export function desktopPowerChanged(state: 'suspend' | 'resume'): void {
  if (state === 'suspend') onPageHide()
  else if (clockHidden && !document.hidden) onVisibilityChange()
}
function onPageShow(event: PageTransitionEvent): void { if (event.persisted && !document.hidden) onVisibilityChange() }
function suspendPage(): void {
  if (clockHidden) return
  if (!(game.state.speedrun && speedrunPaused)) {
    const elapsed = Math.max(0, (performance.now() - last) / 1000)
    if(titleActive&&typeof Worker!=='undefined')queueTitleInterval(Math.min(5,elapsed),elapsed)
    else game.tick(Math.min(5, elapsed), elapsed)
    onlinePreparationFor(game).dispose()
    onlinePreparing = false
  }
  clockHidden = true
  hiddenAt = Date.now()
  saveNow()
}
function onVisibilityChange(): void {
  if(weeklyCampaign || cinematicPaused || game.state.flags['ink.entryPending'] || awaitingEntry || loadBlocked || saveStorageBlocked || saveLoading || saveTransition){last=performance.now();hiddenAt=0;clockHidden=document.hidden;return}
  if (document.visibilityState === 'hidden') {
    suspendPage()
    return
  }
  clockHidden = false
  last = performance.now()
  if (!hiddenAt) return
  const elapsed = (Date.now() - hiddenAt) / 1000
  hiddenAt = 0
  if(titleActive&&typeof Worker!=='undefined') {
    // Do not discard an absent interval if the previous worker call is still finishing.
    queueTitleInterval(0,0,elapsed)
    return
  }
  const r = catchUp(elapsed)
  if (game.state.speedrun) saveNow()
  if (r && elapsed > 60 && Object.keys(r.gains).length) reportListeners.forEach(fn => fn(r))
}

export function stopLoop(): void {
  releaseOnlineCaches(game)
  onlinePreparationFor(game).dispose()
  onlinePreparing = false
  stopTitleSimulation()
  if (loopId !== undefined) window.clearInterval(loopId)
  if (saveId !== undefined) window.clearInterval(saveId)
  window.removeEventListener('beforeunload', saveNow)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pagehide', onPageHide)
  window.removeEventListener('pageshow', onPageShow)
  loopId = saveId = undefined
}

/** Irreversible recovery is followed by reload. Never resume old writers on failure. */
export function stopForSiteDataClear(): void {
  erasingSiteData = true
  loadBlocked = true; saveStorageBlocked = true
  cancelSaveLoading(); stopLoop()
  loadingCancelled = true
  loadingSession?.dispose(); loadingSession = undefined
  backgroundSaves?.dispose(); backgroundSaves = undefined
  loadingStorage?.dispose(); loadingStorage = undefined
}
