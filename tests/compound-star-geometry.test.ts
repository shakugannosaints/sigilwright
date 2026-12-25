import { describe, expect, it } from 'vitest'
import '../src/content'
import { runCommand } from '../src/core/commands/parse'
import { Game } from '../src/core/economy/game'
import { lerp } from '../src/core/math/vec'
import { R } from '../src/core/registry'
import { buildDesignPackage, exportDesignPackage, importDesignPackage } from '../src/core/save/designPackage'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, placeShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params, type SigilDoc } from '../src/core/sigil/types'

const ctx = defaultContext({ wardTier: 6, precision: .02, capacity: 40, symCap: 24 })
const p = { cx: .054, cy: -.07, R: .8, rot: .321 }
const add = (d: SigilDoc, prim: string, params: Params) => addShape(d, prim, params).doc
function trace(doc: SigilDoc, pieces: number) {
  let d = emptyDoc()
  for (const s of doc.shapes) for (const edge of R.primitives.must(s.prim).geom(s.p).curves) {
    if (edge.t !== 'seg') throw new Error('Expected a straight edge')
    for (let i = 0; i < pieces; i++) {
      const a = lerp(edge.a, edge.b, (i + 1) / pieces), b = lerp(edge.a, edge.b, i / pieces)
      d = add(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y })
    }
  }
  return d
}
const inside = (d: SigilDoc, params: Params = { ...p, R: .13 }) => add(d, 'tri', params)
const bonus = (d: SigilDoc) => analyze(d, ctx).cores.find(c => c.core.sourceShapeId === d.shapes.at(-1)!.id)!
  .muls.find(m => m.rule === 'st.starglow')?.mul

describe('compound star enclosure', () => {
  for (const [prim, n] of [['tri', 6], ['square', 8], ['pent', 10], ['hex', 12]] as const) {
    const first = add(emptyDoc(), prim, p), other = { ...p, rot: p.rot + 2 * Math.PI / n }
    const pair = add(first, prim, other)
    it(`recognizes hand-drawn, tool and segmented {${n}/2} at the real intersection`, () => {
      const placed = placeShape(emptyDoc(), 'star', { ...p, n, k: 2 }).doc
      for (const d of [pair, placed, trace(pair, 2)]) {
        expect(bonus(inside(d))).toBeCloseTo(1 + n * .1)
        const outer = analyze(d, ctx).cores.filter(c => c.core.kind === 'polygon')
        expect(outer).toHaveLength(d === pair || d === placed ? 2 : 0)
        expect(outer.some(c => c.muls.some(m => m.rule === 'st.starglow'))).toBe(false)
      }
      const d = inside(pair)
      expect(analyze(d, ctx).lines.find(l => l.rule === 'st.starglow')?.highlight).toEqual(expect.arrayContaining(['s1','s2','s3']))
      expect(bonus(inside(pair, { ...p, R: .79 }))).toBeUndefined()
    })
    it(`rejects guides, incomplete sides and misaligned {${n}/2}`, () => {
      expect(bonus(inside(addShape(first, prim, other, { guide: true }).doc))).toBeUndefined()
      const lines = trace(pair, 2)
      expect(bonus(inside({ ...lines, shapes: lines.shapes.slice(1) }))).toBeUndefined()
      for (const patch of [{ R: .78 }, { cx: .09 }, { rot: other.rot + .04 }])
        expect(bonus(inside(add(first, prim, { ...other, ...patch })))).toBeUndefined()
    })
  }
  it('uses the strongest enclosing star once and does not turn two squares into a single-stroke star', () => {
    const squares = placeShape(emptyDoc(), 'star', { ...p, n: 8, k: 2 }).doc
    const both = placeShape(squares, 'star', { ...p, n: 12, k: 2 }).doc
    const a = analyze(inside(both), ctx)
    expect(a.cores.find(c => c.core.sourceShapeId === 's5')?.muls.filter(m => m.rule === 'st.starglow'))
      .toEqual([{ rule: 'st.starglow', mul: 2.2 }])
    expect(a.named.map(s => s.id)).not.toContain('named.c.eightfold')
    expect(a.named.map(s => s.id)).not.toContain('named.hexagram')
    const single = placeShape(emptyDoc(), 'star', { ...p, n: 8, k: 3 }).doc
    expect(bonus(inside(squares, { ...p, R: .48 }))).toBeCloseTo(1.8)
    expect(bonus(inside(single, { ...p, R: .48 }))).toBeUndefined()
  })

  it('keeps a mixed eight-point enclosure when its second square is constructed explicitly', () => {
    const centered = { ...p, cx: 0, cy: 0 }
    const lines = trace(add(emptyDoc(), 'square', { ...centered, rot: p.rot + Math.PI / 4 }), 2)
    const doc = add(lines, 'square', centered)
    const result = runCommand('outline', { doc, selection: lines.shapes.map(s => s.id), unlocked: () => true, num: Number })
    expect(result.ok).toBe(true)
    for (const [i, d] of [doc, result.doc!].entries()) {
      const outer = analyze(d, ctx)
      expect(outer.cores.filter(c => c.core.kind === 'polygon')).toHaveLength(i + 1)
      expect(outer.cores.filter(c => c.core.kind === 'derived')).toHaveLength(1 - i)
      expect(bonus(inside(d))).toBeCloseTo(1.8)
      expect(outer.symmetry.n).toBe(8)
    }
  })
})

