import Decimal from 'break_eternity.js'

/** Observable construction budgets, not claims about the best possible player. */
export const SUBARRAY_STRATEGIES = {
  ordinary: { references: { fire: 12, aether: 12 }, inscriptionFirst: false, compareCycles: false },
  skilled: { references: { fire: 24, aether: 30 }, inscriptionFirst: true, compareCycles: true },
  dense: { references: { fire: 96, aether: 144 }, inscriptionFirst: true, compareCycles: true },
} as const

/** A zero delivery is a valid comparison. Decimal.max accepts two arguments;
 * passing a third scale floor would silently turn zero/zero into NaN. */
export function calibrationRelativeError(expected: Decimal, actual: Decimal): number {
  if (!expected.isFinite() || !actual.isFinite()) throw Error('Non-finite calibration delivery')
  return expected.sub(actual).abs().div(Decimal.max(expected, actual).max(1)).toNumber()
}

/** Time to pay for one investment and finish the same resource goal. Funding a
 * different currency occupies the chain too; existing stock is deducted once. */
export function investmentCompletionSeconds(targetCurrency: string, target: Decimal, stock: Record<string, Decimal>,
  upgradeCurrency: string, price: Decimal, purchaseRate: Decimal, improvedRate: Decimal): number {
  const gap = price.sub(stock[upgradeCurrency] ?? 0).max(0)
  if (gap.gt(0) && purchaseRate.lte(0) || improvedRate.lte(0)) return Infinity
  const funding = gap.eq(0) ? 0 : gap.div(purchaseRate).toNumber()
  const after = (stock[targetCurrency] ?? new Decimal(0)).add(upgradeCurrency === targetCurrency ? gap : 0)
    .sub(upgradeCurrency === targetCurrency ? price : 0)
  return funding + target.sub(after).max(0).div(improvedRate).toNumber()
}
