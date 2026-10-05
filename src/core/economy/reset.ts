import { R } from '../registry'
import type { GameState, UpgradeDef, StarDef } from './types'
import type { StatSheet } from '../stats/stats'
import Decimal from 'break_eternity.js'
import { newRun } from './state'

export type ResetLayer = 'reforge' | 'ascend' | 'unity'
const DEPTH = { reforge: 0, ascend: 1, unity: 2, never: 3 }
export const CAPABILITIES = new Set(['capacity', 'slots', 'precision', 'symCap', 'junctionCap', 'sub.depth'])

/** Keep ordinary saves byte-compatible, with Decimal text for larger logarithms. */
export function resetRateLog(rate: Decimal): number | string {
  const log = rate.log10(), compact = log.toNumber()
  if (!log.isFinite()) throw new Error('Invalid reset rate peak')
  return Number.isFinite(compact) ? compact : log.toString()
}

export function upgradeReset(u: UpgradeDef) {
  return u.resetOn ?? ({ workshop: 'reforge', element: 'reforge', forge: 'ascend', aether: 'ascend', crown: 'unity', rewrite: 'never', law: 'never' } as const)[u.group]
}

export function chartPermanent(s: GameState, star: StarDef): boolean {
  const sky = star.sky ?? 'I'
  return star.resetOn === 'never' || sky === 'I' && s.life.ascensions > 0 || ['I', 'II', 'III'].includes(sky) && s.life.unities > 0 || sky === 'IV' && s.ward >= 5 || sky === 'V' && s.ward >= 6
}

/** One reset contract, shared by all three layers. Research and learned drawing abilities persist. */
export function applyReset(s: GameState, stats: StatSheet, layer: ResetLayer): void {
  s.starHistory = [...new Set([...s.starHistory, ...s.stars])]
  const ink = s.upgrades['u.ink'] ?? 0
  // An acquired production recipe belongs to every layer that actually clears it.
  for (const [id, level] of Object.entries(s.upgrades)) {
    const u = R.upgrades.get(id)
    if (u?.rebuildGrowth && DEPTH[upgradeReset(u)] <= DEPTH[layer])
      s.flags[`rebuild.${id}`] = Math.max(s.flags[`rebuild.${id}`] ?? 0, level)
  }
  for (const r of R.resources.all()) {
    const clear = DEPTH[r.resetOn] <= DEPTH[layer]
    if (clear) s.res[r.id] = new Decimal(0)
  }
  s.upgrades = Object.fromEntries(Object.entries(s.upgrades).filter(([id]) => {
    const u = R.upgrades.get(id)
    return !u || DEPTH[upgradeReset(u)] > DEPTH[layer] || layer === 'ascend' && s.life.unities > 0 && u.group === 'forge'
  }))
  if (layer === 'reforge' && stats.get('keep.ink') > 0 && ink > 0) s.upgrades['u.ink'] = Math.floor(ink * stats.get('keep.ink'))
  if (layer !== 'reforge') s.stars = s.stars.filter(id => {
    const star = R.stars.get(id)
    if (!star) return true
    if (chartPermanent(s, star)) return true
    // III–V affect the current unity cycle; a lower reset must not withdraw those rewards.
    if (layer === 'ascend') return ['III', 'IV', 'V', 'crown'].includes(star.sky ?? 'I') || (star.sky === 'II' && stats.get('keep.skyII') > 0)
    return false
  })
  s.prestige.dustClaimed = new Decimal(0)
  if (layer !== 'reforge') {
    s.prestige.dustCycle = new Decimal(0)
    s.prestige.crownClaimed = new Decimal(0)
  }
  if (layer === 'unity') {
    s.prestige.crownCycle = new Decimal(0)
    s.prestige.sealClaimed = new Decimal(0)
  }
  s.run = newRun()
}
