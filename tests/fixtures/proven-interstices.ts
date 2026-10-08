import { expect } from 'vitest'
import { contour, covered, INK_EPS, sameContour } from '../../src/core/geometry/contour'
import { polygonFacts } from '../../src/core/geometry/facts'
import type { ClosedPolygon } from '../../src/core/geometry/polygons'
import type { Features } from '../../src/core/sigil/types'

export const polygonIdentity = (polygons: ClosedPolygon[]) => polygons.map(p => `${p.sides}:` +
  p.vertices.map(v => `${Math.round(v.x * 1e8)},${Math.round(v.y * 1e8)}`).sort().join('|')).sort()

/** Independent contract oracle: full finite coverage, actual owners, and complete
 * contour uniqueness. It does not repeat the candidate enumeration algorithm. */
export function expectProvenInterstices(f: Features, polygons: ClosedPolygon[]) {
  const sources = f.active.filter(s => !s.geom.arc && !s.geom.curve)
  const native = f.active.filter(s => polygonFacts(s.geom, f.tol)).map(s => contour(s.geom.curves))
  const inks = polygons.map(p => contour(p.vertices.map((a, i) => ({ t: 'seg' as const, a, b: p.vertices[(i + 1) % p.sides] }))))
  const badCoverage: number[] = [], duplicate: number[] = [], drawn: number[] = []
  for (const [i, p] of polygons.entries()) {
    const evidence = sources.filter(s => p.lines.includes(s.id)).flatMap(s => s.geom.curves)
    if (!inks[i].curves.every(edge => covered(edge, evidence, INK_EPS))) badCoverage.push(i)
    if (native.some(ink => sameContour(ink, inks[i], INK_EPS))) drawn.push(i)
    if (inks.slice(0, i).some(ink => sameContour(ink, inks[i], INK_EPS))) duplicate.push(i)
    expect(p.vertices).toHaveLength(p.sides)
    expect(p.r).toBeGreaterThanOrEqual((f.ctx?.precision ?? 0) - 1e-9)
  }
  expect(badCoverage).toEqual([])
  expect(drawn).toEqual([])
  expect(duplicate).toEqual([])
}
