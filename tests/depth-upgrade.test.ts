import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { goalStatus } from '../src/core/economy/goals'

describe('legacy nesting-depth investment', () => {
  it.each(['a.depth', 'rw.depth'])('%s keeps purchased rights but offers no repeat purchase', id => {
    const g = new Game(); g.state.ward = 5; g.state.schema = 6
    g.state.research.push('r.sub'); g.state.upgrades[id] = 1
    g.state.res.aether = new Decimal('1e100'); g.state.res.seal = new Decimal('1e100'); g.invalidate()
    const restored = new Game(deserialize(serialize(g.state))), saved = serialize(restored.state)
    expect(restored.economicSubDepth()).toBeGreaterThanOrEqual(2)
    expect(restored.stats.get('sub.depth')).toBe(2)
    expect(R.upgrades.must(id).visible(restored.state)).toBe(false)
    expect(goalStatus(restored, { kind: 'upgrade', id, level: 2 }).ready).toBe(false)
    expect(restored.buyUpgrade(id)).toBe(false); expect(restored.buyUpgradeN(id, 100)).toBe(0)
    expect(restored.buyCapped([id])).toBe(0); expect(restored.upgradeBulk(id, 'max').k).toBe(0)
    expect(serialize(restored.state)).toBe(saved)
  })
  it('unlocks fresh nesting through permanent research instead of course counters', () => {
    const g = new Game(); g.state.ward = 4; g.state.research.push('r.sub', 'r.arc', 'r.sub.bandwidth', 'r.sub.curve', 'r.sub.resonance'); g.state.flags['ability.subSource'] = 1; g.state.flags['ability.subCurve'] = 1; g.invalidate()
    expect(g.economicSubDepth()).toBe(1)
    for (const id of ['r.sub.depth2', 'r.sub.depth3']) {
      for (const [currency, cost] of Object.entries(g.researchCost(id))) g.state.res[currency] = cost
      expect(g.research(id)).toBe(true)
    }
    expect(g.economicSubDepth()).toBe(3)
    expect(g.state.research.some(id => id.startsWith('r.course.3.'))).toBe(false)
    R.prestige.must('unity').apply(g.state, g.stats); g.invalidate()
    expect(g.economicSubDepth()).toBe(3)
  })
})
