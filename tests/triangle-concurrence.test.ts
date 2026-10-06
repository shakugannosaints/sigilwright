import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { straightContacts, independentSupports } from '../src/core/geometry/straight'
import { axes, concurrences, yantraOf } from '../src/content/rules/chapter6'
import { importDesignPackage } from '../src/core/save/designPackage'
import { Game } from '../src/core/economy/game'
import { yantraDoc } from '../tools/simulator/yantra'
import { latticeTriangles } from '../tools/audits/manual-economy-model'

const SHARE = 'SWDP1.eNqlkF-KwjAQxq-yzHNW2rRJtjnG7uPig7RhN4hJTYooxXsInsNXb-ODt3BSDFb8Q8UQGGYy3--bSQsL5by2BmRKYKpNBRIq5fWfAQJmMlOYHze7w3b_kWHFWdt4kL_pmJzbQtaCRh0CbgWVLUG2YNSy-VFzkIKA_5_U6iIDn2KfD49IqJ2eYa1xGot1kJZLkAmBctWF767L2QbjiIlEFDyjXBT5V8H5ek0ik0YmfYn5-RQaFuqg2SBoMmLJ1Xk4edYzyaNJ_p7JzSqiZ8KiCRtoQrHxAZb2uDxy-UBuSq_HR93dL2I4_TjcE8Aiue8'
const bundle = importDesignPackage(SHARE), reported = bundle.designs.find(d => d.id === bundle.roots[0])!.doc
const CTX = defaultContext({ wardTier: 6, precision: .0001, capacity: 1000, symCap: 60 })

function place(target: SigilDoc, doc: SigilDoc, scale = 1, x = 0, y = 0, rot = 0): SigilDoc {
  const c = Math.cos(rot), s = Math.sin(rot)
  const xf = { scale, angle: (a: number) => a + rot,
    point: (p: { x: number; y: number }) => ({ x: x + scale * (p.x * c - p.y * s), y: y + scale * (p.x * s + p.y * c) }) }
  for (const shape of doc.shapes) target = addShape(target, shape.prim, R.primitives.must(shape.prim).transform(shape.p, xf), { guide: shape.guide }).doc
  return target
}

function split(doc: SigilDoc, duplicate = false): SigilDoc {
  let d = emptyDoc()
  for (const shape of [...doc.shapes].reverse()) for (const edge of R.primitives.must(shape.prim).geom(shape.p).curves) if (edge.t === 'seg') {
    const m = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 }
    for (let i = 0; i < (duplicate ? 2 : 1); i++) for (const [a, b] of [[edge.b, m], [m, edge.a]])
      d = addShape(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
  }
  return d
}

describe('independent straight-line incidence', () => {
  it('folds reversed and subdivided shared ink into one supporting line', () => {
    const lines = straightContacts({ x: 0, y: 0 }, [
      { id: 'a', geom: { curves: [{ t: 'seg', a: { x: -1, y: 0 }, b: { x: 1, y: 0 } }] } },
      { id: 'b', geom: { curves: [{ t: 'seg', a: { x: 1, y: 0 }, b: { x: 0, y: 0 } }, { t: 'seg', a: { x: 0, y: 0 }, b: { x: -1, y: 0 } }] } },
      { id: 'c', geom: { curves: [{ t: 'seg', a: { x: 0, y: -1 }, b: { x: 0, y: 1 } }] } },
    ], .001)
    expect(lines).toHaveLength(2)
    expect(lines[0].ids).toEqual(['a', 'b'])
    expect(independentSupports(lines, 3)).toBe(false)
  })

  it('requires different outlines for the three different lines', () => {
    expect(independentSupports([{ ids: ['a'] }, { ids: ['a'] }, { ids: ['b', 'c'] }], 3)).toBe(false)
    expect(independentSupports([{ ids: ['a', 'b'] }, { ids: ['a'] }, { ids: ['b', 'c'] }], 3)).toBe(true)
  })
})

