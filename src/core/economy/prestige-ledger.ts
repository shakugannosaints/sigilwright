import Decimal from 'break_eternity.js'
import type { GameState } from './types'
import type { StatSheet } from '../stats/stats'
import { powerGain } from '../math/powerGain'
import type { ResetLayer } from './reset'

export interface PrestigeRules {
  dustDiv: number; dustThreshold: number; firstDustThreshold: number
  crownDiv: number; sealDiv: number
}
export function newPrestigeLedger(): GameState['prestige'] {
  return { dustCycle: new Decimal(0), crownCycle: new Decimal(0), dustClaimed: new Decimal(0), crownClaimed: new Decimal(0), sealClaimed: new Decimal(0) }
}
export const dustThreshold = (s: GameState, r: PrestigeRules) => s.life.reforges || s.flags['legacy.economy2'] ? r.dustThreshold : r.firstDustThreshold
/** Higher-yield investments crystallize real lower-layer resources. Nothing
 * multiplies the final crown/seal payout independently of its input ledger. */
export function crystallization(stats: StatSheet, factor = 1): Decimal {
  return stats.getD('stardust.mul').mul(stats.getD('crown.mul').pow(2)).mul(stats.getD('seal.mul').pow(8 / 3)).mul(factor)
}
export function dustGain(s: GameState, stats: StatSheet, r: PrestigeRules, factor = 1): Decimal {
  if (s.run.manaTotal.lt(dustThreshold(s, r))) return new Decimal(0)
  return powerGain(s.run.manaTotal, r.dustDiv, .5, [crystallization(stats, factor)]).sub(s.prestige.dustClaimed).max(0)
}
export function crownGain(s: GameState, stats: StatSheet, r: PrestigeRules, factor = 1): Decimal {
  if (s.ward < 2 || !s.stars.includes('s2.gate')) return new Decimal(0)
  return powerGain(s.prestige.dustCycle.add(dustGain(s, stats, r, factor)), r.crownDiv, .5, []).sub(s.prestige.crownClaimed).max(0)
}
export function sealGain(s: GameState, stats: StatSheet, r: PrestigeRules, factor = 1): Decimal {
  if (s.ward < 4) return new Decimal(0)
  return powerGain(s.prestige.crownCycle.add(crownGain(s, stats, r, factor)), r.sealDiv, .75, []).sub(s.prestige.sealClaimed).max(0)
}
export function manaForDust(s: GameState, stats: StatSheet, r: PrestigeRules, gain: Decimal, factor = 1): Decimal {
  return gain.add(s.prestige.dustClaimed).div(crystallization(stats, factor)).pow(2).mul(r.dustDiv).max(dustThreshold(s, r))
}
export function manaForCrowns(s: GameState, stats: StatSheet, r: PrestigeRules, gain: Decimal, factor = 1): Decimal {
  const missing = gain.add(s.prestige.crownClaimed).pow(2).mul(r.crownDiv).sub(s.prestige.dustCycle).max(0)
  return missing.eq(0) ? new Decimal(0) : manaForDust(s, stats, r, missing, factor)
}
export function manaForSeals(s: GameState, stats: StatSheet, r: PrestigeRules, gain: Decimal, factor = 1): Decimal {
  const missing = gain.add(s.prestige.sealClaimed).pow(4 / 3).mul(r.sealDiv).sub(s.prestige.crownCycle).max(0)
  return missing.eq(0) ? new Decimal(0) : manaForCrowns(s, stats, r, missing.ceil(), factor)
}
/** Credits include curio advances. Clearing a wallet never erases production;
 * unclaimed lower settlements are committed once by the higher reset. */
export function creditPrestige(s: GameState, layer: ResetLayer, gain: Decimal): void {
  if (!gain.gt(0)) return
  const currency = layer === 'reforge' ? 'stardust' : layer === 'ascend' ? 'crown' : 'seal'
  s.res[currency] = (s.res[currency] ?? new Decimal(0)).add(gain)
  if (layer === 'reforge') {
    s.prestige.dustClaimed = s.prestige.dustClaimed.add(gain)
    s.prestige.dustCycle = s.prestige.dustCycle.add(gain)
    s.life.stardustTotal = s.life.stardustTotal.add(gain)
  } else if (layer === 'ascend') {
    s.prestige.crownClaimed = s.prestige.crownClaimed.add(gain)
    s.prestige.crownCycle = s.prestige.crownCycle.add(gain)
    s.life.crownTotal = s.life.crownTotal.add(gain)
  } else {
    s.prestige.sealClaimed = s.prestige.sealClaimed.add(gain)
    s.life.sealTotal = s.life.sealTotal.add(gain)
  }
}
