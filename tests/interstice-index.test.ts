import { describe, expect, it } from 'vitest'
import '../src/content'
import { buildFeatures } from '../src/core/sigil/features'
import { defaultContext } from '../src/core/sigil/analyze'
import { findInterstices } from '../src/content/rules/chapter2'
import { circleAmp, fireStack, goldenStack, roseChambers } from '../tools/simulator/growth-designs'
import { referenceInterstices } from './reference/interstices'

describe('exact numeric interstice index',()=>{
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
})
