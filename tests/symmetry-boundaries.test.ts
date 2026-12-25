import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { geometryMatches, symmetryGeometry, symmetryGeometryUncached } from '../src/core/sigil/symmetry-geometry'
import type { ShapeDef } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'
import { resolveDoc } from '../src/core/sigil/ops'
import { R } from '../src/core/registry'
import { xfReflect, xfRotate, xfTranslate } from '../src/core/sigil/xf'

const TAU = 2 * Math.PI
const ctx = defaultContext({ wardTier: 6, capacity: 1e6, precision: 1e-6, symCap: 1000, junctionCap: 1000 })
const shape = (prim: string, p: ShapeDef['p'], seq = 1): ShapeDef => ({ id: `s${seq}`, seq, prim, p })
const circle = (cx = 0, cy = 0) => shape('circle', { cx, cy, r: .4 })
const arcs = (angles: number[], reverse = false) => angles.slice(1).map((end, i) => {
  const start = angles[i], span = end - start
  const p = { x1: .4 * Math.cos(start), y1: .4 * Math.sin(start), x2: .4 * Math.cos(end), y2: .4 * Math.sin(end), h: -.4 * (1 - Math.cos(span / 2)) }
  return shape('arc', reverse ? { x1: p.x2, y1: p.y2, x2: p.x1, y2: p.y1, h: -p.h } : p, i + 1)
})

it('proves the complete rotation group for dense rays originating at the centre', () => {
  const rays: ShapeDef[] = []
  for (let sector = 0; sector < 60; sector++) for (const offset of [-.006, 0, .006])
    rays.push(shape('ray', { x: 0, y: 0, a: sector * TAU / 60 + offset }, rays.length + 1))
  for (const shapes of [rays, [...rays].reverse()]) {
    const body = symmetryGeometry(shapes)
    expect(body.order).toBe(60)
    for (let i = 1; i < 60; i++) expect(geometryMatches(body, body, i * TAU / 60)).toBe(true)
    expect(analyze({ shapes, nextSeq: 181 }, ctx).symmetry.n).toBe(60)
  }
})

it.each([false, true])('matches off-centre rays across the direction seam (mirror=%s)', mirror => {
  const angle = .31, xf = mirror ? xfReflect(angle / 2) : xfRotate(angle)
  const shapes = Array.from({ length: 64 }, (_, i) => shape('ray', {
    x: .3, y: -.15, a: (mirror ? 1 : -1) * (angle + .001) + i * TAU / 64,
  }, i + 1))
  const target = shapes.map(s => {
    const p = R.primitives.must('ray').transform(s.p, xf)
    return { ...s, p: { ...p, a: p.a + TAU + .002 } }
  }).reverse()
  const a = { shapes, order: 1 }, b = { shapes: target, order: 1 }
  expect(geometryMatches(a, b, angle, mirror)).toBe(true)
  expect(geometryMatches(a, b, angle, mirror, .0009)).toBe(false)
})

it('reassigns a ray outside the preferred sectors when a second ray needs its target', () => {
  const ray = (x: number, a: number) => shape('ray', { x, y: 0, a })
  const rest = Array.from({ length: 48 }, (_, i) => ray(-.3, 1 + .1 * i))
  const source = { shapes: [ray(.01, 0), ray(0, 0), ...rest], order: 1 }
  const target = (x: number) => ({ shapes: [ray(0, 0), ray(x, .03), ...rest], order: 1 })
  // At this wider tolerance only the first source can use the second target.
  expect(geometryMatches(source, target(.025), 0, false, .02)).toBe(true)
  expect(geometryMatches(source, target(.04), 0, false, .02)).toBe(false)
})

it('requires continuous symmetry to satisfy the same displacement tolerance as matching', () => {
  const body = symmetryGeometry([circle(.0015, .0007)])
  expect(body.order).toBe(1)
  expect(geometryMatches(body, body, Math.PI)).toBe(false)
  expect(body.axis).toBeDefined()
  expect(geometryMatches(body, body, 2 * Math.atan2(.0007, .0015), true)).toBe(true)
  // Keep drawing tolerance: a tiny offset whose entire orbit stays within it remains accepted.
  const near = symmetryGeometry([circle(.0008, .0001)])
  expect(near.order).toBe(Infinity)
  for (const angle of [.3, Math.PI / 2, Math.PI]) expect(geometryMatches(near, near, angle)).toBe(true)
})

