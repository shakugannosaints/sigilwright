import Decimal from 'break_eternity.js'
import { BAL } from '../../content/economy/balance'
import type { Game } from '../economy/game'
import { applyReset } from '../economy/reset'
import { newState } from '../economy/state'
import { infinityAnalysis, inspectInfinityPortals } from './analysis'
import { cloneProgram, THRESHOLD_STUDIES, type ThresholdStudy } from './model'

/** Separate from finite research registration and the N0 raw-ink economy. */
export const THRESHOLD_RESEARCH = THRESHOLD_STUDIES.map((id, i) => ({
  id, cost: BAL.infinityThreshold[id], requires: THRESHOLD_STUDIES.slice(0, i),
}))

export function graduated(g: Game): boolean { return g.state.flags.ending === 1 }

export function canResearchThreshold(g: Game, id: ThresholdStudy): boolean {
  const s = g.state.infinity, def = THRESHOLD_RESEARCH.find(r => r.id === id)
  return !!s && s.reachedN0 === undefined && graduated(g) && !!def && !s.thresholdStudies.includes(id)
    && def.requires.every(r => s.thresholdStudies.includes(r))
    && Object.entries(def.cost).every(([r, n]) => g.state.res[r]?.gte(n))
}

export function researchThreshold(g: Game, id: ThresholdStudy): boolean {
  if (!canResearchThreshold(g, id)) return false
  const s = g.state.infinity!, def = THRESHOLD_RESEARCH.find(r => r.id === id)!
  for (const [r, n] of Object.entries(def.cost)) g.state.res[r] = g.state.res[r].sub(n)
  s.thresholdStudies = [...s.thresholdStudies, id]
  g.bus.emit('change', undefined)
  return true
}

export type ThresholdStop = 'precision' | 'depth' | 'terminal' | 'geometry' | 'branch' | 'endless'

/** A single returning chain is sufficient for N0. Scale and expansion depth
 * are independent limits; contribution is a third, independent certificate.
 * Walk at most 8 templates and 128 finite instances, never simulate infinity. */
export function analyzeThreshold(g: Game) {
  const s = g.state.infinity!, p = s.draft, learned = s.thresholdStudies
  const precision = learned.includes('precision') ? 0 : Math.max(1e-12, g.ctx().precision) / (learned.includes('scale') ? 10 : 1)
  const depthLimit = learned.includes('recursion') ? undefined : Math.max(1, Math.floor(g.economicSubDepth()))
  const portals = inspectInfinityPortals(p, [], learned.includes('feedback') ? .3 : 1)
  const chain = [], visited = new Set<string>()
  let current = p.root, cycle = false, shapeStop: ThresholdStop = 'terminal'
  for (let i = 0; i <= p.modules.length; i++) {
    if (visited.has(current)) { cycle = true; break }
    visited.add(current)
    const edges = portals.filter(e => e.module === current)
    if (edges.length > 1) { shapeStop = 'branch'; break }
    const edge = edges[0]
    if (!edge) break
    if (edge.reason && edge.reason !== 'attenuation') { shapeStop = 'geometry'; break }
    chain.push(edge); current = edge.portal.target
  }
  const retained = cycle && chain.every(e => e.gain >= 1 - 1e-8)
  for (const e of portals) e.live = !e.reason && visited.has(e.module)
  let layers = 0, scale = 1, stop: ThresholdStop = shapeStop
  current = p.root
  if (cycle && !precision && depthLimit === undefined) stop = 'endless'
  else for (let i = 0; i < 128; i++) {
    if (depthLimit !== undefined && layers >= depthLimit) { stop = 'depth'; break }
    const edge = chain.find(e => e.module === current)
    if (!edge) break
    scale *= edge.portal.scale
    if (scale + 1e-15 < precision) { stop = 'precision'; break }
    layers++; current = edge.portal.target
  }
  return { precision, depthLimit, cycle, retained, layers: stop === 'endless' ? null : layers, stop,
    gain: chain.length ? Math.min(...chain.map(e => e.gain)) : 0,
    portals, ready: graduated(g) && THRESHOLD_STUDIES.every(id => learned.includes(id)) && retained && stop === 'endless' }
}

/** Atomically certify, carry knowledge, reset the finite production cycle, and
 * activate exactly the player's construction. The ceremony only acknowledges
 * this saved result, so reload/skip cannot pay or reset a second time. */
export function enterN0(g: Game): boolean {
  const s = g.state.infinity
  if (!s || s.reachedN0 !== undefined || !analyzeThreshold(g).ready || !infinityAnalysis(s.draft, []).sustained) return false
  const active = cloneProgram(s.draft), starter = newState()
  applyReset(g.state, g.stats, 'unity')
  // The new chapter has no finite wallet carry. Permanent knowledge and
  // investments follow the established unity contract (including chart history).
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(0)
  g.state.blueprint = starter.blueprint
  g.state.ley = starter.ley
  g.state.automation = { ...g.state.automation, queue: [], supply: false }
  g.state.automationPhase = 0
  s.reachedN0 = g.state.life.playTime
  s.n0RitePending = true
  s.active = active; s.path = []
  s.ink = new Decimal(25); s.totalInk = new Decimal(25)
  g.invalidate()
  return true
}

export function acknowledgeN0(g: Game): void {
  const s = g.state.infinity
  if (!s?.n0RitePending) return
  delete s.n0RitePending
  g.bus.emit('change', undefined)
}
