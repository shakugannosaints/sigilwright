import { expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { geometryMatches, geometryRotationOrder } from '../src/core/sigil/symmetry-geometry'
import { xfReflect, xfRotate } from '../src/core/sigil/xf'
import type { SymmetryGeometry, SymmetryShape } from '../src/core/sigil/types'

const body = (shapes: SymmetryShape[]): SymmetryGeometry => ({ shapes, order: 1 })

it('rejects a near sixty-first turn of a dense sixty-fold ray pattern', () => {
  const rays: SymmetryShape[] = []
  for (let sector = 0; sector < 60; sector++) for (const radius of [.995, 1]) for (const offset of [-.006, 0, .006]) {
    const angle = sector * Math.PI * 2 / 60 + offset
    rays.push({ prim: 'ray', p: { x: radius * Math.cos(angle), y: radius * Math.sin(angle), a: angle } })
  }
  const pattern = body(rays)
  expect(geometryMatches(pattern, pattern, Math.PI * 2 / 60)).toBe(true)
  expect(geometryRotationOrder(pattern)).toBe(60)
  expect(geometryRotationOrder(body([...rays].reverse()))).toBe(60)
})
const circles = (): SymmetryShape[] => Array.from({ length: 48 }, (_, i) => ({ prim: 'circle',
  p: { cx: (i % 8 - 3.5) * .13, cy: (Math.floor(i / 8) - 2.5) * .11, r: .01 + i * .0001 } }))

it.each([false, true])('preserves a complete transformed large group regardless of target order (mirror=%s)', mirror => {
  const source = circles(), angle = .713, xf = mirror ? xfReflect(angle / 2) : xfRotate(angle)
  const target = source.map(s => ({ ...s, p: R.primitives.must(s.prim).transform(s.p, xf) })).reverse()
  expect(geometryMatches(body(source), body(target), angle, mirror)).toBe(true)
  target[23] = { ...target[23], p: { ...target[23].p, cx: target[23].p.cx + .01 } }
  expect(geometryMatches(body(source), body(target.slice()), angle, mirror)).toBe(false)
})

it('matches triangles drawn with different primitives in a large group', () => {
  const source: SymmetryShape[] = Array.from({ length: 48 }, (_, i) => ({ prim: 'tri',
    p: { cx: (i % 8 - 3.5) * .12, cy: (Math.floor(i / 8) - 2.5) * .12, R: .04, rot: .17 + i * .1 } }))
  const angle = .271, target = source.map(s => {
    const p = R.primitives.must('tri').transform(s.p, xfRotate(angle))
    const apex = R.primitives.must('tri').geom(p).vertices[0]
    return { prim: 'itri', p: { ax: apex.x, ay: apex.y, rot: p.rot + Math.PI, h: p.R * 1.5, w: p.R * Math.sqrt(3) / 2 } }
  }).reverse()
  expect(geometryMatches(body(source), body(target), angle)).toBe(true)
})

it('still enforces one-to-one matching when several candidates occupy the same grid cell', () => {
  const source = circles(), target = structuredClone(source)
  source[0] = { prim: 'circle', p: { cx: 0, cy: 0, r: .1 } }
  source[1] = structuredClone(source[0]); target[0] = structuredClone(source[0])
  target[1] = { prim: 'circle', p: { cx: .01, cy: 0, r: .1 } }
  expect(geometryMatches(body(source), body(target), 0)).toBe(false)
})

it('falls back to all targets when parameter tolerance permits a match outside the ink hint', () => {
  const tol = .00001, source: SymmetryShape[] = Array.from({ length: 48 }, (_, i) => ({ prim: 'itri',
    p: { ax: 0, ay: 0, rot: 0, h: 100 + i, w: 10 + i / 2 } }))
  const target = source.map(s => ({ ...s, p: { ...s.p, rot: tol } })).reverse()
  expect(geometryMatches(body(source), body(target), 0, false, tol)).toBe(true)
})

it('keeps matches across positive and negative grid boundaries and tolerance-cache eviction', () => {
  const source = circles(), target = structuredClone(source).reverse()
  const a = body(source), b = body(target)
  for (const tol of [.0001, .0002, .0003, .0004, .0005, .0006])
    expect(geometryMatches(a, b, tol / 10, false, tol)).toBe(true)
})
