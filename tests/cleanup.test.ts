import { describe, expect, it } from 'vitest'
import '../src/content'
import { cleanOverlaps, addShape, applyConstruct, groupMembers, updateShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params, type SigilDoc } from '../src/core/sigil/types'
import { analyze, defaultContext } from '../src/core/sigil/analyze'

const TAU = Math.PI * 2
const ctx = defaultContext({ wardTier: 4, capacity: 200, precision: 0.02 })

function score(doc: SigilDoc) {
  const a = analyze(doc, ctx)
  return { kind: a.kind, output: a.output, total: a.total, m: a.m, T: a.T, load: a.load, symmetry: a.symmetry, active: a.shapesActive }
}

describe('clean overlapping drawings', () => {
  it('removes redundant members of a rotation group without deleting its distinct members or changing its score', () => {
    const root = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: 0 })
    const rotated = applyConstruct(root.doc, root.id, 'rotate', { n: 6 }).doc
    const before = JSON.stringify(rotated)
    const r = cleanOverlaps(rotated)
    expect(r.replacements.size).toBe(4)
    expect(r.doc.shapes.map(s => s.id)).toEqual(['s1', 's2'])
    expect(groupMembers(r.doc, 's1')).toEqual(['s1', 's2'])
    expect(score(r.doc)).toEqual(score(rotated))
    expect(r.doc.nextSeq).toBe(rotated.nextSeq)
    expect(addShape(r.doc, 'circle', { cx: 0, cy: 0, r: 0.2 }).id).toBe('s7')
    expect(JSON.stringify(rotated)).toBe(before)
    expect(cleanOverlaps(r.doc).doc).toBe(r.doc)
  })

  it.each<[string, Params, number]>([
    ['tri', { cx: 0, cy: 0, R: 0.4, rot: 0 }, 3],
    ['square', { cx: 0, cy: 0, R: 0.4, rot: 0 }, 4],
    ['pent', { cx: 0, cy: 0, R: 0.4, rot: 0 }, 5],
    ['hex', { cx: 0, cy: 0, R: 0.4, rot: 0 }, 6],
    ['star', { cx: 0, cy: 0, R: 0.4, rot: 0, n: 5, k: 2 }, 5],
    ['rose', { cx: 0, cy: 0, R: 0.4, rot: 0, n: 6 }, 6],
    ['cycloid', { cx: 0, cy: 0, R: 0.4, rot: 0, n: 4 }, 4],
  ])('recognizes the rotational period of %s', (prim, p, n) => {
    const root = addShape(emptyDoc(), prim, p)
    const doc = applyConstruct(root.doc, root.id, 'rotate', { n }).doc
    const r = cleanOverlaps(doc)
    expect(r.doc.shapes.map(s => s.id)).toEqual([root.id])
    expect(r.replacements.size).toBe(n - 1)
  })

  it('cleans repeated centered circles but preserves every member of an orbit away from the center', () => {
    const centered = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.2 })
    expect(cleanOverlaps(applyConstruct(centered.doc, centered.id, 'rotate', { n: 8 }).doc).doc.shapes).toHaveLength(1)
    const offCenter = addShape(emptyDoc(), 'circle', { cx: 0.5, cy: 0, r: 0.2 })
    const orbit = applyConstruct(offCenter.doc, offCenter.id, 'rotate', { n: 8 }).doc
    expect(cleanOverlaps(orbit).doc).toBe(orbit)
  })

  it('recognizes reversed segment endpoints and full-turn rays while retaining opposite rays and partial overlaps', () => {
    let doc = addShape(emptyDoc(), 'segment', { x1: 0, y1: 0, x2: 0.5, y2: 0 }).doc
    doc = addShape(doc, 'segment', { x1: 0.5, y1: 0, x2: 0, y2: 0 }).doc
    doc = addShape(doc, 'segment', { x1: 0.2, y1: 0, x2: 0.7, y2: 0 }).doc
    doc = addShape(doc, 'ray', { x: 0, y: 0, a: 0 }).doc
    doc = addShape(doc, 'ray', { x: 0, y: 0, a: TAU }).doc
    doc = addShape(doc, 'ray', { x: 0, y: 0, a: Math.PI }).doc
    expect(cleanOverlaps(doc).doc.shapes.map(s => s.id)).toEqual(['s1', 's3', 's4', 's6'])
  })

  it('preserves nearby drawings, different sizes, curve variants and winding directions', () => {
    let doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.4 }).doc
    doc = addShape(doc, 'circle', { cx: 0.0005, cy: 0, r: 0.4 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.4005 }).doc
    doc = addShape(doc, 'star', { cx: 0, cy: 0, R: 0.4, rot: 0, n: 7, k: 2 }).doc
    doc = addShape(doc, 'star', { cx: 0, cy: 0, R: 0.4, rot: 0, n: 7, k: 3 }).doc
    const p = { cx: 0, cy: 0, R: 0.4, rot: 0, q: 4, w: 1 }
    doc = addShape(doc, 'spiral', p).doc
    doc = addShape(doc, 'spiral', { ...p, q: 6 }).doc
    doc = addShape(doc, 'spiral', { ...p, w: -1 }).doc
    expect(cleanOverlaps(doc).doc).toBe(doc)
  })

  it('keeps one normal shape and one guide at the same position, including inscription metadata', () => {
    let doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: 0.4 }, { guide: true }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.4 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.4 }, { guide: true }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.4 }).doc
    doc.ins = { text: '炎磐' }
    const r = cleanOverlaps(doc)
    expect(r.doc.shapes.map(s => [s.id, !!s.guide])).toEqual([['s1', true], ['s2', false]])
    expect([...r.replacements]).toEqual([['s3', 's1'], ['s4', 's2']])
    expect(r.doc.ins).toEqual(doc.ins)
  })

  it('compares sub-sigil contents and orientation instead of only their overlapping rings', () => {
    const p = { cx: 0, cy: 0, r: 0.4, rot: 0, did: 1 }
    let doc = addShape(emptyDoc(), 'sub', p).doc
    doc = addShape(doc, 'sub', { ...p, rot: TAU }).doc
    doc = addShape(doc, 'sub', { ...p, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'sub', { ...p, did: 2 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.4 }).doc
    expect(cleanOverlaps(doc).doc.shapes.map(s => s.id)).toEqual(['s1', 's3', 's4', 's5'])
  })

  it('redirects surviving construction bindings to the retained source and keeps live editing intact', () => {
    const p = { cx: 0, cy: 0, R: 0.6, rot: 0 }
    const root = addShape(emptyDoc(), 'tri', p)
    const copy = addShape(root.doc, 'tri', { ...p, rot: TAU / 3 })
    const circle = applyConstruct(copy.doc, copy.id, 'circumcircle')
    const next = cleanOverlaps(circle.doc).doc
    expect(next.shapes.map(s => s.id)).toEqual([root.id, circle.ids[0]])
    expect(next.shapes[1].bind?.source).toBe(root.id)
    expect(next.shapes[1].p).toEqual(circle.doc.shapes[2].p)
    expect(updateShape(next, root.id, { ...p, R: 0.7 }).shapes[1].p.r).toBe(0.7)
    expect(circle.doc.shapes[2].bind?.source).toBe(copy.id)
  })

  it('leaves a surviving drawing in place when its old binding cannot be reproduced by the replacement source', () => {
    const p = { cx: 0, cy: 0, R: 0.6, rot: 0 }
    const root = addShape(emptyDoc(), 'tri', p)
    const copy = addShape(root.doc, 'tri', p)
    const circle = applyConstruct(copy.doc, copy.id, 'circumcircle')
    circle.doc.shapes[2].p.r = 0.8
    const next = cleanOverlaps(circle.doc).doc
    expect(next.shapes[1].p.r).toBe(0.8)
    expect(next.shapes[1].bind).toBeUndefined()
  })

  it('retains unknown primitives from newer saves', () => {
    const doc: SigilDoc = { nextSeq: 3, shapes: [1, 2].map(seq => ({ id: `s${seq}`, seq, prim: 'future-shape', p: { r: 0.4 } })) }
    expect(cleanOverlaps(doc).doc).toBe(doc)
  })
})
