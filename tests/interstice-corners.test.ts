import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { contour, covered, INK_EPS, sameContour } from '../src/core/geometry/contour'
import { findInterstices, findIntersticesUncached } from '../src/content/rules/chapter2'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures } from '../src/core/sigil/features'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { polygonIdentity as geometry } from './fixtures/proven-interstices'

const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .001 })
const polygon = (prim = 'tri', r = .6, rot = 0) => R.primitives.must(prim).geom({ cx: 0, cy: 0, R: r, rot })
function outline(prim = 'tri', split = false, r = .6, rot = 0, gap = 0) {
  let d = emptyDoc()
  for (const [i, c] of polygon(prim, r, rot).curves.entries()) if (c.t === 'seg') {
    const mid = { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 }
    const start = gap && i === 0 ? { x: c.a.x + gap * (c.b.x - c.a.x), y: c.a.y + gap * (c.b.y - c.a.y) } : c.a
    for (const [a, b] of split ? [[c.b, mid], [mid, start]] : [[c.b, start]])
      d = addShape(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
  }
  return d
}
const found = (doc: SigilDoc) => findInterstices(buildFeatures(doc, ctx), [3, 4, 6])

describe('straight corners and complete interstice ink', () => {
  it.each(['tri', 'square', 'hex'])('retains one %s boundary across direction, subdivision and scale changes', prim => {
    for (const r of [.01, .3, .9]) for (const rot of [0, .29, -.29]) {
      const direct = found(outline(prim, false, r, rot)), split = found(outline(prim, true, r, rot))
      expect(direct).toHaveLength(1)
      expect(geometry(split)).toEqual(geometry(direct))
      const reversed = outline(prim, true, r, rot)
      reversed.shapes.reverse()
      for (const s of reversed.shapes) [s.p.x1, s.p.x2, s.p.y1, s.p.y2] = [s.p.x2, s.p.x1, s.p.y2, s.p.y1]
      expect(geometry(found(reversed))).toEqual(geometry(direct))
    }
  })

  it.each([.00001, .0001, .001])('does not close a physical gap using regularity tolerance (%s)', gap => {
    expect(found(outline('tri', false, .6, .13, gap))).toEqual([])
    expect(found(outline('tri', true, .6, .13, gap))).toEqual([])
  })

  it('retains real native corners when other curves contact the edges', () => {
    let d = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc
    const vertices = polygon('tri', .8).vertices
    for (const v of vertices) d = addShape(d, 'circle', { cx: v.x - .03, cy: v.y, r: .0305 }).doc
    const f = buildFeatures(d, ctx)
    // These global hints are deliberately displaced; none proves a new straight turn.
    f.points = vertices.map(p => ({ p: { x: p.x + .0015, y: p.y - .0005 }, ids: ['s1', 's2'] }))
    expect(findInterstices(f, [3])).toEqual([])
    expect(findIntersticesUncached({ ...f, points: [] }, [3])).toEqual([])
  })

  it('finds crossings inside a single star object just as in separate strokes', () => {
    const p = { cx: 0, cy: 0, R: .8, rot: .19, n: 8, k: 3 }
    const d = addShape(emptyDoc(), 'star', p).doc
    let strokes = emptyDoc()
    for (const c of R.primitives.must('star').geom(p).curves) if (c.t === 'seg')
      strokes = addShape(strokes, 'segment', { x1: c.b.x, y1: c.b.y, x2: c.a.x, y2: c.a.y }).doc
    const whole = found(d), pieces = found(strokes)
    // Alternate chord supports enclose two differently rotated central squares.
    const radius = .8 * Math.cos(3 * Math.PI / 8) / Math.cos(Math.PI / 4)
    expect(whole.filter(g => g.sides === 4 && Math.hypot(g.center.x, g.center.y) < 1e-8 && Math.abs(g.r - radius) < 1e-8)).toHaveLength(2)
    expect(geometry(whole)).toEqual(geometry(pieces))
    const ink = R.primitives.must('star').geom(p).curves
    for (const poly of whole) for (const [i, a] of poly.vertices.entries())
      expect(covered({ t: 'seg', a, b: poly.vertices[(i + 1) % poly.sides] }, ink, INK_EPS)).toBe(true)
  })

  it('deduplicates a drawn contour exactly while preserving a distinct nearby contour', () => {
    const p = { cx: 0, cy: 0, R: .6, rot: .1 }
    let d = addShape(outline('tri', true, .6, .1), 'tri', p).doc
    expect(found(d)).toEqual([])
    for (const c of polygon('tri', .6, .1005).curves) if (c.t === 'seg')
      d = addShape(d, 'segment', { x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y }).doc
    const all = found(d), ink = contour(polygon('tri', .6, .1005).curves)
    expect(all.some(g => sameContour(ink, contour(g.vertices.map((a, i) => ({ t: 'seg', a, b: g.vertices[(i + 1) % g.sides] }))), INK_EPS))).toBe(true)
    expect(analyze(d, { ...ctx, ruleState: id => id === 'core.interstice' ? 'unknown' : 'mastered' }).cores.every(c => c.core.rule !== 'core.interstice')).toBe(true)
  })
})
