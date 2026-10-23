import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { SCHEMA, ECONOMY_VERSION } from '../src/core/economy/state'
import { applyReset } from '../src/core/economy/reset'
import { deserialize, serialize } from '../src/core/save/save'
import { modValue } from '../src/core/stats/stats'

// Optional finite studies include the restored mastery directions and leycraft.
// The shared UI branch alone does not imply the same migration contract.
const restored = R.research.all().filter(r => r.id.startsWith('r.d.') && !r.campaign && r.branch === 'deepen' && (r.tier ?? 1) >= 2)
const inventory = (g: Game) => Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))

describe('optional finite deepening research', () => {
  it('includes the twenty restored directions and precise leycraft, retaining retired course status', () => {
    expect(restored).toHaveLength(21)
    expect(restored.map(r => r.id)).toContain('r.d.ley.spellcraft')
    expect([2, 3, 4, 5, 6].map(tier => restored.filter(r => r.tier === tier).length)).toEqual([5, 5, 5, 4, 2])
    for (const r of R.research.all().filter(r => (r.tier ?? 1) >= 2 && /^r\.(course|album)\./.test(r.id)))
      expect(r.retired).toBe(true)
    expect(R.projects.all().flatMap(p => p.goals).some(goal => restored.some(r => r.id === goal.id))).toBe(false)
  })

  it.each(restored)('$id respects chapter and discovery gates and improves the purchased rule once', r => {
    const g = new Game(); g.state.ward = r.tier! - 1
    expect(g.researchVisible(r.id)).toBe(false)
    g.state.ward = r.tier!
    if (r.gateRule) {
      expect(g.researchReady(r.id)).toBe(false)
      g.state.rules[r.gateRule] = 'mastered'
    }
    g.state.research.push(...r.requires); g.invalidate()
    expect(g.researchVisible(r.id)).toBe(true)
    expect(g.researchReady(r.id)).toBe(true)
    const effect = r.modsAt!(1)[0], before = g.stats.getD(effect.stat)
    const cost = g.researchCost(r.id)
    Object.assign(g.state.res, cost)
    expect(g.research(r.id)).toBe(true)
    expect(g.researchLevel(r.id)).toBe(1)
    expect(g.stats.getD(effect.stat).eq(before.add(modValue(effect)))).toBe(true)
    for (const currency of Object.keys(cost)) expect(g.state.res[currency].eq(0)).toBe(true)
    expect(g.research(r.id)).toBe(false)
  })

  it.each(['r.d.chain', 'r.d.sub', 'r.d.ley.line', 'r.d.concur'])('%s batches the full bill and retains earned levels through all resets', id => {
    const g = new Game(), r = R.research.must(id)
    g.state.ward = r.tier!; g.state.research.push(...r.requires); g.state.researchHistory.push(...r.requires)
    if (r.gateRule) g.state.rules[r.gateRule] = 'aware'
    for (const currency of Object.keys(r.cost)) g.state.res[currency] = new Decimal('1e1000000')
    g.invalidate()
    const before = serialize(g.state), plan = g.researchBulk(id)
    expect(plan.levels).toBe(r.levels); expect(serialize(g.state)).toBe(before)
    Object.assign(g.state.res, plan.cost)
    expect(g.researchN(id)).toBe(r.levels)
    for (const currency of Object.keys(plan.cost)) expect(g.state.res[currency].eq(0)).toBe(true)
    const after = serialize(g.state)
    expect(g.researchN(id)).toBe(0); expect(serialize(g.state)).toBe(after)
    for (const layer of ['reforge', 'ascend', 'unity'] as const) {
      applyReset(g.state, g.stats, layer); g.invalidate()
      expect(g.researchLevel(id)).toBe(r.levels)
    }
    expect(serialize(deserialize(serialize(g.state)))).toBe(serialize(g.state))
  })

  it('processes a selected deepening direction through the existing target queue', () => {
    const g = new Game(); g.state.ward = 2; g.state.research.push('r.fusion.control')
    g.state.rules['st.chain'] = 'aware'; g.state.familiars['fam.queue'] = true
    Object.assign(g.state.res, g.researchCost('r.d.chain')); g.invalidate()
    g.enqueueGoal({ kind: 'research', id: 'r.d.chain', level: 1 })
    g.runGoalQueue()
    expect(g.researchLevel('r.d.chain')).toBe(1)
    expect(g.activeGoal()).toBeUndefined()
    expect(g.ctx().tune('st.chain.mul', 1.25)).toBeCloseTo(1.3)
  })
})

