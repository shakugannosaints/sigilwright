import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesign } from '../src/core/save/save'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { findResonance, resonanceSteps } from '../src/core/sigil/resonance'
import { modValue } from '../src/core/stats/stats'
import { polygonFacts } from '../src/core/geometry/facts'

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
    // Repeated physical ink cannot change settled quality. Keep this geometric
    // invariant independent of research prices and evolving rule eligibility.
    const unique = { ...doc, shapes: doc.shapes.filter(s => a.features.byId.get(s.id)?.active) }
    expect(analyze(unique, g.ctx()).total).toBeCloseTo(a.total, 8)
    const line = a.lines.find(l => l.rule === 'st.concur')!
    const triangles = new Set(a.features.active.filter(s => (polygonFacts(s.geom, a.features.tol)?.axes.length ?? 0) > 0).map(s => s.id))
    const participating = new Set(a.features.points.flatMap(j => {
      const members = j.ids.filter(id => triangles.has(id))
      return members.length >= 3 ? members : []
    }))
    expect(line.count).toBe(a.cores.filter(c => c.core.sourceShapeId && participating.has(c.core.sourceShapeId)).length)
    expect(a.cores.filter(c => c.core.kind === 'derived').every(c => !c.muls.some(m => m.rule === 'st.concur'))).toBe(true)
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
