import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'
import { blueprintMeaning } from '../src/core/economy/speedrun'

const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
const ring = () => addShape(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc, 'circle', { cx: 0, cy: 0, r: .7 }).doc
const setup = () => {
  const g = new Game()
  const design = g.createDesign('生成阵', triangle())
  const source = g.addNode('sigil', 0, 0, design)!
  return { g, design, source }
}
const node = (g: Game, id: string) => g.state.blueprint.nodes.find(n => n.id === id)!

describe('generator instance switch', () => {
  it('controls two cards of the same design independently without modifying the saved drawing', () => {
    const { g, design, source } = setup()
    const single = g.rate('fire'), drawing = JSON.stringify(g.state.designs[design])
    g.state.upgrades['u.slots'] = 1; g.invalidate()
    const other = g.addNode('sigil', 260, 0, design)!
    expect(g.flow.nodes.get(other)?.active).toBe(true)
    g.setGeneratorEnabled(source, false)
    expect(g.flow.nodes.get(source)?.active).toBe(false)
    expect(g.flow.nodes.get(other)?.active).toBe(true)
    expect(g.rate('fire').eq(single)).toBe(true)
    expect(JSON.stringify(g.state.designs[design])).toBe(drawing)
    const copy = g.duplicateNodes([source])[0]
    expect(g.generatorEnabled(node(g, copy))).toBe(false)
    expect(g.slotsUsed()).toBe(1)
    g.setGeneratorEnabled(copy, true)
    expect(g.generatorEnabled(node(g, source))).toBe(false)
    expect(g.flow.nodes.get(other)?.active).toBe(true)
    expect(g.slotsUsed()).toBe(2)
  })

  it('stops connected production, releases its slot and preserves the wire and port', () => {
    const { g, source } = setup()
    const wire = g.connect(source, 'fire', 'n1', 'in')!
    const rate = g.rate('mana'), ports = g.flow.nodes.get(source)!.ports
    expect(rate.gt(0)).toBe(true)
    expect(g.setGeneratorEnabled(source, false)).toBe(true)
    expect(g.slotsUsed()).toBe(0)
    expect(g.activeSigilNodes().has(source)).toBe(false)
    expect(g.flow.nodes.get(source)?.active).toBe(false)
    expect(g.rate('mana').eq(0)).toBe(true)
    expect(g.flow.links.get(wire)?.fire).toBe(0)
    expect(g.flow.nodes.get(source)?.ports).toEqual(ports)
    g.pruneLinks()
    expect(g.state.blueprint.links.map(l => l.id)).toEqual([wire])
    expect(g.setGeneratorEnabled(source, true)).toBe(true)
    expect(g.rate('mana').eq(rate)).toBe(true)
    expect(g.state.blueprint.links.map(l => l.id)).toEqual([wire])
  })

  it('does not store unconnected element output or grant offline production while off', () => {
    const { g, source } = setup()
    expect(g.rate('fire').gt(0)).toBe(true)
    g.setGeneratorEnabled(source, false)
    expect(g.rate('fire').eq(0)).toBe(true)
    const restored = new Game(deserialize(serialize(g.state)))
    restored.simulate(120)
    expect(restored.state.res.fire.eq(0)).toBe(true)
    expect(restored.state.res.mana.eq(0)).toBe(true)
    expect(restored.generatorEnabled(node(restored, source))).toBe(false)
  })

  it('allows wiring while off and starts that same connection when enabled', () => {
    const { g, source } = setup()
    g.setGeneratorEnabled(source, false)
    expect(g.canConnect(source, 'fire', 'n1', 'in')).toBe(true)
    const wire = g.connect(source, 'fire', 'n1', 'in')!
    expect(wire).toBeTruthy()
    expect(g.rate('mana').eq(0)).toBe(true)
    g.setGeneratorEnabled(source, true)
    expect(g.flow.links.get(wire)?.fire).toBeGreaterThan(0)
    expect(g.rate('mana').gt(0)).toBe(true)
  })

  it('automatically switches a new generator off at capacity and requires manual reactivation', () => {
    const { g, design, source } = setup()
    expect(g.slotsUsed()).toBe(g.slotsMax())
    expect(g.canAddNode('sigil', design)).toBe(true)
    const staged = g.addNode('sigil', 260, 0, design)!
    expect(staged).toBeTruthy()
    expect(g.generatorEnabled(node(g, staged))).toBe(false)
    expect(g.slotsUsed()).toBe(1)
    expect(g.setGeneratorEnabled(staged, true)).toBe(false)
    g.setNodeCfg(staged, { disabled: 0 })
    expect(g.generatorEnabled(node(g, staged))).toBe(false)
    g.setGeneratorEnabled(source, false)
    expect(g.flow.nodes.get(staged)?.active).toBe(false)
    expect(g.setGeneratorEnabled(staged, true)).toBe(true)
    expect(g.slotsUsed()).toBe(1)
    expect(g.flow.nodes.get(staged)?.active).toBe(true)
    expect(g.flow.nodes.get(source)?.active).toBe(false)
  })

  it('preserves manually off state through capacity upgrades, deletion and save export/import', () => {
    const { g, design, source } = setup()
    const staged = g.addNode('sigil', 260, 0, design)!
    g.state.upgrades['u.slots'] = 2; g.invalidate()
    expect(g.flow.nodes.get(staged)?.active).toBe(false)
    g.removeNodes([source])
    expect(g.flow.nodes.get(staged)?.active).toBe(false)
    const h = new Game(importSave(exportSave(g.state)))
    expect(h.generatorEnabled(node(h, staged))).toBe(false)
    expect(h.slotsUsed()).toBe(0)
    expect(h.setGeneratorEnabled(staged, true)).toBe(true)
    expect(h.rate('fire').gt(0)).toBe(true)
  })

  it('removes off generators from ley incidence, named configurations, multipliers and presets', () => {
    const { g, design, source } = setup()
    g.state.ward = 5; g.state.research.push('r.ley'); g.state.upgrades['u.slots'] = 2; g.invalidate()
    const middle = g.addNode('sigil', 260, 0, design)!, last = g.addNode('sigil', 520, 0, design)!
    const pos = { [source]: { x: -.6, y: 0 }, [middle]: { x: 0, y: 0 }, [last]: { x: .6, y: 0 } }
    g.setLey({ pos, lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] })
    expect(g.ley().model.active).toHaveLength(1)
    expect(g.ley().mul[source]).toBeGreaterThan(1)
    const fullRate = g.rate('fire')
    g.setGeneratorEnabled(middle, false)
    expect(g.leyPoints().map(p => p.id)).toEqual([source, last])
    expect(g.ley().model.active).toHaveLength(0)
    expect(g.ley().mul[middle]).toBeUndefined()
    expect(g.ley().mul[source]).toBe(1)
    expect(g.ley().named).toEqual([])
    expect(g.rate('fire').lt(fullRate)).toBe(true)
    expect(g.state.ley.pos[middle]).toEqual(pos[middle])
    expect(g.state.ley.lines).toHaveLength(1)
    g.saveLeyPreset('布局')
    expect(Object.keys(g.state.leyPresets[0].layout.pos)).toEqual([source, last])
    g.setGeneratorEnabled(middle, true)
    expect(g.ley().model.active).toHaveLength(1)
    expect(g.rate('fire').eq(fullRate)).toBe(true)
  })

  it('keeps unsaved default ley positions stable when toggling a point', () => {
    const { g, source, design } = setup()
    g.state.upgrades['u.slots'] = 2; g.invalidate()
    g.addNode('sigil', 260, 0, design); g.addNode('sigil', 520, 0, design)
    const before = g.leyPoints()
    g.setGeneratorEnabled(source, false)
    expect(g.leyPoints()).toEqual(before.filter(p => p.id !== source))
    g.setGeneratorEnabled(source, true)
    expect(g.leyPoints()).toEqual(before)
  })

  it('does not move other ley points when adding or deleting an off card at capacity', () => {
    const { g, source, design } = setup()
    g.state.upgrades['u.slots'] = 2; g.invalidate()
    g.addNode('sigil', 260, 0, design); g.addNode('sigil', 520, 0, design)
    const before = g.leyPoints()
    expect(g.state.ley.pos[source]).toBeUndefined()
    const staged = g.addNode('sigil', 780, 0, design)!
    expect(g.generatorEnabled(node(g, staged))).toBe(false)
    expect(g.leyPoints()).toEqual(before)
    g.removeNodes([staged])
    expect(g.leyPoints()).toEqual(before)
  })

  it('copies off generators, complete modules and their independent wiring even at capacity', () => {
    const { g, source } = setup()
    g.connect(source, 'fire', 'n1', 'in')
    expect(g.canDuplicateNodes([source, 'n1'])).toBe(true)
    const made = g.duplicateNodes([source, 'n1'], 2)
    expect(made).toHaveLength(4)
    expect(g.slotsUsed()).toBe(1)
    for (let i = 0; i < made.length; i += 2) {
      expect(g.generatorEnabled(node(g, made[i + 1]))).toBe(false)
      expect(g.state.blueprint.links.some(l => l.from === made[i + 1] && l.to === made[i])).toBe(true)
    }
    node(g, made[1]).cfg!.disabled = 0
    expect(node(g, made[3]).cfg?.disabled).toBe(1)
  })

  it('reserves amplifier slots when copying a generator before its amplifier', () => {
    const { g, source } = setup()
    g.state.research.push('r.amplifier'); g.state.upgrades['u.slots'] = 2; g.invalidate()
    const amp = g.addNode('sigil', 260, 0, g.createDesign('增幅阵', ring()))!
    g.connect(source, 'fire', amp, 'in'); g.connect(amp, 'fire', 'n1', 'in')
    expect(g.slotsUsed()).toBe(2)
    const made = g.duplicateNodes([source, amp])
    expect(made).toHaveLength(2)
    expect(g.generatorEnabled(node(g, made[0]))).toBe(false)
    expect(g.flow.nodes.get(made[1])?.active).toBe(true)
    expect(g.state.blueprint.links.some(l => l.from === made[0] && l.to === made[1])).toBe(true)
    expect(g.canDuplicateNodes([source, amp])).toBe(true)
    const copies = g.duplicateNodes([source, amp], 2)
    expect(copies).toHaveLength(4)
    for (const id of copies) expect(g.sigilEnabled(node(g, id))).toBe(false)
    for (const i of [0, 2]) {
      expect(g.state.blueprint.links.some(l => l.from === copies[i] && l.to === copies[i + 1])).toBe(true)
    }
    expect(g.slotsUsed()).toBe(g.slotsMax())
  })

  it('copies an amplifier into a full blueprint without powering it or changing the original', () => {
    const { g } = setup()
    g.state.research.push('r.amplifier')
    g.state.upgrades['u.slots'] = 1
    g.invalidate()
    const amp = g.addNode('sigil', 260, 0, g.createDesign('增幅阵', ring()))!
    expect(g.canDuplicateNodes([amp])).toBe(true)
    const [copy] = g.duplicateNodes([amp])
    expect(node(g, copy).cfg).toEqual({ ...node(g, amp).cfg, disabled: 1 })
    expect(g.flow.nodes.get(copy)?.active).toBe(false)
    expect(g.sigilEnabled(node(g, amp))).toBe(true)
    expect(g.setSigilEnabled(copy, true)).toBe(false)
    const [another] = g.duplicateNodes([copy])
    expect(g.sigilEnabled(node(g, another))).toBe(false)
    g.setSigilEnabled(amp, false)
    expect(g.sigilEnabled(node(g, copy))).toBe(false)
    expect(g.setSigilEnabled(copy, true)).toBe(true)
    expect(g.sigilEnabled(node(g, another))).toBe(false)
    expect(g.slotsUsed()).toBe(g.slotsMax())
  })

  it('keeps switch state and slot validity in full and source-only supply forecasts', () => {
    const { g, source, design } = setup()
    g.state.ward = 3; g.invalidate()
    g.connect(source, 'fire', 'n1', 'in')
    const staged = g.addNode('sigil', 260, 0, design)!
    expect(g.saveSupplyPlan('mana', '完整供给')).toBe(true)
    const plan = g.state.supplyPlans.mana, rate = g.rate('mana')
    expect(g.supplyPlanValid(plan)).toBe(true)
    expect(g.supplyRates(plan).mana.eq(rate)).toBe(true)
    g.setGeneratorEnabled(source, false)
    expect(g.rate('mana').eq(0)).toBe(true)
    g.applySupplyPlan(plan)
    expect(g.rate('mana').eq(rate)).toBe(true)
    expect(g.generatorEnabled(node(g, staged))).toBe(false)
    expect(g.saveSourcePlan('mana', '源阵供给', source, design)).toBe(true)
    const sourcePlan = g.state.supplyPlans.mana
    expect(g.supplyRates(sourcePlan).mana.gt(0)).toBe(true)
    g.setGeneratorEnabled(source, false)
    expect(g.supplyPlanValid(sourcePlan)).toBe(true)
    expect((g.supplyRates(sourcePlan).mana ?? new Decimal(0)).eq(0)).toBe(true)
    g.applySupplyPlan(sourcePlan)
    expect(g.generatorEnabled(node(g, source))).toBe(false)
  })

  it('keeps legacy nodes enabled and their slot-order fallback intact', () => {
    const { g, design, source } = setup()
    const bp = { nodes: [...g.state.blueprint.nodes, { id: 'legacy', type: 'sigil', design, x: 260, y: 0 }], links: [] }
    g.setBlueprint(bp)
    const h = new Game(deserialize(serialize(g.state)))
    expect(h.generatorEnabled(node(h, source))).toBe(true)
    expect(h.generatorEnabled(node(h, 'legacy'))).toBe(true)
    expect(h.activeSigilNodes()).toEqual(new Set([source]))
    h.setGeneratorEnabled(source, false)
    expect(h.activeSigilNodes()).toEqual(new Set(['legacy']))
    expect(h.slotsUsed()).toBe(1)
  })

  it('records switches as production changes and restores them with blueprint undo/redo snapshots', () => {
    const g = new Game(newState(Date.now(), 'speedrun'))
    const source = g.addNode('sigil', 0, 0, g.createDesign('生成阵', triangle()))!
    const before = structuredClone(g.state.blueprint), meaning = blueprintMeaning(before)
    g.setGeneratorEnabled(source, false)
    const after = structuredClone(g.state.blueprint)
    expect(blueprintMeaning(after)).not.toBe(meaning)
    expect(g.state.speedrun!.steps.at(-1)!.actions[0]).toMatchObject({ type: 'node-config', data: { id: source, cfg: { disabled: 1 } } })
    g.setBlueprint(before); expect(g.flow.nodes.get(source)?.active).toBe(true)
    g.setBlueprint(after); expect(g.flow.nodes.get(source)?.active).toBe(false)
  })

  it('retains instance power through generator/amplifier changes and excludes other facilities', () => {
    const { g, source, design } = setup()
    g.state.research.push('r.amplifier'); g.invalidate()
    g.setGeneratorEnabled(source, false)
    g.saveDesign(design, ring())
    expect(g.isGeneratorNode(node(g, source))).toBe(false)
    expect(g.generatorEnabled(node(g, source))).toBe(false)
    expect(g.slotsUsed()).toBe(0)
    expect(g.flow.nodes.get(source)?.active).toBe(false)
    expect(g.setSigilEnabled(source, true)).toBe(true)
    expect(g.slotsUsed()).toBe(1)
    expect(g.setGeneratorEnabled('n1', false)).toBe(false)
    const ampDesign = g.createDesign('另一个增幅阵', ring())
    expect(g.canAddNode('sigil', ampDesign)).toBe(false)
    expect(g.addNode('sigil', 260, 0, ampDesign)).toBeNull()
    g.setSigilEnabled(source, false)
    g.saveDesign(design, triangle())
    expect(g.flow.nodes.get(source)?.active).toBe(false)
    expect(g.slotsUsed()).toBe(0)
  })

  it('stops amplifier transmission, frees its slot and retains ports and wires for resuming', () => {
    const { g, source } = setup()
    g.state.research.push('r.amplifier'); g.state.upgrades['u.slots'] = 1; g.invalidate()
    const amp = g.addNode('sigil', 260, 0, g.createDesign('增幅阵', ring()))!
    g.connect(source, 'fire', amp, 'in')
    const output = g.connect(amp, 'fire', 'n1', 'in')!
    const rate = g.rate('mana'), ports = g.flow.nodes.get(amp)!.ports
    const wires = structuredClone(g.state.blueprint.links)
    expect(rate.gt(0)).toBe(true)
    expect(g.setSigilEnabled(amp, false)).toBe(true)
    expect(g.slotsUsed()).toBe(1)
    expect(g.activeSigilNodes().has(amp)).toBe(false)
    expect(g.flow.nodes.get(amp)?.active).toBe(false)
    expect(g.flow.links.get(output)?.fire ?? 0).toBe(0)
    expect(g.rate('mana').eq(0)).toBe(true)
    expect(g.flow.nodes.get(amp)!.ports).toEqual(ports)
    g.pruneLinks()
    expect(g.state.blueprint.links).toEqual(wires)
    expect(g.setSigilEnabled(amp, true)).toBe(true)
    expect(g.rate('mana').eq(rate)).toBe(true)
  })

  it('persists amplifier power, copies off instances and enforces capacity on both enabling paths', () => {
    const { g } = setup()
    g.state.research.push('r.amplifier'); g.state.upgrades['u.slots'] = 1; g.invalidate()
    const amp = g.addNode('sigil', 260, 0, g.createDesign('增幅阵', ring()))!
    g.setSigilEnabled(amp, false)
    const copy = g.duplicateNodes([amp])[0]
    expect(copy).toBeTruthy()
    expect(g.sigilEnabled(node(g, copy))).toBe(false)
    expect(g.setSigilEnabled(copy, true)).toBe(true)
    expect(g.setSigilEnabled(amp, true)).toBe(false)
    g.setNodeCfg(amp, { disabled: 0 })
    expect(g.sigilEnabled(node(g, amp))).toBe(false)
    const h = new Game(importSave(exportSave(g.state)))
    expect(h.sigilEnabled(node(h, amp))).toBe(false)
    expect(h.sigilEnabled(node(h, copy))).toBe(true)
    h.setSigilEnabled(copy, false)
    expect(h.setSigilEnabled(amp, true)).toBe(true)
    expect(h.sigilEnabled(node(h, copy))).toBe(false)
  })

  it('removes off amplifiers from ley points while preserving all positions and lines', () => {
    const { g } = setup()
    g.state.ward = 5; g.state.research.push('r.amplifier', 'r.ley'); g.state.upgrades['u.slots'] = 1; g.invalidate()
    const amp = g.addNode('sigil', 260, 0, g.createDesign('增幅阵', ring()))!
    const points = g.leyPoints()
    expect(points.some(p => p.id === amp)).toBe(true)
    g.setSigilEnabled(amp, false)
    expect(g.leyPoints()).toEqual(points.filter(p => p.id !== amp))
    g.setSigilEnabled(amp, true)
    expect(g.leyPoints()).toEqual(points)
  })
})
