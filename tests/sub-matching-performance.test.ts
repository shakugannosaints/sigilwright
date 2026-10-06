import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { contour, sameContour } from '../src/core/geometry/contour'
import { polygonFacts } from '../src/core/geometry/facts'
import { TAU, angleNear, len, near, nearV } from '../src/core/math/vec'
import { xfReflect, xfRotate } from '../src/core/sigil/xf'
import { geometryMatches, symmetryGeometry } from '../src/core/sigil/symmetry-geometry'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params, type SymmetryGeometry, type SymmetryShape } from '../src/core/sigil/types'

// The pre-optimization predicate and ascending augmenting-path search. No hints,
// semantic cache sharing or source reordering: an independent matching oracle.
function referenceMatches(a: SymmetryGeometry, b: SymmetryGeometry, angle: number, mirror = false, tol = .002): boolean {
  if (a.opaque !== undefined || b.opaque !== undefined) return !mirror && a.opaque === b.opaque && a.opaque !== undefined
    && (a.order === Infinity || angleNear(angle, 0, TAU / a.order, tol))
  if (a.shapes.length !== b.shapes.length) return false
  const geom = (s: SymmetryShape) => R.primitives.must(s.prim).geom(s.p)
  const group = (s: SymmetryShape) => {
    const def = R.primitives.must(s.prim), g = geom(s), polygon = def.nested ? undefined : polygonFacts(g)
    return def.nested ? s.prim : polygon ? `polygon:${polygon.vertices.length}` : [...new Set(g.curves.map(c => c.t))].sort().join(',')
  }
  const extent = (s: SymmetryShape) => Math.max(...geom(s).curves.map(c => c.t === 'ray' ? Infinity
    : c.t === 'circle' ? len(c.c) + c.r : Math.max(len(c.a), len(c.b))))
  const xf = mirror ? xfReflect(angle / 2) : xfRotate(angle), owners = new Map<number, number>()
  const matches = (s: SymmetryShape, t: SymmetryShape, p: Params) => {
    if (s.prim !== 'sub' && t.prim !== 'sub') {
      const def = R.primitives.must(s.prim)
      return s.prim === t.prim && def.same(p, t.p, tol) || !def.nested && !R.primitives.must(t.prim).nested
        && sameContour(contour(def.geom(p).curves), contour(geom(t).curves), tol)
    }
    if (s.prim !== t.prim || !nearV({ x: p.cx, y: p.cy }, { x: t.p.cx, y: t.p.cy }, tol) || !near(p.r, t.p.r, tol)
      || !s.child || !t.child) return false
    const bw = t.p.w ?? 1
    return referenceMatches(s.child, t.child, bw * (p.rot - t.p.rot), (p.w ?? 1) !== bw)
  }
  const assign = (i: number, visited: Set<number>): boolean => {
    const s = a.shapes[i], p = R.primitives.must(s.prim).transform(s.p, xf)
    for (let j = 0; j < b.shapes.length; j++) {
      const t = b.shapes[j], x = extent(s), y = extent(t)
      if (group(s) !== group(t) || x !== y && Math.abs(x - y) > tol * 4 || visited.has(j) || !matches(s, t, p)) continue
      visited.add(j)
      const owner = owners.get(j)
      if (owner === undefined || assign(owner, visited)) { owners.set(j, i); return true }
    }
    return false
  }
  return a.shapes.every((_s, i) => assign(i, new Set()))
}

const triangle = (r = .6, rot = 0) => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: r, rot }).doc
const sub = (did: number, rot = 0) => addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .8, did, rot }).doc

