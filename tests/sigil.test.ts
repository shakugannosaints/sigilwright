import { describe, expect, it } from 'vitest'
import '../src/content/sigil'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, applyConstruct, deleteShapes, moveShapes, updateShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { BAL } from '../src/content/economy/balance'

// Rules found by drawing start at their base tier (deepening research raises them).
const INC = BAL.rules.incircle.base
const ECHO = BAL.rules.echo.base

const P = Math.PI
const ctx = defaultContext()
const tri = (doc: SigilDoc, R = 1, rot = P / 2, cx = 0, cy = 0) => addShape(doc, 'tri', { cx, cy, R, rot })
const circle = (doc: SigilDoc, r: number, cx = 0, cy = 0) => addShape(doc, 'circle', { cx, cy, r })

describe('sigil analysis — design examples', () => {
  it('A: triangle inscribed in the ward = 0.84', () => {
    const { doc } = tri(emptyDoc())
    const a = analyze(doc, ctx)
    expect(a.kind).toBe('generator')
    expect(a.symmetry.n).toBe(3)
    expect(a.symmetry.mirror).toBe(true)
    expect(a.output.fire).toBeCloseTo(0.84, 6)
  })

  it('B: A + incircle = 0.84 × incircle tier', () => {
    const { doc: initialDoc, id } = tri(emptyDoc())
    let doc = initialDoc
    doc = applyConstruct(doc, id, 'incircle').doc
    expect(analyze(doc, ctx).output.fire).toBeCloseTo(0.84 * INC, 6)
  })

  it('C: hexagram sharing ward and incircle = 2.4 × incircle tier', () => {
    const { doc: initialDoc, id } = tri(emptyDoc())
    let doc = initialDoc
    doc = tri(doc, 1, P / 2 + P / 3).doc
    doc = applyConstruct(doc, id, 'incircle').doc
    const a = analyze(doc, ctx)
    expect(a.symmetry.n).toBe(6)
    expect(a.output.fire).toBeCloseTo(2.4 * INC, 6)
    expect(a.named.map(n => n.id)).toContain('named.hexagram')
  })

  it('D/D′: capacity changes the optimum (D beats C only with capacity 10)', () => {
    let d = emptyDoc()
    for (let k = 0; k < 3; k++) {
      const a = P / 2 + (2 * P * k) / 3
      const r = tri(d, 0.35, a, 0.55 * Math.cos(a), 0.55 * Math.sin(a))
      d = applyConstruct(r.doc, r.id, 'circumcircle').doc
      d = applyConstruct(d, r.id, 'incircle').doc
    }
    const at8 = analyze(d, ctx).output.fire
    const at10 = analyze(d, { ...ctx, capacity: 10 }).output.fire
    const c = 2.4 * INC
    expect(at8).toBeLessThan(c)
    expect(at10).toBeGreaterThan(c)
  })
  it('E/F: concentric echo diminishing returns', () => {
    let d = emptyDoc()
    const t1 = tri(d, 0.8); d = t1.doc
    d = tri(d, 0.8, P / 2 + P / 3).doc
    d = applyConstruct(d, t1.id, 'incircle').doc
    d = circle(d, 0.8).doc
    d = circle(d, 0.86).doc
    d = circle(d, 0.93).doc
    const roomy = { ...ctx, capacity: 20 }
    const e = analyze(d, roomy)
    expect(e.output.fire).toBeCloseTo(2 * 0.1 * 5 * INC * (1 + ECHO * (1 - 0.6 ** 3)) * 2 * 1.2, 4)
    d = circle(d, 0.97).doc
    const f = analyze(d, roomy)
    expect(f.output.fire / e.output.fire).toBeCloseTo((1 + ECHO * (1 - 0.6 ** 4)) / (1 + ECHO * (1 - 0.6 ** 3)), 4)
  })

  it('overload reduces efficiency quadratically', () => {
    let d = emptyDoc()
    for (let i = 0; i < 8; i++) d = circle(d, 0.2 + i * 0.09).doc
    const a = analyze(d, { ...ctx, capacity: 4 })
    expect(a.load).toBeGreaterThan(4)
    expect(a.eta).toBeCloseTo((4 / a.load) ** 2, 6)
  })
})

