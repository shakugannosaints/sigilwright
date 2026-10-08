import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { EconomicSigils, transferSub } from '../src/core/sigil/economy'
import { defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'
import { serialize } from '../src/core/save/save'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'

afterEach(() => vi.restoreAllMocks())
const ctx = defaultContext({ capacity: 200, precision: .02, wardTier: 6 })
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc
const embed = (doc: SigilDoc, did: number, cx = 0, r = .3) => addShape(doc, 'sub', { did, cx, cy: 0, r, rot: 0 }).doc
const setup = () => {
  const g = new Game(); g.state.ward = 6
  // This fixture measures finite child settlement, before the optional infinity breakthrough.
  g.state.research = R.research.all().filter(r => !['boundary', 'infinity'].includes(r.branch)).map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.invalidate(); return g
}

describe('settled sub-sigil inspection', () => {
  it('reports actual self-recursion through the finite boundary without solving it again', () => {
    const engine = new EconomicSigils({ d1: { doc: embed(triangle(), 1) } }, ctx, 9, true)
    const settled = engine.evaluate('d1')!
    const evaluate = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    const detail = engine.inspect('d1')!
    expect(evaluate).not.toHaveBeenCalled()
    expect(detail.economy).toBe(settled.economy)
    expect(engine.inspect('d1')!.inspection).toBe(detail.inspection)
    expect(detail.inspection).toMatchObject({ limit: 9, used: 9, self: true })
    expect(detail.inspection.nodes.map(n => n.remaining)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
    expect(detail.inspection.nodes[9].edges[0]).toMatchObject({ stop: 'depth', transferred: '0' })
    expect(detail.inspection.nodes[9].nest.instances).toBe(0)
  })

  it('distinguishes the reported eight coincident placements from recursive layers and three channels', () => {
    const bundle = importDesignPackage(readFileSync(new URL('./fixtures/recursive-display-code.txt', import.meta.url), 'utf8'))
    const g = setup(), id = g.importDesignBundle(bundle).roots[0], doc = g.state.designs[id].doc
    const geometry = g.analysisFor(id)!, before = serialize(g.state)
    const detail = g.inspectEconomicDoc(doc, id)!
    const root = detail.inspection.nodes[0]
    expect(doc.shapes.filter(s => s.prim === 'sub')).toHaveLength(8)
    expect(root.references).toMatchObject({ total: 8, effective: 1, merged: 7 })
    expect(root.nest).toMatchObject({ instances: 1, channelHits: 3, applied: true })
    expect(new Set(root.nest.channels)).toEqual(new Set(['fire', 'earth', 'water']))
    expect(detail.inspection.used).toBe(g.economicSubDepth())
    expect(root.load).toBeLessThan(geometry.expandedLoad)
    expect(root.load).toBeGreaterThan(root.capacity)
    expect(root.edges[0].load).toBeGreaterThan(1)
    expect(detail.economy.total.eq(g.economicForDesign(id)!.total)).toBe(true)
    expect(serialize(g.state)).toBe(before)
    expect(structuredClone(detail.inspection)).toEqual(detail.inspection)
    expect(JSON.stringify(detail.inspection)).not.toContain('shapes')
  }, 15000)

  it('shares parallel child bodies and reports the exact compressed, area-scaled transfer', () => {
    const transfer = { reference: .01, power: .5, coupling: 'source' as const }
    const engine = new EconomicSigils({ d1: { doc: embed(embed(emptyDoc(), 2, -.4, .2), 2, .4, .3) },
      d2: { doc: triangle() } }, ctx, 8, true, transfer)
    const detail = engine.inspect('d1')!, nodes = detail.inspection.nodes
    expect(detail.inspection.used).toBe(1)
    expect(nodes).toHaveLength(2)
    expect(nodes[0].edges.map(e => e.target)).toEqual([1, 1])
    expect(nodes[0].references).toMatchObject({ total: 2, effective: 2, merged: 0 })
    const child = new Decimal(nodes[1].total)
    for (const [i, r] of [.2, .3].entries())
      expect(new Decimal(nodes[0].edges[i].transferred).div(transferSub(child, transfer).mul(r * r)).toNumber()).toBeCloseTo(1, 12)
    const imported = nodes[0].edges.reduce((v, e) => v.add(e.transferred), new Decimal(0))
    expect(imported.eq(detail.economy.total)).toBe(true)
  })

  it('keeps inspection linear when twenty parallel self-references recurse nine levels', () => {
    let doc = triangle()
    for (let i = 0; i < 20; i++) doc = addShape(doc, 'sub', { did: 1, cx: (i % 5 - 2) * .2,
      cy: (Math.floor(i / 5) - 1.5) * .2, r: .05, rot: 0 }).doc
    const engine = new EconomicSigils({ d1: { doc } }, ctx, 9, true)
    const evaluate = vi.spyOn(R.rules.must('core.tri'), 'evaluate')
    const detail = engine.inspect('d1')!.inspection
    expect(detail.nodes).toHaveLength(10)
    expect(evaluate).toHaveBeenCalledTimes(10)
    for (const layer of detail.nodes.slice(0, -1)) {
      expect(layer.references.effective).toBe(20)
      expect(new Set(layer.edges.map(e => e.target)).size).toBe(1)
    }
  })

  it.each(['inscription', 'legacy'] as const)('reports delivered transfers after %s capacity and element inscriptions', coupling => {
    const doc = { ...embed(embed(emptyDoc(), 2, -.4, .2), 2, .4, .3), ins: { text: 'ABBBBC' } }
    const engine = new EconomicSigils({ d1: { doc }, d2: { doc: triangle() } }, {
      ...ctx, ins: { slots: 6, cap: 1.3, a: .08, p: .7, capRatio: .25 },
    }, 3, true, { reference: .01, power: .5, coupling })
    const detail = engine.inspect('d1')!
    expect(engine.evaluate('d1')!.analysis.ins?.houses.some(h => h.applies && h.eff > 1)).toBe(true)
    const delivered = detail.inspection.nodes[0].edges.reduce((v, e) => v.add(e.transferred), new Decimal(0))
    expect(delivered.div(detail.economy.total).toNumber()).toBeCloseTo(1, 12)
  })

  it('does not count blocked loops, missing references or zero-output children as used depth', () => {
    for (const [docs, stop] of [
      [{ d1: { doc: embed(triangle(), 1) } }, 'unresolved'],
      [{ d1: { doc: embed(triangle(), 99) } }, 'unresolved'],
      [{ d1: { doc: embed(triangle(), 2) }, d2: { doc: emptyDoc() } }, 'no-output'],
    ] as const) {
      const detail = new EconomicSigils(docs, ctx, 5, false).inspect('d1')!.inspection
      expect(detail.used).toBe(0); expect(detail.self).toBe(false)
      expect(detail.nodes).toHaveLength(1)
      expect(detail.nodes[0].edges[0]).toMatchObject({ stop, transferred: '0' })
      expect(detail.nodes[0].references.effective).toBe(0)
    }
  })

  it('tracks pending drafts and source coupling without altering saves or claiming a paid structure gain', () => {
    const engine = new EconomicSigils({ d1: { doc: embed(triangle(), 1) } }, ctx, 3, true,
      { reference: 100, power: 1, coupling: 'source' })
    const first = engine.inspect('d1')!
    expect(first.inspection.nodes[0].nest).toMatchObject({ instances: 1, applied: false })
    const draft = embed(addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .8, rot: 0 }).doc, 1)
    const edited = engine.inspect('d1', draft)!
    expect(edited.inspection).not.toBe(first.inspection)
    expect(edited.economy.total.eq(first.economy.total)).toBe(false)
    expect(engine.inspect('d1')!.inspection).toBe(first.inspection)
  })

  it('also exposes the settled amplifier values used by production', () => {
    const g = setup(), leaf = g.createDesign('无产出子阵', emptyDoc())
    const doc = embed(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc, Number(leaf.slice(1)))
    const id = g.createDesign('增幅阵', doc), actual = g.productionShape(id)!
    expect(actual.kind).toBe('amplifier')
    const layer = g.inspectEconomicDoc(doc, id)!.inspection.nodes[0]
    expect(layer).toMatchObject({ kind: actual.kind, m: actual.m, T: actual.T })
  })

  it('delivers cloneable worker summaries matching direct settlement after context and draft changes', () => {
    const g = setup(), id = g.createDesign('自引用', triangle()), engine = new EconomicPreviewEngine()
    const doc = embed(triangle(), Number(id.slice(1)))
    g.saveDesign(id, doc)
    const reply = structuredClone(engine.evaluate({ seq: 1, snapshot: serialize(g.state), doc, id, inspect: true }))
    expect(reply.inspection).toEqual(g.inspectEconomicDoc(doc, id)!.inspection)
    const changed = { ...doc, ins: { text: 'ABBC' } }
    const edited = structuredClone(engine.evaluate({ seq: 2, doc: changed, id, inspect: true }))
    expect(edited.inspection).toEqual(g.inspectEconomicDoc(changed, id)!.inspection)
    g.state.flags['legacy.subDepth'] = 9; g.invalidate()
    expect(engine.evaluate({ seq: 3, snapshot: serialize(g.state), doc, id, inspect: true }).inspection?.used).toBe(9)
  })
})