describe('triangle concurrence and Yantra witnesses', () => {
  it.each([reported, split(reported), split(reported, true)])('rejects the reported false positive for equivalent editing factorizations %#', doc => {
    const a = analyze(doc, CTX)
    expect(concurrences(a.features).points).toHaveLength(12)
    expect(yantraOf(a.features)).toBeNull()
    expect(a.named.map(n => n.id)).not.toContain('named.yantra')
    const group = axes(a.features).find(g => g.members.length >= 9)!
    expect(concurrences(a.features, new Set(group.members.map(m => m.s.id))).points.length).toBeLessThan(18)
  })

  it.each([.0001, .12])('the replacement sample supplies 21 genuine witnesses at precision %s', precision => {
    const a = analyze(yantraDoc(), { ...CTX, precision })
    expect(a.shapesActive).toBe(9)
    expect(concurrences(a.features).points).toHaveLength(21)
    expect(yantraOf(a.features)).not.toBeNull()
    expect(a.named.map(n => n.id)).toContain('named.yantra')
  })

  it('accepts an independently constructed rational lattice with real triple intersections', () => {
    const a = analyze(latticeTriangles(5), CTX)
    expect(concurrences(a.features).points.length).toBeGreaterThanOrEqual(18)
    expect(yantraOf(a.features)).not.toBeNull()
  })

  it('isolated concurrences elsewhere cannot complete an insufficient axis group', () => {
    let d = place(emptyDoc(), reported, .25, -.45)
    let crossing = emptyDoc()
    for (const [ay, rot, h, w] of [[.6, -Math.PI / 2, 1.2, .6], [-.6, Math.PI / 2, 1.2, .6], [.45, -Math.PI / 2, .45, .3]])
      crossing = addShape(crossing, 'itri', { ax: 0, ay, rot, h, w }).doc
    for (const [x, y, rot] of [[.2, 0, .2], [.55, 0, .4], [.2, .35, .6], [.55, .35, .8]]) d = place(d, crossing, .1, x, y, rot)
    const a = analyze(d, CTX)
    expect(concurrences(a.features).points.length).toBeGreaterThanOrEqual(18)
    expect(yantraOf(a.features)).toBeNull()
  })

  it('keeps searching after an insufficient axis when another group really qualifies', () => {
    const d = place(place(emptyDoc(), reported, .25, -.45), yantraDoc(), .3, .45)
    const a = analyze(d, CTX)
    const groups = axes(a.features).filter(g => g.members.length >= 9)
    expect(concurrences(a.features, new Set(groups[0].members.map(m => m.s.id))).points.length).toBeLessThan(18)
    expect(yantraOf(a.features)).not.toBeNull()
  })

  it('bindu and triangle bonuses use the same corrected concurrence count', () => {
    const g = new Game(); g.state.ward = 6; g.state.research.push('r.itri', 'r.sub')
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.invalidate()
    const child = g.createDesign('child', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc)
    const d = addShape(reported, 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .18, rot: 0 }).doc
    const a = g.analyzeDoc(d)
    expect(concurrences(a.features).points).toHaveLength(12)
    expect(a.lines.find(l => l.rule === 'st.concur')!.points).toHaveLength(12)
    const hits = R.rules.must('st.bindu').evaluate(a.features, g.ctx())
    expect(hits).toHaveLength(1)
    expect(hits[0].count).toBe(12)
    expect(hits[0].mul).toBeCloseTo(1.6)
    expect(a.named.map(n => n.id)).not.toContain('named.yantra')
  })

  it('stops fresh discovery of the bad design but preserves an already earned discovery', () => {
    const g = new Game(); g.state.ward = 6; g.state.research.push('r.itri'); g.invalidate()
    expect(g.namedReady('named.yantra')).toBe(true)
    g.notice(g.analyzeDoc(reported))
    expect(g.state.named['named.yantra']).toBeUndefined()
    g.state.named['named.yantra'] = 123; g.invalidate()
    g.notice(g.analyzeDoc(reported))
    expect(g.state.named['named.yantra']).toBe(123)
  })
})
