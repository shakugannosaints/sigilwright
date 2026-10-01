import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { STAR_PAIRS } from '../src/content/primitives/shapes'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { analyze, defaultContext } from '../src/core/sigil/analyze'

const star = () => R.primitives.must('star')
describe('star tool variants', () => {
  it('every offered {n/k} survives creation and normalisation', () => {
    for (const [n, k] of STAR_PAIRS) {
      const p = star().create({ x: 0, y: 0 }, { x: 0, y: 0.8 }, { defaultSize: 0.5, variant: { n, k } })
      const doc = addShape(emptyDoc(), 'star', p).doc
      expect(doc.shapes[0].p.n, `${n}/${k}`).toBe(n)
      expect(doc.shapes[0].p.k, `${n}/${k}`).toBe(k)
    }
  })
  it('{6/2} draws the hexagram: six edges forming two crossed triangles', () => {
    const g = star().geom({ cx: 0, cy: 0, R: 1, rot: Math.PI / 2, n: 6, k: 2 })
    expect(g.curves!.length).toBe(6)
    for (const c of g.curves!) {
      if (c.t !== 'seg') throw new Error('segment expected')
      expect(Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y)).toBeCloseTo(Math.sqrt(3), 9)
    }
    // Inner hexagon sits at R/√3.
    for (const q of g.star!.inner) expect(Math.hypot(q.x, q.y)).toBeCloseTo(1 / Math.sqrt(3), 9)
  })
  it('a {6/2} star analyses cleanly at the ward', () => {
    const d = addShape(emptyDoc(), 'star', { cx: 0, cy: 0, R: 0.9, rot: Math.PI / 2, n: 6, k: 2 }).doc
    expect(() => analyze(d, defaultContext({ wardTier: 6, capacity: 200, precision: 0.02 }))).not.toThrow()
  })
})
