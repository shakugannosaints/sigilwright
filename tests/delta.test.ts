import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { designDelta, fmtP, pctDelta } from '../src/ui/studio/delta'

const P = Math.PI
describe('since-last-save diff (R6 · B1)', () => {
  const g = new Game(newState())
  const tri = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.5, rot: P / 2 }).doc
  const triCirc = addShape(tri, 'circle', { cx: 0, cy: 0, r: 0.5 }).doc

  it('reports no change for an identical design', () => {
    const a = g.analyzeDoc(tri)
    expect(designDelta(a, g.analyzeDoc(tri)).same).toBe(true)
  })

  it('reports P rise, load change and the gained rule', () => {
    const d = designDelta(g.analyzeDoc(tri), g.analyzeDoc(triCirc))
    expect(d.same).toBe(false)
    expect(d.pb).toBeGreaterThan(d.pa)
    expect(d.lb).toBeGreaterThan(d.la)
    expect(d.added.length).toBeGreaterThan(0)
    expect(d.lost).toEqual([])
    expect(d.pct.startsWith('+')).toBe(true)
  })

  it('reports lost rules when going back', () => {
    const d = designDelta(g.analyzeDoc(triCirc), g.analyzeDoc(tri))
    expect(d.lost.length).toBeGreaterThan(0)
    expect(d.pct.startsWith('-')).toBe(true)
  })

  it('formats P and percentages compactly', () => {
    expect(fmtP(0.1234, 'standard')).toBe('0.123')
    expect(fmtP(123.45, 'standard')).toBe('123.5')
    expect(pctDelta(1, 1.333)).toBe('+33.3%')
    expect(pctDelta(2, 1)).toBe('-50.0%')
    expect(pctDelta(0, 1)).toBe('新增')
  })

  it('keeps small nonzero quality visible', () => {
    expect(fmtP(0.0001234, 'scientific')).toBe('1.2e-4')
    expect(fmtP(1e-100, 'standard')).not.toBe('0.000')
    expect(fmtP(0, 'standard')).toBe('0.000')
  })

  it('distinguishes roundoff, small real changes and almost total loss', () => {
    expect(pctDelta(7.17, 7.17 - 1e-15)).toBe('±0%')
    expect(pctDelta(1, 1.0000001)).toBe('+1.0e-5%')
    expect(pctDelta(1, 0.9999999)).toBe('-1.0e-5%')
    expect(pctDelta(250.3, .021)).toBe('-99.99%')
    expect(pctDelta(1, '1e-1000')).toBe('>-100%')
    expect(pctDelta(1, 0)).toBe('-100%')
    expect(pctDelta(0, 0)).toBe('±0%')
    expect(pctDelta(NaN, 1)).toBe('—')
    expect(pctDelta(1, Infinity)).toBe('—')
  })

  it('does not hide a relative quality change below the old absolute threshold', () => {
    const a = g.analyzeDoc(tri), tiny = { ...a, total: 1e-12 }
    expect(designDelta(tiny, { ...tiny, total: 2e-12 }).same).toBe(false)
    expect(designDelta(tiny, { ...tiny, total: 2e-12 }).pct).toBe('+100%')
  })
})
