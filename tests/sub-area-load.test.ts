import { describe, expect, it } from 'vitest'
import '../src/content'
import { EconomicSigils } from '../src/core/sigil/economy'
import { ReferenceGeometry } from '../src/core/sigil/reference-geometry'
import { defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'

const context = (capacity = 1000) => defaultContext({ capacity, precision: .01, wardTier: 6,
  ruleState: id => ['core.tri', 'core.square', 'core.sub', 'ld.anchor'].includes(id) ? 'mastered' : 'unknown',
  tune: (key, fallback) => key === 'load.point' ? 0 : fallback })
const transfer = { reference: 100, power: 1, coupling: 'source' as const }
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const embed = (doc: SigilDoc, did = 2, r = .5, cx = 0) =>
  addShape(doc, 'sub', { did, cx, cy: 0, r, rot: 0 }).doc
const support = (doc: SigilDoc) => addShape(doc, 'segment', { x1: -.8, y1: 0, x2: .8, y2: 0 }).doc
function engine(doc: SigilDoc, leaf = triangle(), capacity = 1000) {
  return new EconomicSigils({ d1: { doc }, d2: { doc: leaf } }, context(capacity), 4, false, transfer)
}

describe('area-scaled settled sub-sigil load', () => {
  it('scales inherited load and output together while retaining one ring cost', () => {
    const small = engine(embed(emptyDoc(), 2, .2)).evaluate('d1')!
    const large = engine(embed(emptyDoc(), 2, .4)).evaluate('d1')!
    expect((large.analysis.load - 1) / (small.analysis.load - 1)).toBeCloseTo(4, 12)
    expect(large.economy.total.div(small.economy.total).toNumber()).toBeCloseTo(4, 12)
    expect(small.analysis.eta).toBe(1)
    expect(large.analysis.eta).toBe(1)
  })

  it('inherits the reduced child load instead of its raw expanded complexity', () => {
    const leaf = addShape(triangle(), 'circle', { cx: 0, cy: 0, r: .6 }).doc
    const result = engine(embed(emptyDoc()), leaf).inspect('d1')!
    const child = result.inspection.nodes[1]
    const geometric = new ReferenceGeometry({ d2: { doc: leaf } }, context(), 4, false).evaluate('d2')!.analysis
    expect(child.load).toBeLessThan(geometric.expandedLoad)
    expect(result.inspection.nodes[0].load).toBeCloseTo(1 + .25 * child.load, 3)
    expect(result.inspection.nodes[0].edges[0].load).toBeCloseTo(1 + .25 * child.load, 12)
  })

  it('lets a parent anchor reduce the ring and inherited burden without changing the child', () => {
    const free = engine(embed(emptyDoc())).inspect('d1')!
    const anchored = engine(support(embed(emptyDoc()))).inspect('d1')!
    const first = free.inspection.nodes[0].edges[0], second = anchored.inspection.nodes[0].edges[0]
    expect(second.load).toBeCloseTo(first.load * .9, 12)
    expect(anchored.inspection.nodes[1]).toEqual(free.inspection.nodes[1])
    expect(anchored.economy.total.eq(free.economy.total)).toBe(true)
    expect(second.area).toBe(.25)
  })

  it('does not let internal or auxiliary strokes anchor the parent reference', () => {
    const plain = embed(emptyDoc()), guide = support(plain)
    guide.shapes[1].guide = true
    const free = engine(plain).inspect('d1')!.inspection.nodes[0].edges[0]
    const auxiliary = engine(guide).inspect('d1')!.inspection.nodes[0].edges[0]
    expect(auxiliary.load).toBe(free.load)
    const internal = engine(plain, support(triangle())).inspect('d1')!.inspection
    expect(internal.nodes[0].edges[0].load).toBeCloseTo(1 + .25 * internal.nodes[1].load, 12)
  })

  it('charges a multi-element child once and sums distinct placements independently', () => {
    const leaf = addShape(triangle(), 'square', { cx: .1, cy: 0, R: .4, rot: .2 }).doc
    const doc = embed(embed(emptyDoc(), 2, .2, -.4), 2, .3, .4)
    const result = engine(doc, leaf).evaluate('d1')!, detail = engine(doc, leaf).inspect('d1')!
    expect(result.analysis.cores.filter(c => c.core.kind === 'sub')).toHaveLength(4)
    expect(detail.inspection.nodes).toHaveLength(2)
    const root = detail.inspection.nodes[0], child = detail.inspection.nodes[1]
    expect(root.edges.map(e => e.target)).toEqual([1, 1])
    expect(root.load).toBeCloseTo(2 + (.2 ** 2 + .3 ** 2) * child.load, 3)
    expect(result.economy.total.div(child.total).toNumber()).toBeCloseTo(.2 ** 2 + .3 ** 2, 12)
  })

  it('merges coincident content aliases and retains the larger near-copy burden', () => {
    const one = embed(emptyDoc(), 2, .2)
    const duplicate = embed(one, 3, .2001)
    const result = new EconomicSigils({ d1: { doc: duplicate }, d2: { doc: triangle() }, d3: { doc: triangle() } },
      context(), 4, false, transfer).inspect('d1')!.inspection
    expect(result.nodes[0].references).toMatchObject({ total: 2, effective: 1, merged: 1 })
    expect(result.nodes[0].edges).toHaveLength(1)
    expect(result.nodes[0].edges[0].area).toBe(.2001 ** 2)
    expect(result.nodes[0].edges[0].load).toBeCloseTo(1 + .2001 ** 2 * result.nodes[1].load, 12)
  })

  it('does not charge auxiliary, outside or below-precision placements', () => {
    for (const doc of [embed(emptyDoc(), 2, .005), embed(emptyDoc(), 2, .2, 1),
      { ...embed(emptyDoc()), shapes: embed(emptyDoc()).shapes.map(s => ({ ...s, guide: true })) }]) {
      const result = engine(doc).inspect('d1')!
      expect(result.inspection.nodes[0].load).toBe(0)
      expect(result.inspection.nodes[0].edges).toHaveLength(0)
      expect(result.economy.total.eq(0)).toBe(true)
    }
  })

  it('charges existing zero-output geometry but only the ring for unresolved references', () => {
    const leaf = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc
    const result = engine(embed(emptyDoc()), leaf).inspect('d1')!
    expect(result.inspection.nodes[0].load).toBe(1.25)
    expect(result.inspection.nodes[0].edges[0]).toMatchObject({ stop: 'no-output', load: 1.25, transferred: '0' })
    expect(engine(embed(emptyDoc(), 99)).inspect('d1')!.inspection.nodes[0].load).toBe(1)
    expect(engine(embed(emptyDoc(), 1)).inspect('d1')!.inspection.nodes[0].load).toBe(1)
  })

  it('composes two scales through a settled intermediate layer without counting the descendant twice', () => {
    const result = new EconomicSigils({ d1: { doc: embed(emptyDoc(), 2, .4) },
      d2: { doc: embed(emptyDoc(), 3, .5) }, d3: { doc: triangle() } }, context(), 4, false, transfer).inspect('d1')!
    const [root, middle, leaf] = result.inspection.nodes
    expect(middle.load).toBeCloseTo(1 + .25 * leaf.load, 3)
    expect(root.load).toBeCloseTo(1 + .16 * middle.load, 3)
    expect(result.economy.total.div(leaf.total).toNumber()).toBeCloseTo(.25 * .16, 12)
  })

  it('settles each layer capacity once and exposes the same amount in inspection', () => {
    const leaf = triangle(), source = engine(leaf).evaluate('d1')!
    const result = engine(embed(emptyDoc(), 2, .8), leaf, 1).inspect('d1')!
    const [parent, child] = result.inspection.nodes
    expect(parent.eta).toBeCloseTo((1 / parent.load) ** 2, 12)
    expect(child.eta).toBeCloseTo((1 / child.load) ** 2, 12)
    expect(result.economy.total.div(source.economy.total).toNumber()).toBeCloseTo(.8 ** 2 * child.eta * parent.eta, 12)
    expect(result.inspection.nodes[0].edges[0].transferred).toBe(result.economy.total.toString())
  })

  it('keeps finite recursion equivalent to an explicit expansion, including load and anchors', () => {
    const loop = support(embed(triangle(), 1, .4)), depth = 3
    const terminal = { ...loop, shapes: loop.shapes.map(s => s.prim === 'sub'
      ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r } } : s) }
    const docs = Object.fromEntries(Array.from({ length: depth + 1 }, (_, i) =>
      [`d${i + 1}`, { doc: i === depth ? terminal : support(embed(triangle(), i + 2, .4)) }]))
    const cyclic = new EconomicSigils({ d1: { doc: loop } }, context(), depth, true, transfer).evaluate('d1')!
    const explicit = new EconomicSigils(docs, context(), depth, false, transfer).evaluate('d1')!
    expect(cyclic.analysis.load).toBe(explicit.analysis.load)
    expect(cyclic.economy.total.eq(explicit.economy.total)).toBe(true)
  })

  it('retains the geometric quality and fixed-trial load basis', () => {
    const doc = support(embed(emptyDoc())), docs = { d1: { doc }, d2: { doc: triangle() } }
    const quality = new ReferenceGeometry(docs, context(), 4, false).evaluate('d1')!.analysis
    const reference = quality.features.active.find(s => s.prim === 'sub')!
    expect(reference.load).toBe(1 + .75 * 1.2)
    expect(reference.settledLoad).toBeCloseTo(1.2 * .75 + .9, 12)
    const production = new EconomicSigils(docs, context(), 4, false, transfer).evaluate('d1')!.analysis
    expect(production.features.active.find(s => s.prim === 'sub')!.settledLoad).toBe((1 + .25 * 1.2) * .9)
  })
})
