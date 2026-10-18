import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { EconomicSigils } from '../src/core/sigil/economy'
import { defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'

afterEach(() => vi.restoreAllMocks())
const add = (doc: ReturnType<typeof emptyDoc>, prim: string, p: Record<string, number>) => addShape(doc, prim, p).doc
function documents() {
  const leaf = add(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 })
  leaf.shapes[0].paint = [{ from: 0, to: 1, color: 'fire', strength: 1 }]
  const middle = add(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .5, rot: 0, did: 1 })
  const root = add(add(emptyDoc(), 'sub', { cx: -.4, cy: 0, r: .3, rot: 0, did: 2 }), 'sub', { cx: .4, cy: 0, r: .3, rot: 0, did: 2 })
  return { d1: { doc: leaf }, d2: { doc: middle }, d3: { doc: root } }
}
const context = (income = '1') => defaultContext({ capacity: 100, wardTier: 6, elementIncome: { fire: income },
  paint: { version: 1, mode: 'planar', grade: 6, budget: income === '1' ? 100 : 7, colors: ['fire'], laws: ['core', 'reference'], levels: { core: 3, reference: 1 } } })
const fingerprint = (body: ReturnType<EconomicSigils['evaluate']>) => JSON.parse(JSON.stringify(body && {
  analysis: body.analysis, economy: body.economy, transfers: body.transfers, sourceValues: body.sourceValues,
}, (key, value) => key === 'ctx' ? undefined : value instanceof Map || value instanceof Set ? [...value] : value))
const coreRule = () => R.rules.all().find(r => r.phase === 'core')!

it('reuses only geometry while recoloring and recomputing income under the new context', () => {
  const docs = documents(), previous = new EconomicSigils(docs, context(), 3, false)
  const before = previous.evaluate('d3')!, frozen = fingerprint(before)
  const rules = vi.spyOn(coreRule(), 'evaluate')
  const next = new EconomicSigils(docs, context('4'), 3, false)
  next.reuseGeometry(previous)
  const result = next.evaluate('d3')!
  expect(rules).not.toHaveBeenCalled()
  expect(before.economy.paint?.budget).toBe(100)
  expect(result.economy.paint?.budget).toBe(7)
  expect(fingerprint(before)).toEqual(frozen)
  const oracle = new EconomicSigils(docs, context('4'), 3, false)
  expect(fingerprint(result)).toEqual(fingerprint(oracle.evaluate('d3')))
  expect(next.inspect('d3')?.inspection).toEqual(oracle.inspect('d3')?.inspection)
})

it.each(['root', 'child', 'in-place'] as const)('rejects changed actual %s contents even without a revision change', changed => {
  const docs = documents(), previous = new EconomicSigils(docs, context(), 3, false)
  previous.evaluate('d3')
  const nextDocs = structuredClone(docs)
  if (changed === 'root') nextDocs.d3.doc = add(nextDocs.d3.doc, 'circle', { cx: 0, cy: .7, r: .1 })
  else if (changed === 'child') nextDocs.d1.doc = add(nextDocs.d1.doc, 'circle', { cx: 0, cy: .1, r: .2 })
  else nextDocs.d1.doc.shapes[0].p.R = .65
  const next = new EconomicSigils(nextDocs, context('2'), 3, false); next.reuseGeometry(previous)
  expect(fingerprint(next.evaluate('d3'))).toEqual(fingerprint(new EconomicSigils(nextDocs, context('2'), 3, false).evaluate('d3')))
})

it('retains finite cycle, parallel instance and reference-depth semantics', () => {
  const docs = documents()
  docs.d1.doc = add(docs.d1.doc, 'sub', { cx: 0, cy: 0, r: .1, rot: 0, did: 3 })
  for (const cycles of [false, true]) {
    const previous = new EconomicSigils(docs, context(), 3, cycles); previous.evaluate('d3')
    const next = new EconomicSigils(docs, context('2'), 3, cycles); next.reuseGeometry(previous)
    expect(fingerprint(next.evaluate('d3'))).toEqual(fingerprint(new EconomicSigils(docs, context('2'), 3, cycles).evaluate('d3')))
    const shallower = new EconomicSigils(docs, context('2'), 1, cycles); shallower.reuseGeometry(previous)
    expect(fingerprint(shallower.evaluate('d3'))).toEqual(fingerprint(new EconomicSigils(docs, context('2'), 1, cycles).evaluate('d3')))
  }
})

function game() {
  const g = new Game(); g.state.ward = 6; g.state.research.push('r.sub'); g.state.flags['legacy.subDepth'] = 3
  for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
  g.invalidate()
  const id = g.createDesign('leaf', add(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }))
  const root = g.createDesign('root', add(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .5, rot: 0, did: Number(id.slice(1)) }))
  return { g, root }
}
it('reuses live geometry for income changes but rebuilds it when geometric rules change', () => {
  const { g, root } = game(); g.productionShape(root)
  const key = g.geometryContextKey(), economic = g.economicContextKey(), rules = vi.spyOn(coreRule(), 'evaluate')
  g.state.upgrades['u.aff.fire'] = 1; g.invalidate()
  expect(g.geometryContextKey()).toBe(key)
  expect(g.economicContextKey()).not.toBe(economic)
  const result = g.productionShape(root)
  expect(rules).not.toHaveBeenCalled()
  expect(result).toEqual(new Game(deserialize(serialize(g.state))).productionShape(root))
  rules.mockClear()
  g.state.rules['st.outer'] = 'unknown'; g.invalidate()
  expect(g.geometryContextKey()).not.toBe(key)
  expect(g.productionShape(root)).toEqual(new Game(deserialize(serialize(g.state))).productionShape(root))
  expect(rules).toHaveBeenCalled()
})

it('shares immutable reference geometry with an income investment forecast', () => {
  const { g, root } = game()
  g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: root, x: 0, y: 0 })
  g.state.blueprint.links.push({ id: 'delivery', from: 'source', fromPort: 'out', to: 'n1', toPort: 'in' })
  g.invalidate('flow'); g.productionShape(root); void g.flow
  const rules = vi.spyOn(coreRule(), 'evaluate'), actual = g.investmentRates('u.aff.fire')
  expect(rules).not.toHaveBeenCalled()
  const probe = new Game(deserialize(serialize(g.state)))
  probe.state.upgrades['u.aff.fire'] = 1; probe.invalidate()
  expect(actual).toEqual(probe.produce)
})
