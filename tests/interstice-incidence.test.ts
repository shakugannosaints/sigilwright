import { expect, it } from 'vitest'
import '../src/content'
import { defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures } from '../src/core/sigil/features'
import { closedRegularPolygonsUncached } from '../src/core/geometry/polygons'
import { contour, covered, INK_EPS } from '../src/core/geometry/contour'
import { stressDrawing } from './fixtures/pipeline-stress-cases'
import { polygonIdentity } from './fixtures/proven-interstices'

it('settles a 900-stroke crossing field without materializing millions of shared-point pairs', () => {
  const doc = stressDrawing('segments', 900)
  const f = buildFeatures(doc, defaultContext({ capacity: 10000, precision: 0, wardTier: 6 }))
  const polygons = closedRegularPolygonsUncached(f, [3, 4, 6])
  expect(f.points.length).toBeGreaterThan(50_000)
  expect(polygons.length).toBeGreaterThan(0)
  expect(new Set(polygonIdentity(polygons)).size).toBe(polygons.length)
  // Independently prove sampled actual finite boundaries; the small oracle
  // matrix separately checks complete counts, order and source provenance.
  const stride = Math.max(1, Math.floor(polygons.length / 24))
  for (let i = 0; i < polygons.length; i += stride) {
    const p = polygons[i], ink = f.active.filter(s => p.lines.includes(s.id)).flatMap(s => s.geom.curves)
    const boundary = contour(p.vertices.map((a, j) => ({ t: 'seg' as const, a, b: p.vertices[(j + 1) % p.sides] })))
    expect(boundary.curves.every(edge => covered(edge, ink, INK_EPS))).toBe(true)
  }
}, 120000)
