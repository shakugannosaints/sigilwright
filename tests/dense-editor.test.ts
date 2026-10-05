import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesign } from '../src/core/save/save'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { findResonance, resonanceSteps } from '../src/core/sigil/resonance'
import { modValue } from '../src/core/stats/stats'

describe('dense editor diagnostics', () => {
  it('merges repeated ink before scoring and shares each junction once in its highlight overlay', () => {
    const g = new Game(); g.state.ward = 6
    g.state.research = R.research.all().map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.invalidate()
    // Freeze capacity independently of concurrent progression calibration.
    g.ctx().capacity = 8
    // Isolate geometry/dedup from the chapter III–VI mastery reward policy.
    const tunes = g.modifiers().filter(m => m.stat.startsWith('tune.') && !m.source.startsWith('mastery.'))
    g.ctx().tune = (key, fallback) => (fallback + tunes.filter(m => m.stat === `tune.${key}` && m.op === 'add').reduce((n, m) => n + modValue(m).toNumber(), 0))
      * tunes.filter(m => m.stat === `tune.${key}` && m.op === 'mul').reduce((n, m) => n * modValue(m).toNumber(), 1)
    const { doc } = importDesign(readFileSync(new URL('./fixtures/dense-editor-code.txt', import.meta.url), 'utf8').trim())
    const a = g.analyzeDoc(doc)
    expect(doc.shapes).toHaveLength(755)
    // 146 equivalent isosceles outlines used different apex parameters. They
    // remain in the editable document but cannot produce duplicate rule hits.
    expect(a.shapesActive).toBe(547)
    // Physical symmetry, all isosceles axes and mixed-tool concurrences now
    // participate; core types and base values remain unchanged.
    expect(a.total).toBeCloseTo(542.5112194380621, 8)
    const line = a.lines.find(l => l.rule === 'st.concur')!
    expect(line.count).toBe(1279)
    expect(line.points).toHaveLength(5092)
    expect(new Set(line.points).size).toBe(line.points.length)
    expect(a.named.some(n => n.id === 'named.gauss')).toBe(false)
  }, 15000)

  it('recognizes hidden names normally but excludes them from every diagnostic pass', () => {
    const def = R.named.must('named.gauss'), doc = def.sample!(), ctx = defaultContext({ wardTier: 6 })
    const a = analyze(doc, ctx)
    expect(a.named.some(n => n.id === def.id)).toBe(true)
    const detect = vi.spyOn(def, 'detect')
    try {
      const expected = findResonance(doc, ctx, { ...a, named: [] })
      const work = resonanceSteps(doc, ctx, { ...a, named: [] })
      let step = work.next()
      expect(step.done).toBe(false)
      while (!step.done) step = work.next()
      expect(step.value).toEqual(expected)
      expect(detect).not.toHaveBeenCalled()
    } finally { detect.mockRestore() }
  })
})
