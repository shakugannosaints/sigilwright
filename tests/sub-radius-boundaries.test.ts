import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesignPackage } from '../src/core/save/designPackage'
import { deserialize, serialize } from '../src/core/save/save'
import { EconomicSigils } from '../src/core/sigil/economy'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'

const share = readFileSync(new URL('./fixtures/sub-radius-player-code.txt', import.meta.url), 'utf8')
function load(r: number) {
  const g = new Game()
  g.state.ward = 6
  g.state.life.precisionBest = .001
  g.state.upgrades['u.capacity'] = 200
  g.state.rules = Object.fromEntries(R.rules.all().map(rule => [rule.id, 'mastered']))
  g.state.research = R.research.all().filter(research => !research.disabled && !research.retired).map(research => research.id)
  for (const research of R.research.all()) if (research.levels) g.state.researchLv[research.id] = research.levels
  for (let chapter = 0; chapter < 7; chapter++) g.state.flags[`album.${chapter}.3`] = 1
  g.state.stars = R.stars.all().map(star => star.id)
  g.invalidate()
  const bundle = importDesignPackage(share)
  bundle.designs[0].doc.shapes.find(s => s.prim === 'sub')!.p.r = r
  const id = g.importDesignBundle(bundle).roots[0]
  return { g, id, doc: g.state.designs[id].doc }
}

it('keeps the player self-reference continuous at both reported boundaries in all settled layers', () => {
  const rows = [.998, .998000000001, .9981714, .9981715, .999].map(r => {
    const { g, id, doc } = load(r)
    expect(g.economicSubDepth()).toBe(10)
    const production = g.productionShape(id)!.economy!, detail = g.inspectEconomicDoc(doc, id)!
    expect(detail.economy.total.eq(production.total)).toBe(true)
    expect(detail.inspection.nodes.every(layer => layer.eta === 1 && !layer.references.merged && !layer.references.inactive)).toBe(true)
    const engine = new EconomicSigils(g.state.designs, g.ctx(), 10, true, g.subTransfer())
    let layer = engine.evaluate(id)
    let count = 0
    while (layer) {
      expect(layer.analysis.cores.some(c => c.core.rule === 'core.interstice')).toBe(false)
      if (count < 10) {
        const subs = layer.analysis.cores.filter(c => c.core.kind === 'sub')
        expect(subs.length).toBeGreaterThan(0)
        for (const c of subs) expect(c.muls.find(m => m.rule === 'st.harmony')?.mul).toBeCloseTo(2.4)
      }
      layer = [...layer.children.values()].find(Boolean)
      count++
    }
    expect(count).toBe(11)
    return { r, total: production.total }
  })
  expect(rows[1].total.div(rows[0].total).toNumber()).toBeCloseTo(1, 9)
  expect(Math.abs(rows[3].total.div(rows[2].total).toNumber() - 1)).toBeLessThan(.00001)
  expect(rows[4].total.div(rows[0].total).toNumber()).toBeGreaterThan(1)
  expect(rows[4].total.div(rows[0].total).toNumber()).toBeLessThan(1.1)
  console.log(JSON.stringify({ correctedRadiusTotals: rows.map(row => ({ r: row.r, total: row.total.toString() })) }))
}, 30000)

it('keeps restored saves, geometric Worker transport and economic Worker previews consistent', () => {
  const { g, id, doc } = load(.9981714), a = g.analysisFor(id)!, snapshot = serialize(g.state)
  expect(a.cores.some(c => c.core.rule === 'core.interstice')).toBe(false)
  const preview = unpackPreview(structuredClone(new PreviewEngine().compute({ id: 1, snapshot, doc, selfId: id, namedFound: [] })))
  expect(preview.cores).toEqual(a.cores)
  const worker = new EconomicPreviewEngine().evaluate({ seq: 1, snapshot, doc, id, inspect: true })
  const restored = new Game(deserialize(snapshot))
  expect(worker.economy!.total).toBe(g.productionShape(id)!.economy!.total.toString())
  expect(restored.productionShape(id)!.economy!.total.eq(g.productionShape(id)!.economy!.total)).toBe(true)
  expect(worker.inspection!.nodes).toEqual(g.inspectEconomicDoc(doc, id)!.inspection.nodes)
  expect(serialize(g.state)).toBe(snapshot)
}, 30000)

it('rejects old geometric and production caches while accepting current saved results', () => {
  const { g, id } = load(.998)
  g.productionShape(id)
  const geometry = g.geometryCacheEntries().find(row => row.id === id)!
  const production = g.productionCacheEntries().find(row => row.id === id)!
  const context = g.geometryContextKey(), parts = JSON.parse(context)
  expect(Number.isInteger(parts[0])).toBe(true); expect(parts[0]).toBeGreaterThan(8)
  const oldContexts = [...Array.from({ length: parts[0] }, (_, version) => JSON.stringify([version, ...parts.slice(1)])), JSON.stringify(parts.slice(1)),
    JSON.stringify([3, 1, { input: true, transfer: true, limit: true, solutions: true }, ...parts.slice(1)])]
  for (const old of oldContexts) {
    expect(g.rememberGeometryCache({ ...geometry, key: geometry.key.replace(context, old) })).toBe(false)
    expect(g.rememberProductionCache({ ...production, key: production.key.replaceAll(context, old) })).toBe(false)
  }
  expect(g.rememberGeometryCache(geometry)).toBe(true)
  expect(g.rememberProductionCache(production)).toBe(true)
}, 30000)
