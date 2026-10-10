import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R, defineNodeType } from '../src/core/registry'
import { zeroFlow, compact } from '../src/core/graph/types'
import { analyzeProcessing, PROCESSING } from '../src/core/ink/processing'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { paintInterval } from '../src/core/ink/pigment'
import { queueInk } from '../src/core/ink/production'
import { serialize, deserialize } from '../src/core/save/save'
import { coat, processingExamples, route } from './fixtures/processingExamples'

defineNodeType({ id: 'test-processing-feed', nameKey: 'node.sigil', descKey: 'node.sigil.desc', icon: 'sigil', usesSlot: false, unlock: null,
  ports: () => [{ id: 'out', dir: 'out' }], solve: (node, _input, env) => ({
    out: { out: { ...zeroFlow(), [node.cfg?.steam ? 'steam' : 'fire']: compact(Decimal.pow(10, node.cfg?.exponent ?? 273).div(env.unit)) } }, produce: {}, info: {},
  }) })
function setup() {
  const g = new Game()
  g.state.flags['ink.0'] = 1
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.research = R.research.all().filter(r => !r.disabled && (r.branch !== 'ink' || ['r.ink.foundation', 'r.ink.fire', 'r.ink.water', 'r.ink.mixer', 'r.ink.processing'].includes(r.id))).map(r => r.id)
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  for (const id of ['ink.raw', 'ink.fire', 'ink.water', 'ink.steam']) g.state.res[id] = new Decimal(10000)
  g.invalidate()
  return g
}
function device(g: Game, mixer = false) {
  const id = g.addNode(mixer ? 'ink-mixer' : 'ink-dyer', 0, 0)!, feed = g.addNode('test-processing-feed', 0, 0)!
  g.setNodeCfg(id, { color: mixer ? 4 : 0, auto: 1 }); g.setNodeCfg(feed, { steam: mixer ? 1 : 0 })
  expect(g.connect(feed, 'out', id, 'in')).toBeTruthy()
  return id
}
const close = (a: Decimal, b: Decimal) => expect(a.sub(b).abs().div(b.abs().max(1)).toNumber()).toBeLessThan(1e-8)
describe('processing paths, coatings and real production', () => {
  it('rewards a working parallel layout and balanced coatings rather than geometric complexity', () => {
    const docs = processingExamples(), a = Object.fromEntries(Object.entries(docs).map(([name, doc]) => [name, analyzeProcessing(doc, name === 'mixer' || name === 'separate' ? 'steam' : 'fire')]))
    expect(a.parallel.factor).toBeGreaterThan(a.direct.factor * 1.15)
    expect(a.parallel.factor).toBeGreaterThan(a.winding.factor * 2)
    expect(a.parallel.factor).toBeGreaterThan(a.concentrated.factor * 2)
    expect(a.shortcut.factor).toBeLessThan(a.parallel.factor)
    expect(a.unpainted.factor).toBe(0)
    expect(a.mixer.factor).toBeGreaterThan(a.separate.factor * 2)
    expect(a.mixer.balance).toBeGreaterThan(.99)
    for (const value of Object.values(a)) {
      expect(value.factor).toBeLessThanOrEqual(5 + 1e-8); expect(value.processed).toBeLessThanOrEqual(value.transport + 1e-8)
      expect(value.edges.every(e => e.completion <= 1 + 1e-8)).toBe(true)
    }
  })
  it('conserves geometry under draw order, duplicate strokes, free preview and dead loops', () => {
    const doc = processingExamples().parallel, baseline = analyzeProcessing(doc, 'fire')
    expect(analyzeProcessing({ ...doc, shapes: [...doc.shapes].reverse() }, 'fire').factor).toBeCloseTo(baseline.factor, 8)
    const half = { ...doc, shapes: doc.shapes.map(s => ({ ...s, ink: s.ink?.map(b => ({ ...b, amounts: { fire: b.amounts.fire! / 2 } })) })) }
    const duplicate = { ...half, shapes: [...half.shapes, ...half.shapes.map((s, i) => ({ ...s, id: `copy${i}`, seq: i + 50 }))] }
    expect(analyzeProcessing(duplicate, 'fire').factor).toBeCloseTo(baseline.factor, 8)
    const island = addShape(doc, 'circle', { cx: 0, cy: .7, r: .08 }).doc
    const painted = { ...island, shapes: island.shapes.map((s, i) => i === island.shapes.length - 1 ? paintInterval(s, 0, 1, { fire: 1e6 }) : s) }
    expect(analyzeProcessing(painted, 'fire').factor).toBeCloseTo(baseline.factor, 8)
    expect(analyzeProcessing(coat(route(emptyDoc(), [[-.02, 0], [.02, 0]]), 1e6), 'fire').factor).toBe(0)
    expect(analyzeProcessing(emptyDoc(), 'steam').warning).toBe('disconnected')
  })
  it('handles partial overlap, actual circles and budget failures without extra conductors', () => {
    const direct = processingExamples().direct, baseline = analyzeProcessing(direct, 'fire')
    let split = route(emptyDoc(), [[-.85, 0], [0, 0], [.85, 0]])
    split = { ...split, shapes: split.shapes.map(s => paintInterval(s, 0, 1, { fire: 25 })) }
    const overlap = route(split, [[-.85, 0], [.85, 0]])
    const painted = { ...overlap, shapes: overlap.shapes.map((s, i) => i === 2 ? paintInterval(s, 0, 1, { fire: 50 }) : s) }
    const a = analyzeProcessing(painted, 'fire')
    expect(a.transport).toBeCloseTo(baseline.transport, 8)
    expect(a.factor).toBeCloseTo(baseline.factor, 4)
    const circle = coat(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .85 }).doc, 100)
    expect(analyzeProcessing(circle, 'fire').factor).toBeGreaterThan(1)
    const guide = { ...direct, shapes: direct.shapes.map(s => ({ ...s, guide: true })) }
    expect(analyzeProcessing(guide, 'fire').factor).toBe(0)
    let large = emptyDoc()
    for (let i = 0; i <= PROCESSING.maxPaths; i++) large = route(large, [[-.4, .2 + i * .0001], [.4, .2 + i * .0001]])
    const limited = analyzeProcessing(large, 'fire')
    expect(limited.warning).toBe('limit'); expect(limited.factor).toBe(0)
  })
  it('rewards matching input zones and reserves post-merge contact for secondary inks', () => {
    const doc = processingExamples(55).mixer
    const swapped = { ...doc, shapes: doc.shapes.map((s, i) => i < 6 ? {
      ...s, ink: s.ink!.map(b => ({ ...b, amounts: { [i < 3 ? 'water' : 'fire']: b.amounts[i < 3 ? 'fire' : 'water']! } })),
    } : s) }
    expect(analyzeProcessing(doc, 'steam').factor).toBeGreaterThan(analyzeProcessing(swapped, 'steam').factor)
    const missingInlet = { ...doc, shapes: doc.shapes.filter((_, i) => i >= 3) }
    const missing = analyzeProcessing(missingInlet, 'steam')
    expect(missing.warning).toBe('disconnected'); expect(missing.factor).toBe(0)
  })
  it('pays for drawings once, uses RGB color, persists assignment and restores built-in processing', () => {
    const g = setup(), id = device(g), before = g.state.res['ink.fire'], doc = processingExamples().parallel
    const preview = analyzeProcessing(doc, 'fire'), design = g.createDesign('加工阵', doc)
    close(g.state.res['ink.fire'], before.sub(100))
    const builtin = g.productionFor().devices.get(id)!.capacity
    expect(g.setInkProcessingDesign(id, design)).toBe(true)
    close(g.productionFor().devices.get(id)!.capacity, builtin.mul(preview.factor))
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.blueprint.nodes.find(n => n.id === id)!.design).toBe(design)
    close(restored.rate('ink.fire'), g.rate('ink.fire'))
    expect(g.setInkProcessingDesign(id, 'missing')).toBe(false)
    expect(g.setInkProcessingDesign(id)).toBe(true)
    close(g.productionFor().devices.get(id)!.capacity, builtin)
    const premix = coat(processingExamples().unpainted, 20, 'steam')
    const overlay = { ...premix, shapes: premix.shapes.map(s => ({ ...s, ink: s.ink!.map(b => ({ ...b, amounts: { fire: 10, water: 10 } })) })) }
    expect(analyzeProcessing(overlay, 'fire').factor).toBeCloseTo(analyzeProcessing(premix, 'fire').factor, 10)
  })
  it('gates assignments, suspends unresolved drawings and preserves devices when a drawing is deleted', () => {
    const g = setup(), id = device(g), doc = processingExamples().parallel, design = g.createDesign('加工阵', doc)
    g.state.research = g.state.research.filter(r => r !== 'r.ink.processing'); g.invalidate()
    expect(g.setInkProcessingDesign(id, design)).toBe(false)
    g.state.research.push('r.ink.processing'); g.invalidate()
    const builtin = g.rate('ink.fire')
    const held = g.createDesign('未解算加工阵', doc, undefined, true)
    expect(g.setInkProcessingDesign(id, held)).toBe(false)
    expect(g.setInkProcessingDesign(id, design)).toBe(true)
    g.state.designs[design].unresolved = true; g.invalidate()
    expect(g.rate('ink.fire').eq(0)).toBe(true)
    expect(g.productionFor().devices.get(id)!.limitedBy).toBe('processing')
    delete g.state.designs[design].unresolved; g.invalidate()
    expect(g.deleteDesign(design)).toBe(true)
    expect(g.state.blueprint.nodes.find(n => n.id === id)).toBeDefined()
    expect(g.state.blueprint.nodes.find(n => n.id === id)!.design).toBeUndefined()
    close(g.rate('ink.fire'), builtin)
  })
  it('preserves shared compression when one supply is split into repeated devices', () => {
    const a = setup(), b = setup(), designA = a.createDesign('加工阵', processingExamples().parallel), designB = b.createDesign('加工阵', processingExamples().parallel)
    const single = device(a); a.setInkProcessingDesign(single, designA)
    const split = b.addNode('splitter', 0, 0)!, feed = b.addNode('test-processing-feed', 0, 0)!
    b.connect(feed, 'out', split, 'in')
    for (const port of ['o1', 'o2']) {
      const id = b.addNode('ink-dyer', 0, 0)!
      b.setNodeCfg(id, { color: 0, auto: 1 }); b.setInkProcessingDesign(id, designB); b.connect(split, port, id, 'in')
    }
    close(a.rate('ink.fire'), b.rate('ink.fire'))
    a.simulate(60); b.simulate(60); close(a.state.res['ink.fire'], b.state.res['ink.fire'])
  })
  it('keeps finite orders, recipe material bills, element limits and offline depletion identical', () => {
    const g = setup(), mixer = device(g, true), design = g.createDesign('汽墨加工阵', processingExamples().mixer)
    g.setInkProcessingDesign(mixer, design)
    expect(queueInk(g, mixer, 2)).toBe(true)
    g.state.res['ink.fire'] = new Decimal(1); g.state.res['ink.water'] = new Decimal(1); g.state.res['ink.steam'] = new Decimal(0)
    const online = new Game(deserialize(serialize(g.state))), offline = new Game(deserialize(serialize(g.state)))
    for (let i = 0; i < 1000; i++) online.simulate(1)
    offline.simulate(1000)
    for (const id of ['ink.fire', 'ink.water', 'ink.steam', 'steam']) close(online.state.res[id], offline.state.res[id])
    expect(offline.state.res['ink.steam'].toNumber()).toBeCloseTo(2, 8)
    expect(offline.state.blueprint.nodes.find(n => n.id === mixer)!.cfg!.queued).toBe(0)
    const tiny = setup(), tinyDevice = device(tiny), tinyFeed = tiny.state.blueprint.nodes.find(n => n.type === 'test-processing-feed')!
    tiny.setNodeCfg(tinyFeed.id, { exponent: -12 }); tiny.setInkProcessingDesign(tinyDevice, tiny.createDesign('加工阵', processingExamples().parallel))
    expect(tiny.rate('ink.fire').lte('1e-12')).toBe(true)
    expect(tiny.rate('fire').gte(0)).toBe(true)
    const depleted = setup(), d = device(depleted), raw = new Decimal(.05)
    depleted.setInkProcessingDesign(d, depleted.createDesign('加工阵', processingExamples().parallel)); depleted.state.res['ink.raw'] = raw
    const output = depleted.state.res['ink.fire']; depleted.simulate(60)
    close(depleted.state.res['ink.fire'].sub(output), raw); expect(depleted.state.res['ink.raw'].eq(0)).toBe(true)
    expect(depleted.state.res.fire.gt('5e274')).toBe(true)
  })
})
