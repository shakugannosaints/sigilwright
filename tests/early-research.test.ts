import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'

describe('early drawing research prerequisites', () => {
  it.each([
    'r.hex', 'r.segment', 'r.ray', 'r.star', 'r.symcap', 'r.precision',
    'r.div6', 'r.div12', 'r.div5', 'r.div10', 'r.div7', 'r.div16', 'r.div24',
  ])('lets %s use its drawing prerequisites and own price before expensive engineering', id => {
    const g = new Game(), research = R.research.must(id)
    Object.assign(g.state.res, g.researchCost(id))

    // Enough currency still cannot bypass the prerequisite drawing method.
    expect(g.canAfford(g.researchCost(id))).toBe(true)
    expect(g.research(id)).toBe(false)
    g.state.research.push(...research.requires)
    g.invalidate()

    expect(g.canAfford(g.researchCost('r.course.1.1'))).toBe(false)
    expect(g.researchReady(id)).toBe(true)
    expect(g.research(id)).toBe(true)
    expect(g.researchLevel(id)).toBe(1)
    for (const currency of Object.keys(research.cost)) expect(g.state.res[currency].eq(0)).toBe(true)
    expect(g.state.research.some(q => q.startsWith('r.course.'))).toBe(false)
  })

  it('offers all three precision levels at their own increasing costs', () => {
    const g = new Game()
    g.state.research.push('r.square')
    const initial = g.stats.get('precision')
    let previous = g.researchCost('r.precision').insight.mul(0)
    for (let level = 1; level <= 3; level++) {
      const cost = g.researchCost('r.precision')
      expect(cost.insight.gt(previous)).toBe(true)
      expect(cost.insight.lt(g.researchCost('r.course.1.1').insight)).toBe(true)
      previous = cost.insight
      Object.assign(g.state.res, cost)
      expect(g.research('r.precision')).toBe(true)
      expect(g.researchLevel('r.precision')).toBe(level)
    }
    expect(g.stats.get('precision')).toBeCloseTo(initial / 4)
    expect(g.researchReady('r.precision')).toBe(false)
  })

  it('retains engineering and chapter prerequisites for later progression', () => {
    const g = new Game()
    expect(g.researchCost('r.course.1.1').insight.eq('1e8')).toBe(true)
    expect(g.researchReady('r.course.1.1')).toBe(false)
    g.state.research.push('r.amplifier')
    g.invalidate()
    expect(g.researchReady('r.course.1.1')).toBe(true)
    expect(g.researchReady('r.course.1.2')).toBe(false)
    expect(g.researchReady('r.fusion')).toBe(false)

    g.state.ward = 2
    g.state.research.push('r.symcap')
    g.invalidate()
    expect(g.researchReady('r.fusion')).toBe(true)
    expect(g.researchReady('r.symcap2')).toBe(false)
    g.state.research.push('r.course.2.2')
    g.state.researchLv['r.course.2.2'] = 8
    g.invalidate()
    expect(g.researchReady('r.symcap2')).toBe(true)
  })
})
