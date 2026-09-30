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
    expect(pctDelta(0, 1)).toBe('+∞')
  })
})
