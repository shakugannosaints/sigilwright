import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import graduation from './fixtures/planar-graduation.json'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { localPaintGeometry } from '../src/core/paint/geometry'
import { appendPaintLines, type PaintBand, type PaintLine, type PaintResult } from '../src/core/paint/types'
import * as paintTypes from '../src/core/paint/types'
import * as paintDetails from '../src/core/paint/details'
import { editPaint } from '../src/core/paint/edit'

const fire: PaintBand[] = [{ from: 0, to: 1, color: 'fire', strength: 1 }]
function game() {
  const g = new Game(deserialize(JSON.stringify(graduation.state)))
  g.state.blueprint = { nodes: [], links: [] }
  for (const r of R.research.all()) if (r.id.startsWith('r.coating.')) g.state.research.push(r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate(); return g
}
function withoutCoating(g: Game) {
  const plain = new Game(deserialize(serialize(g.state)))
  plain.state.research = plain.state.research.filter(id => !id.startsWith('r.coating.'))
  plain.invalidate(); return plain
}
function dense() {
  let doc = emptyDoc()
  for (let i = 0; i < 24; i++) doc = addShape(doc, 'tri', {
    cx: 0, cy: 0, R: .4 + Math.floor(i / 6) * .08, rot: i * Math.PI / 18,
  }).doc
  return addShape(doc, 'circle', { cx: 0, cy: 0, r: .95 }).doc
}
describe('coating completion depends on actual economic work', () => {
  it('does not turn missing carrier colors into a large planar symmetry search', () => {
    const g = game(); let doc = dense()
    for (const [cx, cy] of [[-.04, 0], [.04, 0], [0, .04]]) {
      doc = addShape(doc, 'circle', { cx, cy, r: .9 }).doc
      doc.shapes.at(-1)!.paint = [{ from: 0, to: 1, color: 'aether', strength: 1 }]
    }
    expect(g.analyzeDoc(doc).cores.some(c => c.core.element === 'aether')).toBe(false)
    const plain = withoutCoating(g).economicForDoc(doc)!, result = g.economicForDoc(doc)!
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(plain.total).toNumber()).toBeCloseTo(1)
  })
  it('keeps computed nested income when only its diagnostic list is large', () => {
    const g = game(), leaf = dense(); leaf.shapes[0].paint = fire
    const child = g.createDesign('Painted sources', leaf); let root = emptyDoc()
    for (let i = 0; i < 70; i++) root = addShape(root, 'sub', {
      cx: (i % 9 - 4) * .16, cy: (Math.floor(i / 9) - 3.5) * .16, r: .04, rot: 0, did: Number(child.slice(1)),
    }).doc
    const id = g.createDesign('Many placements', root), plain = withoutCoating(g).economicForDesign(id)!, result = g.economicForDesign(id)!
    expect(plain.total.gt(0)).toBe(true)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.gte(plain.total)).toBe(true)
    expect(result.paint!.lines.length).toBeLessThanOrEqual(paintTypes.PAINT_LINE_LIMIT)
    expect(result.paint!.linesTruncated).toBe(true)
    // Compare the same canonical snapshot with every diagnostic retained. Only
    // presentation is replaced in this oracle; the real economic pass is shared.
    const snapshot = serialize(g.state), capped = new Game(deserialize(snapshot)).economicForDesign(id)!
    const append = vi.spyOn(paintTypes, 'appendPaintLines').mockImplementation((target, lines) => { target.lines.push(...lines) })
    const project = vi.spyOn(paintDetails, 'appendInheritedPaint').mockImplementation((target, child, prefix) => {
      paintTypes.appendPaintLines(target,child.lines.map(line=>({ ...line,ids:[prefix,...line.ids.map(id=>prefix+'/'+id)] })))
    })
    const full = (() => {
      try { return new Game(deserialize(snapshot)).economicForDesign(id)! } finally { project.mockRestore();append.mockRestore() }
    })()
    expect(full.paint!.lines.length).toBeGreaterThan(16384)
    expect(capped.total.eq(full.total)).toBe(true)
    for (const [element, amount] of Object.entries(full.output)) expect(capped.output[element as keyof typeof capped.output].eq(amount)).toBe(true)
  })
  it('merges disjoint physical color intervals without scanning every inactive stroke', () => {
    const g = game(); let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    for (let i = 0; i < 320; i++) {
      doc = addShape(doc, 'segment', { x1: -.8, y1: -.8, x2: .8, y2: -.8 }, { guide: true }).doc
      doc.shapes.at(-1)!.paint = [{ from: i / 320, to: (i + 1) / 320, color: 'fire', strength: 1 }]
    }
    const geometry = localPaintGeometry(doc), result = g.economicForDoc(doc)!
    expect(geometry.complete).toBe(true)
    expect(geometry.line).toBeCloseTo(1.6)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.gt(0)).toBe(true)
  })
  it('preserves the strongest late discovery evidence when diagnostics are shortened', () => {
    const g = game(), result: PaintResult = { version: 1, complete: true, used: 1, budget: 48, dilution: 1, lines: [], source: {}, fusion: {} }
    const lines: PaintLine[] = Array.from({ length: 16384 }, () => ({ law: 'core', score: 0, gain: 0, active: true, ids: [] }))
    lines.push({ law: 'fusionRegion', score: .9, gain: 0, active: false, ids: ['late'] })
    appendPaintLines(result, lines)
    expect(result.complete).toBe(true)
    expect(result.linesTruncated).toBe(true)
    expect(result.lines.length).toBeLessThanOrEqual(16384)
    expect(result.lines.some(l => l.ids.includes('late') && l.score === .9)).toBe(true)
    g.state.research = g.state.research.filter(id => id !== 'r.coating.law.fusionRegion'); g.invalidate()
    g.state.rules['paint.fusionRegion'] = 'unknown'
    g.noticePaint(result)
    expect(g.state.rules['paint.fusionRegion']).toBe('aware')
    expect(g.researchDiscovered('r.coating.law.fusionRegion')).toBe(false)
  })
  it('keeps an existing productive work intact when a bulk paint edit exceeds its transaction budget', () => {
    const g = game(); let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    for (let i = 0; i < 350; i++) doc = addShape(doc, 'segment', { x1: -.8, y1: -.7, x2: .8, y2: -.7 }, { guide: true }).doc
    const before = JSON.stringify(doc), rate = g.economicForDoc(doc)!.total
    expect(() => editPaint(doc, doc.shapes.map(s => s.id), g.ctx().paint, { color: 'fire' })).toThrow('paint.budget')
    expect(JSON.stringify(doc)).toBe(before)
    expect(g.economicForDoc(doc)!.total.eq(rate)).toBe(true)
    expect(rate.gt(0)).toBe(true)
  })
})
