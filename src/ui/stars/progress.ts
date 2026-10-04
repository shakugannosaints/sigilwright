import Decimal from 'break_eternity.js'
import type { DecimalSource } from '../../core/math/format'

/** Compare economic magnitudes before converting the bounded UI fraction. */
export function logProgress(value: DecimalSource, goal: DecimalSource): number {
  const total = new Decimal(value), target = new Decimal(goal)
  if (total.isNan() || target.isNan()) return 0
  if (total.gte(target)) return 1
  if (total.lte(1)) return 0
  return total.log10().div(target.max(1).log10().max(1e-9)).clamp(0, 1).toNumber()
}
