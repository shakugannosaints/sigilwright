import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { compareResearchFunding, fundableResearch, refreshResearchQueue } from './research-goals'

export type Cohort = 'ordinary' | 'skilled' | 'extreme'
export interface StrategyConfig {
  cohort: Cohort
  decisionSeconds: number
  evaluationSeconds: number
  reforgeSeconds: number
  reserveResearchSeconds: number
  amplifierCircles: number[]
  /** Search source counts, serial amplifier chains and concentrated ley sites. */
  growthSearch?: boolean
  resetPolicy?: 'growth' | 'short' | 'peak'
  automaticAscend?: boolean
  automaticUnity?: boolean
}
export const STRATEGIES: Record<Cohort, StrategyConfig> = Object.fromEntries(
  (['ordinary', 'skilled', 'extreme'] as const).map(cohort => [cohort, {
    cohort, decisionSeconds: 30, evaluationSeconds: 600, resetPolicy: 'growth', automaticAscend: true, automaticUnity: true, growthSearch: true,
    reforgeSeconds: cohort === 'ordinary' ? 300 : 180, reserveResearchSeconds: 900,
    amplifierCircles: cohort === 'ordinary' ? [1, 4, 8] : [1, 4, 8, 16, 32],
  }]),
) as Record<Cohort, StrategyConfig>

/** Simulated player enables the learned familiar after choosing a growth goal.
 * Alternative reset policies keep their own manual decision rule. */
export function automaticUnityEnabled(g: Game, config: StrategyConfig): boolean {
  return Boolean(config.automaticUnity && (config.resetPolicy ?? 'growth') === 'growth'
    && g.state.ward >= 5 && g.hasGrant('familiar.unity'))
}

/** Funding uses the player's actual saved supply capabilities. A temporary
 * phase switch must not change the long-term currency bottleneck by itself. */
export function permanentGrowthTarget(g: Game, cost: Record<string, Decimal>): 'u.law.aether' | 'u.law.force' {
  const aether = cost.aether ? g.goalFunding({ aether: cost.aether }).eta : new Decimal(0)
  const ordinary = g.goalFunding(Object.fromEntries(Object.entries(cost).filter(([id]) => id !== 'aether'))).eta
  return aether.gt(ordinary) ? 'u.law.aether' : 'u.law.force'
}

/** Compare only prices against their own stock and income. Research is a protected
 * concrete goal; a cheap purchase in a different currency cannot outrank it by denomination. */
