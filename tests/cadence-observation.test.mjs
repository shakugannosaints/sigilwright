import { expect, it } from 'vitest'
import { cadenceAudit, cadenceObservation } from '../tools/audits/v3-cadence-audit.mjs'

it('bounds a resumed progress log to its actual checkpoint and preserves its input', () => {
  const source = { freshSave: false, stages: [{ ward: 5, hours: 1 }, { ward: 6, hours: 2 }],
    snapshots: [{ hours: 2.25 }], configurations: [], resets: [], capabilities: [],
    purchases: [{ t: 3000, ward: 5, method: 'research', id: 'old' }, { t: 7500, ward: 6, method: 'research', id: 'actual' },
      { t: 9000, ward: 6, method: 'research', id: 'later' }] }
  const before = JSON.stringify(source), { run, excluded, completeReport } = cadenceObservation(source)
  expect(run.hours).toBe(2.25)
  expect(run.chapters.map(c => c.duration)).toEqual([1, .25])
  expect(run.purchases.map(p => p.id)).toEqual(['actual'])
  expect(excluded.purchases).toBe(2)
  expect(completeReport).toBe(false)
  expect(run.ending).toBeUndefined()
  expect(JSON.stringify(source)).toBe(before)
  const audit = cadenceAudit(source)
  expect(audit.workload.groups).toBe(1)
  expect(audit.workload.observedFromHours).toBe(1)
  expect(audit.windows.capability4h.every(c => c.coverage === null)).toBe(true)
})

it('uses final report time rather than the last earlier hourly checkpoint', () => {
  const { run, completeReport } = cadenceObservation({ freshSave: true, hours: .35,
    chapters: [{ ward: 1, hours: 0 }, { ward: 2, hours: .35 }], snapshots: [{ hours: .008333 }] })
  expect(run.hours).toBe(.35)
  expect(run.chapters.map(c => c.duration)).toEqual([.35, 0])
  expect(completeReport).toBe(true)
})

it('includes transition windows and retains the shared half-open event boundary', () => {
  const audit = cadenceAudit({ freshSave: true, hours: 1, chapters: [{ ward: 1, hours: 0 }, { ward: 2, hours: .5 }],
    valuablePurchases: [600, 1200, 2400, 3000].map(t => ({ t, method: 'research', id: String(t) })),
    configurations: [], capabilities: [], resets: [] })
  expect(audit.windows.growth10m.map(c => c.windows)).toEqual([30, 21])
  expect(audit.windows.growth10m[0].crossingChapter).toBe(9)
  expect(audit.windows.growth10m[0].coverage).toBeLessThan(1)
})

it('refuses logs without a real time or with corrupt event timing', () => {
  expect(() => cadenceObservation({ stages: [{ ward: 1, hours: 0 }] })).toThrow('actual cadence observation')
  expect(() => cadenceObservation({ hours: 1, chapters: [{ ward: 1, hours: 2 }] })).toThrow('actual cadence observation')
  expect(() => cadenceObservation({ hours: 1, chapters: [{ ward: 1, hours: 0 }], purchases: [{ t: NaN }] }))
    .toThrow('Invalid cadence event time')
})
