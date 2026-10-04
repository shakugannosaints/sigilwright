import Decimal from 'break_eternity.js'
import { expect, it } from 'vitest'
import { logProgress } from '../src/ui/stars/progress'

it('preserves the ordinary logarithmic progress and completed goal', () => {
  expect(logProgress(100, 10000)).toBe(.5)
  expect(logProgress(10000, 10000)).toBe(1)
  expect(logProgress(100000, 10000)).toBe(1)
  expect(logProgress(0, 10000)).toBe(0)
})

it('keeps progress finite beyond the floating point and exponent ranges', () => {
  expect(logProgress('1e1000000', '1e2000000')).toBe(.5)
  expect(logProgress('ee999', 'ee1000')).toBeCloseTo(.1, 12)
  expect(logProgress('eee19', 'eee20')).toBe(0)
  expect(logProgress('eee20', 'eee20')).toBe(1)
  // The old ratio overflows both logarithms before dividing them.
  expect(new Decimal('ee999').log10().toNumber() / new Decimal('ee1000').log10().toNumber()).toBeNaN()
})

it('returns a bounded display fraction for small or invalid inputs', () => {
  expect(logProgress(-100, 100)).toBe(0)
  expect(logProgress(.5, .75)).toBe(0)
  expect(logProgress(0, 0)).toBe(1)
  expect(logProgress(Number.NaN, 100)).toBe(0)
  expect(logProgress(100, Number.NaN)).toBe(0)
})
