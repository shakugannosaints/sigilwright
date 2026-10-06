import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import '../src/content'
import { defaultContext } from '../src/core/sigil/analyze'
import { buildFeatures, junctionsUncached } from '../src/core/sigil/features'
import { R } from '../src/core/registry'
import { importDesign } from '../src/core/save/save'
import type { Features, FeatureShape } from '../src/core/sigil/types'
import { emptyDoc } from '../src/core/sigil/types'
import { findIntersticesUncached } from '../src/content/rules/chapter2'
import { referenceInterstices } from './fixtures/interstice-reference'
import { referenceInterstices as boundaryReference } from './reference/interstice-boundaries'

it('matches complete-boundary identity, vertices and ownership on the dense player geometry', () => {
  const { doc } = importDesign(readFileSync(new URL('./fixtures/complex-player-code.txt', import.meta.url), 'utf8'))
  const ctx = defaultContext({ precision: .08, wardTier: 6 })
  const f = buildFeatures(doc, ctx); f.ctx = ctx
  const old = referenceInterstices({ ...f, points: junctionsUncached(f.active, f.tol) }, [3, 4, 6])
  const current = findIntersticesUncached(f, [3, 4, 6])
  expect(current).toEqual(boundaryReference(f, [3, 4, 6]))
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
  expect(findIntersticesUncached(f, [3])).toEqual(old)
})

it('falls back to sparse lookup for a widely separated finite domain', () => {
  const f = triangles([-1000, 1000], .4)
  const old = referenceInterstices(f, [3, 4, 6])
  expect(old).toHaveLength(2)
  expect(findIntersticesUncached(f, [3, 4, 6])).toEqual(old)
})

it.each([0, .03, .08, .12])('preserves precision %s and tolerance acquisition boundaries', precision => {
  const f = triangles([-.3, .3], .2, .001999)
  f.ctx = { ...f.ctx!, precision }
  expect(findIntersticesUncached(f, [3, 4, 6])).toEqual(referenceInterstices(f, [3, 4, 6]))
})
