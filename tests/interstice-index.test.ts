import { describe, expect, it } from 'vitest'
import '../src/content'
import { buildFeatures } from '../src/core/sigil/features'
import { defaultContext } from '../src/core/sigil/analyze'
import { findInterstices, findIntersticesUncached } from '../src/content/rules/chapter2'
import { circleAmp, fireStack, goldenStack, roseChambers } from '../tools/simulator/growth-designs'
import { expectProvenInterstices, polygonIdentity } from './fixtures/proven-interstices'

describe('exact numeric interstice index',()=>{
  it('does not share mutable results or reuse stale hand-edited features', () => {
    const f = buildFeatures(fireStack(3, .8, 4, .94, .01), defaultContext({ precision: .01 }))
    const original = findIntersticesUncached(f, [3, 4, 6])
    expect(original.length).toBeGreaterThan(0)
    const cached = findInterstices(f, [3, 4, 6])
    cached.reverse(); cached[0].center.x += 1; cached[0].vertices[0].y += 1; cached[0].lines.push('bad')
    expect(findInterstices(f, [3, 4, 6])).toEqual(original)
    f.points[0].p.x += .01
    expect(findInterstices(f, [3, 4, 6])).toEqual(findIntersticesUncached(f, [3, 4, 6]))
    f.active[0].geom.vertices[0].x += .02
    f.tol *= 2
    expect(findInterstices(f, [3])).toEqual(findIntersticesUncached(f, [3]))
  })
  it.each([2,4,8,12])('proves physical boundaries and retains cached results in %i-copy dense geometry',copies=>{
    const doc=fireStack(3,.8,copies,.94,.01)
    for(const tol of [1e-5,.002]){
      const features=buildFeatures(doc,defaultContext({precision:.01}),tol)
      const start=performance.now(),actual=findInterstices(features,[3,4,6]),middle=performance.now()
      expectProvenInterstices(features,actual)
      expect(findInterstices(features,[3,4,6])).toEqual(actual)
      expect(polygonIdentity(findInterstices({...features,active:[...features.active].reverse()},[3,4,6]))).toEqual(polygonIdentity(actual))
      if(copies===12)console.log(JSON.stringify({copies,tol,points:features.points.length,polygons:actual.length,numericMs:middle-start}))
    }
  },60_000)
  it.each([goldenStack(5),roseChambers(6),circleAmp(32,24)])('keeps mixed polygons and irrelevant curved junctions unchanged',doc=>{
    const features=buildFeatures(doc,defaultContext({precision:.01}))
    const actual=findInterstices(features,[3,4,6])
    expectProvenInterstices(features,actual)
    expect(findInterstices({...features,points:[]},[3,4,6])).toEqual(actual)
  })
  it('preserves ownership at tolerance boundaries and requested polygon order', () => {
    const doc = fireStack(2, .8, 2, .94, .01)
    for (const tol of [.001 - Number.EPSILON, .001, .001 + Number.EPSILON]) {
      const features = buildFeatures(doc, defaultContext({ precision: .01 }), tol)
      const before = findInterstices(features,[6,3,4,3])
      // Contact hints cannot move the actual ink or change its core ownership.
      features.points = features.points.map((p, i) => ({ ...p,
        p: { x: p.p.x + (i % 3 - 1) * tol, y: p.p.y + (i % 2 ? tol : -tol) } }))
      const sides = [6, 3, 4, 3]
      expect(findInterstices(features, sides)).toEqual(before)
      expect(findIntersticesUncached(features, sides)).toEqual(before)
    }
  })
})
