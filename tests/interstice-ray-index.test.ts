import { expect, it } from 'vitest'
import '../src/content'
import { INK_EPS } from '../src/core/geometry/contour'
import { closedRegularPolygonsUncached } from '../src/core/geometry/polygons'
import { R } from '../src/core/registry'
import type { FeatureShape, Params } from '../src/core/sigil/types'

function shape(id: string, prim: string, p: Params): FeatureShape {
  const geom = R.primitives.must(prim).geom(p)
  return { id, seq: 0, prim, geom, family: geom.family, active: true, load: 0, weight: 0 }
}

// Keep the extra crossings in the positive quadrant. The fan triggers the
// dense index without adding an alternative support for the test square.
const fan = Array.from({ length: 24 }, (_, i) => {
  const x = .08 + i * .02
  return [
    shape('ray' + i, 'ray', { x: 0, y: 0, a: .2 + i * .02 }),
    shape('line' + i, 'segment', { x1: x, y1: 0, x2: x, y2: .6 }),
  ]
}).flat()
const find = (active: FeatureShape[]) => closedRegularPolygonsUncached({ active, tol: .001 }, [4])

function square(radius: number, y: number, offset: number) {
  const x1 = -.25, x2 = -radius, y1 = y + offset, y2 = y1 + (x2 - x1)
  return [
    shape('bottom', 'ray', { x: 0, y, a: Math.PI - 1e-14 }),
    shape('left', 'segment', { x1, y1, x2: x1, y2 }),
    shape('top', 'segment', { x1, y1: y2, x2, y2 }),
    shape('right', 'segment', { x1: x2, y1, x2, y2 }),
  ]
}

it.each([1 / 8192, 511 * INK_EPS, 513 * INK_EPS])('retains both sides of the angle seam at radius %s', r => {
  // The ray points just below +π, but both acquired corners lie near −π.
  // The nearer corner can be more than a sector away from the ray.
  const lines = square(r, 0, -.99 * INK_EPS)
  const expected = find(lines)
  expect(expected).toHaveLength(1)
  expect(expected[0].vertices).toContainEqual({ x: -r, y: -.99 * INK_EPS })
  expect(find([...lines, ...fan])).toEqual(expected)
})

it('keeps offset rays at the ink tolerance and rejects a gap outside it', () => {
  for (const y of [0, -.125, -1000]) {
    const lines = square(.125, y, .99 * INK_EPS)
    const expected = find(lines)
    expect(expected).toHaveLength(1)
    expect(find([...lines, ...fan])).toEqual(expected)
    expect(find([...square(.125, y, 1.01 * INK_EPS), ...fan])).toEqual([])
  }
})
