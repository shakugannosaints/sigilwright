import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { growthChainProjection } from '../tools/audits/v3-growth-chain.mjs'

const directory = 'docs/reviews/2026-10-04/economy-v3/vi-growth-chain/'
const read = file => {
  const bytes = readFileSync(directory + file)
  return JSON.parse(file.endsWith('.gz') ? gunzipSync(bytes) : bytes)
}
const input = () => [read('progress.json.gz'), read('observed-prices.json.gz'),
  read('graduation-quality.json'), read('projection.json').config]

describe('analytic forecast from actual paid growth', () => {
  it('keeps forecasts separate from actual graduation and identifies unpaid bills', () => {
    const values = input(), before = JSON.stringify(values)
    const result = growthChainProjection(...values)
    expect(JSON.stringify(values)).toBe(before)
    expect(result.actual.billsMatched).toBe(true)
    expect(result.actual.completedLevels).toBe(result.actual.paidPurchaseRecords)
    expect(result.chain.totalLevels - result.actual.completedLevels).toBe(result.chain.remainingLevels)
    expect(result.actual.recognitions).toBe(9)
    expect(result.actual.graduatedWorks).toBe(3)
    expect(result.endingVerified).toBe(false)
    expect(result.chain.unobservedFuturePriceLevels).toBeGreaterThan(0)
    expect(result.backtest.heldOutRecognitions).toBe(4)
    expect(result.forecast.backtestWithinTenPercent).toBe(true)
    expect(result.forecast.point.completionHours).toBeGreaterThan(result.actual.checkpointHours)
    expect(result.forecast.scenarios.nominalPriceScale.completionHours).toBeGreaterThan(result.forecast.point.completionHours)
    expect(result.operations.repeatedInternalLevelsRequireManualPurchases).toBe(false)
  })
  it('rejects a quoted bill inconsistent with the actual payment', () => {
    const values = input(), paid = values[0].purchases.find(p => p.id.startsWith('r.album.'))
    values[1][paid.id][paid.level - 1].insight = '1e1000000'
    expect(() => growthChainProjection(...values)).toThrow('Paid bill differs')
  })
  it('rejects an unmatched checkpoint or an already completed game', () => {
    const wrongClock = input(); wrongClock[2].hours += 1
    expect(() => growthChainProjection(...wrongClock)).toThrow('must match')
    const completed = input(); completed[2].endingAlreadyEarned = true
    expect(() => growthChainProjection(...completed)).toThrow('already ended')
  })
  it('does not certify the forecast when withheld progression slows materially', () => {
    const values = input(), heldOut = values[0].capabilities.filter(c => c.kind === 'certified-work')
    heldOut.at(-1).t += 3600
    const result = growthChainProjection(...values)
    expect(result.forecast.backtestWithinTenPercent).toBe(false)
    expect(result.endingVerified).toBe(false)
  })
})
