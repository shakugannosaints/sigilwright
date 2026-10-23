import { expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { affordableCount, curveCost } from '../src/core/economy/cost'
import { Game } from '../src/core/economy/game'

// Pre-optimization billing/search, independent of the quote's cached prefixes.
function oldBill(price: (n: number) => Decimal, start: number, count: number) {
  let sum = new Decimal(0)
  if (count <= 2048) { for (let i = 0; i < count; i++) sum = sum.add(price(start + i)); return sum }
  const first = price(start), last = price(start + count - 1)
  if (first.eq(last)) return first.mul(count)
  for (let i = count - 1; i >= 0; i--) { const cost = price(start + i); sum = sum.add(cost); if (sum.gt(0) && cost.mul(i).lt(sum.mul('1e-18'))) break }
  return sum
}
function oldQuote(price: (n: number) => Decimal, start: number, have: Decimal, room: number) {
  if (room < 1 || price(start).gt(have)) return { k: 0, cost: new Decimal(0) }
  let lo = 0, hi = Math.min(1, room)
  while (hi < room && oldBill(price, start, hi).lte(have)) { lo = hi; hi = Math.min(room, hi * 2) }
  if (oldBill(price, start, hi).lte(have)) lo = hi
  while (lo < hi) { const mid = lo + Math.ceil((hi - lo) / 2); if (oldBill(price, start, mid).lte(have)) lo = mid; else hi = mid - 1 }
  return { k: lo, cost: oldBill(price, start, lo) }
}

it.each([
  { name: 'floored exponential', price: (n: number) => new Decimal(1.007).pow(n).mul(13).floor() },
  { name: 'piecewise quadratic', price: (n: number) => curveCost({ base: 19, linear: .017, quadratic: .00002, slopes: [{ level: 37, add: .003 }] }, n) },
  { name: 'large exponential', price: (n: number) => new Decimal('1e400').mul(new Decimal(1.1).pow(n)) },
  { name: 'layered exponential', price: (n: number) => new Decimal('ee1000').mul(new Decimal(1.1).pow(n)) },
])('matches original quantities and exact Decimal bills around prefix/tail boundaries: $name', ({ price }) => {
  for (const count of [0, 1, 31, 1025, 2047, 2048, 2049, 4097]) {
    const start = 17, exact = oldBill(price, start, count)
    for (const have of [exact, exact.sub(1), exact.mul(.999)]) {
      const before = oldQuote(price, start, have, 5000), after = affordableCount(price, start, have, 5000)
      expect(after.k).toBe(before.k)
      expect(after.cost.toString()).toBe(before.cost.toString())
    }
  }
})

it('reduces repeated price evaluations inside a quote and releases them before the next quote', () => {
  let beforeCalls = 0, afterCalls = 0, base = 7
  const price = (n: number) => new Decimal(base).mul(new Decimal(1.003).pow(n)).floor()
  const have = oldBill(price, 0, 1801)
  const before = oldQuote(n => { beforeCalls++; return price(n) }, 0, have, 2048)
  const quoted = (n: number) => { afterCalls++; return price(n) }
  const after = affordableCount(quoted, 0, have, 2048)
  expect(after).toEqual(before)
  expect(afterCalls).toBeLessThanOrEqual(2048)
  expect(beforeCalls).toBeGreaterThan(afterCalls * 3)
  base = 29
  const changed = affordableCount(quoted, 0, have, 2048)
  expect(changed).toEqual(oldQuote(price, 0, have, 2048))
  expect(changed.k).toBeLessThan(after.k)
})

it('preserves paid balances, caps and emitted purchase results for actual upgrades', () => {
  for (const level of [0, 37, 2047]) {
    const g = new Game(); g.state.upgrades['u.ink'] = level
    const price = (n: number) => g.upgradeCost('u.ink', n)
    g.state.res.mana = oldBill(price, level, 1701)
    const expected = oldQuote(price, level, g.state.res.mana, 2000), balance = g.state.res.mana.sub(expected.cost)
    const events: unknown[] = []; g.bus.on('upgrade:bought', e => events.push(e))
    expect(g.buyUpgradeN('u.ink', 2000)).toBe(expected.k)
    expect(g.state.res.mana.toString()).toBe(balance.toString())
    expect(g.state.upgrades['u.ink']).toBe(level + expected.k)
    expect(events).toEqual([{ id: 'u.ink', level: level + expected.k }])
  }
  expect(affordableCount(() => new Decimal(3), 0, new Decimal(30_000_000)).k).toBe(10_000_000)
})
