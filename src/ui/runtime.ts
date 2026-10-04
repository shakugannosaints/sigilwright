import '../content'
import Decimal from 'break_eternity.js'
import { validateRegistry } from '../core/registry'
import { Game } from '../core/economy/game'
import { newState } from '../core/economy/state'
import type { SaveMode } from '../core/economy/speedrun'
import { deserialize, serialize } from '../core/save/save'
import { SaveSlots, guideSlotKey, isSaveSlotId, saveHeader, type SaveSlotId } from '../core/save/slots'
import { setDesignLookup } from './sigil/render'
import { curveScoresFor } from './stars/curveScores'
import { BackgroundSaves } from '../core/save/background'
import { BACKEND_KEY, journalKey } from '../core/save/parts'
import { SAVE_SLOT_IDS } from '../core/save/slots'
import { directSaveTransport, saveTransport } from './saveTransport'

const slots = new SaveSlots({
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
})
let loadBlocked = false
let backgroundSaves: BackgroundSaves | undefined
let saveTransition = false
let saveStorageBlocked = false
export const saveIsBusy = () => saveTransition
const saveFailures = new Set<() => void>()
export const onSaveFailure = (fn:()=>void) => {saveFailures.add(fn);return()=>{saveFailures.delete(fn)}}
const saveFailed = (error:unknown) => {console.error('[save]',error);for(const fn of saveFailures)fn()}
const readSlot = (id=slots.active) => backgroundSaves ? backgroundSaves.read(id) : slots.read(id)
const TICK_MS = 100

export interface OfflineReport {
  seconds: number
  capped: boolean
  gains: Record<string, Decimal>
}

function load(): Game {
  try {
    const raw = slots.read()
    if (raw !== null) { saveHeader(raw); return new Game(deserialize(raw)) }
  } catch (e) {
    loadBlocked = true
    console.error('[save] load failed; original data retained', e)
  }
  return new Game()
}

const problems = validateRegistry()
if (problems.length) console.warn('[registry]', problems)

export let game = load()
if (typeof Worker !== 'undefined') curveScoresFor(game).watch()
setDesignLookup(id => game.state.designs[id]?.doc, () => game.designsKey())
export const activeSaveSlot = () => slots.active
export const saveSlotName = (id = slots.active) => slots.name(id)
export const saveSlotInfos = () => backgroundSaves ? backgroundSaves.infos(id=>slots.name(id)) : slots.list()
export const guideSaveKey = () => guideSlotKey(slots.active)
export const canPlaySave = () => !loadBlocked && !saveTransition
export const hasSave = () => { try { return backgroundSaves ? backgroundSaves.has(slots.active) : slots.read() !== null } catch { return false } }
/** A waiting, empty first slot may be initialized even if its idle title screen was autosaved. */
export function canCreateActiveSave(): boolean {
  const s = game.state
  return !loadBlocked && !s.flags.started && !s.speedrun && s.ward === 1 && !s.designOrder.length && !s.studioDraft?.doc.shapes.length &&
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
  if(saveTransition)return true
  if (wiping || loadBlocked || saveStorageBlocked) return false
  try {
    const now = Date.now()
    const state={...game.state,lastSeen:now}
    if(backgroundSaves)backgroundSaves.write(slots.active,state)
    else slots.write(serialize(state))
    game.state.lastSeen = now
    return true
  } catch (e) {
    saveFailed(e)
    return false
  }
}

