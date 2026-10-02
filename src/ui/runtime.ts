import '../content'
import Decimal from 'break_eternity.js'
import { validateRegistry } from '../core/registry'
import { Game } from '../core/economy/game'
import { deserialize, serialize } from '../core/save/save'
import { setDesignLookup } from './sigil/render'

const SAVE_KEY = 'sigilwright.save.v1'
const TICK_MS = 100

export interface OfflineReport {
  seconds: number
  capped: boolean
  gains: Record<string, Decimal>
}

function load(): Game {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) return new Game(deserialize(raw))
  } catch (e) {
    console.error('[save] load failed; starting fresh', e)
  }
  return new Game()
}

const problems = validateRegistry()
if (problems.length) console.warn('[registry]', problems)

export let game = load()
setDesignLookup(id => game.state.designs[id]?.doc, () => game.designsKey())
export const hasSave = () => !!localStorage.getItem(SAVE_KEY)

export function saveNow(): void {
  if (wiping) return
  try {
    game.state.lastSeen = Date.now()
    localStorage.setItem(SAVE_KEY, serialize(game.state))
  } catch (e) {
    console.error('[save] failed', e)
  }
}

type Listener = () => void
const replaceListeners = new Set<Listener>()
export const onGameReplaced = (fn: Listener) => { replaceListeners.add(fn); return () => replaceListeners.delete(fn) }

/** Swap in a new game (import / hard reset). */
export function replaceGame(next: Game): void {
  game = next
  saveNow()
  for (const fn of replaceListeners) fn()
}

/**
 * Delete the save and start over: removes the game save and tutorial UI state, restores the
 * one-time prompts, then reloads so every in-memory view starts fresh. Audio and display
 * settings stay as they are.
 */
export function wipeSave(): void {
  wiping = true
  if (saveId) window.clearInterval(saveId)
  window.removeEventListener('beforeunload', saveNow)
  localStorage.removeItem(SAVE_KEY)
  localStorage.removeItem('sigilwright.guide.min')
  try {
    const raw = localStorage.getItem('sigilwright.settings.v1')
    if (raw) localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ ...JSON.parse(raw), guide: true, promptKindChange: true }))
  } catch { /* settings stay */ }
  window.location.reload()
}
let wiping = false

/** Simulate a stretch of absent time, capped by the offline stat (hours). */
function catchUp(elapsed: number): OfflineReport | null {
  if (!(elapsed > 0) || game.state.designOrder.length === 0) return null
  const cap = game.stats.get('offline.cap') * 3600
  const seconds = Math.min(elapsed, cap)
  const gains = game.simulate(seconds)
  saveNow()
  return { seconds, capped: elapsed > cap, gains }
}

/** Offline progress since the last save. */
export function applyOffline(): OfflineReport | null {
  const elapsed = (Date.now() - game.state.lastSeen) / 1000
  return elapsed > 60 ? catchUp(elapsed) : null
}

type ReportListener = (r: OfflineReport) => void
const reportListeners = new Set<ReportListener>()
/** Fires when the page returns from a long stay in the background. */
export const onOfflineReport = (fn: ReportListener) => { reportListeners.add(fn); return () => { reportListeners.delete(fn) } }

let last = performance.now()
let hiddenAt = 0
let loopId: number | undefined
let saveId: number | undefined

export function startLoop(): void {
  if (loopId !== undefined) return
  last = performance.now()
  loopId = window.setInterval(() => {
    const now = performance.now()
    if (document.hidden) { last = now; return }
    const dt = Math.min(5, (now - last) / 1000)
    last = now
    game.tick(dt)
  }, TICK_MS)
  saveId = window.setInterval(saveNow, 15000)
  window.addEventListener('beforeunload', saveNow)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); saveNow(); return }
    last = performance.now()
    if (!hiddenAt) return
    const elapsed = (Date.now() - hiddenAt) / 1000
    hiddenAt = 0
    const r = catchUp(elapsed)
    if (r && elapsed > 60 && Object.keys(r.gains).length) reportListeners.forEach(fn => fn(r))
  })
}

export function stopLoop(): void {
  if (loopId !== undefined) window.clearInterval(loopId)
  if (saveId !== undefined) window.clearInterval(saveId)
  loopId = saveId = undefined
}
