import { defineResearch } from '../../core/registry'
import { AMP_STRUCTURE_LEVELS } from '../../core/sigil/amplifier-structure'

// Fixed paid-campaign bills; see reviews/2026-10-20/amplifier-campaign.
// BAL.v7.chain is historical: current planar research replaces those prices
// later in registration. Deriving these bills from v7 made levels 4–5 remote
// even after graduation. Keep the calibrated table independent of load order.
// The original coefficients are the level-5 endpoint; every purchase adds 20%.
const wheelCosts: Record<string, string>[] = [
  { stardust: '40' }, { aether: '5.94e20' }, { insight: '8e118' }, { aether: '4.22e38' }, { insight: '2.74e196' },
]
const basicCosts: Record<string, string>[] = [
  { stardust: '80' }, { aether: '1.188e21' }, { insight: '1.6e119' }, { aether: '8.44e38' }, { insight: '5.48e196' },
]
const advancedCosts: Record<string, string>[] = [
  { aether: '5.94e20' }, { insight: '8.66e110' }, { insight: '8e118' }, { insight: '1.672e139' }, { insight: '2.74e196' },
]
const methods = [
  { law: 'wheel', tier: 2, costs: wheelCosts, col: 4, row: 11, requires: ['r.amplifier'] },
  { law: 'petals', tier: 2, costs: basicCosts, col: 6, row: 10, requires: ['r.amp.wheel'] },
  { law: 'tangent', tier: 2, costs: basicCosts, col: 6, row: 12, requires: ['r.amp.wheel'] },
  { law: 'align', tier: 3, costs: advancedCosts, col: 8, row: 10, requires: ['r.amp.wheel', 'r.amp.4'] },
  { law: 'outlets', tier: 3, costs: advancedCosts, col: 8, row: 12, requires: ['r.amp.wheel', 'r.ray'] },
]
for (const method of methods) {
  const id = `r.amp.${method.law}`
  const costs = method.costs
  const fraction = (level: number) => Math.max(0, Math.min(AMP_STRUCTURE_LEVELS, level)) / AMP_STRUCTURE_LEVELS
  defineResearch({
    id, tier: method.tier, branch: 'system', col: method.col, row: method.row,
    nameKey: `rule.amp.${method.law}`, descKey: `rs.amp.${method.law}.desc`,
    icon: method.law === 'outlets' ? 'ray' : 'circle',
    levels: AMP_STRUCTURE_LEVELS, discoverFirstLevel: true,
    cost: costs[0], costAt: level => costs[Math.min(AMP_STRUCTURE_LEVELS - 1, level)],
    modsAt: level => [{ stat: `tune.amp.${method.law}.strength`, op: 'mul', value: fraction(level), source: id }],
    show: level => ({ cur: `${Math.round(fraction(level) * 100)}%`, next: `${Math.round(fraction(level + 1) * 100)}%` }),
    requires: method.requires, unlocks: { rules: [`amp.${method.law}`] },
  })
}
