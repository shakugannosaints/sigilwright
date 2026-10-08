import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { boundaryIndex, boundaryMembership } from '../src/core/geometry/entities'
import { distToCurve, intersect } from '../src/core/geometry/intersect'
import { dist } from '../src/core/math/vec'
import { concurrences, yantraOf } from '../src/content/rules/chapter6'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { EconomicSigils } from '../src/core/sigil/economy'
import { junctionsUncached } from '../src/core/sigil/features'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type Curve, type Params, type SigilDoc } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

const CTX = defaultContext({ wardTier: 6, precision: .0001, capacity: 10000, symCap: 120, junctionCap: 1000 })
const line = (y: number): Curve => ({ t: 'seg', a: { x: -.8, y }, b: { x: .8, y } })
const circle: Curve = { t: 'circle', c: { x: 0, y: 0 }, r: .6 }
const bundle = importDesignPackage(readFileSync(new URL('./fixtures/e64-incidence-code.txt', import.meta.url), 'utf8').trim())
const reported = bundle.designs.find(d => d.id === bundle.roots[0])!.doc

function nearTriangles(n: number): SigilDoc {
  let doc = emptyDoc()
  for (let i = 0; i < n; i++) doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .8 - i * .001, rot: Math.PI / 2 }).doc
  return doc
}

