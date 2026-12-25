import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { STAR_COMPOUNDS, STAR_PAIRS } from '../src/content/primitives/shapes'
import { addShape, placeShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { BAL } from '../src/content/economy/balance'
import { contour, sameContour, INK_EPS } from '../src/core/geometry/contour'
import { runCommand, runCommands } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'

const P = Math.PI
const star = () => R.primitives.must('star')
const C = defaultContext({ wardTier: 4, capacity: 200, precision: 0.02 })
const sig = (d: SigilDoc) => {
  const a = analyze(d, C)
  return { total: a.total, cores: a.cores.length, named: a.named.map(n => n.id).sort(), lines: a.lines.map(l => `${l.rule}:${(l as { mul?: number }).mul ?? ''}`).sort() }
}

describe('star tool variants', () => {
  const hexagram = (rot = P / 2, cx = 0, cy = 0) => placeShape(emptyDoc(), 'star', { cx, cy, R: 0.8, rot, n: 6, k: 2 }).doc
  const withHex = (d: SigilDoc, R = 0.4, rot = P / 2, cx = 0, cy = 0) => addShape(d, 'hex', { cx, cy, R, rot }).doc
  it('starglow recognises the screenshot hexagon on the hexagram inner boundary', () => {
    const d = withHex(hexagram())
    const a = analyze(d, C)
    const hex = a.cores.find(c => c.core.shapeIds.includes(d.shapes[2].id))!
    expect(hex.muls.find(m => m.rule === 'st.starglow')?.mul).toBeCloseTo(1 + 6 * BAL.rules.starglow.base)
    expect(a.lines.find(l => l.rule === 'st.starglow')?.highlight).toEqual(expect.arrayContaining(d.shapes.map(s => s.id)))
    expect(a.cores.filter(c => c.core.kind === 'polygon' && (c.core.shapeIds.includes(d.shapes[0].id) || c.core.shapeIds.includes(d.shapes[1].id))).every(c => !c.muls.some(m => m.rule === 'st.starglow'))).toBe(true)
  })
  it('starglow recognises a rotated, translated, hand-drawn hexagram', () => {
    const rot = 0.21, cx = 0.05, cy = -0.07
    let d = addShape(emptyDoc(), 'tri', { cx, cy, R: 0.8, rot }).doc
    d = addShape(d, 'tri', { cx, cy, R: 0.8, rot: rot + P }).doc
    d = withHex(d, 0.3, rot, cx, cy)
    expect(analyze(d, C).lines.some(l => l.rule === 'st.starglow')).toBe(true)
  })
  it('starglow includes the full intersection hexagon boundary', () => {
    const a = analyze(withHex(hexagram(), 0.8 / Math.sqrt(3), 0), C)
    expect(a.lines.some(l => l.rule === 'st.starglow')).toBe(true)
  })
  it('starglow keeps the corner bonuses of every single-stroke star variant', () => {
    for (const [n, k] of STAR_PAIRS) {
      const d = withHex(placeShape(emptyDoc(), 'star', { cx: 0, cy: 0, R: 0.8, rot: P / 2, n, k }).doc, 0.05)
      expect(analyze(d, C).cores[0].muls.find(m => m.rule === 'st.starglow')?.mul, `${n}/${k}`).toBeCloseTo(1 + n * BAL.rules.starglow.base)
    }
  })
  it('a guide triangle cannot complete a starglow hexagram', () => {
    const d = withHex(hexagram())
    d.shapes[1].guide = true
    expect(analyze(d, C).lines.some(l => l.rule === 'st.starglow')).toBe(false)
  })
  it('starglow rejects oversized cores and incomplete or misaligned hexagrams', () => {
    const oversized = withHex(hexagram(), 0.5)
    expect(analyze(oversized, C).cores.find(c => c.core.sourceShapeId === oversized.shapes[2].id)!.muls.some(m => m.rule === 'st.starglow')).toBe(false)
    for (const second of [null, { cx: 0.04, cy: 0, R: 0.8, rot: -P / 2 }, { cx: 0, cy: 0, R: 0.75, rot: -P / 2 }, { cx: 0, cy: 0, R: 0.8, rot: -P / 2 + 0.1 }]) {
      let d = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.8, rot: P / 2 }).doc
      if (second) d = addShape(d, 'tri', second).doc
      expect(analyze(withHex(d, 0.2), C).lines.some(l => l.rule === 'st.starglow')).toBe(false)
    }
  })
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
    expect(STAR_COMPOUNDS.map(c => `${c.n}/${c.k}`)).toEqual(['6/2', '8/2', '10/2', '12/2'])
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
  it.each(STAR_COMPOUNDS)('previews and places {$n/$k} as two editable $part outlines', ({ n, k, part }) => {
    const base = { cx: .07, cy: -.04, R: .78, rot: .21 }
    const p = { ...base, n, k }
    const { doc, ids } = placeShape(emptyDoc(), 'star', p)
    const first = addShape(emptyDoc(), part, base).doc
    const hand = addShape(first, part, { ...base, rot: base.rot + 2 * P / n }).doc
    expect(doc).toEqual(hand)
    expect(ids).toEqual(hand.shapes.map(s => s.id))
    const ink = doc.shapes.flatMap(s => R.primitives.must(s.prim).geom(s.p).curves)
    expect(sameContour(contour(ink), contour(star().geom(p).curves), INK_EPS)).toBe(true)
    const stored = addShape(emptyDoc(), 'star', p).doc.shapes[0].p
    expect(STAR_PAIRS).toContainEqual([stored.n, stored.k])
  })
})