it('applies the continuous-orbit bound to a reference with a circular child', () => {
  const a = analyze({ shapes: [circle()], nextSeq: 2 }, ctx)
  const child = { output: a.output, total: a.total, load: a.load, sym: Infinity, geometry: a.features.geometry }
  const body = symmetryGeometry([shape('sub', { did: 1, cx: .0015, cy: .0007, r: .5, rot: 0 })], { sub: () => child })
  expect(body.order).toBe(1)
  expect(geometryMatches(body, body, Math.PI)).toBe(false)
  expect(body.axis).toBeDefined()
})

it.each([false, true])('uses the union of circular arcs across arbitrary splits and directions (reverse=%s)', reverse => {
  for (const angles of [[0, Math.PI, TAU], [.17, .7, 1.2, 2.8, .17 + TAU], [0, 1, 2, 3, 4, 5, TAU]]) {
    const shapes = arcs(angles, reverse)
    for (const order of [shapes, [...shapes].reverse()]) for (const solve of [symmetryGeometry, symmetryGeometryUncached]) {
      const body = solve(order)
      expect(body.order).toBe(Infinity)
      for (const angle of [.21, Math.PI / 2, Math.PI]) {
        expect(geometryMatches(body, body, angle)).toBe(true)
        expect(geometryMatches(body, body, angle, true)).toBe(true)
      }
      expect(geometryMatches(body, symmetryGeometry([circle()]), .37)).toBe(true)
    }
    const actual = analyze({ shapes, nextSeq: shapes.length + 1 }, ctx)
    expect(actual.symmetry.n).toBe(Infinity)
    expect(actual.symmetry.mirror).toBe(true)
    expect(actual.features.active).toHaveLength(shapes.length)
  }
})

it('canonicalises partial arcs while preserving gaps and different supporting circles', () => {
  const partial = symmetryGeometry(arcs([0, Math.PI / 4, Math.PI]))
  expect(geometryMatches(partial, symmetryGeometry(arcs([0, Math.PI])), 0)).toBe(true)
  expect(partial.order).toBe(1)
  expect(partial.axis).toBeDefined()
  const gap = symmetryGeometry(arcs([0, Math.PI, TAU - .01]))
  expect(gap.order).not.toBe(Infinity)
  expect(geometryMatches(gap, gap, Math.PI / 2)).toBe(false)
  const different = arcs([0, Math.PI, TAU])
  different[1].p = Object.fromEntries(Object.entries(different[1].p).map(([k, v]) => [k, v * 1.05]))
  expect(symmetryGeometry(different).order).not.toBe(Infinity)
  // Repeating part of an already complete circle adds no new physical ink.
  expect(symmetryGeometry([circle(), ...arcs([.2, 1])]).order).toBe(Infinity)
})

it('retains nearly flat arcs when their circular support cannot be proved numerically', () => {
  const source = shape('arc', { x1: -.8, y1: 0, x2: .8, y2: 0, h: 1e-10 })
  const body = symmetryGeometry([source])
  expect(body.shapes.length).toBeGreaterThan(0)
  expect(geometryMatches(body, body, Math.PI)).toBe(true)
})

it('preserves the supporting centre when circular ink is assembled away from the ward centre', () => {
  const shapes = arcs([.17, .7, 1.2, 2.8, .17 + TAU]).map(s => ({ ...s,
    p: R.primitives.must(s.prim).transform(s.p, xfTranslate({ x: .3, y: -.2 })) }))
  const body = symmetryGeometry(shapes)
  expect(body.order).toBe(1)
  expect(geometryMatches(body, symmetryGeometry([circle(.3, -.2)]), 0)).toBe(true)
  expect(geometryMatches(body, body, 2 * Math.atan2(-.2, .3), true)).toBe(true)
})

it('preserves the supplied eight-fold drawing under the existing angle tolerance', () => {
  const code = readFileSync(new URL('./fixtures/symmetry-player-code.txt', import.meta.url), 'utf8')
  const doc = resolveDoc(importDesignPackage(code).designs[0].doc)
  const a = analyze(doc, ctx)
  expect(a.symmetry.n).toBe(8)
  expect(a.symmetry.mirror).toBe(true)
})
