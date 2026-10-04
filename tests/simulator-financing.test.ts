import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R, defineResearch } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { permanentGrowthTarget, purchaseForGoals, STRATEGIES } from '../tools/simulator/strategy'

const goal = 'test.strategy-financing'
defineResearch({ id: goal, nameKey: goal, descKey: goal, branch: 'system', tier: 3, col: 0, row: 0, icon: 'research',
  cost: {}, requires: [], unlocks: {}, mods: [] })
function setup(insightSeconds = 10, aetherSeconds = 20) {
  const g = new Game(); g.state.ward = 3; g.state.flags.altar = 1
  g.state.research = ['r.pent', 'r.sub']
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(0)
  g.invalidate()
  const insight = g.createDesign('ordinary', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  const ether = g.createDesign('ether', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  const plan = (design: string, type: string, port: string) => ({ nodes: [{ id: 'g', type: 'sigil', design, x: 0, y: 0 }, { id: 'c', type, x: 1, y: 0 }],
    links: [{ id: 'l', from: 'g', fromPort: port, to: 'c', toPort: 'in' }] })
  g.setBlueprint(plan(insight, 'altar', 'fire')); expect(g.saveSupplyPlan('insight', 'ordinary')).toBe(true)
  g.setBlueprint(plan(ether, 'condenser', 'aether')); expect(g.saveSupplyPlan('aether', 'ether')).toBe(true)
  // Both funding deficits start with an empty synthetic bank.
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(0)
  const i = g.supplyRates(g.state.supplyPlans.insight).insight, a = g.supplyRates(g.state.supplyPlans.aether).aether
  expect(i.gt(0) && a.gt(0)).toBe(true)
  R.research.must(goal).cost = { insight: i.mul(insightSeconds), aether: a.mul(aetherSeconds) }
  g.setAutomation({ supply: true, queue: [{ kind: 'research', id: goal }] })
  return g
}

describe('permanent growth follows actual funding capability', () => {
  it.each([[10, 20, 'u.law.aether'], [20, 10, 'u.law.force']] as const)('keeps its direction across saved phases (%i/%i seconds)', (insight, aether, target) => {
    const g = setup(insight, aether), cost = g.researchCost(goal), time = g.state.life.playTime
    // Research prices have an integer boundary. Compare the final payable bill
    // with independent delivery, rather than the unrounded fixture definition.
    const expectedInsight = cost.insight.div(g.supplyRates(g.state.supplyPlans.insight).insight)
    const expectedAether = cost.aether.div(g.supplyRates(g.state.supplyPlans.aether).aether)
    const stocks = Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))
    for (const p of Object.values(g.state.supplyPlans)) {
      g.setBlueprint(p.blueprint)
      expect(permanentGrowthTarget(g, cost)).toBe(target)
      expect(g.goalFunding({ insight: cost.insight }).eta.sub(expectedInsight).abs().lt('1e-10')).toBe(true)
      const eta = g.goalFunding({ aether: cost.aether }).eta
      expect(eta.sub(expectedAether).abs().lt('1e-10'), `${p.name}: actual ${eta}, expected ${expectedAether}`).toBe(true)
    }
    expect(g.state.life.playTime).toBe(time)
    expect(Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))).toEqual(stocks)
  })
  it('uses the corrected choice in the actual purchase strategy with no funds invented', () => {
    const g = setup(), before = Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))
    g.setBlueprint(g.state.supplyPlans.aether.blueprint)
    purchaseForGoals(g, STRATEGIES.skilled)
    expect(g.state.automation.unityTarget).toBe('u.law.aether')
    expect(Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))).toEqual(before)
    expect(g.state.life.playTime).toBe(0)
  })
  it('respects already funded currencies and enormous Decimal needs', () => {
    const g = setup(), cost = g.researchCost(goal)
    g.state.res.aether = cost.aether
    expect(permanentGrowthTarget(g, cost)).toBe('u.law.force')
    g.state.res.aether = new Decimal(0); g.state.res.insight = cost.insight
    expect(permanentGrowthTarget(g, cost)).toBe('u.law.aether')
    g.state.res.insight = new Decimal(0)
    const i = g.supplyRates(g.state.supplyPlans.insight).insight, a = g.supplyRates(g.state.supplyPlans.aether).aether
    expect(permanentGrowthTarget(g, { insight: i.mul('1e1000000'), aether: a.mul('1e1000001') })).toBe('u.law.aether')
  })
  it('does not count a deleted supply source or an explicitly disabled schedule', () => {
    const g = setup(), cost = g.researchCost(goal)
    g.setBlueprint(g.state.supplyPlans.insight.blueprint)
    g.setAutomation({ supply: false })
    expect(g.goalFunding({ aether: cost.aether }).eta.isFinite()).toBe(false)
    g.setAutomation({ supply: true })
    const id = g.state.supplyPlans.aether.blueprint.nodes[0].design!
    g.deleteDesign(id)
    expect(g.supplyPlanValid(g.state.supplyPlans.aether)).toBe(false)
    expect(g.goalFunding({ aether: cost.aether }).missing).toContain('aether')
  })
})
