import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { costBalanceRows, costRows, pinInfo } from '../src/core/economy/pin'
import { goalProgress, goalStatus, type ProgressGoal } from '../src/core/economy/goals'
import { weightedFunding } from '../src/core/economy/supply'

afterEach(() => vi.restoreAllMocks())
describe('research prices without production forecasts', () => {
  it('shows current wallet gaps without reading income, while pinned targets keep live rates', () => {
    const g = new Game(), cost = { insight: 100, mana: 50 }
    g.state.res.insight = new Decimal(30)
    g.state.res.mana = new Decimal(70)
    const income = vi.spyOn(g, 'rate').mockReturnValue(new Decimal(2))
    expect(costBalanceRows(g, cost).map(r => [r.res, r.have.toNumber(), r.need.toNumber(), r.gap.toNumber()]))
      .toEqual([['insight', 30, 100, 70], ['mana', 70, 50, 0]])
    expect(income).not.toHaveBeenCalled()
    const rates = costRows(g, cost)
    expect(rates.every(r => r.rate.eq(2))).toBe(true)
    expect(income.mock.calls.map(c => c[0])).toEqual(['insight', 'mana'])
    g.state.pin = 'r.square'
    const first = pinInfo(g)!
    g.state.res.insight = new Decimal(g.researchCost('r.square').insight)
    expect(pinInfo(g)!.eta).toBe(0)
    expect(first.eta).not.toBe(0)
  })

  it('keeps every built-in goal price and readiness equal without requesting ETA', () => {
    const g = new Game()
    const goals: ProgressGoal[] = [...R.projects.all().flatMap(p => p.goals).filter(g => g.kind !== 'album'),
      { kind: 'star', id: 's.force' }, { kind: 'research', id: 'missing' }, { kind: 'upgrade', id: 'missing' }]
    const funding = vi.spyOn(g, 'goalFunding')
    for (const completed of [false, true]) {
      if (completed) {
        g.state.research = R.research.all().map(r => r.id)
        for (const r of R.research.all()) g.state.researchLv[r.id] = r.levels ?? 1
        g.state.stars = R.stars.all().map(s => s.id)
        g.state.upgrades['u.ink'] = 100
        g.invalidate()
      }
      for (const goal of goals) {
        funding.mockClear()
        const progress = goalProgress(g, goal)
        expect(funding).not.toHaveBeenCalled()
        const status = goalStatus(g, goal)
        expect(progress).toEqual({ complete: status.complete, ready: status.ready, cost: status.cost })
      }
    }
  })
})

describe('funded weighted goals', () => {
  function weightedGame() {
    const g = new Game()
    g.state.ward = 3
    g.state.automation.supply = true
    g.state.automation.supplyMode = 'weights'
    g.state.automation.supplyWeights = { fire: 1 }
    g.state.supplyPlans.fire = { name: 'empty test configuration', blueprint: { nodes: [], links: [] }, ley: { pos: {}, lines: [] } }
    g.state.familiars['fam.queue'] = true
    g.invalidate()
    return g
  }
  it('preserves undefined without an active weighted schedule, even for an empty bill', () => {
    const g = weightedGame(), rates = vi.spyOn(g, 'supplyRates')
    g.state.automation.supply = false
    expect(weightedFunding(g, {})).toBeUndefined()
    expect(weightedFunding(g, { fire: new Decimal(10) })).toBeUndefined()
    g.state.automation.supply = true
    g.state.automation.supplyWeights.fire = 0
    expect(weightedFunding(g, {})).toBeUndefined()
    expect(rates).not.toHaveBeenCalled()
  })
  it('skips forecasts only when all costs are covered, then forecasts immediately after spending', () => {
    const g = weightedGame(), rates = vi.spyOn(g, 'supplyRates').mockReturnValue({ fire: new Decimal(10) })
    g.state.res.fire = new Decimal(100)
    expect(weightedFunding(g, {})).toEqual({ eta: new Decimal(0), missing: [] })
    expect(weightedFunding(g, { fire: new Decimal(100) })).toEqual({ eta: new Decimal(0), missing: [] })
    expect(rates).not.toHaveBeenCalled()
    g.state.res.fire = new Decimal(0)
    expect(weightedFunding(g, { fire: new Decimal(100) })).toEqual({ eta: new Decimal(10), missing: [] })
    expect(rates).toHaveBeenCalledTimes(1)
    expect(weightedFunding(g, { aether: new Decimal(1) })!.missing).toEqual(['aether'])
  })
})
