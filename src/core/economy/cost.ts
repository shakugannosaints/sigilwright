import Decimal from 'break_eternity.js'
import type { DecimalSource } from '../math/format'

/** Fixed, continuous logarithmic prices. Knots change slope, never player income. */
export interface CostCurve {
  base: DecimalSource
  linear: number
  quadratic?: number
  slopes?: readonly { level: number; add: number }[]
}

export function curveCost(curve: CostCurve, level: number): Decimal {
  const base = new Decimal(curve.base)
  if (!base.isFinite() || base.lt(0) || !Number.isSafeInteger(level) || level < 0) throw new Error('Invalid economic price')
  if (base.eq(0)) return base
  const l = new Decimal(level)
  let log = l.mul(curve.linear).add(l.mul(l.sub(1)).mul((curve.quadratic ?? 0) / 2))
  for (const knot of curve.slopes ?? []) log = log.add(l.sub(knot.level).max(0).mul(knot.add))
  const cost = base.mul(Decimal.pow(10, log)).floor()
  if (!cost.isFinite() || cost.lt(0)) throw new Error('Economic price overflow')
  return cost
}

/** Sum the complete bill in Decimal precision. O(count) for ordinary-sized bills;
 * large bills sum their monotone tail until the remaining bound is below precision. */
export function sumCosts(price: (level: number) => Decimal, start: number, count: number): Decimal {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid purchase count')
  if (count <= 2048) {
    let sum = new Decimal(0)
    for (let i = 0; i < count; i++) sum = sum.add(price(start + i))
    return sum
  }
  const first = price(start), last = price(start + count - 1)
  if (first.eq(last)) return first.mul(count)
  let sum = new Decimal(0)
  for (let i = count - 1; i >= 0; i--) {
    const cost = price(start + i)
    sum = sum.add(cost)
    if (sum.gt(0) && cost.mul(i).lt(sum.mul('1e-18'))) break
  }
  return sum
}

/** Exponential bracketing + binary search; chunk sizes never limit affordability. */
export function affordableCount(price: (level: number) => Decimal, start: number, have: Decimal, room = Number.MAX_SAFE_INTEGER - start): { k: number; cost: Decimal } {
  if (room < 1 || price(start).gt(have)) return { k: 0, cost: new Decimal(0) }
  let lo = 0, hi = Math.min(1, room)
  while (hi < room && sumCosts(price, start, hi).lte(have)) { lo = hi; hi = Math.min(room, hi * 2) }
  if (sumCosts(price, start, hi).lte(have)) lo = hi
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2)
    if (sumCosts(price, start, mid).lte(have)) lo = mid
    else hi = mid - 1
  }
  return { k: lo, cost: sumCosts(price, start, lo) }
}
