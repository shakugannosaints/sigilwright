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
import { distToCurve } from '../src/core/geometry/intersect'
import { concurrences } from '../src/content/rules/chapter6'
import type { Curve, Junction } from '../src/core/sigil/types'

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
    const proved = concurrences(a.features)
    const participating = new Set(proved.per.keys())
    expect(line.count).toBe(a.cores.filter(c => participating.has(coreBoundary(a.features, c.core, index)?.id ?? '')).length)
    // A derived core can use its own complete triangle, but cannot inherit a
    // contributor's unrelated concurrence merely through its source IDs.
    for (const c of a.cores.filter(c => c.muls.some(m => m.rule === 'st.concur')))
      expect(participating.has(coreBoundary(a.features, c.core, index)?.id ?? '')).toBe(true)
    expect(line.points).toEqual(proved.points)
    // Outline membership alone is insufficient. Independently check that every
    // highlighted point lies on three nonparallel edges of different triangles.
    const junctions = new Map(a.features.points.map(j => [j.p, j]))
    const triangles = new Map(index.polygons.filter(s => s.polygon!.axes.length > 0).map(s => [s.id, s]))
    const witness = (j: Junction) => {
      const edges = (j.geometryIds ?? j.ids).flatMap(id => (triangles.get(id)?.geom.curves ?? [])
        .filter((c): c is Extract<Curve, { t: 'seg' }> => c.t === 'seg' && distToCurve(j.p, c) <= 1e-6)
        .map(c => ({ id, c })))
      const distinct = (a: typeof edges[number], b: typeof edges[number]) => {
        const ax = a.c.b.x - a.c.a.x, ay = a.c.b.y - a.c.a.y
        const bx = b.c.b.x - b.c.a.x, by = b.c.b.y - b.c.a.y
        return a.id !== b.id && Math.abs(ax * by - ay * bx) > 1e-9 * Math.hypot(ax, ay) * Math.hypot(bx, by)
      }
      return edges.some((a, i) => edges.slice(i + 1).some((b, k) => distinct(a, b) &&
        edges.slice(i + k + 2).some(c => distinct(a, c) && distinct(b, c))))
    }
    expect(line.points.every(p => witness(junctions.get(p)!))).toBe(true)
    expect(line.points.length).toBeGreaterThan(3000)
    expect(new Set(line.points).size).toBe(line.points.length)
    expect(a.named.some(n => n.id === 'named.gauss')).toBe(false)
  }, 60000)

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
