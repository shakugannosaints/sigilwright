import { afterEach, expect, it, vi } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game, designP } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { serialize } from '../src/core/save/save'
import { amplifierCapacity } from '../src/content/economy/nodes'
import { economicDetail, economicVersion, packEconomy } from '../src/ui/sigil/economicPreview'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { productionAnalysis } from '../src/ui/studio/metrics'
import { designDelta, fmtP, pctDelta, productionDelta } from '../src/ui/studio/delta'

afterEach(() => vi.restoreAllMocks())
function setup() {
  const g = new Game()
  g.state.ward = 6; g.state.research = R.research.all().filter(r => !['boundary', 'infinity'].includes(r.branch)).map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.flags['legacy.subDepth'] = 9; g.invalidate()
  const frame = addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc, 'circle', { cx: 0, cy: 0, r: .8 }).doc
  const id = g.createDesign('递归变化对照', frame)
  const saved = addShape(frame, 'sub', { did: +id.slice(1), cx: 0, cy: 0, r: .9, rot: 0 }).doc
  g.saveDesign(id, saved)
  g.ctx()
  return { g, id, saved }
}

it('reports recursive overload losses after adding references, and agrees after saving', () => {
  const { g, id, saved } = setup()
  const draft = addShape(saved, 'sub', { did: +id.slice(1), cx: 0, cy: 0, r: .89, rot: 0 }).doc
  const state = serialize(g.state), base = g.analysisFor(id)!, cur = g.analyzeDoc(draft, id)
  const detail = economicDetail(g, draft, id, true)
  const before = productionAnalysis(base, detail.baseline), after = productionAnalysis(cur, detail)
  const actual = productionDelta(g, before, after)
  expect(designP(cur)).toBeLessThan(designP(base) / 1000)
  expect(designDelta(base, cur).pct).toBe('-99.99%')
  expect(actual.output.b.gt(0)).toBe(true)
  expect(actual.output.b.lt(actual.output.a)).toBe(true)
  expect(detail.inspection!.nodes[0].load).toBeGreaterThan(detail.inspection!.nodes[0].capacity)
  const reported = Number(pctDelta(actual.output.a, actual.output.b).slice(0, -1))
  const percent = actual.output.b.sub(actual.output.a).div(actual.output.a).mul(100).toNumber()
  expect(Math.abs(reported - percent)).toBeLessThan(.5)
  expect(serialize(g.state)).toBe(state)
  g.saveDesign(id, draft)
  const production = g.productionShape(id)!
  expect(packEconomy(production.economy)).toEqual(detail.economy)
  const settled = { ...g.analysisFor(id)!, ...production, economy: packEconomy(production.economy) }
  expect(productionDelta(g, before, settled).output.b.eq(actual.output.b)).toBe(true)
})

function withLoad(doc: ReturnType<typeof emptyDoc>, count: number) {
  for (let i = 0; i < count; i++) doc = addShape(doc, 'segment', { x1: -.3, y1: -.35 + i * .025, x2: .3, y2: -.35 + i * .025 }).doc
  return doc
}

it('shows nonzero quality and real production loss on both sides of a recursive load change', () => {
  const { g, id, saved } = setup()
  const branched = addShape(addShape(saved, 'sub', { did: +id.slice(1), cx: 0, cy: 0, r: .89, rot: 0 }).doc,
    'sub', { did: +id.slice(1), cx: 0, cy: 0, r: .88, rot: 0 }).doc
  g.saveDesign(id, withLoad(branched, 4))
  const draft = withLoad(branched, 8), base = g.analysisFor(id)!, cur = g.analyzeDoc(draft, id)
  const detail = economicDetail(g, draft, id, true), d = designDelta(base, cur)
  expect(d.pa).toBeGreaterThan(0)
  expect(d.pa).toBeLessThan(.001)
  expect(d.pb).toBeGreaterThan(0)
  expect(d.pb).toBeLessThan(d.pa)
  expect(fmtP(d.pa, 'scientific')).not.toBe('0.000')
  expect(fmtP(d.pb, 'scientific')).not.toBe('0.000')
  expect(d.pct).toBe('-33.4%')
  const actual = productionDelta(g, productionAnalysis(base, detail.baseline), productionAnalysis(cur, detail))
  expect(actual.output.same).toBe(false)
  expect(actual.output.b.lt(actual.output.a)).toBe(true)
  expect(pctDelta(actual.output.a, actual.output.b)).toBe('-33.9%')
  expect(detail.inspection!.nodes[0].load).toBeGreaterThan(detail.baseline!.inspection!.nodes[0].load)
})

it('compares ordinary overload using the same capacity and agrees with saved production', () => {
  const { g, id, saved } = setup()
  g.state.ward = 1; g.state.research = ['r.segment']; g.invalidate()
  const plain = { ...saved, shapes: saved.shapes.filter(s => s.prim !== 'sub') }
  g.saveDesign(id, plain)
  const base = g.analysisFor(id)!, draft = withLoad(plain, 20), cur = g.analyzeDoc(draft, id)
  expect(base.load).toBeLessThan(base.capacity)
  expect(cur.load).toBeGreaterThan(cur.capacity)
  expect(cur.capacity).toBe(base.capacity)
  expect(cur.eta).toBeCloseTo((cur.capacity / cur.load) ** 2, 12)
  const actual = productionDelta(g, base, cur)
  expect(actual.output.b.gt(0)).toBe(true)
  expect(actual.output.b.lt(actual.output.a)).toBe(true)
  expect(pctDelta(actual.output.a, actual.output.b)).not.toMatch(/NaN|Infinity|∞/)
  g.saveDesign(id, draft)
  expect(productionDelta(g, base, g.analysisFor(id)!).output.b.eq(actual.output.b)).toBe(true)
})

