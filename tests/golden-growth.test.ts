import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { PHI } from '../src/content/primitives/curves'

const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .001, symCap: 30,
  ruleState: id => id === 'core.interstice' ? 'unknown' : 'mastered' })
const add = (d: SigilDoc, prim: string, p: Record<string, number>) => addShape(d, prim, p).doc
const spiral = (d = emptyDoc(), R = .8, q = 8, cx = 0, cy = 0, rot = 0, w = 1) =>
  add(d, 'spiral', { cx, cy, R, q, rot, w })
const point = (j: number, w = 1, rot = 0) => {
  const theta = rot + w * (8 - j) * Math.PI / 2, rho = .8 * PHI ** -j
  return { x: rho * Math.cos(theta), y: rho * Math.sin(theta) }
}
const chain = (positions = [0, 1, 2, 3, 4], prim = 'pent', w = 1, rot = 0) =>
  positions.reduce((d, p, j) => {
    const c = point(p, w, rot)
    return add(d, prim, { cx: c.x, cy: c.y, R: .06 * PHI ** -j, rot: Math.PI / 2 })
  }, spiral(emptyDoc(), .8, 8, 0, 0, rot, w))
const concentric = (d: SigilDoc, c = point(4), prim = 'pent') =>
  Array.from({ length: 9 }, (_, j) => j).reduce((d, j) =>
    add(d, prim, { cx: c.x, cy: c.y, R: .75 * PHI ** -j, rot: Math.PI / 2 }), d)
const hits = (d: SigilDoc) => R.rules.must('st.growth').evaluate(analyze(d, ctx).features, ctx)
const rejects = (d: SigilDoc, options = {}) => {
  const a = analyze(d, ctx, options)
  expect(a.cores.filter(c => c.muls.some(m => m.rule === 'st.growth'))).toHaveLength(0)
  expect(a.named.some(n => n.id === 'named.sequence')).toBe(false)
}

describe('golden growth follows ordered distinct positions on one spiral', () => {
  it.each(['tri', 'square', 'pent', 'hex'])('rejects concentric %s cores at one exact on-curve point', prim => {
    const d = concentric(spiral(), point(4), prim)
    expect(analyze(d, ctx).features.cores).toHaveLength(9)
    rejects(d)
  })

  it('rejects concentric cores at the spiral centre admitted by distance tolerance', () => {
    rejects(concentric(spiral(emptyDoc(), .4, 12), { x: 0, y: 0 }))
  })

  it.each([1, 5])('rejects %i tiny spirals meeting the shared centre of shrinking cores', n => {
    let d = emptyDoc()
    for (let j = 0; j < n; j++) {
      const a = j * 2 * Math.PI / n
      d = spiral(d, .03, 8, -.03 * Math.cos(a), -.03 * Math.sin(a), a)
    }
    rejects(concentric(d, { x: 0, y: 0 }))
  })

  it.each([{ name: 'scrambled', positions: [0, 2, 1, 4, 3] },
    { name: 'outward', positions: [4, 3, 2, 1, 0] }])('rejects sizes out of inward order: $name', ({ positions }) => {
    rejects(chain(positions))
  })

  it('does not treat near-coincident centres as separate positions', () => {
    const d = concentric(spiral())
    const near = { ...d, shapes: d.shapes.map((s, i) => s.prim === 'pent'
      ? { ...s, p: { ...s.p, cx: s.p.cx + .0001 * i } } : s) }
    rejects(near)
  })

  it('also rejects coincident chains in the relaxed discovery pass', () => {
    rejects(concentric(spiral()), { tol: .03 })
  })

  it.each([-1, 1])('retains real five-member chains with winding %i across angle wrap', w => {
    const d = chain([0, 1, 2, 3, 4], 'pent', w, .37)
    const a = analyze(d, ctx), h = hits(d)
    expect(h).toHaveLength(5)
    expect(h.every(h => h.count === 5 && h.mul === 1 + .6 * 3)).toBe(true)
    expect(a.named.some(n => n.id === 'named.sequence')).toBe(true)
    expect(hits({ ...d, shapes: [...d.shapes].reverse() })).toEqual(h)
  })

  it('allows uneven inward spacing without adding a quarter-turn placement requirement', () => {
    const d = chain([0, .5, 2, 3.5, 6])
    expect(hits(d).map(h => h.count)).toEqual([5, 5, 5, 5, 5])
    expect(analyze(d, ctx).named.some(n => n.id === 'named.sequence')).toBe(true)
  })

  it('does not join members spread between different supporting spirals', () => {
    let d = emptyDoc()
    for (let j = 0; j < 5; j++) {
      const x = -.6 + j * .3
      d = spiral(d, .025, 2, x - .025, 0, -Math.PI)
      d = add(d, 'pent', { cx: x, cy: 0, R: .06 * PHI ** -j, rot: Math.PI / 2 })
    }
    rejects(d)
  })
})
