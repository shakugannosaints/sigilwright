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
  it('acquires midpoints near centers and vertices at multiple display scales', () => {
    // 14 screen pixels expressed in world units at different zoom levels.
    for (const unitsPerPixel of [.001, .003, .01]) {
      const radius = 14 * unitsPerPixel
      let d = addShape(emptyDoc(), 'segment', { x1: -.4, y1: radius * .6, x2: .4, y2: radius * .6 }).doc
      d = addShape(d, 'circle', { cx: radius * .5, cy: radius * .6, r: .2 }).doc
      const idx = buildSnapIndex(d), mid = idx.midpoints[0]
      const prev = { p: { x: 0, y: 0 }, kind: 'center' as const }
      for (const old of [undefined, prev]) {
        const hit = snapPoint(mid, idx, { radius, angles: [], prev: old })
        expect(hit.kind).toBe('mid')
        expect(hit.p).toEqual(mid)
        const move = snapMove([{ x: 0, y: 0 }], mid, idx, radius, old ? { key: 0, snap: old } : undefined)
        expect(move.hit?.snap.kind).toBe('mid')
        expect(move.d).toEqual(mid)
      }
      const small = addShape(emptyDoc(), 'segment', { x1: .4 - radius * .4, y1: .4, x2: .4 + radius * .4, y2: .4 }).doc
      const smallIdx = buildSnapIndex(small), target = smallIdx.midpoints[0]
      expect(snapPoint(target, smallIdx, { radius, angles: [] }).kind).toBe('mid')
      const oldVertex = { p: smallIdx.vertices[4], kind: 'vertex' as const }
      expect(snapPoint(target, smallIdx, { radius, angles: [], prev: oldVertex }).kind).toBe('mid')
      // Even equal-priority point targets switch to the closer physical point.
      const oldMid = { p: { x: target.x + radius * .5, y: target.y }, kind: 'mid' as const }
      expect(snapMove([{ x: 0, y: 0 }], target, smallIdx, radius, { key: 0, snap: oldMid }).hit?.snap.p).toEqual(target)
    }
  })

  it('uses the closest moving key and keeps a point over continuous curve tracking', () => {
    const d = addShape(emptyDoc(), 'segment', { x1: -.3, y1: .1, x2: .3, y2: .1 }).doc
    const idx = buildSnapIndex(d), radius = .03
    const move = snapMove([{ x: .02, y: 0 }, { x: .001, y: .1 }], { x: 0, y: 0 }, idx, radius)
    expect(move.hit?.key).toBe(1)
    expect(move.hit?.snap.kind).toBe('mid')
    const mid = idx.midpoints[0], old = { key: 0, snap: { p: mid, kind: 'mid' as const } }
    expect(snapMove([{ x: 0, y: 0 }], mid, idx, radius, { key: 0, snap: { p: mid, kind: 'curve' } }).hit?.snap.kind).toBe('mid')
    const held = snapMove([{ x: 0, y: 0 }], { x: .04, y: .1 }, idx, radius, old)
    expect(held.hit).toEqual(old)
    const released = snapMove([{ x: 0, y: 0 }], { x: .06, y: .1 }, idx, radius, old)
    expect(released.hit?.snap.kind).toBe('curve')
  })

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
      // A wider acquisition area must not let another center/vertex steal
      // the midpoint directly under the pointer.
      expect(snapPoint(mid, idx, { radius: .6, angles: [] }).kind).toBe('mid')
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

  it('keeps intersection candidates within the endpoint tolerance of a segment', () => {
    const crossing = { x: .20005, y: .1 }
    for (const [x1, x2] of [[-.3, .2], [.2, -.3]]) {
      let doc = addShape(emptyDoc(), 'segment', { x1, y1: crossing.y, x2, y2: crossing.y }).doc
      doc = addShape(doc, 'segment', { x1: crossing.x, y1: -.2, x2: crossing.x, y2: .3 }).doc
      const hits = [...buildSnapIndex(doc).intersections!(crossing, 1e-6)]
      expect(hits.some(hit => dist(hit, crossing) < 1e-12)).toBe(true)
    }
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