describe('sigil analysis — features', () => {
  it('shapes below precision are excluded', () => {
    const { doc } = tri(emptyDoc(), 0.05)
    const a = analyze(doc, ctx)
    expect(a.shapesActive).toBe(0)
    expect(a.kind).toBe('amplifier')
  })

  it('amplifier from rings', () => {
    let d = emptyDoc()
    d = circle(d, 0.5).doc
    d = circle(d, 0.7).doc
    const a = analyze(d, ctx)
    expect(a.kind).toBe('amplifier')
    expect(a.m).toBeGreaterThan(1)
    expect(a.T).toBeCloseTo(2, 6)
  })

  it('square and hexagon cores produce earth and water', () => {
    let d = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: 1, rot: P / 4 }).doc
    d = addShape(d, 'hex', { cx: 0, cy: 0, R: 0.5, rot: P / 2 }).doc
    const a = analyze(d, ctx)
    expect(a.output.earth).toBeGreaterThan(0)
    expect(a.output.water).toBeGreaterThan(0)
  })

  it('spokes core produces wind', () => {
    let d = emptyDoc()
    for (let i = 0; i < 3; i++) d = addShape(d, 'segment', { x1: 0, y1: 0, x2: Math.cos(P / 2 + (2 * P * i) / 3), y2: Math.sin(P / 2 + (2 * P * i) / 3) }).doc
    const a = analyze(d, ctx)
    expect(a.output.wind).toBeGreaterThan(0)
    // Tips on the ward → circumscribed
    expect(a.cores[0].muls.some(m => m.rule === 'st.circum')).toBe(true)
  })

  it('counts only arms with a segment endpoint at the hub, even among crossing diameters', () => {
    let d = emptyDoc()
    for (let i = 1; i < 8; i++) {
      const x = .255 * Math.cos(i * P / 8), y = .255 * Math.sin(i * P / 8)
      d = addShape(d, 'segment', { x1: -x, y1: -y, x2: x, y2: y }).doc
    }
    for (const x of [-.255, .255]) d = addShape(d, 'segment', { x1: 0, y1: 0, x2: x, y2: 0 }).doc
    expect(analyze(d, ctx).output.wind).toBe(0)
  })

  it('keeps a valid three-spoke core when an unrelated diameter crosses its hub', () => {
    let d = emptyDoc()
    for (let i = 0; i < 3; i++) {
      const angle = 2 * P * i / 3
      d = addShape(d, 'segment', { x1: .6 * Math.cos(angle), y1: .6 * Math.sin(angle), x2: 0, y2: 0 }).doc
    }
    const crossed = addShape(d, 'segment', { x1: 0, y1: -.8, x2: 0, y2: .8 }).doc
    const cores = analyze(crossed, ctx).cores.filter(c => c.core.kind === 'spokes')
    expect(cores).toHaveLength(1)
    expect(cores[0].core.sides).toBe(3)
    expect(cores[0].core.shapeIds).toEqual(d.shapes.map(s => s.id))
  })

  it('unknown rules are reported as unknown resonance', () => {
    let d = emptyDoc()
    const c = circle(d, 0.3, -0.15, 0); d = c.doc
    d = circle(d, 0.3, 0.15, 0).doc
    d = tri(d, 0.1, P / 2).doc
    const a = analyze(d, { ...ctx, precision: 0.05, ruleState: id => (id === 'st.vesica' ? 'unknown' : 'mastered') })
    expect(a.unknown).toContain('st.vesica')
  })

  it('seed of life is detected via orbit', () => {
    const { doc: initialDoc, id } = circle(emptyDoc(), 0.3)
    let doc = initialDoc
    doc = applyConstruct(doc, id, 'orbit').doc
    const a = analyze(doc, ctx)
    expect(a.named.map(n => n.id)).toContain('named.seed')
  })
})

describe('document ops', () => {
  it('editing a derived circumcircle resizes its source', () => {
    const { doc: initialDoc, id } = tri(emptyDoc(), 0.5)
    let doc = initialDoc
    const r = applyConstruct(doc, id, 'circumcircle')
    doc = updateShape(r.doc, r.ids[0], { cx: 0, cy: 0, r: 0.7 })
    expect(doc.shapes.find(s => s.id === id)!.p.R).toBeCloseTo(0.7, 9)
  })

  it('rotate copies follow the source and delete as a group', () => {
    const { doc: initialDoc, id } = tri(emptyDoc(), 0.3, P / 2, 0, 0.5)
    let doc = initialDoc
    const r = applyConstruct(doc, id, 'rotate', { n: 3 })
    expect(r.ids.length).toBe(2)
    doc = moveShapes(r.doc, [id], { x: 0, y: 0.1 })
    const copy = doc.shapes.find(s => s.id === r.ids[0])!
    expect(Math.hypot(copy.p.cx, copy.p.cy)).toBeCloseTo(0.6, 9)
    expect(analyze(doc, ctx).symmetry.n).toBe(3)
    doc = deleteShapes(doc, [r.ids[1]])
    expect(doc.shapes.length).toBe(0)
  })
})
