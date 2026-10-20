import Decimal from 'break_eternity.js'
import { defineResearch } from '../../core/registry'
import { BAL } from './balance'

/** Optional construction branches; existing circuit depth and paid rights are unchanged. */
const methods = [
  { law: 'wheel', tier: 2, depth: 2, fraction: .2, col: 4, row: 11, requires: ['r.amplifier'] },
  { law: 'petals', tier: 2, depth: 2, fraction: .4, col: 6, row: 10, requires: ['r.amp.wheel'] },
  { law: 'tangent', tier: 2, depth: 2, fraction: .4, col: 6, row: 12, requires: ['r.amp.wheel'] },
  { law: 'align', tier: 3, depth: 6, fraction: .2, col: 8, row: 10, requires: ['r.amp.wheel', 'r.amp.4'] },
  { law: 'outlets', tier: 3, depth: 6, fraction: .2, col: 8, row: 12, requires: ['r.amp.wheel', 'r.ray'] },
]
for (const method of methods) {
  const basis = BAL.v7.chain.find(node => node.depth === method.depth)!.cost
  defineResearch({
    id: `r.amp.${method.law}`, tier: method.tier, branch: 'system', col: method.col, row: method.row,
    nameKey: `rule.amp.${method.law}`, descKey: `rs.amp.${method.law}.desc`,
    icon: method.law === 'outlets' ? 'ray' : 'circle',
    cost: Object.fromEntries(Object.entries(basis).map(([id, value]) => [id, new Decimal(value).mul(method.fraction).toString()])),
    requires: method.requires, unlocks: { rules: [`amp.${method.law}`] },
  })
}
