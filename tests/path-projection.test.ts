import { describe, expect, it } from 'vitest'
import { polylineProjector } from '../src/core/geometry/path'

describe('ordered path projection', () => {
  it('keeps physical position and arc length unchanged by collinear subdivisions', () => {
    const p = { x: 1.05, y: .4 }
    const a = polylineProjector([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])(p, .1)!
    const b = polylineProjector([{ x: 0, y: 0 }, { x: .3, y: 0 }, { x: 1, y: 0 },
      { x: 1, y: .2 }, { x: 1, y: 1 }])(p, .1)!
    expect(a.point).toEqual({ x: 1, y: .4 })
    expect(a.offset).toBeCloseTo(1.4)
    expect(a.distance).toBeCloseTo(.05)
    expect(b).toEqual(a)
  })

  it('selects the closest turn when more than one piece is within tolerance', () => {
    const project = polylineProjector([{ x: 0, y: 0 }, { x: 1, y: 0 },
      { x: 1, y: .01 }, { x: 0, y: .01 }])
    const found = project({ x: .25, y: .009 }, .02)!
    expect(found.point).toEqual({ x: .25, y: .01 })
    expect(found.offset).toBeCloseTo(1.76)
    expect(found.distance).toBeCloseTo(.001)
    expect(project({ x: .25, y: .1 }, .02)).toBeUndefined()
  })

  it('bounds projection to real endpoints and tolerates repeated path samples', () => {
    const project = polylineProjector([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }])
    const found = project({ x: 1.01, y: 0 }, .02)!
    expect(found.point).toEqual({ x: 1, y: 0 })
    expect(found.offset).toBe(1)
    expect(found.distance).toBeCloseTo(.01)
    expect(project({ x: 1.1, y: 0 }, .02)).toBeUndefined()
    expect(polylineProjector([])({ x: 0, y: 0 })).toBeUndefined()
  })
})
