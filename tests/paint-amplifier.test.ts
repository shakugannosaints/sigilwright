import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import graduation from './fixtures/planar-graduation.json'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { StatSheet } from '../src/core/stats/stats'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { ELEMENTS, emptyDoc, type ElementId, type SigilDoc } from '../src/core/sigil/types'
import { PAINT_LAWS, type PaintBand } from '../src/core/paint/types'
import { amplifierCapacity } from '../src/content/economy/nodes'
import { flowDepths, layeredFlow, zeroFlow } from '../src/core/graph/types'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { solvedProduction } from '../src/ui/studio/metrics'

const color = (e: ElementId, strength = 1): PaintBand[] => [{ from: 0, to: 1, color: e, strength }]
function game(full = true) {
  const g = new Game(deserialize(JSON.stringify(graduation.state)))
  if (full) {
    for (const r of R.research.all().filter(r => r.id.startsWith('r.coating.'))) {
      g.state.research.push(r.id)
      if (r.levels) g.state.researchLv[r.id] = r.levels
      for (const id of r.unlocks.rules ?? []) g.state.rules[id] = 'mastered'
    }
  }
  g.invalidate(); return g
}
function rings(strength = 1) {
  let doc = emptyDoc()
  for (const [i, r] of [.15, .3, .45].entries()) {
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r }).doc
    doc.shapes[i].paint = color(i === 2 ? 'water' : 'fire', strength)
  }
  return doc
}
describe('coating throughput for amplifiers', () => {
  it('requires research, uses strongest adjacent pairs and leaves geometry and source output alone', () => {
    const doc = rings(), g = game(), base = game(false)
    expect(base.economicForDoc(doc)?.paint).toBeUndefined()
    const painted = g.economicForDoc(doc)!
    expect(painted.paint?.amplifier).toEqual({ capacity: 14, follow: 1.3 })
    expect(painted.total.eq(0)).toBe(true)
    expect(g.analyzeDoc(doc).T).toBe(base.analyzeDoc(doc).T)
    expect(g.analyzeDoc(doc).m).toBe(base.analyzeDoc(doc).m)
    const more = addShape(doc, 'circle', { cx: 0, cy: 0, r: .6 }).doc
    more.shapes[3].paint = color('water',.1)
    expect(g.economicForDoc(more)?.paint?.amplifier).toEqual(painted.paint?.amplifier)
    const duplicate = addShape(doc, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    duplicate.shapes[3].paint = color('fire')
    expect(g.economicForDoc(duplicate)?.paint?.amplifier).toEqual(painted.paint?.amplifier)
    const guides: SigilDoc = { ...doc, shapes: doc.shapes.map(s => ({ ...s, guide: true })) }
    expect(g.economicForDoc(guides)?.paint?.amplifier?.follow ?? 0).toBe(0)
  })
  it('scores correspondence quadratically, respects locked colors and shares the full paint quota', () => {
    const g = game(), half = g.economicForDoc(rings(.5))!.paint!
    expect(half.amplifier?.capacity).toBeCloseTo(1 + 13 * .25)
    expect(half.amplifier?.follow).toBeCloseTo(1.3 * .25)
    g.state.research = g.state.research.filter(id => id !== 'r.coating.color.water'); g.invalidate()
    expect(g.economicForDoc(rings())!.paint!.amplifier?.follow).toBe(0)
    const h = game(); let doc = addShape(rings(), 'segment', { x1: -100, y1: 3, x2: 100, y2: 3 }, { guide: true }).doc
    doc = { ...doc, shapes: doc.shapes.map((s, i) => i === 3 ? { ...s, paint: color('fire') } : s) }
    const result = h.economicForDoc(doc)!.paint!
    expect(result.dilution).toBe(1)
    expect(result.used).toBe(16)
    expect(result.amplifier?.follow).toBeCloseTo(1.3 * result.dilution ** 2)
  })
  it.each([0, .25])('spends the new budget once across all elements, preserving legacy following %s', follow => {
    const g = game(), geometry = g.analyzeDoc(rings()), economic = g.economicForDoc(rings())!
    const stats = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), [
      { stat: 'amp.follow', op: 'set', value: follow, source: 'test' },
      { stat: 'amp.chain', op: 'set', value: 4, source: 'test' },
    ])
    for (const m of [3, 1e9]) {
      const analysis = { ...geometry, m, T: 10, economy: economic }, unit = new Decimal('1e400'), aetherUnit = new Decimal('1e40')
      const rawInput = new Decimal('1e60'), input = Object.fromEntries(ELEMENTS.map(e => [e, rawInput.div(e === 'aether' ? aetherUnit : unit)])) as ReturnType<typeof zeroFlow>
      const env = { analysis, stats, unit, aetherUnit, inv: 0, k: 1 }
      const node = { id: 'amp', type: 'sigil', x: 0, y: 0 }
      const painted = R.nodes.must('sigil').solve(node, { in: input }, env)
      const plain = R.nodes.must('sigil').solve(node, { in: input }, { ...env, analysis: { ...analysis, economy: { ...economic, paint: undefined } } })
      const sum = (r: typeof painted) => ELEMENTS.reduce((n, e) => n.add(new Decimal(r.out.out[e]).mul(e === 'aether' ? aetherUnit : unit)), new Decimal(0))
      const added = sum(painted).sub(sum(plain)), total = rawInput.mul(ELEMENTS.length)
      // No duplicate element budget, even with an independent aether normalization.
      const expectedAdded = total.mul(Math.min(1.3, (1 - follow) * (m - 1)))
      expect(sum(painted).div(sum(plain).add(expectedAdded)).toNumber()).toBeCloseTo(1, 10)
      expect(added.div(total).toNumber()).toBeLessThanOrEqual(1.301)
      const exhausted = R.nodes.must('sigil').solve(node, { in: layeredFlow(new Map([[4, input]])) }, env)
      expect(new Decimal(exhausted.out.out.fire).eq(input.fire)).toBe(true)
      expect([...flowDepths(painted.out.out).keys()]).toEqual([1])
    }
  })
  it('keeps worker, marginal refinement, saved instance and reload throughput in agreement', () => {
    const g = game(), doc = rings(), id = g.createDesign('Colored amplifier', doc)
    for (const r of R.resources.all()) g.state.res[r.id] = new Decimal('1e300')
    const buy = (star: string) => { if(g.state.stars.includes(star))return;for(const p of R.stars.must(star).requires)buy(p);expect(g.lightStar(star),star).toBe(true) }
    g.state.research.push('r.elements.sample.fireWaterWind','r.elements.sample.earthWaterWind')
    for(const f of ['ending','ability.subWorks2','album.3.3','album.5.3'])g.state.flags[f]=1
    for(const p of R.stars.must('s.paintSeal.ampFollow3').requires)buy(p)
    delete g.state.researchLv['r.coating.refine.ampFollow']; g.invalidate()
    const worker = new EconomicPreviewEngine(), preview = worker.evaluate({ seq: 1, snapshot: serialize(g.state), doc, id, inspect: true })
    const solved = solvedProduction(g.analysisFor(id)!, preview)
    expect(solved.economy?.paint).toEqual(preview.economy?.paint)
    expect(amplifierCapacity({ stats: g.stats, analysis: solved }).eq(amplifierCapacity({ stats: g.stats, analysis: g.productionShape(id) }))).toBe(true)
    const marginal = worker.evaluate({ seq: 2, doc, id, refine: 's.paintSeal.ampFollow3' }).marginal!
    expect(marginal.kind).toBe('ampFollow'); expect(Number(marginal.after)).toBeGreaterThan(Number(marginal.before))
    const h = new Game(deserialize(serialize(g.state)))
    expect(h.productionShape(id)?.economy?.paint).toEqual(g.productionShape(id)?.economy?.paint)
    expect(PAINT_LAWS).toContain('ampFollow')
  })
  it('settles colored amplifier chains identically online and offline', () => {
    const g = game(), source = g.state.blueprint.nodes.find(n => n.id === 'gp-source-1')!, id = g.createDesign('Painted chain', rings())
    for (const id of Object.keys(g.state.familiars)) g.state.familiars[id] = false
    g.setBlueprint({ nodes: [{ ...source, id: 'source' }, { id: 'amp', type: 'sigil', design: id, x: 0, y: 0, cfg: { separate: 0 } }, { id: 'bank', type: 'condenser', x: 0, y: 0 }],
      links: [{ id: 'a', from: 'source', fromPort: 'out', to: 'amp', toPort: 'in' }, { id: 'b', from: 'amp', fromPort: 'out', to: 'bank', toPort: 'in' }] })
    expect(Number(g.flow.nodes.get('amp')?.info.paintFollow)).toBe(1.3)
    const save = serialize(g.state), online = new Game(deserialize(save)), offline = new Game(deserialize(save))
    for (let i = 0; i < 120; i++) online.tick(.5, 0)
    offline.simulate(60)
    for (const e of R.resources.all()) expect(offline.state.res[e.id].sub(online.state.res[e.id]).abs().lte(online.state.res[e.id].abs().mul(1e-9).add(1e-12)), e.id).toBe(true)
  })
})
