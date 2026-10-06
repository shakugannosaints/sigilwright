import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesign } from '../src/core/save/save'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { findResonance, resonanceSteps } from '../src/core/sigil/resonance'
import { modValue } from '../src/core/stats/stats'
import { boundaryIndex, coreBoundary } from '../src/core/geometry/entities'
import { covered } from '../src/core/geometry/contour'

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
    // Complete shared paths also prove additional redundant sources. Every
    // removed stroke below must have physical or existing near-copy evidence.
    expect(a.shapesActive).toBeLessThanOrEqual(547)
    const retained = a.features.active.flatMap(s => s.geom.curves)
    for (const s of a.features.shapes.filter(s => s.reason === 'merged'))
      expect(s.geom.curves.every(c => covered(c, retained, a.features.tol)) || a.features.active.some(t =>
        t.prim === s.prim && R.primitives.must(s.prim).same(a.features.src.get(t.id)!.p,
          doc.shapes.find(t => t.id === s.id)!.p, a.features.tol)), s.id).toBe(true)
    // Repeated physical ink cannot change licensed core rewards or geometric
    // multipliers. Source costs retain the largest near-copy load, so deleting
    // those editing objects may still change overload efficiency slightly.
    const unique = { ...doc, shapes: doc.shapes.filter(s => a.features.byId.get(s.id)?.active) }
    const b = analyze(unique, g.ctx())
    expect(b.cores.map(k => [k.core.rule, k.value, k.muls])).toEqual(a.cores.map(k => [k.core.rule, k.value, k.muls]))
    expect(b.factors).toEqual(a.factors)
    expect(b.junctions).toBe(a.junctions)
    const line = a.lines.find(l => l.rule === 'st.concur')!
    const index = boundaryIndex(a.features)
    const triangles = new Set(index.polygons.filter(s => s.polygon!.axes.length > 0).map(s => s.id))
    const participating = new Set(a.features.points.flatMap(j => {
      const members = (j.geometryIds ?? j.ids).filter(id => triangles.has(id))
      return members.length >= 3 ? members : []
    }))
    expect(line.count).toBe(a.cores.filter(c => participating.has(coreBoundary(a.features, c.core, index)?.id ?? '')).length)
    // A derived core can use its own complete triangle, but cannot inherit a
    // contributor's unrelated concurrence merely through its source IDs.
    for (const c of a.cores.filter(c => c.muls.some(m => m.rule === 'st.concur')))
      expect(participating.has(coreBoundary(a.features, c.core, index)?.id ?? '')).toBe(true)
    expect(line.points.length).toBe(a.features.points.filter(j => (j.geometryIds ?? j.ids).filter(id => triangles.has(id)).length >= 3).length)
    expect(line.points.length).toBeGreaterThan(5000)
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
