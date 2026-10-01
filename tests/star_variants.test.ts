import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { STAR_COMPOUNDS, STAR_PAIRS } from '../src/content/primitives/shapes'
import { addShape, placeShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { analyze, defaultContext } from '../src/core/sigil/analyze'

const P = Math.PI
const star = () => R.primitives.must('star')
const C = defaultContext({ wardTier: 4, capacity: 200, precision: 0.02 })
const sig = (d: SigilDoc) => {
  const a = analyze(d, C)
  return { total: a.total, cores: a.cores.length, named: a.named.map(n => n.id).sort(), lines: a.lines.map(l => `${l.rule}:${(l as { mul?: number }).mul ?? ''}`).sort() }
}

describe('star tool variants', () => {
  it('every true star {n/k} survives creation and normalisation', () => {
    for (const [n, k] of STAR_PAIRS) {
      const p = star().create({ x: 0, y: 0 }, { x: 0, y: 0.8 }, { defaultSize: 0.5, variant: { n, k } })
      const r = placeShape(emptyDoc(), 'star', p)
      expect(r.ids.length).toBe(1)
      expect(r.doc.shapes[0].prim).toBe('star')
      expect([r.doc.shapes[0].p.n, r.doc.shapes[0].p.k], `${n}/${k}`).toEqual([n, k])
    }
  })
  it('{6/2} places two triangles, identical to drawing them by hand', () => {
    expect(STAR_COMPOUNDS.map(c => `${c.n}/${c.k}`)).toEqual(['6/2'])
    const p = star().create({ x: 0, y: 0 }, { x: 0, y: 0.9 }, { defaultSize: 0.5, variant: { n: 6, k: 2 } })
    const viaTool = placeShape(emptyDoc(), 'star', p)
    expect(viaTool.ids.length).toBe(2)
    expect(viaTool.doc.shapes.map(s => s.prim)).toEqual(['tri', 'tri'])
    let byHand = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.9, rot: P / 2 }).doc
    byHand = addShape(byHand, 'tri', { cx: 0, cy: 0, R: 0.9, rot: -P / 2 }).doc
    expect(sig(viaTool.doc)).toEqual(sig(byHand))
    // With both rings it is the named hexagram.
    const ring = (d: SigilDoc) => addShape(addShape(d, 'circle', { cx: 0, cy: 0, r: 0.9 }).doc, 'circle', { cx: 0, cy: 0, r: 0.45 }).doc
    expect(sig(ring(viaTool.doc)).named).toContain('named.hexagram')
  })
  it('the {6/2} preview outline matches the two placed triangles', () => {
    const p = { cx: 0, cy: 0, R: 1, rot: P / 2, n: 6, k: 2 }
    const outline = star().geom(p).vertices.map(v => Math.atan2(v.y, v.x))
    const parts = star().expand!(p)!.flatMap(x => R.primitives.must(x.prim).geom(x.p).vertices.map(v => Math.atan2(v.y, v.x)))
    const norm = (a: number[]) => a.map(x => ((x % (2 * P)) + 2 * P) % (2 * P)).map(x => x.toFixed(6)).sort()
    expect(norm(parts)).toEqual(norm(outline))
  })
  it('a document never stores a compound star', () => {
    const d = addShape(emptyDoc(), 'star', { cx: 0, cy: 0, R: 0.9, rot: P / 2, n: 6, k: 2 }).doc
    expect([d.shapes[0].p.n, d.shapes[0].p.k]).not.toEqual([6, 2])
  })
})
