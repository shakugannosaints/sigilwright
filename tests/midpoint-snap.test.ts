import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { dist } from '../src/core/math/vec'
import { distToCurve } from '../src/core/geometry/intersect'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params } from '../src/core/sigil/types'
import { buildSnapIndex, snapMove, snapPoint } from '../src/ui/studio/snap'
import zh from '../src/i18n/zh-CN.json'
import { t } from '../src/i18n'

const options = { radius: .004, angles: [] }
const cases: [string, Params][] = [
  ['segment', { x1: -.6, y1: .4, x2: .4, y2: .6 }],
  ...['tri', 'square', 'pent', 'hex'].map(prim => [prim, { cx: .1, cy: .1, R: .5, rot: .23 }] as [string, Params]),
  ['itri', { ax: .1, ay: .6, h: .7, w: .3, rot: -Math.PI / 2 }],
  ['star', { cx: .1, cy: .1, R: .5, rot: .23, n: 5, k: 2 }],
]

describe('midpoint targets and labels', () => {
  for (const [prim, p] of cases) it(`${prim} exposes every straight edge midpoint with the correct label`, () => {
    const d = addShape(emptyDoc(), prim, p).doc, g = R.primitives.must(prim).geom(d.shapes[0].p), idx = buildSnapIndex(d)
    for (const edge of g.curves) {
      if (edge.t !== 'seg') continue
      const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 }
      expect(idx.midpoints.some(q => dist(q, mid) < 1e-9)).toBe(true)
      const hit = snapPoint({ x: mid.x + .001, y: mid.y + .001 }, idx, options)
      expect(hit.kind).toBe('mid')
      expect(dist(hit.p, mid)).toBeLessThan(1e-9)
      expect(t(`snap.${hit.kind}`)).toBe('中点')
    }
  })

  it('preserves midpoint targets for guides, exclusions, dragging and hysteresis', () => {
    const d = addShape(emptyDoc(), 'segment', cases[0][1], { guide: true }).doc, idx = buildSnapIndex(d)
    const mid = idx.midpoints[0], hit = snapPoint(mid, idx, options)
    expect(hit.kind).toBe('mid')
    const held = snapPoint({ x: mid.x, y: mid.y + .006 }, idx, { ...options, prev: hit })
    expect(held).toEqual(hit)
    expect(snapPoint({ x: mid.x, y: mid.y + .012 }, idx, { ...options, prev: hit }).kind).toBe('free')
    const move = snapMove([{ x: 0, y: 0 }], { x: mid.x + .001, y: mid.y + .001 }, idx, options.radius)
    expect(move.hit?.snap.kind).toBe('mid')
    expect(dist(move.d, mid)).toBeLessThan(1e-9)
    expect(buildSnapIndex(d, new Set([d.shapes[0].id])).midpoints).toHaveLength(0)
  })

  it('labels arc halfway points as midpoints without treating sampled segments as separate edges', () => {
    const d = addShape(emptyDoc(), 'arc', { x1: -.4, y1: .2, x2: .4, y2: .2, h: .2 }).doc
    const idx = buildSnapIndex(d)
    expect(idx.midpoints).toHaveLength(1)
    expect(snapPoint({ x: .001, y: .401 }, idx, options).kind).toBe('mid')
  })

  it('labels star crossing points as intersections and centers as centers', () => {
    for (const p of [{ n: 5, k: 2 }, { n: 7, k: 2 }, { n: 7, k: 3 }, { n: 8, k: 3 }]) {
      const d = addShape(emptyDoc(), 'star', { ...p, cx: .1, cy: .1, R: .5, rot: .23 }).doc
      const g = R.primitives.must('star').geom(d.shapes[0].p), idx = buildSnapIndex(d)
      for (const q of g.star!.inner) {
        expect(g.curves.filter(c => distToCurve(q, c) < 1e-9).length).toBeGreaterThanOrEqual(2)
        const hit = snapPoint(q, idx, options)
        expect(hit.kind).toBe('intersection')
        expect(t(`snap.${hit.kind}`)).toBe('交点')
      }
    }
    expect(zh['snap.center']).toBe('中心')
    expect(zh['studio.tool.snap.help']).toContain('中点')
  })
})
