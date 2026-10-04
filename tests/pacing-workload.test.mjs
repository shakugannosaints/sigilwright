import { describe, expect, it } from 'vitest'
import { pacingWorkload } from '../tools/simulator/pacing-workload.mjs'

describe('recorded manual workload', () => {
  it('counts manual resets beside bulk groups and excludes automatic recovery', () => {
    const run = { hours: 1, freshSave: true, chapters: [{ ward: 4, hours: 0, duration: 1 }],
      purchases: [1, 2].map(level => ({ t: 10, ward: 4, method: 'buyUpgrade', id: 'u.ink', cost: { mana: 1 }, level, automated: false })),
      configurations: [{ t: 10, ward: 4, automated: false }, { t: 20, ward: 4, automated: true }],
      resets: [{ t: 10, ward: 4, method: 'unify', automated: false }, { t: 20, ward: 4, method: 'ascend', automated: true }] }
    const result = pacingWorkload(run)
    expect(result.groups).toBe(3)
    expect(result.resets).toEqual({ manual: 1, automatic: 1, unclassified: 0 })
    expect(result.chapters[0].entryFiveMinutes).toBe(3)
    expect(result.completeness).toBe('purchases-configurations-and-resets')
  })
  it('marks old reset records as unclassified instead of silently assigning them to automation', () => {
    const result = pacingWorkload({ hours: 1, configurations: [], resets: [{ t: 10, method: 'unify' }] })
    expect(result.groups).toBe(0)
    expect(result.resets.unclassified).toBe(1)
    expect(result.resetsClassified).toBe(false)
    expect(result.completeness).toBe('purchases-and-configurations-lower-bound')
  })
  it('does not charge unobserved time before a resumed checkpoint', () => {
    const result = pacingWorkload({ freshSave: false, hours: 147, chapters: [{ ward: 6, hours: 144, duration: 3 }], configurations: [], resets: [] })
    expect(result.observedFromHours).toBe(144)
    expect(result.windows.fiveMinutes.windows).toBe(176)
    expect(result.windows.fiveMinutes.busiest[0].fromHours).toBe(144)
  })
})
