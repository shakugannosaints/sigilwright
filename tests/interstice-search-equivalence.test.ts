import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import '../src/content'
import { defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures } from '../src/core/sigil/features'
import { R } from '../src/core/registry'
import { importDesign } from '../src/core/save/save'
import type { Features, FeatureShape } from '../src/core/sigil/types'
import { emptyDoc } from '../src/core/sigil/types'
import { findIntersticesUncached } from '../src/content/rules/chapter2'
import { referenceInterstices } from './fixtures/interstice-reference'
import { referenceJunctions } from './fixtures/junction-reference'
import { expectProvenInterstices, polygonIdentity } from './fixtures/proven-interstices'

// Stroke order/direction is presentation. Compare complete geometry, stable
// radius, precision and actual owners against the frozen straight-only oracle.
const summary = (polygons: ReturnType<typeof findIntersticesUncached>) => polygons.map(p => ({
  boundary: polygonIdentity([p])[0], radius: Math.round(p.r * 1e9), lines: [...p.lines].sort(),
  center: [Math.round(p.center.x * 1e9), Math.round(p.center.y * 1e9)],
})).sort((a, b) => a.boundary.localeCompare(b.boundary))

it('proves complete straight boundaries independently of the dense player global junctions', () => {
  const { doc } = importDesign(readFileSync(new URL('./fixtures/complex-player-code.txt', import.meta.url), 'utf8'))
  const ctx = defaultContext({ precision: .08, wardTier: 6 })
  const f = buildFeatures(doc, ctx); f.ctx = ctx
  const old = referenceInterstices({ ...f, points: referenceJunctions(f.active, f.tol) }, [3, 4, 6])
  const current = findIntersticesUncached(f, [3, 4, 6])
  expectProvenInterstices(f, current)
  expect(findIntersticesUncached({ ...f, points: [] }, [3, 4, 6])).toEqual(current)
  // Keep the historical result as evidence of the deliberately changed identity.
  expect(old).toHaveLength(1916)
  expect(current).not.toHaveLength(old.length)
}, 30000)

function triangles(offsets: number[], size: number, deviation = 0): Features {
  const ctx = defaultContext({ precision: .08 })
  const f = buildFeatures(emptyDoc(), ctx); f.ctx = ctx
  const vertices = offsets.map(x => [{ x: x - size * Math.sqrt(3) / 2, y: 0 },
    { x: x + size * Math.sqrt(3) / 2, y: 0 }, { x, y: 1.5 * size + deviation }])
  f.active = vertices.flatMap((vs, k) => vs.map((a, i): FeatureShape => {
    const b = vs[(i + 1) % 3], id = `${k}:${i}`, p = { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
    return { id, seq: k * 3 + i, prim: 'segment', family: 'segment', geom: R.primitives.must('segment').geom(p), load: 1, weight: 1, active: true }
  }))
  f.points = vertices.flatMap((vs, k) => vs.map((p, i) => ({ p, ids: [`${k}:${i}`, `${k}:${(i + 2) % 3}`] })))
  return f
}

it('retains a near-regular triangle whose acquired vertices cross the minimum radius', () => {
  const f = triangles([0], .0799, .001)
  const old = referenceInterstices(f, [3])
  expect(old.length).toBeGreaterThan(0)
  expect(summary(findIntersticesUncached(f, [3]))).toEqual(summary(old))
})

it('falls back to sparse lookup for a widely separated finite domain', () => {
  const f = triangles([-1000, 1000], .4)
  const old = referenceInterstices(f, [3, 4, 6])
  expect(old).toHaveLength(2)
  expect(summary(findIntersticesUncached(f, [3, 4, 6]))).toEqual(summary(old))
})

it.each([0, .03, .08, .12])('preserves precision %s and tolerance acquisition boundaries', precision => {
  const f = triangles([-.3, .3], .2, .001999)
  f.ctx = { ...f.ctx!, precision }
  expect(summary(findIntersticesUncached(f, [3, 4, 6]))).toEqual(summary(referenceInterstices(f, [3, 4, 6])))
})