describe('earned automatic mastery migration', () => {
  it('preserves partial paid coloring without treating it as an old automatic mastery reward', () => {
    const old = new Game(); old.state.schema = 11; old.state.ward = 6
    old.state.research.push('r.coating.entry', 'r.coating.refine.core')
    old.state.researchLv['r.coating.refine.core'] = 1
    for (const law of ['core', 'coreRegion', 'boundary', 'symmetry']) old.state.rules['paint.' + law] = 'mastered'
    const loaded = new Game(deserialize(serialize(old.state)))
    expect(loaded.researchLevel('r.coating.refine.core')).toBe(1)
    for (const law of ['coreRegion', 'boundary', 'symmetry']) expect(loaded.researchLevel('r.coating.refine.' + law)).toBe(0)
    expect(loaded.state.res).toEqual(old.state.res)
  })

  it.each([10, 11])('converts schema %s earned rewards without charging or duplicating effects', schema => {
    const old = new Game(); old.state.schema = schema; old.state.economyVersion = schema === 10 ? 8 : 9
    old.state.ward = 5
    for (const r of restored) {
      old.state.research.push(...r.requires)
      if (r.gateRule) old.state.rules[r.gateRule] = 'mastered'
    }
    old.state.research = [...new Set([...old.state.research, 'r.d.chain'])]
    old.state.researchLv['r.d.chain'] = 2
    old.state.res.mana = new Decimal('1e1000000'); old.state.res.insight = new Decimal('1e400')
    old.state.automation.queue = [{ kind: 'research', id: 'r.d.chain' }]
    const g = new Game(deserialize(serialize(old.state)))
    expect(g.state.schema).toBe(SCHEMA); expect(g.state.economyVersion).toBe(ECONOMY_VERSION)
    expect(inventory(g)).toEqual(inventory(old))
    for (const r of restored.filter(r => r.tier! <= 5)) {
      expect(g.researchLevel(r.id)).toBe(r.levels)
      expect(g.state.researchHistory).toContain(r.id)
      for (const m of r.modsAt!(r.levels!)) {
        const base = new Game().stats.getD(m.stat)
        expect(g.stats.getD(m.stat).eq(base.add(modValue(m)))).toBe(true)
        expect(g.stats.result(m.stat).parts.filter(p => p.source === r.id)).toHaveLength(1)
      }
      expect(g.research(r.id)).toBe(false)
    }
    expect(g.researchLevel('r.d.concur')).toBe(0)
    expect(g.researchLevel('r.d.coaxis')).toBe(0)
    expect(g.activeGoal()).toBeUndefined()
    expect(serialize(deserialize(serialize(g.state)))).toBe(serialize(g.state))
  })

  it('preserves partial paid levels, discovery, and chapter I without granting future rewards', () => {
    const old = new Game(); old.state.schema = 11; old.state.economyVersion = 9; old.state.ward = 3
    old.state.rules['st.chain'] = 'aware'; old.state.rules['st.echo'] = 'mastered'; old.state.rules['st.stream'] = 'mastered'
    old.state.research.push('r.d.chain', 'r.d.echo')
    old.state.researchLv['r.d.chain'] = 3; old.state.researchLv['r.d.echo'] = 2
    const g = new Game(deserialize(serialize(old.state)))
    expect(g.researchLevel('r.d.chain')).toBe(3)
    expect(g.researchLevel('r.d.echo')).toBe(2)
    expect(g.researchLevel('r.d.stream')).toBe(0)
    expect(g.researchLevel('r.d.ley.line')).toBe(0)
    expect(g.researchLevel('r.d.pent')).toBe(0)
    g.state.rules['st.chain'] = 'mastered'; g.state.ward = 4; g.invalidate()
    expect(g.ctx().tune('st.chain.mul', 1.25)).toBeCloseTo(1.4)
    expect(g.researchLevel('r.d.stream')).toBe(0)
  })
})
