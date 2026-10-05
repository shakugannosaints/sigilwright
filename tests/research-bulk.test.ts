import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'

R.research.register({ id: 'test.bulk.mixed', nameKey: 'test.bulk', descKey: 'test.bulk', tier: 3, branch: 'system', icon: 'research', col: 0, row: 0, cost: { insight: '1e40', aether: '1e30' }, growth: 2, levels: 24, requires: ['r.sub'], unlocks: {} })

describe('chosen research direction batches', () => {
  it('pays the full Decimal bill and matches individual research, without advancing time', () => {
    const batch = new Game(); batch.state.ward = 3
    batch.state.research.push('r.pent', 'r.sub')
    batch.state.res.insight = new Decimal('1e1000000'); batch.state.res.aether = new Decimal('1e1000000')
    const single = new Game(deserialize(serialize(batch.state))), id = 'test.bulk.mixed'
    const plan = batch.researchBulk(id, 7), before = serialize(batch.state)
    expect(plan.levels).toBe(7); expect(serialize(batch.state)).toBe(before)
    const expected: Record<string, Decimal> = {}
    for (let i = 0; i < 7; i++) {
      for (const [currency, amount] of Object.entries(single.researchCost(id))) expected[currency] = (expected[currency] ?? new Decimal(0)).add(amount)
      expect(single.research(id)).toBe(true)
    }
    for (const [currency, amount] of Object.entries(expected)) expect(plan.cost[currency].eq(amount)).toBe(true)
    expect(batch.researchN(id, 7)).toBe(7)
    expect(batch.state.researchLv).toEqual(single.state.researchLv)
    for (const currency of ['insight', 'aether']) expect(batch.state.res[currency].eq(single.state.res[currency])).toBe(true)
    expect(batch.state.life.playTime).toBe(0)
  })

  it('stops at the actually affordable grade of a mixed-currency project, retaining unused funds', () => {
    const g = new Game(); g.state.ward = 3; g.state.research.push('r.pent', 'r.sub')
    const reference = new Game(deserialize(serialize(g.state))), id = 'test.bulk.mixed'
    reference.state.res.insight = new Decimal('1e1000000'); reference.state.res.aether = new Decimal('1e1000000')
    const paid: Record<string, Decimal> = {}
    for (let i = 0; i < 2; i++) {
      for (const [currency, amount] of Object.entries(reference.researchCost(id))) paid[currency] = (paid[currency] ?? new Decimal(0)).add(amount)
      reference.research(id)
    }
    g.state.res.insight = paid.insight.mul(10); g.state.res.aether = paid.aether
    expect(g.researchBulk(id).levels).toBe(2)
    expect(g.researchN(id)).toBe(2)
    expect(g.state.res.aether.eq(0)).toBe(true); expect(g.state.res.insight.eq(paid.insight.mul(9))).toBe(true)
    const saved = serialize(g.state)
    expect(g.researchN(id)).toBe(0); expect(serialize(g.state)).toBe(saved)
  })

  it('keeps prerequisites and chosen directions, and a completed batch cannot settle again', () => {
    const g = new Game(); g.state.res.insight = new Decimal('1e1000000')
    expect(g.researchN('r.hex')).toBe(0)
    expect(g.researchN('r.square')).toBe(1)
    expect(g.hasResearch('r.hex')).toBe(false)
    const saved = serialize(g.state)
    expect(g.researchN('r.square')).toBe(0); expect(serialize(g.state)).toBe(saved)
    expect(g.researchN('r.hex', 0)).toBe(0)
    expect(R.research.must('r.square').levels ?? 1).toBe(1)
  })
})
