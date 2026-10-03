import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { curveCost, sumCosts, affordableCount } from '../src/core/economy/cost'

describe('economic price curves and complete bulk bills', () => {
  it('keeps slope knots continuous and quadratic prices monotone', () => {
    const c = { base: '1e500', linear: .4, quadratic: .02, slopes: [{ level: 10, add: .3 }] }
    expect(curveCost(c, 0).eq('1e500')).toBe(true)
    const ratio = curveCost(c, 11).div(curveCost(c, 10)).log10().toNumber()
    expect(ratio).toBeCloseTo(.4 + .02 * 10 + .3, 10)
    expect(curveCost(c, 10).gt(curveCost(c, 9))).toBe(true)
  })
  it.each(['1e400', '1e1000000', 'ee6', 'ee1000', 'eee20'])('preserves a finite price at %s', base => {
    const c = curveCost({ base, linear: 2, quadratic: .02 }, 123)
    expect(c.isFinite()).toBe(true)
    expect(c.gte(base)).toBe(true)
    expect(new Decimal(c.toString()).eq(c)).toBe(true)
  })
  it('charges all levels and finds a maximum beyond old 500-level chunks', () => {
    const price = (n: number) => new Decimal(2).pow(n)
    const bill = sumCosts(price, 0, 750)
    const result = affordableCount(price, 0, bill)
    expect(result.k).toBe(750)
    expect(result.cost.eq(bill)).toBe(true)
    expect(affordableCount(price, 0, bill.mul(.99)).k).toBe(749)
    const g = new Game()
    g.state.res.mana = g.upgradeBulk('u.ink', 750).cost
    expect(g.upgradeBulk('u.ink', 'max', 20).k).toBe(750)
    expect(g.buyUpgradeN('u.ink', 750)).toBe(750)
  })
  it('retains sub-milestone progress and buys up to the next reward', () => {
    const g = new Game(); g.state.upgrades['u.ink'] = 13
    const p = g.upgradeBulk('u.ink', 'milestone')
    expect(p.k).toBe(7)
    g.state.res.mana = p.cost
    expect(g.buyUpgradeN('u.ink', p.k)).toBe(7)
    expect(g.state.upgrades['u.ink']).toBe(20)
  })
  it('handles a long constant-price bill without per-level execution', () => {
    expect(sumCosts(() => new Decimal(3), 0, 1_000_000).eq(3_000_000)).toBe(true)
    expect(affordableCount(() => new Decimal(3), 0, new Decimal(30_000_000)).k).toBe(10_000_000)
  })
})