export function purchaseForGoals(g: Game, config: StrategyConfig) {
  let research = fundableResearch(g).sort((a, b) => compareResearchFunding(g, a, b))
  refreshResearchQueue(g, research, config.decisionSeconds)
  // Permanent engineering can cost reset currencies. Settle its actual bill
  // once funded instead of treating that currency as a zero-income dead end.
  const activeBefore = g.activeGoal()
  const target = activeBefore ? research.find(r => activeBefore.kind === 'research' && r.id === activeBefore.id) : research[0]
  if (target) {
    const cost = g.researchCost(target.id)
    for (const [currency, layer, can, act, gain] of [
      ['stardust', 'reforge', () => g.canReforge(), () => g.reforge(), () => g.reforgeGain()],
      ['crown', 'ascend', () => g.canAscend(), () => g.ascend(), () => g.ascendGain()],
      ['seal', 'unity', () => g.canUnify(), () => g.unify(), () => g.unityGain()],
    ] as const) if (Object.keys(cost).length === 1 && cost[currency]?.gt(g.state.res[currency])
      && can() && !g.automationProtected(layer) && gain().add(g.state.res[currency]).gte(cost[currency])) act()
  }
  const queued = g.hasGrant('automation.queue')
  if (!queued) for (const r of research) g.research(r.id)
  research = fundableResearch(g).sort((a, b) => compareResearchFunding(g, a, b))
  refreshResearchQueue(g, research, config.decisionSeconds)
  const active = g.activeGoal()
  const goal = active?.kind === 'research' && g.researchReady(active.id) ? R.research.get(active.id) : research.find(r => g.researchReady(r.id))
  if (queued && goal && !active) g.enqueueGoal({ kind: 'research', id: goal.id, level: g.researchLevel(goal.id) + 1 })
  const goalCost = goal ? g.researchCost(goal.id) : {}
  const reserve = goal && g.recoveryInvestmentsReady() && g.timeToAfford(g.researchCost(goal.id)) <= config.reserveResearchSeconds ? g.researchCost(goal.id) : {}
  g.state.automation.target = Object.keys(reserve).length ? goal!.id : ''
  // Match the permanent investment to the actual currency bottleneck. This is
  // the same selectable target used by the player preview and upper familiar.
  g.state.automation.unityTarget = permanentGrowthTarget(g, goalCost)
  for (const star of R.stars.all().filter(s => g.starReady(s.id)).sort((a, b) => g.starCost(a.id).div(g.state.res[g.starCurrency(a.id)].max(1)).cmp(g.starCost(b.id).div(g.state.res[g.starCurrency(b.id)].max(1))))) g.lightStar(star.id)
  for (const currency of R.resources.all().map(r => r.id)) for (let pass = 0; pass < 80; pass++) {
    const options = R.upgrades.all().filter(u => u.currency === currency && u.visible(g.state) && !g.upgradeMaxed(u.id)).map(u => {
      const cost = g.upgradeCost(u.id), stock = g.state.res[u.currency]
      const spare = stock.sub(reserve[u.currency] ?? 0)
      const share = cost.div(stock.max(1)).toNumber()
      // Permanent growth has a visible per-level effect. Capabilities remain valuable
      // once ordinary production is already beyond their cost interval.
      const weight = u.group === 'law' || u.group === 'crown' ? 4 : u.resetOn === 'never' ? 2 : 1
      let eta = Infinity
      if (['u.ink', 'u.condense', 'u.insight', 'f.fire', 'u.crown.force', 'u.law.force', 'u.law.aether'].includes(u.id) && goal) {
        // A conservative economic projection, keeping geometry and routing fixed.
        // Every next decision observes real delivery again. Compare currencies by
        // completion time, and include the funds consumed by this purchase.
        const rates = g.investmentRates(u.id)
        eta = Math.max(0, ...Object.entries(goalCost).map(([id, amount]) => {
          const income = rates[id] ?? new Decimal(0)
          const stockAfter = g.state.res[id].sub(id === u.currency ? cost : 0)
          return amount.lte(stockAfter) ? 0 : income.gt(0) ? amount.sub(stockAfter).div(income).toNumber() : Infinity
        }))
        if (eta >= g.timeToAfford(goalCost)) eta = Infinity
      }
      return { u, cost, spare, eta, score: share / weight }
    }).filter(x => queued ? g.canAutomatePurchase({ [x.u.currency]: x.cost }, x.u.id) : x.spare.gte(x.cost)).sort((a, b) => a.eta - b.eta || a.score - b.score || a.u.id.localeCompare(b.u.id))
    if (!options.length || !g.buyUpgrade(options[0].u.id)) break
  }
  // Geometry research competes within its own resource interval. Keep main research
  // funds, then buy permanent precision and useful method levels from the surplus.
  for (let pass = 0; pass < 20; pass++) {
    const options = R.research.all().filter(r => ['drafting', 'deepen'].includes(r.branch) && g.researchReady(r.id))
      .filter(r => Object.entries(g.researchCost(r.id)).every(([key, cost]) => g.state.res[key].sub(reserve[key] ?? 0).gte(cost)))
      .sort((a, b) => g.affordability(g.researchCost(a.id)).eta.cmp(g.affordability(g.researchCost(b.id)).eta))
    if (!options.length || !g.research(options[0].id)) break
  }
}

/** A normal cycle pays for the next permanent production level. Secondary growth
 * and rule purchases happen with remaining stock, so the target never has a low cap. */
export function growthTarget(g: Game, layer: 'ascend' | 'unity'): Decimal {
  const currency = layer === 'ascend' ? 'crown' : 'seal'
  let target = g.prestigeTargetCost(layer).sub(g.state.res[currency]).max(1)
  if (layer === 'ascend') {
    const stars = R.stars.all().filter(s => (s.sky === 'crown') && g.starReady(s.id))
    if (stars.length) target = target.min(stars.reduce((cost, s) => cost.min(g.starCost(s.id)), new Decimal(Infinity)))
    // The first unity uses the same production-ledger conversion as the player.
    // Do not retain the old 1,200-crown threshold or a fixed low payout cap.
    if (g.state.ward >= 4 && !g.state.life.unities && g.unityDesignOk()) {
      const mana = R.prestige.must('unity').amountForGain?.(g.state, g.stats, new Decimal(1), g.crystallizationFactor())
      if (mana && mana.lte(g.state.run.manaTotal)) target = target.min(g.ascendGain().max(1))
    }
  }
  return target
}
