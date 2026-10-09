import { describe, expect, it, vi } from 'vitest'
import { measurePerformance, observePerformance, PerformanceBoundary, InteractionPerformanceWindow, measureMainThread, mainThreadPerformance } from '../src/core/performance'

describe('performance boundary warning', () => {
  it('ignores ordinary frame rates and a single moderate hitch', () => {
    const b = new PerformanceBoundary()
    for (let i = 0; i < 30; i++) expect(b.sample({ source: 'frame', ms: 33, at: i * 33 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 400, at: 2000 })).toBe(false)
    expect(b.sample({ source: 'render', ms: 300, at: 2600 })).toBe(false)
  })
  it('ignores solves and detects repeated foreground stalls', () => {
    const b = new PerformanceBoundary()
    expect(b.sample({ source: 'solve', ms: 400, at: 1000 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 450, at: 1100 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 400, at: 2000 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 450, at: 3000 })).toBe(true)
    expect(b.sample({ source: 'solve', ms: 5000, at: 4000 })).toBe(false)
  })
  it('forgets isolated stalls outside the window', () => {
    const b = new PerformanceBoundary()
    for (const at of [1000, 12000, 23000]) expect(b.sample({ source: 'frame', ms: 400, at })).toBe(false)
  })
  it('warns on a single severe foreground stall and cools down after confirmation', () => {
    for (const source of ['frame'] as const) {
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

describe('loading and interaction separation', () => {
  it('never interprets worker or synchronous solve duration as a missed frame', () => {
    const b = new PerformanceBoundary()
    for (const source of ['solve', 'render'] as const) for (const at of [1000, 2000, 3000])
      expect(b.sample({ source, ms: 120000, at })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 3000, at: 4000, execution: 'background' })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 3000, at: 5000 })).toBe(true)
  })
  it('waits for initial readiness, clears loading samples, then retains monitoring across edits', () => {
    const w = new InteractionPerformanceWindow()
    w.update('a', false, 0); w.activity(100); expect(w.allows(200)).toBe(false)
    w.update('a', true, 1000); w.update('a', false, 2000)
    w.update('a', true, 3000); w.update('a', true, 4999); expect(w.allows(4999)).toBe(false)
    w.update('a', true, 5000); w.activity(5000); expect(w.allows(5000)).toBe(true)
    w.update('a', false, 5200); expect(w.allows(5200)).toBe(true)
    expect(w.allows(10001)).toBe(false)
    w.update('b', true, 10002); w.activity(10003); expect(w.allows(10003)).toBe(false)
  })
  it('discarding transition samples preserves the acknowledgement cooldown', () => {
    const b = new PerformanceBoundary(); b.acknowledge(1000); b.discard()
    expect(b.sample({ source: 'frame', ms: 2000, at: 3000 })).toBe(false)
    expect(b.sample({ source: 'frame', ms: 2000, at: 61000 })).toBe(true)
  })
  it('records slow main-thread stages without emitting warnings, preserving return values and errors', () => {
    vi.stubGlobal('document', {})
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0), seen = vi.fn()
    const off = observePerformance(seen); seen.mockClear()
    expect(measureMainThread('result', () => { clock.mockReturnValue(20); return 42 })).toBe(42)
    expect(mainThreadPerformance().at(-1)?.stage).toBe('result')
    const copy = mainThreadPerformance(); copy.at(-1)!.ms = -1
    expect(mainThreadPerformance().at(-1)?.ms).toBe(20)
    expect(() => measureMainThread('snap', () => { clock.mockReturnValue(50); throw Error('test') })).toThrow('test')
    expect(seen).not.toHaveBeenCalled(); off(); clock.mockRestore(); vi.unstubAllGlobals()
  })
})
