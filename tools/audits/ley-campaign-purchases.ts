import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'

export const LEY_FAMILIES = ['tangent', 'orbit', 'junction'] as const
export const LEY_STUDIES = LEY_FAMILIES.map(f => `r.ley.${f}`)
export const LEY_STARS = LEY_FAMILIES.map(f => `s5.spellcraft.${f}`)
export const LEY_DEEPENING = 'r.d.ley.spellcraft'
export const LEY_REWRITE = 'rw.spellcraft'
export type LeyPurchaseKind = 'research' | 'star' | 'upgrade'
export interface LeyPurchaseTarget {
  kind: LeyPurchaseKind
  id: string
  target: number
  /** Repeated strength investments spend existing stock after proving actual use. */
  cashOnly: boolean
  requiresUse: boolean
  required: boolean
}
export interface LeyPurchaseReceipt {
  kind: 'ley-research' | 'ley-star' | 'ley-upgrade'
  id: string
  level: number
  previousLevel: number
  cost: Record<string, Decimal>
  before: Record<string, Decimal>
  after: Record<string, Decimal>
  t: number
  ward: number
  success: true
  restoration: boolean
}

/** Chapter V opens one geometry family per campaign milestone. Chapter VI lifts
 * strength caps after commissions; cash and actual use still decide each level.
 * Completion additionally pays chart prerequisites before its ordinary star loop.
 */
export function leyPurchaseTargets(g: Game, completion = false): LeyPurchaseTarget[] {
  if (!g.leyOpen()) return []
  const works = Array.from({ length: 7 }, (_, i) => g.state.flags[`album.${i}.3`] ? 1 : 0).reduce<number>((a, b) => a + b, 0)
  const families = completion || g.state.ward >= 6 || g.hasResearch('r.amp.10') ? 3 : g.hasResearch('r.ley2') ? 2 : 1
  const strength = g.state.ward < 6 ? 1 : Math.min(5, 2 + Math.floor(works / 2))
  const targets: LeyPurchaseTarget[] = LEY_STUDIES.slice(0, families).map(id => ({ kind: 'research', id, target: 1,
    cashOnly: false, requiresUse: false, required: completion }))
  const starIds = new Set<string>()
  const addStar = (id: string) => {
    for (const parent of R.stars.must(id).requires) addStar(parent)
    starIds.add(id)
  }
  if (families >= 2) for (const id of LEY_STARS.slice(0, families)) addStar(id)
  for (const id of starIds) targets.push({ kind: 'star', id, target: 1, cashOnly: false, requiresUse: false, required: completion })
  if (families === 3) {
    targets.push({ kind: 'research', id: LEY_DEEPENING, target: strength, cashOnly: true, requiresUse: true, required: false })
    targets.push({ kind: 'upgrade', id: LEY_REWRITE, target: Math.min(3, strength), cashOnly: true, requiresUse: true, required: false })
  }
  return targets
}

export function leyPurchaseLevel(g: Game, target: Pick<LeyPurchaseTarget, 'kind' | 'id'>): number {
  return target.kind === 'research' ? g.researchLevel(target.id) : target.kind === 'star' ? Number(g.state.stars.includes(target.id)) : g.state.upgrades[target.id] ?? 0
}
export function leyPurchaseCost(g: Game, target: Pick<LeyPurchaseTarget, 'kind' | 'id'>): Record<string, Decimal> {
  return target.kind === 'research' ? g.researchCost(target.id) : target.kind === 'star'
    ? { [g.starCurrency(target.id)]: g.starCost(target.id) } : { [R.upgrades.must(target.id).currency]: g.upgradeCost(target.id) }
}
export function leyPurchaseReady(g: Game, target: LeyPurchaseTarget): boolean {
  return leyPurchaseLevel(g, target) < target.target && (target.kind === 'research' ? g.researchReady(target.id)
    : target.kind === 'star' ? g.starReady(target.id) : g.upgradeReady(target.id))
}

export function leyPurchaseDecision(g: Game, target: LeyPurchaseTarget, seconds: number, used: boolean) {
  if (!leyPurchaseReady(g, target)) return { buy: false, reason: 'prerequisite-or-stage-cap' }
  if (target.requiresUse && !used) return { buy: false, reason: 'no-selected-spellcraft-benefit' }
  if (g.canAfford(leyPurchaseCost(g, target))) return { buy: true, reason: 'existing-earned-stock' }
  if (target.required) return { buy: true, reason: 'completion-chart-prerequisite' }
  if (target.cashOnly) return { buy: false, reason: 'strength-investment-awaits-stock' }
  return Number.isFinite(seconds) && seconds <= 600
    ? { buy: true, reason: 'funding-within-600-seconds' }
    : { buy: false, reason: 'funding-exceeds-600-seconds' }
}

/** Observe the real single-purchase APIs, including reset restoration. Costs are
 * captured immediately before payment; Decimal subtraction also handles a tiny
 * bill whose delta cannot be represented in a very large wallet.
 */
export function observeLeyPurchases(g: Game, record: (receipt: LeyPurchaseReceipt) => void): () => void {
  const research = g.research, star = g.lightStar, upgrade = g.buyUpgrade
  const observe = (kind: LeyPurchaseKind, id: string, buy: () => boolean) => {
    const tracked = kind === 'research' ? LEY_STUDIES.includes(id) || id === LEY_DEEPENING
      : kind === 'star' ? LEY_STARS.includes(id) : id === LEY_REWRITE
    if (!tracked) return buy()
    const cost = leyPurchaseCost(g, { kind, id }), previousLevel = leyPurchaseLevel(g, { kind, id })
    const before = Object.fromEntries(Object.keys(cost).map(c => [c, new Decimal(g.state.res[c] ?? 0)]))
    const restoration = kind === 'star' && g.state.starHistory.includes(id)
    if (!buy()) return false
    const after = Object.fromEntries(Object.keys(cost).map(c => [c, new Decimal(g.state.res[c] ?? 0)]))
    const level = leyPurchaseLevel(g, { kind, id })
    if (level !== previousLevel + 1) throw new Error(`Ley purchase level mismatch: ${id}`)
    for (const currency of Object.keys(cost)) if (!after[currency].eq(before[currency].sub(cost[currency])))
      throw new Error(`Ley purchase debit mismatch: ${id}/${currency}`)
    record({ kind: `ley-${kind}`, id, level, previousLevel, cost, before, after, t: g.state.life.playTime,
      ward: g.state.ward, success: true, restoration })
    return true
  }
  g.research = id => observe('research', id, () => research.call(g, id))
  g.lightStar = id => observe('star', id, () => star.call(g, id))
  g.buyUpgrade = (id, silent) => observe('upgrade', id, () => upgrade.call(g, id, silent))
  return () => { g.research = research; g.lightStar = star; g.buyUpgrade = upgrade }
}
