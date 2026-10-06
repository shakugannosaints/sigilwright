import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { intersect } from '../src/core/geometry/intersect'
import { cross, dist, sub, type V2 } from '../src/core/math/vec'
import { STAR_PAIRS } from '../src/content/primitives/shapes'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

// Independent boundary oracle: the central face lies on the center's side of
// every drawn chord; its corners are intersections of the actual segments.
function centralFace(n: number, k: number, rot: number, cx: number, cy: number) {
  const g = R.primitives.must('star').geom({ n, k, rot, cx, cy, R: .8 })
  const center = { x: cx, y: cy }
  const inside = (p: V2) => g.curves.every(c => {
    if (c.t !== 'seg') throw new Error('expected a star chord')
    const edge = sub(c.b, c.a)
    return cross(edge, sub(p, c.a)) * Math.sign(cross(edge, sub(center, c.a))) >= -1e-10
  })
  const corners: V2[] = []
  for (let i = 0; i < g.curves.length; i++) for (let j = i + 1; j < g.curves.length; j++) {
    for (const p of intersect(g.curves[i], g.curves[j], 1e-9)) {
      if (inside(p) && !corners.some(q => dist(p, q) < 1e-8)) corners.push(p)
    }
  }
  return { g, corners, inside }
}

describe('starglow central boundary', () => {
  it('uses the innermost chord intersection ring for every star variant', () => {
    for (const [n, k] of STAR_PAIRS) for (const rot of [0, .37]) {
      const { g, corners } = centralFace(n, k, rot, .03, -.04)
      expect(corners.length, `${n}/${k}`).toBe(n)
      for (const p of g.star!.inner) {
        expect(Math.min(...corners.map(q => dist(p, q))), `${n}/${k}`).toBeLessThan(1e-8)
      }
    }
  })

  it('rejects cores crossing the central face of seven and eight point stars', () => {
    const ctx = defaultContext({ wardTier: 4, capacity: 200, precision: .02 })
    for (const [n, radius] of [[7, .24], [8, .36]]) {
      let d = addShape(emptyDoc(), 'star', { n, k: 3, R: .8, rot: 0, cx: 0, cy: 0 }).doc
      d = addShape(d, 'hex', { R: radius, rot: 0, cx: 0, cy: 0 }).doc
      const a = analyze(d, ctx)
      const core = a.cores.find(c => c.core.shapeIds.includes(d.shapes[1].id))!
      const { inside } = centralFace(n, 3, 0, 0, 0)
      expect(core.core.vertices.every(inside)).toBe(false)
      expect(core.muls.some(m => m.rule === 'st.starglow'), `${n}/3`).toBe(false)
    }
  })

  it('includes exact central boundary corners for rotated and translated stars', () => {
    const ctx = defaultContext({ wardTier: 4, capacity: 200, precision: .02 })
    for (const [n, k] of STAR_PAIRS) {
      const rot = .37, cx = .03, cy = -.04
      const { corners } = centralFace(n, k, rot, cx, cy)
      let d = addShape(emptyDoc(), 'star', { n, k, R: .8, rot, cx, cy }).doc
      for (const p of corners) d = addShape(d, 'segment', { x1: cx, y1: cy, x2: p.x, y2: p.y }).doc
      const core = analyze(d, ctx).cores.find(c => c.core.kind === 'spokes')!
      expect(core.muls.find(m => m.rule === 'st.starglow')?.mul, `${n}/${k}`).toBeCloseTo(1 + .1 * n)
    }
  })
})
