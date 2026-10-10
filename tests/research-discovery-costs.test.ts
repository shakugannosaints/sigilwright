import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { analyze } from '../src/core/sigil/analyze'

const arc = R.research.must('r.arc')
R.research.register({ ...arc, id: 'test.discovery.fractional', tier: 1, cost: { insight: 1, aether: 3 }, costCurves: undefined })
R.research.register({ ...arc, id: 'test.discovery.gated', tier: 4, visibleAfter: 'test.discovery.visible', requires: ['r.square'] })
R.research.register({ ...arc, id: 'test.discovery.multilevel', tier: 1, levels: 2, cost: { insight: 10 }, costCurves: undefined })
R.research.register({ ...arc, id: 'test.discovery.deepen', tier: 1, branch: 'deepen', cost: { insight: 10 }, costCurves: undefined })

function discovered(id = 'r.arc'): Game {
  const g = new Game()
  g.state.ward = 4
  g.state.researchDiscoveries = [id]
  return g
}
function fund(g: Game, id: string): Record<string, Decimal> {
  const cost = g.researchCost(id)
  for (const [currency, amount] of Object.entries(cost)) g.state.res[currency] = new Decimal(amount)
  return cost
}

describe('research discovery prices and purchase paths', () => {
  it('halves every currency of the arc research and pays exactly that bill', () => {
    const g = discovered(), full = new Game().researchCost('r.arc'), cost = fund(g, 'r.arc')
    expect(Object.keys(cost).sort()).toEqual(Object.keys(arc.cost).sort())
    for (const currency of Object.keys(full)) expect(cost[currency].eq(full[currency].mul(.5))).toBe(true)
    expect(g.research('r.arc')).toBe(true)
    for (const currency of Object.keys(cost)) expect(g.state.res[currency].eq(0)).toBe(true)
    expect(g.researchDiscount('r.arc')).toBe(1)
    expect(g.research('r.arc')).toBe(false)
  })

  it('retains half-unit prices and rejects an insufficient second currency', () => {
    const id = 'test.discovery.fractional', g = discovered(id), cost = g.researchCost(id)
    expect(cost.insight.eq(.5)).toBe(true)
    expect(cost.aether.eq(1.5)).toBe(true)
    expect(g.research(id)).toBe(false)
    g.state.res.insight = new Decimal(.5)
    g.state.res.aether = new Decimal(1)
    expect(g.research(id)).toBe(false)
    expect(g.state.res.insight.eq(.5)).toBe(true)
    g.state.res.aether = new Decimal(1.5)
    expect(g.research(id)).toBe(true)
    expect(g.state.res.insight.eq(0)).toBe(true)
    expect(g.state.res.aether.eq(0)).toBe(true)
  })

  it('uses the same discounted bill for bulk previews and bulk purchases', () => {
    const g = discovered(), cost = fund(g, 'r.arc'), plan = g.researchBulk('r.arc')
    expect(plan.levels).toBe(1)
    for (const [currency, amount] of Object.entries(cost)) expect(plan.cost[currency].eq(amount)).toBe(true)
    expect(g.researchN('r.arc')).toBe(1)
    for (const currency of Object.keys(cost)) expect(g.state.res[currency].eq(0)).toBe(true)
  })

  it('lets the research familiar purchase at the same exact discounted price', () => {
    const g = discovered()
    // Keep the automation choice focused on the real arc entry.
    g.state.research = R.research.all().filter(r => r.id !== 'r.arc').map(r => r.id)
    g.state.stars.push('s2.scribe')
    const cost = fund(g, 'r.arc')
    expect(g.hasGrant('familiar.scribe')).toBe(true)
    g.runFamiliars()
    expect(g.hasResearch('r.arc')).toBe(true)
    for (const currency of Object.keys(cost)) expect(g.state.res[currency].eq(0)).toBe(true)
  })

  it('does not bypass prerequisite, visibility milestone or ward requirements', () => {
    const id = 'test.discovery.gated', g = discovered(id)
    fund(g, id)
    expect(g.research(id)).toBe(false)
    g.state.research.push('r.square')
    expect(g.research(id)).toBe(false)
    g.state.flags['test.discovery.visible'] = 1
    g.state.ward = 3
    expect(g.research(id)).toBe(false)
    expect(g.researchBulk(id).levels).toBe(0)
    g.state.ward = 4
    expect(g.research(id)).toBe(true)
  })

  it('records only one arc discovery when both associated rules are observed repeatedly', () => {
    const g = new Game(), analysis = analyze({ shapes: [], nextSeq: 1 }, g.ctx())
    analysis.observations = ['st.stream', 'st.width', 'st.stream'].map(rule => ({ rule, highlight: [] }))
    let events = 0
    g.bus.on('research:discovered', event => { if (event.research === 'r.arc') events++ })
    g.notice(analysis)
    g.notice(analysis)
    expect(g.state.researchDiscoveries.filter(id => id === 'r.arc')).toEqual(['r.arc'])
    expect(events).toBe(1)
    expect(g.researchDiscount('r.arc')).toBe(.5)
    const full = new Game().researchCost('r.arc')
    for (const [currency, amount] of Object.entries(full)) expect(g.researchCost('r.arc')[currency].eq(amount.mul(.5))).toBe(true)
  })

  it.each(['test.discovery.deepen', 'test.discovery.multilevel'])('never discounts ineligible research: %s', id => {
    const g = discovered(id), full = new Game().researchCost(id)
    expect(g.researchDiscovered(id)).toBe(false)
    expect(g.researchDiscount(id)).toBe(1)
    for (const [currency, amount] of Object.entries(full)) expect(g.researchCost(id)[currency].eq(amount)).toBe(true)
  })

  it('does not reapply a first-discovery discount after historical research is reset', () => {
    const g = discovered()
    g.state.researchHistory.push('r.arc')
    expect(g.hasResearch('r.arc')).toBe(false)
    expect(g.researchDiscount('r.arc')).toBe(1)
    const full = new Game().researchCost('r.arc')
    for (const [currency, amount] of Object.entries(full)) expect(g.researchCost('r.arc')[currency].eq(amount)).toBe(true)
  })
})
