import { describe, expect, it } from 'vitest'
import '../src/content'
import { addShape, applyConstruct, duplicateShapes, insertShapes, shapesFrame, transformShapes } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { xfRotate, xfScale } from '../src/core/sigil/xf'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { runCommand } from '../src/core/commands/parse'

const C = defaultContext({ wardTier: 4, capacity: 200, precision: 0.02 })
const P = Math.PI

/** Triangle + circumcircle + a 3-fold rotate group of small circles: links of several kinds. */
function sample(): SigilDoc {
  let d = emptyDoc()
  const t = addShape(d, 'tri', { cx: 0, cy: 0, R: 0.6, rot: P / 2 }); d = t.doc
  d = applyConstruct(d, t.id, 'circumcircle').doc
  const c = addShape(d, 'circle', { cx: 0, cy: 0.75, r: 0.15 }); d = c.doc
  d = applyConstruct(d, c.id, 'rotate', { n: 3 }).doc
  return d
}
const sig = (d: SigilDoc) => { const a = analyze(d, C); return { total: a.total, kind: a.kind, lines: a.lines.map(l => l.rule).sort(), named: a.named.map(n => n.id).sort() } }

describe('insert a design', () => {
  it('inserting into an empty design reproduces it exactly, links included', () => {
    const src = sample()
    const r = insertShapes(emptyDoc(), src.shapes)
    expect(r.ids.length).toBe(src.shapes.length)
    expect(r.doc.shapes.filter(s => s.bind).length).toBe(src.shapes.filter(s => s.bind).length)
    expect(sig(r.doc)).toEqual(sig(src))
  })
  it('inserted shapes get fresh ids after the host shapes and rebind among themselves', () => {
    const host = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: 0.9, rot: P / 4 }).doc
    const src = sample()
    const r = insertShapes(host, src.shapes)
    expect(r.doc.shapes.length).toBe(1 + src.shapes.length)
    expect(new Set(r.doc.shapes.map(s => s.id)).size).toBe(r.doc.shapes.length)
    const ids = new Set(r.ids)
    for (const s of r.doc.shapes) if (s.bind) expect(ids.has(s.bind.source)).toBe(true)
  })
  it('a derived shape copied without its source becomes an independent shape in place', () => {
    const src = sample()
    const derived = src.shapes.filter(s => s.bind)
    const r = insertShapes(emptyDoc(), derived)
    expect(r.doc.shapes.every(s => !s.bind)).toBe(true)
    r.doc.shapes.forEach((s, i) => expect(s.p).toEqual(derived[i].p))
  })
  it('duplicate keeps links that still hold after the offset', () => {
    let d = emptyDoc()
    const t = addShape(d, 'tri', { cx: 0.2, cy: 0, R: 0.3, rot: P / 2 }); d = t.doc
    d = applyConstruct(d, t.id, 'circumcircle').doc
    const r = duplicateShapes(d, d.shapes.map(s => s.id), { x: 0.06, y: -0.06 })
    expect(r.doc.shapes.filter(s => s.bind).length).toBe(2)
  })
})

describe('whole-selection transforms', () => {
  it('scaling about the ward centre keeps every link and scales the figure', () => {
    const d = sample()
    const ids = d.shapes.map(s => s.id)
    const out = transformShapes(d, ids, xfScale(0.5))
    expect(out.shapes.filter(s => s.bind).length).toBe(d.shapes.filter(s => s.bind).length)
    const f0 = shapesFrame(d, ids)!, f1 = shapesFrame(out, ids)!
    expect(f1.r).toBeCloseTo(f0.r * 0.5, 9)
  })
  it('rotating a rotate group about another point turns it into independent shapes at the right place', () => {
    const d = sample()
    const ids = d.shapes.map(s => s.id)
    const out = transformShapes(d, ids, xfRotate(P / 6, { x: 0.3, y: 0 }))
    for (const s of out.shapes) {
      const before = d.shapes.find(x => x.id === s.id)!
      const want = { x: 0.3 + (before.p.cx - 0.3) * Math.cos(P / 6) - before.p.cy * Math.sin(P / 6), y: (before.p.cx - 0.3) * Math.sin(P / 6) + before.p.cy * Math.cos(P / 6) }
      expect(s.p.cx).toBeCloseTo(want.x, 9)
      expect(s.p.cy).toBeCloseTo(want.y, 9)
    }
    // The circumcircle link is rigid, so it holds; the rotate copies pivot on the ward centre, so they detach.
    expect(out.shapes.find(s => s.prim === 'circle' && s.bind?.construct === 'circumcircle')).toBeTruthy()
  })
  it('a full turn by 120° maps the 3-fold figure onto itself (score unchanged)', () => {
    const d = sample()
    const out = transformShapes(d, d.shapes.map(s => s.id), xfRotate((2 * P) / 3))
    expect(sig(out)).toEqual(sig(d))
  })
})

describe('turn / scale commands', () => {
  const env = (doc: SigilDoc, selection: string[]) => ({ doc, selection, unlocked: () => true, num: (s: string) => (Number.isFinite(Number(s)) ? Number(s) : undefined) })
  it('scale f=0.5 about the shapes\u2019 centre', () => {
    const d = sample()
    const ids = d.shapes.map(s => s.id)
    const r = runCommand('scale f=0.5', env(d, ids))
    expect(r.ok).toBe(true)
    expect(shapesFrame(r.doc!, ids)!.r).toBeCloseTo(shapesFrame(d, ids)!.r * 0.5, 9)
  })
  it('turn a=90 rotates a segment', () => {
    const s = addShape(emptyDoc(), 'segment', { x1: 0, y1: 0, x2: 0.5, y2: 0 })
    const r = runCommand('turn a=90 x=0 y=0', env(s.doc, [s.id]))
    expect(r.ok).toBe(true)
    const p = r.doc!.shapes[0].p
    expect(p.x2).toBeCloseTo(0, 9)
    expect(p.y2).toBeCloseTo(0.5, 9)
  })
  it('scale needs a positive factor', () => {
    const d = sample()
    expect(runCommand('scale f=-1', env(d, [d.shapes[0].id])).ok).toBe(false)
  })
})
