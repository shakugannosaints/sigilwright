import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { analyze } from '../src/core/sigil/analyze'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { settleInscription } from '../src/core/sigil/inscription-settle'
import { PreviewEngine, packPreview, unpackPreview } from '../src/ui/studio/preview'
import { PreviewCache, previewsFor, previewKey, rememberSavedPreview, savedPreview } from '../src/ui/studio/previewCache'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { computeSummary, rememberProductionSummary, summariesFor } from '../src/ui/blueprint/librarySummaries'
import { savedEconomicPreview } from '../src/ui/sigil/economicPreview'
import { serialize } from '../src/core/save/save'
import { adoptSimulation, SaveSimulationEngine } from '../src/ui/saveSimulation'
import { paintInterval } from '../src/core/ink/pigment'

afterEach(() => vi.restoreAllMocks())
const setup = () => {
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate(); return g
}
const body = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc
const relevant = (a: ReturnType<typeof analyze>) => ({ output: a.output, total: a.total, m: a.m, eta: a.eta, capacity: a.capacity,
  lines: a.lines, symmetry: a.symmetry, unknown: a.unknown, pending: a.pending, ins: a.ins })

it('reuses an inscribed saved analysis as exact plain geometry, and adopts a plain worker preview for that same saved drawing', () => {
  const g = setup(), plain = body(), doc = { ...plain, ins: { text: 'ADEEEF', layout: 'ring' as const } }, id = g.createDesign('铭文', doc)
  const expectedPlain = g.analyzeDoc(plain, id), expectedFull = g.analysisFor(id)!
  const reused = savedPreview(g, structuredClone(plain), id)!
  expect(relevant(reused)).toEqual(relevant(expectedPlain))
  expect(reused.features.points).toBe(expectedFull.features.points)
  expect(relevant(settleInscription(reused, doc, g.ctx()))).toEqual(relevant(expectedFull))
  expect(rememberSavedPreview(g, plain, id, reused, g.geometryContextKey(), g.designsKey())).toBe(true)
  expect(relevant(g.peekAnalysis(id)!)).toEqual(relevant(expectedFull))
  expect(savedPreview(g, { ...plain, shapes: [] }, id)).toBeUndefined()
})

it('keeps one accepted large current preview without evicting the small history or admitting oversized obsolete replies', () => {
  const g = setup(), a = g.analyzeDoc(body()), big = { ...a, features: { ...a.features,
    points: Array.from({ length: 40_000 }, () => ({ p: { x: 0, y: 0 }, ids: ['s1', 's2'] })) } }
  const cache = new PreviewCache(); cache.put('small', a); cache.put('large', big)
  expect(cache.get('large')).toBeUndefined()
  cache.putCurrent('large', big); expect(cache.get('large')).toBe(big); expect(cache.get('small')).toBe(a)
  cache.putCurrent('next-large', big); expect(cache.get('large')).toBeUndefined(); expect(cache.get('next-large')).toBe(big)
})

it('hands library geometry to the editor without filling or evicting the production cache', () => {
  const g = setup(), id = g.createDesign('列表', body()), request = summariesFor(g).pending(g)[0]
  const result = computeSummary(g, request)
  expect(summariesFor(g).accept(g, structuredClone(result))).toBe(true)
  expect(g.peekAnalysis(id)).toBeUndefined()
  const key = previewKey(g.state.designs[id].doc, g.geometryContextKey(), g.referencedDesignKey(g.state.designs[id].doc), id)
  expect(previewsFor(g).get(key)).toBeDefined()
  g.createDesign('无关作品', emptyDoc())
  expect(previewsFor(g).get(previewKey(g.state.designs[id].doc, g.geometryContextKey(), g.referencedDesignKey(g.state.designs[id].doc), id))).toBeDefined()
  g.state.upgrades['u.capacity'] = 1; g.invalidate()
  expect(previewsFor(g).get(previewKey(g.state.designs[id].doc, g.geometryContextKey(), g.referencedDesignKey(g.state.designs[id].doc), id))).toBeUndefined()
})