/** Finish migration/recovery before mounting UI or simulating offline progress. */
let saveInitialization:Promise<void>|undefined
export const initializeSaves = () => saveInitialization ??= initializeSavesOnce()
async function initializeSavesOnce(): Promise<void> {
  if(backgroundSaves)return
  const storage={getItem:(key:string)=>localStorage.getItem(key),setItem:(key:string,value:string)=>localStorage.setItem(key,value),removeItem:(key:string)=>localStorage.removeItem(key)}
  const protectedData=()=>{try{return !!storage.getItem(BACKEND_KEY)||SAVE_SLOT_IDS.some(id=>storage.getItem(journalKey(id))!==null)}catch{return true}}
  if(typeof indexedDB==='undefined') {if(protectedData()){loadBlocked=true;saveStorageBlocked=true};return}
  let service:BackgroundSaves|undefined
  try {
    if(typeof Worker!=='undefined') {
      service=new BackgroundSaves(storage,saveTransport(),saveFailed)
      try {await service.initialize()} catch {service.dispose();service=undefined}
    }
    if(!service) {service=new BackgroundSaves(storage,directSaveTransport(),saveFailed);await service.initialize()}
    backgroundSaves=service
    try {
      const raw=service.read(slots.active)
      if(raw!==null) {saveHeader(raw);installGame(new Game(deserialize(raw)))}
      else installGame(new Game())
      service.prime(slots.active,game.state)
    } catch(error) {loadBlocked=true;saveFailed(error)}
  } catch(error) {
    service?.dispose()
    if(backgroundSaves || protectedData()){loadBlocked=true;saveStorageBlocked=true}
    backgroundSaves=undefined
    saveFailed(error)
  }
}
export const flushSaves = async () => {if(backgroundSaves)await backgroundSaves.flush();else if(!saveNow())throw new Error('save failed')}

const replaceListeners = new Set<Listener>()
export const onGameReplaced = (fn: Listener) => { replaceListeners.add(fn); return () => replaceListeners.delete(fn) }

function installGame(next: Game): void {
  curveScoresFor(game).dispose()
  game = next
  if (typeof Worker !== 'undefined') curveScoresFor(game).watch()
  loadBlocked = false
  last = performance.now()
  hiddenAt = typeof document !== 'undefined' && document.hidden ? Date.now() : 0
  clockHidden = !!hiddenAt
  for (const fn of replaceListeners) fn()
  slotsChanged()
}

/** Import replaces only the active slot, after the new save has been written successfully. */
export function replaceGame(next: Game): boolean {
  if(saveTransition||saveStorageBlocked)return false
  const now = Date.now()
  try {
    const state={...next.state,lastSeen:now}
    if(backgroundSaves)backgroundSaves.write(slots.active,state,true)
    else slots.write(serialize(state))
  }
  catch (e) { console.error('[save] import failed', e); return false }
  next.state.lastSeen = now
  installGame(next)
  return true
}

/** Player import waits for durable storage; ordinary autosaves never block the game loop. */
export async function replaceGamePersisted(next:Game):Promise<boolean> {
  if(!backgroundSaves)return replaceGame(next)
  if(saveTransition)return false
  saveTransition=true
  slotsChanged()
  try {
    const now=Date.now()
    await backgroundSaves.replace(slots.active,{...next.state,lastSeen:now})
    next.state.lastSeen=now;installGame(next);return true
  } catch(error) {saveFailed(error);return false} finally {saveTransition=false;slotsChanged()}
}

export type SlotResult = { ok: true } | { ok: false; reason: 'storage' | 'unreadable' | 'occupied' }
export const createSaveSlot = (id: SaveSlotId, mode: SaveMode): SlotResult => switchSaveSlot(id, mode)
export function switchSaveSlot(id: SaveSlotId, newMode?: SaveMode): SlotResult {
  if(saveTransition||saveStorageBlocked)return {ok:false,reason:'storage'}
  if (!isSaveSlotId(id)) return { ok: false, reason: 'unreadable' }
  if (id === slots.active && newMode === undefined) return loadBlocked ? { ok: false, reason: 'unreadable' } : { ok: true }
  let next: Game, raw: string | null
  try { raw = readSlot(id) }
  catch (e) { console.error('[save] read failed', e); return { ok: false, reason: 'storage' } }
  try {
    if (newMode !== undefined && raw !== null && !(id === slots.active && canCreateActiveSave())) return { ok: false, reason: 'occupied' }
    if (newMode !== undefined && id === slots.active && !canCreateActiveSave()) return { ok: false, reason: 'occupied' }
    if (raw !== null) saveHeader(raw)
    next = newMode !== undefined ? new Game(newState(Date.now(), newMode)) : raw === null ? new Game() : new Game(deserialize(raw))
    if (newMode !== undefined) next.state.flags.started = 1
  } catch (e) { console.error('[save] slot unreadable; data retained', e); return { ok: false, reason: 'unreadable' } }
  // A damaged source stays untouched; a healthy source is saved before leaving it.
  if (!loadBlocked && !saveNow()) return { ok: false, reason: 'storage' }
  try {
    if (raw === null || newMode !== undefined) {
      if(backgroundSaves)backgroundSaves.write(id,next.state,true)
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

export function deleteSaveSlot(id: SaveSlotId): boolean {
  if(saveTransition||saveStorageBlocked)return false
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
  if(saveTransition||saveStorageBlocked)return false
  try { if(backgroundSaves){backgroundSaves.remove(slots.active);localStorage.removeItem(guideSlotKey(slots.active))}else slots.remove(slots.active) }
  catch (e) { console.error('[save] delete failed', e); return false }
  wiping = true
  if (saveId) window.clearInterval(saveId)
  window.removeEventListener('beforeunload', saveNow)
  try {
    const raw = localStorage.getItem('sigilwright.settings.v1')
    if (raw) localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ ...JSON.parse(raw), guide: true, promptKindChange: true }))
  } catch { /* settings stay */ }
  window.location.reload()
  return true
}
let wiping = false

