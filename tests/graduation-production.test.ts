import { beforeAll, describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { buildDesignPackage, exportDesignPackage, importDesignPackage } from '../src/core/save/designPackage'
import { topoOrder } from '../src/core/graph/solve'
import { executeTestCode } from '../src/content/testing/cheats'
import type { SigilDoc } from '../src/core/sigil/types'

const elements = ['fire', 'earth', 'water', 'wind', 'aether'] as const
const currencies = ['mana', 'insight', ...elements, 'steam', 'magma', 'thunder', 'dust']
const giftId = (g: Game, key: string) => 'd' + g.state.flags[`testing.production.${key}`]
let save: string
beforeAll(() => {
  const g = new Game()
  expect(executeTestCode(g, 'whosyourdaddy')).toBe(true)
  save = serialize(g.state)
})

describe('graduation production gifts', () => {
  it('delivers five strong finite generators with their complete editable dependencies', () => {
    const g = new Game(deserialize(save))
    const folders = Object.fromEntries(g.state.designFolders.map(f => [f.name, f.id]))
    expect(g.state.designOrder.filter(id => g.state.designs[id].folderId === folders['毕业生产阵'])).toHaveLength(6)
    expect(g.state.designOrder.filter(id => g.state.designs[id].folderId === folders['毕业基础子阵'])).toHaveLength(50)
    for (const element of elements) {
      const id = giftId(g, `${element}.10`), base = giftId(g, `${element}.0`)
      expect(g.productionShape(id)?.kind).toBe('generator')
      const production = g.economicForDesign(id)!
      expect(production.output[element].isFinite()).toBe(true)
      expect(production.output[element].gt(g.economicForDesign(base)!.output[element].mul(1e12))).toBe(true)
      const inspection = g.inspectEconomicDoc(g.state.designs[id].doc, id)!.inspection
      expect(inspection.self).toBe(false)
      expect(inspection.used).toBe(10)
      for (const layer of inspection.nodes) {
        expect(layer.eta).toBe(1)
        expect(layer.load).toBeLessThanOrEqual(layer.capacity)
        expect(layer.edges.every(e => e.target !== undefined && !e.stop)).toBe(true)
      }
      const visiting = new Set<string>(), visited = new Set<string>()
      const visit = (did: string) => {
        expect(visiting.has(did)).toBe(false)
        if (visited.has(did)) return
        visiting.add(did)
        const doc: SigilDoc = g.state.designs[did].doc
        for (const s of doc.shapes) {
          expect(g.isUnlocked('prim', s.prim)).toBe(true)
          if (s.prim === 'sub') visit('d' + s.p.did)
        }
        visiting.delete(did); visited.add(did)
      }
      visit(id)
      expect(visited.size).toBe(11)
    }
    const amp = g.analysisFor(giftId(g, 'amplifier'))!
    expect(amp.kind).toBe('amplifier')
    expect(amp.eta).toBe(1)
    expect(amp.m).toBeGreaterThan(1000)
    expect(amp.T).toBeGreaterThan(0)
    expect(g.state.flags['infinity.rank'] ?? 0).toBe(0)
    expect(g.isUnlocked('prim', 'sequence')).toBe(false)
  })

  it('starts an empty blueprint with every ordinary resource and retains valid saved supply plans', () => {
    const g = new Game(deserialize(save)), bp = g.state.blueprint
    expect(g.slotsUsed()).toBe(20)
    expect(topoOrder(bp)).toHaveLength(bp.nodes.length)
    expect([...g.flow.nodes.values()].every(n => n.active)).toBe(true)
    for (const link of bp.links) {
      expect(g.flow.nodes.get(link.from)!.ports.some(p => p.id === link.fromPort && p.dir === 'out')).toBe(true)
      expect(g.flow.nodes.get(link.to)!.ports.some(p => p.id === link.toPort && p.dir === 'in')).toBe(true)
    }
    const startingRates = g.produce
    for (const currency of currencies) {
      expect(startingRates[currency].isFinite()).toBe(true)
      expect(startingRates[currency].gt(0)).toBe(true)
      const plan = g.state.supplyPlans[currency]
      expect(plan.name).not.toContain(currency)
      expect(g.supplyPlanValid(plan)).toBe(true)
      expect(g.slotsUsed(plan.blueprint)).toBeLessThanOrEqual(g.slotsMax())
      g.applySupplyPlan(plan)
      expect(g.rate(currency).isFinite()).toBe(true)
      expect(g.rate(currency).gt(0)).toBe(true)
    }
    const mana = g.state.supplyPlans.mana
    g.applySupplyPlan(mana)
    const amplified = g.rate('mana')
    const source = giftId(g, 'fire.10')
    g.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', x: 0, y: 0, design: source, cfg: { combined: 1 } }, { id: 'sink', type: 'condenser', x: 200, y: 0 }],
      links: [{ id: 'wire', from: 'source', fromPort: 'out', to: 'sink', toPort: 'in' }] })
    g.setLey({ pos: {}, lines: [] })
    expect(amplified.gt(g.rate('mana').mul(1e4))).toBe(true)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(Object.keys(restored.state.supplyPlans).sort()).toEqual([...currencies].sort())
    restored.applySupplyPlan(restored.state.supplyPlans.mana)
    expect(restored.rate('mana').div(amplified).toNumber()).toBeCloseTo(1, 10)
  })

  it('keeps player configurations, avoids duplicate gifts and repairs deleted gift roots', () => {
    const g = new Game(deserialize(save))
    const blueprint = JSON.stringify(g.state.blueprint), ley = JSON.stringify(g.state.ley)
    const custom = { ...g.state.supplyPlans.fire, name: '我的炎供给' }
    g.state.supplyPlans.fire = custom
    const beforePlan = JSON.stringify(custom), count = g.state.designOrder.length, folderCount = g.state.designFolders.length
    expect(executeTestCode(g, 'whosyourdaddy')).toBe(true)
    expect(g.state.designOrder).toHaveLength(count)
    expect(g.state.designFolders).toHaveLength(folderCount)
    expect(JSON.stringify(g.state.blueprint)).toBe(blueprint)
    expect(JSON.stringify(g.state.ley)).toBe(ley)
    expect(JSON.stringify(g.state.supplyPlans.fire)).toBe(beforePlan)
    const deleted = giftId(g, 'earth.10')
    delete g.state.designs[deleted]
    g.state.designOrder = g.state.designOrder.filter(id => id !== deleted)
    g.invalidate()
    expect(executeTestCode(g, 'whosyourdaddy')).toBe(true)
    expect(giftId(g, 'earth.10')).not.toBe(deleted)
    expect(g.state.designOrder).toHaveLength(count)
    expect(g.supplyPlanValid(g.state.supplyPlans.earth)).toBe(true)
    g.applySupplyPlan(g.state.supplyPlans.earth)
    expect(g.rate('earth').gt(0)).toBe(true)
  })

  it('shares the six finished designs with every dependency and remaps imports safely', () => {
    const g = new Game(deserialize(save))
    const roots = [...elements.map(e => giftId(g, `${e}.10`)), giftId(g, 'amplifier')]
    const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, roots, '毕业生产阵', 'folder')))
    expect(bundle.designs).toHaveLength(56)
    expect(bundle.roots).toHaveLength(6)
    const receiver = new Game(deserialize(save)), imported = receiver.importDesignBundle(bundle)
    expect(imported.count).toBe(56)
    for (const [i, id] of imported.roots.entries()) {
      expect(id).not.toBe(roots[i])
      expect(receiver.productionShape(id)?.kind).toBe(i === 5 ? 'amplifier' : 'generator')
      if (i < 5) expect(receiver.economicForDesign(id)!.output[elements[i]].div(g.economicForDesign(roots[i])!.output[elements[i]]).toNumber()).toBeCloseTo(1, 10)
    }
  })
})
