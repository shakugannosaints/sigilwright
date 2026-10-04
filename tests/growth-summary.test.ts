import { describe, expect, it } from 'vitest'
import { RecentGrowth } from '../src/ui/codex/recentGrowth'

describe('recent investment summary', () => {
  it('counts every changed upgrade from an aggregate event, without recounting later events', () => {
    const log = new RecentGrowth({ a: 2, b: 3 }, {})
    log.observe(1, { a: 4, b: 8, c: 1 }, {})
    expect(log.totals(1)).toEqual({ levels: 8, research: 0 })
    log.observe(1, { a: 4, b: 8, c: 1 }, {})
    expect(log.totals(1).levels).toBe(8)
    log.observe(2, { a: 5, b: 8, c: 1 }, {})
    expect(log.totals(2).levels).toBe(9)
  })
  it('excludes learned rebuilding even when the panel opens just after reset', () => {
    const log = new RecentGrowth({ a: 0 }, {}, { a: 750 })
    log.observe(1, { a: 749 }, {}, { a: 750 })
    log.observe(2, { a: 750 }, {}, { a: 750 })
    expect(log.totals(2).levels).toBe(0)
    log.observe(3, { a: 751 }, {}, { a: 750 })
    expect(log.totals(3).levels).toBe(1)
  })
  it('keeps paid high-water marks through clearing, restoration and a mixed restoration/new purchase', () => {
    const log = new RecentGrowth({ a: 10 }, {})
    log.observe(1, { a: 12 }, {})
    log.observe(2, {}, {}, { a: 12 })
    log.observe(3, { a: 13 }, {}, { a: 12 })
    expect(log.totals(3)).toEqual({ levels: 3, research: 0 })
  })
  it('counts real research grades and one-off research across combined events', () => {
    const log = new RecentGrowth({}, { course: 2 })
    log.observe(1, {}, { course: 5, tool: 1 })
    log.observe(1, {}, { course: 5, tool: 1 })
    expect(log.totals(1)).toEqual({ levels: 0, research: 4 })
  })
  it('expires after a quiet five minutes and still remembers paid grades', () => {
    const log = new RecentGrowth({}, {})
    log.observe(10, { a: 1 }, {})
    log.observe(100, { a: 2 }, {})
    expect(log.totals(309).levels).toBe(2)
    expect(log.totals(310).levels).toBe(1)
    expect(log.totals(400).levels).toBe(0)
    log.observe(500, { a: 1 }, {})
    expect(log.totals(500).levels).toBe(0)
    log.observe(501, { a: 3 }, {})
    expect(log.totals(501).levels).toBe(1)
  })
})
