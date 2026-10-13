import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { importDesignPackage } from '../src/core/save/designPackage'
import { deserialize, serialize } from '../src/core/save/save'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'

const share = readFileSync(new URL('./fixtures/mixed-rose-player-code.txt', import.meta.url), 'utf8')
function load(junctionUpgrade: number) {
  const g = new Game()
  g.state.ward = 6
  g.state.life.precisionBest = .001
  g.state.upgrades['u.capacity'] = 200
  g.state.upgrades['u.junction'] = junctionUpgrade
  g.state.rules = Object.fromEntries(R.rules.all().map(rule => [rule.id, 'mastered']))
  g.state.research = R.research.all().filter(r => !r.disabled && !r.retired).map(r => r.id)
  for (const r of R.research.all()) if (r.levels) g.state.researchLv[r.id] = r.levels
  for (let chapter = 0; chapter < 7; chapter++) g.state.flags[`album.${chapter}.3`] = 1
  g.invalidate()
  const bundle = importDesignPackage(share)
  expect(bundle.designs).toHaveLength(1)
  const id = g.importDesignBundle(bundle).roots[0]
  return { g, id }
}

for (const upgrade of [0, 5]) it(`accounts for rose removal at junction upgrade ${upgrade} in draft, save and Worker`, () => {
  const { g, id } = load(upgrade), original = g.state.designs[id].doc
  expect(g.economicSubDepth()).toBe(10)
  expect(original.shapes.filter(s => s.prim === 'sub').map(s => s.p.did)).toEqual([Number(id.slice(1)), Number(id.slice(1))])
  const before = g.inspectEconomicDoc(original, id)!
  const beforeJunction = g.analysisFor(id)!.lines.find(l => l.rule === 'gl.junction')!
  const edited = { ...original, shapes: original.shapes.filter(s => s.prim !== 'rose') }
  const draft = g.inspectEconomicDoc(edited, id)!
  const snapshot = serialize(g.state)
  const worker = new EconomicPreviewEngine().evaluate({ seq: 1, snapshot, doc: edited, id, inspect: true })
  expect(worker.economy!.total).toBe(draft.economy.total.toString())
  expect(worker.inspection!.nodes).toEqual(draft.inspection.nodes)
  expect(serialize(g.state)).toBe(snapshot)
  g.saveDesign(id, edited)
  const saved = g.inspectEconomicDoc(g.state.designs[id].doc, id)!
  const afterJunction = g.analysisFor(id)!.lines.find(l => l.rule === 'gl.junction')!
  expect(saved.economy.total.eq(draft.economy.total)).toBe(true)
  expect(g.productionShape(id)!.economy!.total.eq(draft.economy.total)).toBe(true)
  const restored = new Game(deserialize(serialize(g.state)))
  expect(restored.productionShape(id)!.economy!.total.eq(draft.economy.total)).toBe(true)
  expect(saved.inspection.nodes[0].load).toBeLessThan(before.inspection.nodes[0].load)
  for (const detail of [before, saved]) {
    expect(detail.inspection.nodes).toHaveLength(11)
    expect(detail.inspection.nodes.every(n => n.references.merged === 0 && n.references.inactive === 0)).toBe(true)
    for (const n of detail.inspection.nodes) expect(n.eta).toBeCloseTo(Math.min(1, (n.capacity / n.load) ** 2), 12)
    expect(detail.inspection.nodes.slice(0, -1).every(n => n.references.effective === 2 && n.edges.every(e => e.load > 1))).toBe(true)
  }
  // Independently rechecked analytic contacts: 97 before, 49 after; no
  // missing/extra members (see the legacy-test-audit contact reports).
  expect(beforeJunction.value).toBe(97)
  expect(afterJunction.value).toBe(49)
  expect(before.inspection.nodes[0].eta).toBeLessThan(1)
  expect(before.inspection.nodes.slice(1).every(n => n.eta === 1)).toBe(true)
  expect(saved.inspection.nodes.every(n => n.eta === 1)).toBe(true)
  const loadGain = saved.inspection.nodes[0].eta / before.inspection.nodes[0].eta
  expect(saved.economy.total.div(before.economy.total).toNumber()).toBeCloseTo(loadGain, 12)
  if (upgrade === 0) {
    // Both drawings saturate the junction cap. Removing the rose relieves
    // the root's inherited load; its child layers were already efficient.
    expect(beforeJunction.count).toBe(39)
    expect(afterJunction.count).toBe(39)
    expect(saved.economy.total.gt(before.economy.total)).toBe(true)
  } else {
    expect(beforeJunction.count).toBe(49)
    expect(afterJunction.count).toBe(49)
    expect(beforeJunction.mul).toBeCloseTo(3.205)
    expect(afterJunction.mul).toBeCloseTo(beforeJunction.mul!)
    expect(saved.economy.total.gt(before.economy.total)).toBe(true)
  }
}, 30000)
