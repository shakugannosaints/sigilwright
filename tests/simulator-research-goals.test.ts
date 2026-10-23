import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { goalComplete } from '../src/core/economy/goals'
import { deserialize } from '../src/core/save/save'
import { R, defineResearch } from '../src/core/registry'
import { AETHER_DOC, nestingAbilityDoc } from '../tools/simulator/sim'
import { fireStack } from '../tools/simulator/growth-designs'
import { growthPolicy, nextGrowthResearch } from '../tools/simulator/growth-search'
import { fundableResearch, refreshResearchQueue } from '../tools/simulator/research-goals'
import { purchaseForGoals, STRATEGIES } from '../tools/simulator/strategy'

function chapterTwoExit() {
  const g = new Game(); g.state.ward = 2; g.state.flags.altar = 1
  for (const r of R.research.all()) if ((r.tier ?? 1) <= 2 && !r.retired && !r.disabled) {
    g.state.research.push(r.id); g.state.researchLv[r.id] = r.levels ?? 1
  }
  for (const id of ['r.amp.wheel', 'r.amp.petals', 'r.amp.tangent']) g.state.researchLv[id] = 1
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(0)
  g.invalidate(); g.createDesign('sim', fireStack(2))
  return g
}

describe('simulator research goals', () => {
  it('checks the crown settlement gate even when native funding estimates finite mana production', () => {
    const g = new Game(); g.state.ward = 2; g.state.research.push('r.amp.4'); g.invalidate()
    const id = g.createDesign('sim', fireStack(1))
    for (let pass = 0; pass < 3; pass++) g.notice(g.analysisFor(id)!)
    g.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', design: id, x: 0, y: 0 }, { id: 'cond', type: 'condenser', x: 1, y: 0 }],
      links: [{ id: 'wire', from: 'source', fromPort: 'fire', to: 'cond', toPort: 'in' }] })
    expect(g.researchReady('r.amp.eff.1')).toBe(true)
    expect(g.rate('mana').gt(0)).toBe(true)
    expect(g.canAscend()).toBe(false)
    expect(g.goalFunding(g.researchCost('r.amp.eff.1')).eta.isFinite()).toBe(true)
    expect(fundableResearch(g).some(r => r.id === 'r.amp.eff.1')).toBe(false)
    g.state.stars.push('s2.gate'); g.invalidate()
    expect(fundableResearch(g).some(r => r.id === 'r.amp.eff.1')).toBe(true)
    g.state.stars = []; g.state.res.crown = g.researchCost('r.amp.eff.1').crown; g.invalidate()
    expect(fundableResearch(g).some(r => r.id === 'r.amp.eff.1')).toBe(true)
  })

  it('requires the actual unity drawing even with finite mana funding', () => {
    const g = new Game(deserialize(gunzipSync(readFileSync('docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints/before-ward5.txt.gz')).toString()))
    const id = 'test.research-goal.seal-gate'
    defineResearch({ id, branch: 'system', nameKey: id, descKey: id, icon: 'research', tier: 4, col: 0, row: 0,
      cost: { seal: '1e6' }, requires: [], unlocks: {}, requiresFlag: id })
    g.state.flags[id] = 1; g.state.designs = {}; g.state.designOrder = []; g.state.supplyPlans = {}
    g.state.res.seal = new Decimal(0); g.invalidate()
    const source = g.createDesign('sim', fireStack(1))
    g.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', design: source, x: 0, y: 0 }, { id: 'cond', type: 'condenser', x: 1, y: 0 }],
      links: [{ id: 'wire', from: 'source', fromPort: 'fire', to: 'cond', toPort: 'in' }] })
    expect(g.researchReady(id)).toBe(true)
    expect(g.rate('mana').gt(0)).toBe(true)
    expect(g.goalFunding(g.researchCost(id)).eta.isFinite()).toBe(true)
    expect(g.unityDesignOk()).toBe(false)
    expect(fundableResearch(g).some(r => r.id === id)).toBe(false)
  })

  it('demonstrates a useful subarray through legal saved geometry before selecting its engineering research', () => {
    const g = chapterTwoExit(); g.state.ward = 3
    expect(nestingAbilityDoc(g)).toBeUndefined()
    g.state.research.push('r.pent', 'r.sub'); g.invalidate()
    const stocks = JSON.stringify(g.state.res), research = JSON.stringify(g.state.research)
    expect(g.researchReady('r.sub.structure')).toBe(false)
    const doc = nestingAbilityDoc(g)!
    expect(doc).toBeDefined()
    const id = g.createDesign('audit nesting ability NEST-ability', doc)
    expect(Object.values(g.state.designs).every(d => d.doc.shapes.every(s => s.guide || g.isUnlocked('prim', s.prim)))).toBe(true)
    expect(g.analysisFor(id)!.cores.some(c => c.muls.some(m => ['st.incircle', 'st.harmony'].includes(m.rule) && m.mul > 1))).toBe(true)
    expect(g.productionShape(id)!.economy!.total.gt(0)).toBe(true)
    g.setAutomation({ queue: [{ kind: 'research', id: 'r.amp.align', level: 1 }] })
    const aether = g.createDesign('audit resource source aether', AETHER_DOC())
    expect(g.productionShape(aether)!.output.aether).toBeGreaterThan(0)
    g.checkUnlocks()
    expect(g.state.flags['ability.subSource']).toBe(1)
    expect(g.researchReady('r.sub.structure')).toBe(true)
    expect(nextGrowthResearch(g)?.id).toBe('r.sub.structure')
    refreshResearchQueue(g, fundableResearch(g))
    expect(g.activeGoal()).toEqual({ kind: 'research', id: 'r.sub.structure', level: 1 })
    expect(JSON.stringify(g.state.res)).toBe(stocks)
    expect(JSON.stringify(g.state.research)).toBe(research)
  })

  it('waits for the entry sample primitives before saving a subarray demonstration', () => {
    const g = new Game(); g.state.ward = 3
    g.state.research.push('r.pent', 'r.sub'); g.invalidate()
    const designs = g.designsKey()
    expect(g.isUnlocked('prim', 'ray')).toBe(false)
    expect(nestingAbilityDoc(g)).toBeUndefined()
    expect(g.designsKey()).toBe(designs)
    expect(g.state.flags['ability.subSource']).toBeUndefined()
  })

  it('leaves an unproducible later grade unqueued, then replaces the old cross-chapter target with its source method', () => {
    const g = chapterTwoExit()
    expect(g.hasGrant('automation.queue')).toBe(true)
    expect(g.researchReady('r.amp.wheel')).toBe(true)
    expect(g.goalFunding(g.researchCost('r.amp.wheel')).missing).toContain('aether')
    purchaseForGoals(g, STRATEGIES.ordinary)
    expect(g.activeGoal()).toBeUndefined()

    g.state.ward = 3; g.invalidate()
    g.setAutomation({ queue: [{ kind: 'research', id: 'r.amp.wheel' }] })
    expect(nextGrowthResearch(g)?.id).toBe('r.pent')
    expect(() => growthPolicy(STRATEGIES.ordinary)(g)).not.toThrow()
    const stocks = JSON.stringify(g.state.res)
    purchaseForGoals(g, STRATEGIES.ordinary)
    expect(g.activeGoal()).toEqual({ kind: 'research', id: 'r.pent', level: 1 })
    expect(g.rate('insight').gt(0)).toBe(true)
    expect(JSON.stringify(g.state.res)).toBe(stocks)
  })

  it('keeps a legal saved source when the temporary blueprint has zero flow', () => {
    const g = chapterTwoExit(); g.state.ward = 3; g.state.research.push('r.pent'); g.invalidate()
    const main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    g.saveDesign(main.id, AETHER_DOC())
    g.setBlueprint({ nodes: [], links: [] })
    g.setAutomation({ queue: [{ kind: 'research', id: 'r.amp.wheel' }] })
    expect(g.rate('aether').eq(0)).toBe(true)
    expect(g.productionShape(main.id)!.output.aether).toBeGreaterThan(0)
    expect(nextGrowthResearch(g)?.id).toBe('r.amp.wheel')
    refreshResearchQueue(g, fundableResearch(g))
    expect(g.activeGoal()).toEqual({ kind: 'research', id: 'r.amp.wheel', level: 2 })
    expect(() => growthPolicy(STRATEGIES.ordinary)(g)).not.toThrow()
    expect(g.rate('aether').gt(0)).toBe(true)
  })

  it('ignores locked source drawings while retaining a bill already covered by stock', () => {
    const g = chapterTwoExit()
    g.createDesign('audit resource source aether', AETHER_DOC())
    expect(g.isUnlocked('prim', 'pent')).toBe(false)
    expect(fundableResearch(g).some(r => r.id === 'r.amp.wheel')).toBe(false)
    g.state.res.aether = g.researchCost('r.amp.wheel').aether
    expect(fundableResearch(g).some(r => r.id === 'r.amp.wheel')).toBe(true)
  })

  it('funds the remaining insight bill when aether is already stocked and has no source', () => {
    const g = chapterTwoExit(); g.state.ward = 3; g.invalidate()
    g.state.res.aether = new Decimal(37)
    const cost = { aether: new Decimal(37), insight: new Decimal('1e20') }
    const stocks = JSON.stringify(g.state.res)
    expect(g.rate('aether').eq(0)).toBe(true)
    expect(() => growthPolicy(STRATEGIES.ordinary, () => cost)(g)).not.toThrow()
    expect(g.rate('insight').gt(0)).toBe(true)
    expect(g.rate('aether').eq(0)).toBe(true)
    expect(JSON.stringify(g.state.res)).toBe(stocks)
  })

  it('queues exactly the next grade and completes that goal after the actual purchase', () => {
    const g = chapterTwoExit(); g.state.ward = 3; g.state.research.push('r.pent'); g.invalidate()
    const main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    g.saveDesign(main.id, AETHER_DOC())
    g.setAutomation({ queue: [{ kind: 'research', id: 'r.amp.wheel' }] })
    purchaseForGoals(g, STRATEGIES.ordinary)
    const goal = g.activeGoal()!
    expect(goal).toEqual({ kind: 'research', id: 'r.amp.wheel', level: 2 })
    g.state.res.aether = g.researchCost('r.amp.wheel').aether
    expect(g.research('r.amp.wheel')).toBe(true)
    expect(g.researchLevel('r.amp.wheel')).toBe(2)
    expect(g.researchMaxed('r.amp.wheel')).toBe(false)
    expect(goalComplete(g, goal)).toBe(true)
  })

  it('preserves a non-research queue target when postponing an unreachable research', () => {
    const g = chapterTwoExit()
    const milestone = { kind: 'milestone' as const, id: 'test.player-target' }
    g.setAutomation({ queue: [{ kind: 'research', id: 'r.amp.wheel' }, milestone] })
    refreshResearchQueue(g, fundableResearch(g))
    expect(g.state.automation.queue).toEqual([milestone])
  })

  it.each(['stardust', 'crown', 'seal'])('keeps legal %s funding through its native reset conversion with a disconnected source', currency => {
    const g = new Game(deserialize(gunzipSync(readFileSync('docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints/before-ward5.txt.gz')).toString()))
    const id = `test.research-goal.${currency}`
    defineResearch({ id, branch: 'system', nameKey: id, descKey: id, icon: 'research', tier: 4, col: 0, row: 0,
      cost: { [currency]: '1e6' }, requires: [], unlocks: {}, requiresFlag: id })
    g.state.flags[id] = 1
    g.state.run.manaTotal = new Decimal(0)
    g.state.res[currency] = new Decimal(0)
    if (!g.state.stars.includes('s2.gate')) g.state.stars.push('s2.gate')
    g.invalidate()
    g.createDesign('sim', fireStack(2))
    g.setBlueprint({ nodes: [], links: [] })
    g.setAutomation({ supply: false, queue: [{ kind: 'research', id }] })
    expect(g.rate('mana').eq(0)).toBe(true)
    if (currency === 'seal') expect(g.unityDesignOk()).toBe(true)
    expect(fundableResearch(g).some(r => r.id === id)).toBe(true)
    expect(nextGrowthResearch(g)?.id).toBe(id)
  })
})
