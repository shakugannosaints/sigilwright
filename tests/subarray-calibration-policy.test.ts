import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import { calibrationInvestmentScore, calibrationPrestigeLayer, calibrationRelativeError, investmentCompletionSeconds } from '../tools/audits/subarray-calibration-policy'

describe('subarray calibration investment funding', () => {
  it('takes affordable growth before a distant multiplier even when the final goal is enormous', () => {
    const rate = new Decimal('1e80')
    expect(calibrationInvestmentScore(rate, rate.mul(1.12), 1, 0, .5)).toBeGreaterThan(
      calibrationInvestmentScore(rate, rate.mul(4), 7e6, 30, .5))
    expect(calibrationInvestmentScore(rate, rate.mul(4), Infinity, 30, .5)).toBe(0)
  })
  it('never treats an elemental investment, including fused dust, as a reset bill', () => {
    for (const currency of ['fire', 'earth', 'water', 'wind', 'steam', 'magma', 'thunder', 'dust', 'aether', 'insight', 'mana'])
      expect(calibrationPrestigeLayer(currency)).toBeUndefined()
    expect(calibrationPrestigeLayer('stardust')).toBe('reforge')
    expect(calibrationPrestigeLayer('crown')).toBe('ascend')
    expect(calibrationPrestigeLayer('seal')).toBe('unity')
  })
  it('does not let zero deliveries hide a later production mismatch', () => {
    expect(calibrationRelativeError(new Decimal(0), new Decimal(0))).toBe(0)
    expect(calibrationRelativeError(new Decimal('1e1000'), new Decimal('2e1000'))).toBeCloseTo(.5)
    expect(() => calibrationRelativeError(new Decimal(NaN), new Decimal(0))).toThrow()
  })
  it('counts the own-currency payment and only the missing purchase funds', () => {
    // Earn 30 at 10/s, buy for 50, then earn the goal of 100 at 20/s.
    expect(investmentCompletionSeconds('mana', new Decimal(100), { mana: new Decimal(20) },
      'mana', new Decimal(50), new Decimal(10), new Decimal(20))).toBe(8)
  })
  it('charges time spent on a different production line without consuming the goal stock', () => {
    // Pay 50 insight from 10 stock at 10/s; retain 20 mana and earn 80 at 20/s.
    expect(investmentCompletionSeconds('mana', new Decimal(100), { mana: new Decimal(20), insight: new Decimal(10) },
      'insight', new Decimal(50), new Decimal(10), new Decimal(20))).toBe(8)
  })
  it('keeps huge prices in Decimal and rejects missing delivery', () => {
    expect(investmentCompletionSeconds('aether', new Decimal('1e1000'), {}, 'mana', new Decimal('1e1000'),
      new Decimal('1e999'), new Decimal('1e999'))).toBe(20)
    expect(investmentCompletionSeconds('aether', new Decimal(10), {}, 'mana', new Decimal(5),
      new Decimal(0), new Decimal(1))).toBe(Infinity)
  })
})