describe('exact recursive matching acceleration', () => {
  it('agrees with the old predicate for nested aliases, mirrors and tolerance boundaries', () => {
    const leaf = symmetryGeometry(triangle().shapes)
    const chiral = symmetryGeometry(addShape(triangle(), 'tri', { cx: .17, cy: .13, R: .23, rot: .31 }).doc.shapes)
    const make = (child: SymmetryGeometry, offsets: number[], reflected = false): SymmetryGeometry => ({
      order: 3, axis: .123, // Deliberately imperfect hints must not affect acceptance.
      shapes: offsets.map((rot, i) => ({ prim: 'sub', p: { did: i + 1, cx: 0, cy: 0, r: .8, rot, ...(reflected ? { w: -1 } : {}) }, child })),
    })
    const cases: [SymmetryGeometry, SymmetryGeometry][] = []
    for (const child of [leaf, chiral, { shapes: [], order: 3, opaque: 7 }]) {
      const a = make(child, [0, .17, .39]), alias = structuredClone(a)
      cases.push([a, a], [a, alias], [a, make(child, [.39, .17, 0], true)], [a, make(child, [0, .17, .391])])
      cases.push([make(a, [0, .37]), make(alias, [.37, 0])])
    }
    const angleValues = [0, .002 - 1e-12, .002, .002 + 1e-12, TAU / 3, TAU / 3 + .002, .37, Math.PI, -TAU]
    for (const [a, b] of cases) for (const angle of angleValues) for (const mirror of [false, true]) {
      const expected = referenceMatches(a, b, angle, mirror)
      expect(geometryMatches(a, b, angle, mirror), `${angle}/${mirror}`).toBe(expected)
      expect(geometryMatches(a, b, angle, mirror)).toBe(expected)
    }
  })

  it('finds augmenting paths and still rejects reuse of the same nearby target', () => {
    const circles = (xs: number[]): SymmetryGeometry => ({ order: 1,
      shapes: xs.map(cx => ({ prim: 'circle', p: { cx, cy: 0, r: .04 } })) })
    // Greedy free matching must be able to move the first source to .22.
    const a = circles([.21, .19]), b = circles([.20, .22])
    expect(geometryMatches(a, b, 0, false, .015)).toBe(true)
    expect(geometryMatches(a, circles([.20, .6]), 0, false, .015)).toBe(false)
    expect(geometryMatches(a, b, 0, false, .009)).toBe(false)
  })

  it('keeps indexed search exact across phase wraps, handedness and displaced references', () => {
    const child = symmetryGeometry(triangle(.63, .17).shapes)
    for (const angle of [-TAU - .001, -.002, 0, .31, TAU - .001, 1e8]) for (const mirror of [false, true]) {
      const a: SymmetryGeometry = { order: 1, shapes: Array.from({ length: 5 }, (_, i) => ({
        prim: 'sub', child, p: { did: 1, cx: (i % 2) * .0015, cy: (i % 3) * .001, r: .8,
          rot: .17 + i * TAU / 15, w: i % 2 ? -1 : 1 },
      })) }
      const xf = mirror ? xfReflect(angle / 2) : xfRotate(angle)
      for (const shift of [0, .001999999999, .002000000001, .1]) {
        const b: SymmetryGeometry = { order: 1, shapes: a.shapes.map(s => {
          const p = R.primitives.must('sub').transform(s.p, xf)
          return { ...s, p: { ...p, cx: p.cx + shift } }
        }).reverse() }
        expect(geometryMatches(a, b, angle, mirror)).toBe(referenceMatches(a, b, angle, mirror))
      }
    }
  })

  it('reuses exact geometry results across new objects, without rounding angles', () => {
    const a = symmetryGeometry(triangle(.61).shapes)
    const fresh = () => symmetryGeometry(triangle(.61).shapes)
    const angle = .00123456789
    const expected = geometryMatches(a, a, angle)
    const calls = vi.spyOn(R.primitives.must(a.shapes[0].prim), 'same')
    try {
      for (let i = 0; i < 8; i++) expect(geometryMatches(fresh(), fresh(), angle)).toBe(expected)
      expect(calls).not.toHaveBeenCalled()
      // A close, distinct angle is evaluated, rather than sharing a rounded key.
      geometryMatches(a, a, angle + 1e-12)
      expect(calls).toHaveBeenCalled()
    } finally { calls.mockRestore() }
  })

  it('invalidates reference closures for child edits, draft changes, missing designs and cycles', () => {
    const g = new Game(), a = g.createDesign('a', triangle()), b = g.createDesign('b', sub(+a.slice(1)))
    const root = sub(+b.slice(1)), key = g.referencedDesignKey(root)
    expect(g.referencedDesignKey(root)).toBe(key)
    g.saveDesign(a, triangle(.5)); expect(g.referencedDesignKey(root)).not.toBe(key)
    root.shapes[0].p.did = 999
    expect(g.referencedDesignKey(root)).toBe('d999:missing')
    root.shapes[0].p.did = +a.slice(1)
    g.saveDesign(a, sub(+b.slice(1)))
    expect(g.referencedDesignKey(root).split(',')).toHaveLength(2)
    g.deleteDesign(b)
    expect(g.referencedDesignKey(root)).toContain(`${b}:missing`)
  })
})
