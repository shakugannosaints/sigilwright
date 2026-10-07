import Decimal from 'break_eternity.js'
import type { Game } from '../economy/game'
import type { GameState } from '../economy/types'
import { infinityAnalysis, availableColor, traceInfinity, type InfinityAnalysis } from './analysis'
import { cloneProgram, newInfinity, readProgram, type InfinityProgram, type InfinityStudy } from './model'

export interface InfinityResearch {
  id: InfinityStudy
  ink: number
  cost: Record<string, number>
  requires: InfinityStudy[]
  condition: 'sustained' | 'blue' | 'transformed' | 'painted' | 'fractal'
}
/** Kept outside R.research: old research cheats, queues, completion and prices remain finite-world only. */
export const INFINITY_RESEARCH: readonly InfinityResearch[] = [
  { id: 'observe', ink: 20, cost: {}, requires: [], condition: 'sustained' },
  { id: 'blue', ink: 50, cost: { insight: 50, water: 50 }, requires: ['observe'], condition: 'sustained' },
  { id: 'return', ink: 90, cost: { insight: 100, fire: 100 }, requires: ['blue'], condition: 'transformed' },
  { id: 'exchange', ink: 150, cost: { water: 250, fire: 250 }, requires: ['return'], condition: 'painted' },
  { id: 'compensation', ink: 100, cost: { earth: 200 }, requires: ['blue'], condition: 'blue' },
  { id: 'outlets', ink: 120, cost: { mana: 500 }, requires: ['observe'], condition: 'sustained' },
  { id: 'fractal', ink: 500, cost: { insight: 1000, water: 1000, fire: 1000 }, requires: ['exchange'], condition: 'fractal' },
]

export function unlockInfinity(g: Game): boolean {
  if (g.state.infinity?.unlocked) return false
  g.state.infinity = newInfinity()
  g.bus.emit('change', undefined)
  return true
}

export function advanceInfinity(state: GameState, seconds: number): void {
  const s = state.infinity
  if (!s?.unlocked || s.reachedN0 === undefined || !Number.isFinite(seconds) || seconds <= 0) return
  const rate = infinityAnalysis(s.active, s.studies).rate
  if (!rate) return
  const gain = new Decimal(rate).mul(seconds)
  s.ink = s.ink.add(gain); s.totalInk = s.totalInk.add(gain)
}

export function researchCondition(g: Game, id: InfinityStudy, a?: InfinityAnalysis): boolean {
  const s = g.state.infinity, def = INFINITY_RESEARCH.find(r => r.id === id)
  if (!s || s.reachedN0 === undefined || !def) return false
  a ??= infinityAnalysis(s.draft, s.studies)
  if (def.condition === 'painted') {
    const colors = s.draft.modules.filter(m => a!.reachable.includes(m.id)).flatMap(m => m.colors)
    return colors.includes('blue') && colors.includes('red')
  }
  return a[def.condition]
}

export function canResearchInfinity(g: Game, id: InfinityStudy): boolean {
  const s = g.state.infinity, def = INFINITY_RESEARCH.find(r => r.id === id)
  return !!s && !!def && !s.studies.includes(id) && def.requires.every(r => s.studies.includes(r))
    && researchCondition(g, id) && s.ink.gte(def.ink) && Object.entries(def.cost).every(([r, n]) => g.state.res[r]?.gte(n))
}

export function researchInfinity(g: Game, id: InfinityStudy): boolean {
  if (!canResearchInfinity(g, id)) return false
  const s = g.state.infinity!, def = INFINITY_RESEARCH.find(r => r.id === id)!
  s.ink = s.ink.sub(def.ink)
  for (const [r, n] of Object.entries(def.cost)) g.state.res[r] = g.state.res[r].sub(n)
  s.studies = [...s.studies, id]
  if (id === 'fractal') {
    s.active = cloneProgram(s.draft)
    s.reachedN1 = g.state.life.playTime
    s.path = []
  }
  g.bus.emit('change', undefined)
  return true
}

/** Every edit replaces the program so evaluation is cached safely for online and offline ticks. */
export function editInfinity(g: Game, program: InfinityProgram): boolean {
  const s = g.state.infinity, next = readProgram(program)
  if (!s || !next || s.reachedN0 === undefined && next.modules.some(m => m.portals.length > 1)
    || next.modules.some(m => m.colors.some(c => !availableColor(c, s.studies))
    || m.portals.some(p => !availableColor(p.color, s.studies) || p.swap && !s.studies.includes('exchange')))) return false
  s.draft = next
  g.bus.emit('change', undefined)
  return true
}

export function deployInfinity(g: Game): boolean {
  const s = g.state.infinity
  if (!s || s.reachedN0 === undefined || !infinityAnalysis(s.draft, s.studies).sustained) return false
  s.active = cloneProgram(s.draft); s.path = []
  g.bus.emit('change', undefined)
  return true
}

export function saveInfinityPattern(g: Game): boolean {
  const s = g.state.infinity
  if (!s || !s.draft.name.trim()) return false
  const at = s.library.findIndex(p => p.name === s.draft.name)
  if (at < 0 && s.library.length >= 24) return false
  s.library = at < 0 ? [...s.library, cloneProgram(s.draft)] : s.library.map((p, i) => i === at ? cloneProgram(s.draft) : p)
  g.bus.emit('change', undefined); return true
}

export function selectInfinityPath(g: Game, prefix: string[]): boolean {
  const s = g.state.infinity
  if (!s || s.reachedN1 === undefined || !infinityAnalysis(s.active, s.studies).fractal) return false
  s.path = traceInfinity(s.active, s.studies, prefix).path
  g.bus.emit('change', undefined); return true
}