it('cutting the six strokes at crossings keeps the same nine interstices and two axial bonuses', () => {
  const d = placeShape(emptyDoc(), 'star', { ...p, n: 6, k: 2 }).doc
  for (const split of [1, 3, 6]) {
    const a = analyze(trace(d, split), ctx)
    expect(a.cores.filter(c => c.core.kind === 'derived')).toHaveLength(9)
    expect(a.lines.find(l => l.rule === 'st.coaxis')).toMatchObject({ count: 2, mul: 1.3 })
    expect(a.cores.filter(c => c.muls.some(m => m.rule === 'st.starglow'))).toHaveLength(1)
  }
})

it('keeps one stronger coincident child even after a share-code round trip renumbers the two designs', () => {
  const g = new Game()
  g.state.ward = 6
  g.state.research = R.research.all().filter(r => r.branch !== 'deepen').map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.upgrades['a.depth'] = 2
  g.state.upgrades['u.capacity'] = 24
  g.invalidate()
  const tri = add(emptyDoc(), 'tri', { ...p, cx: 0, cy: 0 })
  const strong = g.createDesign('direct', tri), weak = g.createDesign('traced', trace(tri, 1))
  const ref = (d: SigilDoc, id: string, rot = 0) => add(d, 'sub', { cx: 0, cy: 0, r: .3, rot, did: +id.slice(1) })
  const expected = g.economicForDoc(ref(emptyDoc(), strong))!.output.fire.toNumber()
  expect(expected).toBeGreaterThan(g.economicForDoc(ref(emptyDoc(), weak))!.output.fire.toNumber())
  const rotated = ref(ref(emptyDoc(), weak), strong, 2 * Math.PI / 3)
  expect(g.economicForDoc(rotated)!.output.fire.toNumber()).toBeCloseTo(expected, 12)
  const offset = g.createDesign('turned', add(emptyDoc(), 'tri', { ...p, cx: 0, cy: 0, rot: p.rot - .2 }))
  const matched = g.createDesign('matched', ref(ref(emptyDoc(), weak), offset, .2))
  expect(g.analysisFor(matched)?.shapesActive).toBe(1)
  expect(g.economicForDesign(matched)?.output.fire.toNumber()).toBeCloseTo(expected, 12)
  const original = g.createDesign('parent', ref(ref(emptyDoc(), weak), strong))
  const code = exportDesignPackage(buildDesignPackage(g.state, [original], 'test', 'design'))
  const [copy] = g.importDesignBundle(importDesignPackage(code)).roots
  for (const id of [original, copy]) {
    expect(g.analysisFor(id)?.shapesActive).toBe(1)
    expect(g.economicForDesign(id)?.output.fire.toNumber()).toBeCloseTo(expected, 12)
  }
})
