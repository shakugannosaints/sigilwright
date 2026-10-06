import { describe, expect, it } from 'vitest'
import '../src/content'
import { buildFeatures } from '../src/core/sigil/features'
import { defaultContext } from '../src/core/sigil/analyze'
import { findInterstices, findIntersticesUncached } from '../src/content/rules/chapter2'
import { circleAmp, fireStack, goldenStack, roseChambers } from '../tools/simulator/growth-designs'
import { referenceInterstices } from './reference/interstice-boundaries'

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
  it.each([2,4,8,12])('preserves every polygon and its order in %i-copy dense geometry',copies=>{
    const doc=fireStack(3,.8,copies,.94,.01)
    for(const tol of [1e-5,.002]){
      const features=buildFeatures(doc,defaultContext({precision:.01}),tol)
      const start=performance.now(),actual=findInterstices(features,[3,4,6]),middle=performance.now()
      const expected=referenceInterstices(features,[3,4,6]),end=performance.now()
      expect(actual).toEqual(expected)
      if(copies===12)console.log(JSON.stringify({copies,tol,points:features.points.length,polygons:actual.length,numericMs:middle-start,originalMs:end-middle}))
    }
  },60_000)
  it.each([goldenStack(5),roseChambers(6),circleAmp(32,24)])('keeps mixed polygons and irrelevant curved junctions unchanged',doc=>{
    const features=buildFeatures(doc,defaultContext({precision:.01}))
    expect(findInterstices(features,[3,4,6])).toEqual(referenceInterstices(features,[3,4,6]))
  })
  it('preserves ownership at tolerance boundaries and requested polygon order', () => {
    const doc = fireStack(2, .8, 2, .94, .01)
    for (const tol of [.001 - Number.EPSILON, .001, .001 + Number.EPSILON]) {
      const features = buildFeatures(doc, defaultContext({ precision: .01 }), tol)
      // Exercise geometric facts directly, independently of source parameters.
      features.points = features.points.map((p, i) => ({ ...p,
        p: { x: p.p.x + (i % 3 - 1) * tol, y: p.p.y + (i % 2 ? tol : -tol) } }))
      const sides = [6, 3, 4, 3]
      expect(findInterstices(features, sides)).toEqual(referenceInterstices(features, sides))
    }
  })
})
