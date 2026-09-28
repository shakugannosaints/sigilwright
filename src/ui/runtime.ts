import '../content'
import Decimal from 'break_eternity.js'
import { validateRegistry } from '../core/registry'
import { Game } from '../core/economy/game'
import { deserialize, serialize } from '../core/save/save'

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
export const hasSave = () => !!localStorage.getItem(SAVE_KEY)

export function saveNow(): void {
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

export function wipeSave(): void {
  localStorage.removeItem(SAVE_KEY)
  replaceGame(new Game())
}

/** Offline progress since the last save, capped by the offline stat (hours). */
export function applyOffline(): OfflineReport | null {
  const elapsed = (Date.now() - game.state.lastSeen) / 1000
  if (!(elapsed > 60) || game.state.designOrder.length === 0) return null
  const cap = game.stats.get('offline.cap') * 3600
  const seconds = Math.min(elapsed, cap)
  const gains = game.simulate(seconds)
  saveNow()
  return { seconds, capped: elapsed > cap, gains }
}

let last = performance.now()
let loopId: number | undefined
let saveId: number | undefined

export function startLoop(): void {
  if (loopId !== undefined) return
  last = performance.now()
  loopId = window.setInterval(() => {
    const now = performance.now()
    const dt = Math.min(5, (now - last) / 1000)
    last = now
    game.tick(dt)
  }, TICK_MS)
  saveId = window.setInterval(saveNow, 15000)
  window.addEventListener('beforeunload', saveNow)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow()
    else last = performance.now()
  })
}

export function stopLoop(): void {
  if (loopId !== undefined) window.clearInterval(loopId)
  if (saveId !== undefined) window.clearInterval(saveId)
  loopId = saveId = undefined
}
