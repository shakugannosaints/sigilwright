import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { defaultContext } from '../src/core/sigil/analyze'
import { anchoredShapes, buildFeatures, onAnyCurve } from '../src/core/sigil/features'
import { gaussOf, gaussOfUncached } from '../src/content/named/gauss'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import type { Core, FeatureShape } from '../src/core/sigil/types'
import { HARMONIC_RATIOS, EXTRA_RATIOS } from '../src/content/rules/chapter3'
import { BAL } from '../src/content/economy/balance'
import { dist } from '../src/core/math/vec'

const ctx = defaultContext({ wardTier: 6, precision: .001, capacity: 1000 })
const directAnchors = (f: ReturnType<typeof buildFeatures>) => f.active.filter(s =>
  s.geom.anchorPoints.length > 0 && s.geom.anchorPoints.every(p => onAnyCurve(p, f, s.id)))

describe('pure recognition caches', () => {
  it('matches uncached positive and negative Gauss recognition and isolates returned IDs', () => {
    const doc = R.named.must('named.gauss').sample!(), f = buildFeatures(doc, ctx)
    expect(gaussOf(f)).toEqual(gaussOfUncached(f))
    const hit = gaussOf(f)!; hit.splice(0)
    expect(gaussOf(f)).toHaveLength(17)
    const broken = buildFeatures({ ...doc, shapes: doc.shapes.slice(1) }, ctx)
    expect(gaussOf(broken)).toEqual(gaussOfUncached(broken))
    // Public feature objects remain editable: sampled paths must invalidate a hit.
    const edited = { ...f, active: f.active.map(s => ({ ...s, geom: { ...s.geom, curve: { n: 17 } as NonNullable<FeatureShape['geom']['curve']> } })) }
    expect(gaussOf(edited)).toBeNull()
    expect(gaussOf(edited)).toEqual(gaussOfUncached(edited))
  })

  it('matches exact anchors after coordinate, tolerance and active-shape changes', () => {
    let doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
    doc = addShape(doc, 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc
    const f = buildFeatures(doc, ctx)
    for (const features of [f, { ...f, tol: .01 }, { ...f, active: f.active.slice(1) },
      { ...f, active: f.active.map(s => ({ ...s, geom: { ...s.geom, anchorPoints: [{ x: .2, y: .2 }] } })) }]) {
      expect(anchoredShapes(features)).toEqual(directAnchors(features))
      expect(anchoredShapes(features)).toEqual(directAnchors(features))
    }
  })

  it('recomputes load multipliers from the current rule context', () => {
    const doc = addShape(emptyDoc(), 'segment', { x1: -1, y1: 0, x2: 1, y2: 0 }).doc
    const f = buildFeatures(doc, ctx), rule = R.rules.must('ld.anchor')
    for (const mul of [.5, .2, .8]) {
      const hits = rule.evaluate(f, { ...ctx, tune: (key, fallback) => key === 'ld.anchor.mul' ? mul : fallback })
      expect(hits).toHaveLength(1)
      expect(hits[0].loadMul?.mul).toBe(mul)
    }
  })

  it('keeps every exact harmony partner and highlight order across tolerances and rewrites', () => {
    const f = buildFeatures(emptyDoc(), ctx), rule = R.rules.must('st.harmony')
    const cores: Core[] = Array.from({ length: 160 }, (_, i) => ({
      id: `k${i}`, kind: i % 11 === 0 ? 'spokes' : 'derived', rule: 'core.interstice', element: 'fire', base: 1,
      shapeIds: [`s${i}`], center: { x: (i % 4) * .001 + (i % 7) * .000001, y: (i % 3) * .001 },
      vertices: [], edges: [], circumR: [.1, .2, .1 * Math.SQRT2, .15, 1 / 6][i % 5], sides: 3,
    }))
    for (const tol of [0, .000001, .002]) for (const extra of [false, true]) for (const per of [.2, .7]) {
      const features = { ...f, tol, cores }, context = { ...ctx, tune: (key: string, fallback: number) =>
        key === 'rw.harmony' ? Number(extra) : key === 'st.harmony.per' ? per : fallback }
      const rings = cores.filter(k => k.kind !== 'spokes' && k.circumR > 0)
      const expected = rings.flatMap(k => {
        const partners = rings.filter(o => o !== k && dist(o.center, k.center) <= Math.max(tol, 1e-6) &&
          (extra ? [...HARMONIC_RATIOS, ...EXTRA_RATIOS] : HARMONIC_RATIOS).some(r =>
            Math.abs(Math.max(o.circumR, k.circumR) / Math.min(o.circumR, k.circumR) - r) <= Math.max(.002, tol * 4)))
        const n = Math.min(BAL.ch3.harmonyCap, partners.length)
        return n ? [{ core: k.id, mul: 1 + per * n, value: n, highlight: [...k.shapeIds, ...partners.flatMap(o => o.shapeIds)] }] : []
      })
      expect(rule.evaluate(features, context)).toEqual(expected)
      expect(rule.evaluate(features, context)).toEqual(expected)
    }
  })
})
