import Decimal from 'break_eternity.js'
import { defineResearch } from '../../core/registry'
import { AMP_STRUCTURE_LEVELS } from '../../core/sigil/amplifier-structure'
import { BAL } from './balance'

// Use fixed campaign bills as price anchors, without requiring those chain steps.
// The original coefficients are the level-5 endpoint; every purchase adds 20%.
const basicStages = [2, 6, 8, 12, 16]
const advancedStages = [6, 8, 10, 13, 16]
const methods = [
  { law: 'wheel', tier: 2, stages: basicStages, fraction: .2, col: 4, row: 11, requires: ['r.amplifier'] },
  { law: 'petals', tier: 2, stages: basicStages, fraction: .4, col: 6, row: 10, requires: ['r.amp.wheel'] },
  { law: 'tangent', tier: 2, stages: basicStages, fraction: .4, col: 6, row: 12, requires: ['r.amp.wheel'] },
  { law: 'align', tier: 3, stages: advancedStages, fraction: .2, col: 8, row: 10, requires: ['r.amp.wheel', 'r.amp.4'] },
  { law: 'outlets', tier: 3, stages: advancedStages, fraction: .2, col: 8, row: 12, requires: ['r.amp.wheel', 'r.ray'] },
]
for (const method of methods) {
  const id = `r.amp.${method.law}`
  const costs = method.stages.map(depth => Object.fromEntries(
    Object.entries(BAL.v7.chain.find(node => node.depth === depth)!.cost)
      .map(([currency, value]) => [currency, new Decimal(value).mul(method.fraction).toString()])))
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