describe('compound star commands', () => {
  const env = () => ({ doc: emptyDoc(), selection: [], unlocked: () => true, num: tryEvaluate })
  it.each(STAR_COMPOUNDS)('selects both $part shapes and checks component permissions for {$n/$k}', ({ n, k, part }) => {
    const command = `star n=${n} k=${k} r=0.8 rot=90`
    const result = runCommand(command, env())
    const tool = placeShape(emptyDoc(), 'star', { n, k, R: .8, cx: 0, cy: 0, rot: P / 2 })
    expect(result).toMatchObject({ ok: true, doc: tool.doc, select: tool.ids, message: { key: 'cmd.msg.constructed', params: { count: 2 } } })
    for (const denied of ['star', part]) {
      const locked = { ...env(), unlocked: (_: string, id: string) => id !== denied }
      expect(runCommand(command, locked)).toMatchObject({ ok: false, message: { key: 'cmd.msg.research', params: { name: 'prim.' + denied } } })
    }
    const blocked = { ...env(), canPlace: (_: SigilDoc, id: string) => id !== part }
    expect(runCommand(command, blocked)).toMatchObject({ ok: false, message: { key: 'cmd.msg.trialShape' } })
    const guides = runCommand(command + ' guide=1', blocked).doc!.shapes
    expect(guides.map(s => [s.prim, s.guide])).toEqual([[part, true], [part, true]])
  })
  it('preserves the single-stroke eight-point star when k is omitted', () => {
    const legacy = runCommand('star n=8', env())
    expect(legacy.doc).toEqual(runCommand('star n=8 k=3', env()).doc)
    expect(legacy.doc!.shapes.map(s => s.prim)).toEqual(['star'])
  })
  it('counts both polygons on every loop iteration before committing a trial script', async () => {
    const state = { ...env(), canPlace: (doc: SigilDoc, _id: string, count = 1) => doc.shapes.length + count <= 3 }
    const result = await runCommands('for i=1..2 { star n=8 k=2 }', () => state, () => { throw new Error('unexpected commit') })
    expect(result.completed).toBe(0)
    expect(result.last?.message).toMatchObject({ key: 'cmd.msg.loopFailed', params: { i: 2 } })
  })
})
