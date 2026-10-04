import { describe, expect, it } from 'vitest'
import { cadenceWindows } from '../tools/audits/v3-cadence-windows.mjs'

describe('campaign cadence across chapter boundaries', () => {
  const chapters = [{ ward: 1, hours: 0, duration: .5 }, { ward: 2, hours: .5, duration: .5 }]
  it('keeps transition windows instead of hiding a chapter-end growth gap', () => {
    const rows = cadenceWindows([600, 1200, 2400, 3000], 600, chapters, 1)
    expect(rows.map(r => r.windows)).toEqual([30, 21])
    expect(rows[0].crossingChapter).toBe(9)
    expect(rows[0].occupied).toBe(20)
    expect(rows[0].coverage).toBeLessThan(1)
  })
  it('assigns windows by their start and excludes an event at the right edge', () => {
    const rows = cadenceWindows([600], 600, [{ ward: 1, hours: 0, duration: 1 / 6 }], 1 / 6)
    expect(rows[0].windows).toBe(1)
    expect(rows[0].occupied).toBe(0)
  })
  it('does not count unavailable observation time in a resumed run', () => {
    const rows = cadenceWindows([1800, 2400, 3000], 600, chapters, 1, .5)
    expect(rows[0].windows).toBe(0)
    expect(rows[0].coverage).toBeNull()
    expect(rows[1].windows).toBe(21)
    expect(rows[1].occupied).toBe(21)
  })
  it('handles unordered repeated events without changing the input', () => {
    const events = [3000, 600, 600, 1200, 2400], before = [...events]
    expect(cadenceWindows(events, 600, chapters, 1)).toEqual(cadenceWindows([600, 1200, 2400, 3000], 600, chapters, 1))
    expect(events).toEqual(before)
  })
  it('marks chapters shorter than the requested window as unobserved when the run is too short', () => {
    expect(cadenceWindows([], 600, [{ ward: 1, hours: 0, duration: .1 }], .1)[0].coverage).toBeNull()
    expect(() => cadenceWindows([NaN], 600, chapters, 1)).toThrow('Invalid cadence event time')
  })
})
