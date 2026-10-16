import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { goalProgress } from '../src/core/economy/goals'
import { deserialize, serialize } from '../src/core/save/save'
import { ECONOMY_VERSION, newState, SCHEMA } from '../src/core/economy/state'

describe('current research and chart price consistency', () => {
  it('checks actual same-currency bills, including research-only rule gates and required grades', () => {
    const g = new Game(), active = R.research.all().filter(r => !r.retired)
    const branches:Record<string,string>={'r.dimension.planeOffset':'r.dimension.spheres','r.dimension.planeConstruct':'r.dimension.solids','r.dimension.planeFree':'r.dimension.ternary','r.dimension.duality':'r.dimension.ternary','r.dimension.link':'r.dimension.solids','r.dimension.intersections':'r.dimension.spheres','r.dimension.binaryGeometry':'r.dimension.spheres','r.dimension.support':'r.dimension.solids','r.dimension.octahedron':'r.dimension.solids','r.dimension.icosahedron':'r.dimension.solids','r.dimension.dodecahedron':'r.dimension.solids','r.dimension.supportSolid':'r.dimension.solids','r.dimension.ternaryDirect':'r.dimension.ternary','r.dimension.ternaryMixed':'r.dimension.ternary','r.dimension.array':'r.dimension.compound','r.dimension.symmetry':'r.dimension.compound','r.dimension.worldCore':'r.dimension.compound','r.dimension.worldCapacity':'r.dimension.solids','r.dimension.capacity':'r.dimension.solids'}
    for(const [branch,main]of Object.entries(branches))for(const [e,n]of Object.entries(g.researchCost(main)))expect(g.researchCost(branch)[e].div(n).toNumber()).toBeCloseTo(branch==='r.dimension.capacity'?.03:branch==='r.dimension.worldCapacity'?.08:.25,12)
    for (const r of active) {
      const requirements = new Set([...r.requires, ...Object.keys(r.requiresLevels ?? {})])
      if (r.gateRule) for (const parent of active)
        if (parent.unlocks.rules?.includes(r.gateRule) || R.rules.get(r.gateRule)?.research === parent.id) requirements.add(parent.id)
      for (const id of requirements) {
        const parent = R.research.must(id)
        expect(parent.retired, `${r.id} must not require retired ${id}`).not.toBe(true)
        const level = Math.max(0, (r.requiresLevels?.[id] ?? 1) - 1)
        if (level) { g.state.research = [id]; g.state.researchLv[id] = level }
        const predecessor = g.researchCost(id)
        g.state.research = []; g.state.researchLv = {}
        // Optional coloring is priced as a fraction of its construction gate,
        // with a separate fixed-bill contract checked below.
        for (const [currency, cost] of Object.entries(g.researchCost(r.id))) if (!r.campaign && !branches[r.id] && !r.id.startsWith('r.coating.') && predecessor[currency]?.gt(0))
          expect(cost.gte(predecessor[currency].mul(1 - 1e-12)), `${r.id} ${currency} < ${id}`).toBe(true)
      }
    }
    // Different currencies are deliberately not compared as raw numbers.
    for (const star of R.stars.all()) for (const id of star.requires)
      if (g.starCurrency(star.id) === g.starCurrency(id))
        expect(g.starCost(star.id).gte(g.starCost(id).mul(1 - 1e-12)), `${star.id} < ${id}`).toBe(true)
  })

  it('checks fixed coloring fractions and every budget and refinement grade independently', () => {
    const g = new Game()
    const check = (id: string, main: string, factor: number, level = 0) => {
      g.state.research = level ? [id] : []; g.state.researchLv = { [id]: level }
      const actual = g.researchCost(id), base = g.researchCost(main)
      expect(Object.keys(actual).sort(), id).toEqual(Object.keys(base).sort())
      for (const [currency, value] of Object.entries(base)) expect(actual[currency].div(value).toNumber(), `${id} ${level} ${currency}`).toBeCloseTo(factor, 12)
    }
    check('r.coating.entry', 'r.spiral', .5)
    for (const color of ['earth', 'water', 'wind', 'aether']) check('r.coating.color.' + color, 'r.spiral', .1)
    for (const color of ['steam', 'magma', 'thunder', 'dust']) check('r.coating.color.' + color, 'r.ley', .25)
    for (const [law, main] of [['fusionRegion', 'r.ley'], ['boundary', 'r.ley2'], ['reference', 'r.sub.full'],
      ['ampCapacity', 'r.sub.full'], ['symmetry', 'r.sub.follow3'], ['ampFollow', 'r.sub.follow4']]) check('r.coating.law.' + law, main, .5)
    const stages = ['r.spiral', 'r.ley', 'r.ley2', 'r.sub.full', 'r.sub.follow3', 'r.sub.follow4']
    for (let level = 0; level < 5; level++) check('r.coating.capacity', stages[level + 1], .5, level)
    for (const law of ['core', 'coreRegion', 'fusionRegion', 'boundary', 'reference', 'symmetry', 'ampCapacity', 'ampFollow'])
      for (let level = 0; level < 12; level++) check('r.coating.refine.' + law, stages[Math.floor(level / 2)], level % 2 ? .5 : .25, level)
  })

  it('charges the current junction quote once, matching the goal preview and keeping the workshop gate', () => {
    const g = new Game(); g.state.ward = 2
    const cost = g.researchCost('r.junction2')
    Object.assign(g.state.res, cost)
    expect(g.research('r.junction2')).toBe(false)
    g.state.research.push('r.matrix.composite'); g.invalidate()
    const cap = g.stats.get('junctionCap')
    expect(goalProgress(g, { kind: 'research', id: 'r.junction2' }).cost).toEqual(cost)
    g.state.res.insight = new Decimal('1e8'); g.state.res.wind = new Decimal('5e7')
    expect(g.research('r.junction2')).toBe(false)
    Object.assign(g.state.res, cost)
    expect(g.research('r.junction2')).toBe(true)
    expect(g.state.res.insight.eq(0)).toBe(true)
    expect(g.state.res.wind.eq(0)).toBe(true)
    expect(g.stats.get('junctionCap')).toBe(cap + 15)
    expect(g.research('r.junction2')).toBe(false)
  })

  it('preserves finite research growth and materials in cumulative purchases', () => {
    const g = new Game(); g.state.ward = 3
    g.state.research.push('r.pent', 'r.sub'); g.state.rules['core.sub'] = 'mastered'; g.invalidate()
    g.state.res.insight = new Decimal('1e100'); g.state.res.aether = new Decimal('1e10')
    const first = g.researchCost('r.d.sub'), plan = g.researchBulk('r.d.sub', 3)
    expect(first.insight.eq('8e77')).toBe(true)
    expect(first.aether.eq(300)).toBe(true)
    expect(plan.levels).toBe(3)
    expect(plan.cost.insight.gt(first.insight.mul(3))).toBe(true)
    expect(plan.cost.aether.gt(first.aether.mul(3))).toBe(true)
    Object.assign(g.state.res, plan.cost)
    expect(g.researchN('r.d.sub', 3)).toBe(3)
    expect(g.state.res.insight.eq(0)).toBe(true)
    expect(g.state.res.aether.eq(0)).toBe(true)
    expect(g.researchLevel('r.d.sub')).toBe(3)
    expect(g.researchCost('r.d.sub').insight.gt(first.insight.mul(100))).toBe(true)
    expect(R.research.must('r.d.sub').levels).toBe(8)
    expect(g.stats.get('tune.core.sub.eff')).toBeCloseTo(.15)
  })

  it('preserves old paid research, resources and cheap chart rebuilding when loading', () => {
    const g = new Game(newState(0, 'speedrun')); g.state.ward = 6; g.state.economyVersion = 10
    g.state.speedrun!.economyVersion = 10
    g.state.research = ['r.matrix.composite', 'r.junction2', 'r.sub', 'r.d.sub', 'r.ley', 'r.d.ley.line']
    g.state.researchLv = { 'r.d.sub': 8, 'r.d.ley.line': 8 }
    g.state.researchHistory = [...g.state.research]
    g.state.res.insight = new Decimal('1e80'); g.state.res.aether = new Decimal('1e25')
    g.state.starHistory = ['s2.aff']; g.state.starCosts = { 's2.aff': new Decimal(6000) }
    g.invalidate()
    const before = g.stats.get('tune.core.sub.eff'), loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.state.schema).toBe(SCHEMA)
    expect(loaded.state.economyVersion).toBe(ECONOMY_VERSION)
    expect(loaded.state.speedrun?.economyVersion).toBe(10)
    expect(loaded.state.research).toEqual(g.state.research)
    expect(loaded.state.researchLv).toEqual(g.state.researchLv)
    expect(loaded.state.res).toEqual(g.state.res)
    expect(loaded.stats.get('tune.core.sub.eff')).toBe(before)
    expect(loaded.starCost('s2.aff').eq(6000)).toBe(true)
    expect(new Game().starCost('s2.aff').eq('3e6')).toBe(true)
    expect(serialize(deserialize(serialize(loaded.state)))).toBe(serialize(loaded.state))
  })
})