/** Simulate a stretch of absent time, capped by the offline stat (hours). */
function catchUp(elapsed: number): OfflineReport | null {
  if (game.state.speedrun) return null
  if (!(elapsed > 0) || game.state.designOrder.length === 0) return null
  const cap = game.stats.get('offline.cap') * 3600
  const seconds = Math.min(elapsed, cap)
  const gains = game.simulate(seconds)
  saveNow()
  return { seconds, capped: elapsed > cap, gains }
}

/** Offline progress since the last save. */
export function applyOffline(): OfflineReport | null {
  if (game.state.speedrun) { saveNow(); return null }
  const elapsed = (Date.now() - game.state.lastSeen) / 1000
  return elapsed > 60 ? catchUp(elapsed) : null
}

type ReportListener = (r: OfflineReport) => void
const reportListeners = new Set<ReportListener>()
/** Fires when the page returns from a long stay in the background. */
export const onOfflineReport = (fn: ReportListener) => { reportListeners.add(fn); return () => { reportListeners.delete(fn) } }

let last = performance.now()
let hiddenAt = 0
let clockHidden = false
let speedrunPaused = true
let loopId: number | undefined
let saveId: number | undefined

/** Title and management views pause speedrun time, production and automation together. */
export function setSpeedrunPaused(paused: boolean): void {
  if (paused === speedrunPaused) return
  const now = performance.now()
  if (game.state.speedrun) {
    if (paused && loopId !== undefined && !document.hidden && !clockHidden) {
      const elapsed = Math.max(0, (now - last) / 1000)
      if (elapsed > 0) game.tick(Math.min(5, elapsed), elapsed)
    }
    last = now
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
    if (saveTransition || document.hidden || (game.state.speedrun && speedrunPaused)) { last = now; return }
    const elapsed = Math.max(0, (now - last) / 1000)
    const dt = Math.min(5, elapsed)
    last = now
    game.tick(dt, elapsed)
  }, TICK_MS)
  saveId = window.setInterval(saveNow, 15000)
  window.addEventListener('beforeunload', saveNow)
  document.addEventListener('visibilitychange', onVisibilityChange)
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'hidden') {
    if (!clockHidden && !(game.state.speedrun && speedrunPaused)) {
      const elapsed = Math.max(0, (performance.now() - last) / 1000)
      game.tick(Math.min(5, elapsed), elapsed)
    }
    clockHidden = true
    hiddenAt = Date.now()
    saveNow()
    return
  }
  clockHidden = false
  last = performance.now()
  if (!hiddenAt) return
  const elapsed = (Date.now() - hiddenAt) / 1000
  hiddenAt = 0
  const r = catchUp(elapsed)
  if (game.state.speedrun) saveNow()
  if (r && elapsed > 60 && Object.keys(r.gains).length) reportListeners.forEach(fn => fn(r))
}

export function stopLoop(): void {
  if (loopId !== undefined) window.clearInterval(loopId)
  if (saveId !== undefined) window.clearInterval(saveId)
  window.removeEventListener('beforeunload', saveNow)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  loopId = saveId = undefined
}
