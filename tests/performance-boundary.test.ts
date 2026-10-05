import { describe, expect, it, vi } from 'vitest'
import { measurePerformance, observePerformance, PerformanceBoundary } from '../src/core/performance'

describe('performance boundary warning', () => {
  it('ignores ordinary frame rates and a single moderate hitch', () => {
    const b = new PerformanceBoundary()
    for (let i = 0; i < 30; i++) expect(b.sample({ source: 'frame', ms: 33, at: i * 33 })).toBe(false)
    expect(b.sample({ source: 'solve', ms: 400, at: 2000 })).toBe(false)
    expect(b.sample({ source: 'render', ms: 300, at: 2600 })).toBe(false)
  })
  it('deduplicates solve/frame signals and detects repeated stalls', () => {
    const b = new PerformanceBoundary()
    expect(b.sample({ source: 'solve', ms: 400, at: 1000 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 450, at: 1100 })).toBe(false)
    expect(b.sample({ source: 'solve', ms: 400, at: 2000 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 450, at: 3000 })).toBe(true)
    expect(b.sample({ source: 'solve', ms: 5000, at: 4000 })).toBe(false)
  })
  it('forgets isolated stalls outside the window', () => {
    const b = new PerformanceBoundary()
    for (const at of [1000, 12000, 23000]) expect(b.sample({ source: 'solve', ms: 400, at })).toBe(false)
  })
  it('warns on a single severe solve or render and cools down after confirmation', () => {
    for (const source of ['solve', 'render', 'frame'] as const) {
      const b = new PerformanceBoundary()
      expect(b.sample({ source, ms: 2500, at: 1000 })).toBe(true)
      b.acknowledge(2000)
      expect(b.sample({ source, ms: 2500, at: 61000 })).toBe(false)
      expect(b.sample({ source, ms: 2500, at: 62000 })).toBe(true)
    }
  })
  it('returns work results and preserves thrown errors', () => {
    expect(measurePerformance('solve', () => 42)).toBe(42)
    expect(() => measurePerformance('solve', () => { throw new Error('failed') })).toThrow('failed')
    const off = observePerformance(() => {})
    off()
    expect(measurePerformance('solve', () => 'ready')).toBe('ready')
  })
  it('measures recursive solves once and keeps listener failures out of game logic', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0)
    const seen = vi.fn()
    const off = observePerformance(seen)
    const offBroken = observePerformance(() => { throw new Error('monitor') })
    seen.mockClear()
    expect(measurePerformance('solve', () => measurePerformance('solve', () => {
      clock.mockReturnValue(2000)
      return 42
    }))).toBe(42)
    expect(seen).toHaveBeenCalledTimes(1)
    expect(seen).toHaveBeenCalledWith({ source: 'solve', ms: 2000, at: 2000 })
    off(); offBroken(); clock.mockRestore()
  })
})