describe('shared intersection incidence', () => {
  it.each([.001, .02])('keeps separate parallel-line/circle crossings separate at relation tolerance %s', tol => {
    const curves = [line(0), line(.0005), circle]
    const points = junctionsUncached(curves.map((curve, i) => ({ id: `body${i}`, geom: { curves: [curve] } })), tol)
    expect(points).toHaveLength(4)
    for (const point of points) {
      expect(point.ids).toHaveLength(2)
      expect(point.ids).toContain('body2')
      for (const id of point.ids) expect(distToCurve(point.p, curves[Number(id.slice(4))])).toBeLessThan(1e-10)
    }
  })

  it('does not grant near-tangent or parallel contact while preserving exact tangency and secancy', () => {
    const contacts = (curves: Curve[]) => junctionsUncached(curves.map((curve, i) => ({ id: String(i), geom: { curves: [curve] } })), .001)
      .filter(p => p.ids.includes('0') && p.ids.includes('1')) // Exclude unrelated ward contacts.
    expect(contacts([line(.6005), circle])).toHaveLength(0)
    expect(contacts([line(.6), circle])).toHaveLength(1)
    expect(contacts([line(.5995), circle])).toHaveLength(2)
    expect(contacts([line(0), line(.0005)])).toHaveLength(0)
    // Other callers explicitly asking for a tolerant relation keep that API.
    expect(intersect(line(.6005), circle, .001)).toHaveLength(1)
  })

  it('preserves a genuine mixed three-body junction and transferable membership', () => {
    let doc = addShape(emptyDoc(), 'segment', { x1: -.8, y1: 0, x2: .8, y2: 0 }).doc
    doc = addShape(doc, 'segment', { x1: .6, y1: -.5, x2: .6, y2: .5 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .6 }).doc
    const a = analyze(doc, CTX), junction = a.lines.find(l => l.rule === 'gl.junction')!
    expect(junction.value).toBe(1)
    expect(junction.points).toHaveLength(1)
    expect(junction.points![0].x).toBeCloseTo(.6, 12)
    expect(junction.points![0].y).toBeCloseTo(0, 12)
    const restored = unpackPreview(packPreview(1, a))
    expect(restored.features.points).toEqual(a.features.points)
    expect(restored.lines).toEqual(a.lines)
  })

  it('preserves a real three-circle intersection but rejects the neighbouring crossings after displacement', () => {
    const make = (dx: number) => {
      let doc = emptyDoc()
      for (const [cx, cy] of [[-.3, 0], [.3 + dx, 0], [0, .3]])
        doc = addShape(doc, 'circle', { cx, cy, r: .3 }).doc
      return doc
    }
    const exact = analyze(make(0), CTX), nearby = analyze(make(.0005), CTX)
    expect(exact.lines.find(l => l.rule === 'gl.junction')!.value).toBe(1)
    expect(exact.features.points).toHaveLength(3)
    expect(nearby.lines.some(l => l.rule === 'gl.junction')).toBe(false)
    expect(nearby.features.points).toHaveLength(4)
  })

  it('does not restore an outline source ID after its actual boundary rejects membership', () => {
    const a = analyze(nearTriangles(1), CTX), index = boundaryIndex(a.features)
    expect(boundaryMembership(index, { p: { x: 0, y: -.4005 }, ids: ['s1'] }, .001)).toEqual([])
    expect(boundaryMembership(index, { p: { x: 0, y: -.4 }, ids: ['s1'] }, .001)).toEqual(['s1'])
  })

  it('assigns sampled closed-circle contacts to their actual supporting ink', () => {
    let doc = emptyDoc()
    const vertices = Array.from({ length: 72 }, (_, i) => ({ x: .6 * Math.cos(i * Math.PI / 36), y: .6 * Math.sin(i * Math.PI / 36) }))
    for (const [i, a] of vertices.entries()) {
      const b = vertices[(i + 1) % vertices.length]
      doc = addShape(doc, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
    }
    const q = { x: (vertices[7].x + vertices[8].x) / 2, y: (vertices[7].y + vertices[8].y) / 2 }
    doc = addShape(doc, 'segment', { x1: -.8, y1: q.y, x2: .8, y2: q.y }).doc
    doc = addShape(doc, 'segment', { x1: q.x, y1: -.8, x2: q.x, y2: .8 }).doc
    const a = analyze(doc, CTX), ring = boundaryIndex(a.features).outlines.find(e => e.geom.family === 'circle')!
    const j = a.features.points.find(j => dist(j.p, q) < 1e-10)!
    expect(ring).toBeDefined()
    expect(distToCurve(q, ring.geom.curves[0])).toBeGreaterThan(1e-4)
    expect(j.geometryIds).toContain(ring.id)
    expect(j.geometryIds!.length).toBeGreaterThanOrEqual(3)
    expect(a.lines.find(l => l.rule === 'gl.junction')!.points!.some(p => dist(p, q) < 1e-10)).toBe(true)
  })

  it('keeps a proved raw crossing outside a reconstructed triangle without assigning that triangle', () => {
    let doc = emptyDoc()
    for (const [x1, y1, x2, y2] of [[-.8, -.15, .8, -.15], [-.25, -.15, 0, .3], [0, .3, .25, -.15], [.6, -.5, .6, .5]])
      doc = addShape(doc, 'segment', { x1, y1, x2, y2 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: Math.hypot(.6, .15) }).doc
    const a = analyze(doc, CTX), j = a.features.points.find(j => dist(j.p, { x: .6, y: -.15 }) < 1e-10)!
    const triangles = boundaryIndex(a.features).polygons.filter(e => e.polygon!.axes.length > 0)
    expect(triangles).toHaveLength(1)
    expect(j.geometryIds).toHaveLength(3)
    expect(j.geometryIds).not.toContain(triangles[0].id)
    expect(a.lines.find(l => l.rule === 'gl.junction')!.points!.some(p => dist(p, j.p) < 1e-10)).toBe(true)
  })
})

describe('neighbouring triangles cannot borrow crossings', () => {
  it.each([2, 3, 5])('%s nested parallel triangles cannot gain junctions or concurrence from a circle', n => {
    const bare = nearTriangles(n), decorated = addShape(bare, 'circle', { cx: 0, cy: 0, r: .6 }).doc
    for (const doc of [bare, decorated, { ...decorated, shapes: [...decorated.shapes].reverse() }]) {
      const a = analyze(doc, CTX)
      expect(concurrences(a.features).points).toHaveLength(0)
      expect(a.lines.some(l => l.rule === 'st.concur' || l.rule === 'gl.junction')).toBe(false)
    }
  })

  it('makes incidence independent of polygon tools, split edges and additional crossing objects', () => {
    const original = nearTriangles(5)
    let assembled = emptyDoc()
    const raw = analyze(original, CTX)
    for (const shape of raw.features.active) for (const edge of shape.geom.curves) if (edge.t === 'seg') {
      const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 }
      for (const [a, b] of [[edge.b, mid], [mid, edge.a]])
        assembled = addShape(assembled, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
    }
    for (const doc of [original, assembled]) for (const prim of ['circle', 'segment', 'ray']) {
      const params: Params = prim === 'circle' ? { cx: 0, cy: 0, r: .6 }
        : prim === 'segment' ? { x1: -.9, y1: .1, x2: .9, y2: .1 } : { x: -.9, y: .1, a: 0 }
      const a = analyze(addShape(doc, prim, params).doc, CTX)
      expect(concurrences(a.features).points).toHaveLength(0)
      expect(a.lines.some(l => l.rule === 'st.concur' || l.rule === 'gl.junction')).toBe(false)
    }
  })

  it('removes all false concurrences in the supplied e64 drawing', () => {
    const a = analyze(reported, CTX)
    expect(a.shapesTotal).toBe(198)
    expect(boundaryIndex(a.features).polygons.filter(p => p.polygon!.axes.length > 0)).toHaveLength(7)
    expect(concurrences(a.features).points).toHaveLength(0)
    expect(a.lines.some(l => l.rule === 'st.concur')).toBe(false)
    expect(yantraOf(a.features)).toBeNull()
  })

  it('does not pass false concurrence or bindu bonuses through any recursive layer', () => {
    const engine = new EconomicSigils({ d1: { doc: reported } }, CTX, 9, true)
    const result = engine.inspect('d1')!
    expect(result.inspection.nodes).toHaveLength(10)
    expect(result.inspection.nodes[0].edges[0].transferred).not.toBe('0')
    for (const node of result.inspection.nodes)
      expect(node.lines?.some(l => l.rule === 'st.concur' || l.rule === 'st.bindu')).toBe(false)
  })
})