it('includes inscription-only changes although quality and geometric rules remain the same', () => {
  const { g, id, saved } = setup()
  const plain = { ...saved, shapes: saved.shapes.filter(s => s.prim !== 'sub'), ins: { text: 'ABC'.repeat(4) } }
  g.saveDesign(id, plain)
  const draft = { ...plain, ins: { text: 'ABC'.repeat(8) } }
  const base = g.analysisFor(id)!, cur = g.analyzeDoc(draft, id), detail = economicDetail(g, draft, id, true)
  expect(designDelta(base, cur).same).toBe(true)
  const actual = productionDelta(g, productionAnalysis(base, detail.baseline), productionAnalysis(cur, detail))
  expect(actual.same).toBe(false)
  expect(actual.output.b.gt(actual.output.a)).toBe(true)
})

it('supports adding or removing the last reference without substituting the wrong baseline', () => {
  const { g, id, saved } = setup(), plain = { ...saved, shapes: saved.shapes.filter(s => s.prim !== 'sub') }
  const detail = economicDetail(g, plain, id, true)
  expect(detail.economy).toEqual(packEconomy(g.economicForDoc(plain, id)))
  expect(detail.baseline?.economy).toBeDefined()
  const removed = productionDelta(g, productionAnalysis(g.analysisFor(id)!, detail.baseline), productionAnalysis(g.analyzeDoc(plain, id), detail))
  expect(removed.output.b.lt(removed.output.a)).toBe(true)
  g.saveDesign(id, plain)
  const added = economicDetail(g, saved, id, true)
  expect(added.economy).toBeDefined()
  expect(added.baseline).toBeDefined()
  expect(added.baseline?.economy).toEqual(packEconomy(g.economicForDesign(id)))
})

it('returns current and saved nesting from one warm Worker snapshot, without changing the live library', () => {
  const { g, id, saved } = setup(), engine = new EconomicPreviewEngine()
  const draft = { ...saved, ins: { text: 'ABC'.repeat(8) } }, snapshot = serialize(g.state)
  const result = engine.evaluate({ seq: 1, snapshot: analysisSnapshot(g), doc: draft, id, inspect: true, compare: true })
  expect(result.baseline?.economy).toEqual(packEconomy(g.economicForDesign(id)))
  expect(result.economy).toEqual(packEconomy(g.economicForDoc(draft, id)))
  expect(result.baseline?.inspection?.nodes[0].total).toBe(result.baseline?.economy?.total)
  expect(engine.evaluate({ seq: 2, doc: draft, id, inspect: true, compare: true }).baseline).toEqual(result.baseline)
  expect(serialize(g.state)).toBe(snapshot)
  expect(economicDetail(g, saved, id, true).baseline).toBeUndefined()
})

it('includes saved reference revisions even when the edited document has removed them', () => {
  const { g, id, saved } = setup()
  const child = g.createDesign('baseline child', saved)
  const baseline = addShape(saved, 'sub', { did: +child.slice(1), cx: 0, cy: 0, r: .4, rot: 0 }).doc
  g.saveDesign(id, baseline)
  const plain = { ...saved, shapes: saved.shapes.filter(s => s.prim !== 'sub') }
  const current = economicVersion(g, plain), comparison = economicVersion(g, plain, id)
  g.saveDesign(child, emptyDoc())
  expect(economicVersion(g, plain)).toBe(current)
  expect(economicVersion(g, plain, id)).not.toBe(comparison)
})

it('compares amplifier multiplier and real throughput separately and flags type changes', () => {
  const { g } = setup()
  const amp = g.analyzeDoc(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc)
  expect(amp.kind).toBe('amplifier')
  const actual = productionDelta(g, amp, { ...amp, m: amp.m * 2, T: amp.T / 2 })
  expect(actual.m.b.eq(actual.m.a.mul(2))).toBe(true)
  expect(actual.throughput.b.eq(actual.throughput.a.div(2))).toBe(true)
  expect(actual.throughput.a.eq(amplifierCapacity({ stats: g.stats, analysis: amp }))).toBe(true)
  expect(actual.same).toBe(false)
  expect(productionDelta(g, amp, { ...amp, kind: 'generator' }).kindChanged).toBe(true)
})

it('keeps element changes visible when total production stays equal', () => {
  const { g, id } = setup(), a = g.analysisFor(id)!
  const output = Object.fromEntries(Object.keys(a.output).map(id => [id, '0'])) as NonNullable<ReturnType<typeof productionAnalysis>['economy']>['output']
  const before = { ...a, economy: { output: { ...output, fire: '10' }, geometricFour: '10', total: '10' } }
  const after = { ...a, economy: { output: { ...output, water: '10' }, geometricFour: '10', total: '10' } }
  const actual = productionDelta(g, before, after)
  expect(actual.output.same).toBe(true)
  expect(actual.same).toBe(false)
  expect(actual.elements.filter(e => !e.same).map(e => e.id)).toEqual(['fire', 'water'])
})

it('keeps extreme ratios and tiny baselines in Decimal without Infinity or NaN percentages', () => {
  expect(pctDelta('1e1000', '1e1001')).toBe('+900%')
  expect(pctDelta('1e-1000', '2e-1000')).toBe('+100%')
  expect(pctDelta('1e1000', '1e2000', 'scientific')).toBe('+1e1002%')
  expect(pctDelta(new Decimal(10), 10)).toBe('±0%')
  expect(pctDelta(10, 0)).toBe('-100%')
})