it('finishes named recognition and curve metadata from a production result without rerunning analyzeDoc', () => {
  const g = setup(), doc = body(), id = g.createDesign('生产', doc), expected = g.analyzeDoc(doc, id)
  g.productionShape(id)
  expect(g.peekAnalysis(id)).toBeUndefined()
  const base = packPreview(1, g.peekGeometryAnalysis(id)!)
  const compute = vi.spyOn(Game.prototype, 'analyzeDoc')
  const result = unpackPreview(new PreviewEngine().compute({ id: 1, snapshot: analysisSnapshot(g), doc, selfId: id, namedFound: [], base }))
  expect(compute).not.toHaveBeenCalled(); expect(relevant(result)).toEqual(relevant(expected))
})

it('hands off nested library rows and previews without repeating startup economic settlement', () => {
  const g = setup(), leaf = g.createDesign('子阵', body())
  const doc = addShape(body(), 'sub', { did: +leaf.slice(1), cx: 0, cy: 0, r: .3, rot: 0 }).doc
  const id = g.createDesign('母阵', doc)
  g.state.blueprint.nodes.push({ id: 'n2', type: 'sigil', design: id, x: 0, y: 0 })
  const expected = computeSummary(g, { id, key: summariesFor(g).key(g, id) }).analysis
  const engine = new SaveSimulationEngine()
  engine.compute({ id: 1, kind: 'begin', raw: serialize(g.state), now: g.state.lastSeen })
  const reply = engine.compute({ id: 2, kind: 'handoff', now: g.state.lastSeen })
  const geometry = vi.spyOn(Game.prototype, 'analyzeDoc'), economic = vi.spyOn(Game.prototype, 'economicForDoc')
  adoptSimulation(g, reply)
  expect(summariesFor(g).current(g, id)).toEqual(expected)
  expect(summariesFor(g).pending(g).some(row => row.id === id)).toBe(false)
  expect(savedEconomicPreview(g, id)).toEqual(expected.economy)
  expect(geometry).not.toHaveBeenCalled(); expect(economic).not.toHaveBeenCalled()
  g.saveDesign(leaf, emptyDoc())
  expect(g.peekProductionShape(id)).toBeUndefined()
  expect(rememberProductionSummary(g, id)).toBe(false)
  expect(summariesFor(g).pending(g).some(row => row.id === id)).toBe(true)
})

it('keeps a painted amplifier bonus in worker delivery and the completed library row', () => {
  const g = setup()
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 355, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.res['ink.fire'] = g.state.res.mana.add(10_000)
  g.invalidate()
  let doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .7 }).doc
  doc = { ...doc, shapes: doc.shapes.map(s => paintInterval(s, 0, 1, { fire: 30 })) }
  const id = g.createDesign('绘墨环', doc)
  g.state.blueprint.nodes.push({ id: 'n2', type: 'sigil', design: id, x: 0, y: 0 })
  const expected = computeSummary(g, { id, key: summariesFor(g).key(g, id) }).analysis
  expect(expected.economy?.amplifierInk).toBeDefined()
  const engine = new SaveSimulationEngine()
  engine.compute({ id: 1, kind: 'begin', raw: serialize(g.state), now: g.state.lastSeen })
  const reply = engine.compute({ id: 2, kind: 'handoff', now: g.state.lastSeen })
  adoptSimulation(g, reply)
  expect(g.peekProductionShape(id)?.economy?.amplifierInk).toEqual(expected.economy!.amplifierInk)
  expect(summariesFor(g).current(g, id)).toEqual(expected)
})

it('invalidates a reused parent when its referenced child changes, but not for a sibling edit', () => {
  const g = setup(), leaf = g.createDesign('子阵', body()), sibling = g.createDesign('无关阵', body())
  const doc = addShape(body(), 'sub', { did: +leaf.slice(1), cx: 0, cy: 0, r: .3, rot: 0 }).doc
  const parent = g.createDesign('母阵', doc); g.analysisFor(parent)
  const key = previewKey(doc, g.geometryContextKey(), g.referencedDesignKey(doc), parent)
  previewsFor(g).putCurrent(key, savedPreview(g, doc, parent)!)
  g.saveDesign(sibling, emptyDoc())
  expect(savedPreview(g, doc, parent)).toBeDefined()
  expect(previewsFor(g).get(previewKey(doc, g.geometryContextKey(), g.referencedDesignKey(doc), parent))).toBeDefined()
  g.saveDesign(leaf, emptyDoc())
  expect(savedPreview(g, doc, parent)).toBeUndefined()
  expect(previewsFor(g).get(previewKey(doc, g.geometryContextKey(), g.referencedDesignKey(doc), parent))).toBeUndefined()
})
