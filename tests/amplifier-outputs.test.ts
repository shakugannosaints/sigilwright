import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { ELEMENTS, emptyDoc } from '../src/core/sigil/types'
import { zeroFlow, type BPNode } from '../src/core/graph/types'
import { serialize, deserialize } from '../src/core/save/save'

const ringDoc = () => addShape(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc, 'circle', { cx: 0, cy: 0, r: .7 }).doc
const split: BPNode = { id: 'amp', type: 'sigil', x: 0, y: 0, cfg: { separate: 1 } }

describe('amplifier element outputs', () => {
  it('shares T across channels instead of multiplying the budget by the port count', () => {
    const g = new Game(), type = R.nodes.must('sigil')
    const analysis = { ...analyze(ringDoc(), defaultContext()), m: 2, T: 100 }
    const env = { stats: g.stats, analysis, k: 1, unit: new Decimal(1), inv: 1 }
    const incoming = { in: { ...zeroFlow(), fire: 100, water: 100 } }
    const mixed = type.solve({ ...split, cfg: undefined }, incoming, env)
    const result = type.solve(split, incoming, env)
    expect(result.info.total).toBe(300)
    expect(result.out.fire.fire).toBe(150)
    expect(result.out.water.water).toBe(150)
    for (const e of ELEMENTS) expect(result.out[e][e]).toBe(mixed.out.out[e])
    expect(Object.values(result.out.fire).filter(v => new Decimal(v).gt(0))).toEqual([150])
    expect(type.ports(split, env).filter(p => p.dir === 'out')).toHaveLength(ELEMENTS.length)
    expect(Object.keys(type.solve(split, {}, env).out)).toEqual(ELEMENTS)
    const rawAether = type.solve(split, { in: { ...zeroFlow(), fire: 100, aether: 1000 } }, { ...env, unit: new Decimal(10), inv: .1 })
    expect(rawAether.out.fire.fire).toBe(105)
    expect(rawAether.out.aether.aether).toBe(1050)
  })
  it('preserves legacy wiring/rates, supports stable zero-flow wires and round-trips its mode', () => {
    const g = new Game()
    g.state.research.push('r.amplifier'); g.invalidate()
    const did = g.createDesign('amp', ringDoc()), amp = g.addNode('sigil', 0, 0, did)!
    expect(g.state.blueprint.nodes.find(n => n.id === amp)?.cfg?.separate).toBe(1)
    expect(g.connect(amp, 'water', 'n1', 'in')).toBeTruthy()
    g.pruneLinks()
    expect(g.state.blueprint.links).toHaveLength(1)
    expect(g.setAmplifierSeparate(amp, false)).toBe(false)
    g.disconnect(g.state.blueprint.links.map(l => l.id))
    expect(g.setAmplifierSeparate(amp, false)).toBe(true)
    g.connect(amp, 'out', 'n1', 'in')
    const old = new Game(deserialize(serialize(g.state)))
    old.state.research.push('r.hex'); old.state.rules['core.hex'] = 'mastered'; old.state.upgrades['u.slots'] = 1
    const generator = addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc, 'hex', { cx: 0, cy: 0, R: .35, rot: 0 }).doc
    old.invalidate()
    const source = old.addNode('sigil', 0, 0, old.createDesign('mixed source', generator))!
    expect(source).toBeTruthy()
    old.connect(source, 'fire', amp, 'in'); old.connect(source, 'water', amp, 'in')
    expect(old.flow.nodes.get(amp)?.ports.some(p => p.id === 'out')).toBe(true)
    const before = old.rate('mana')
    expect(before.gt(0)).toBe(true)
    expect(old.setAmplifierSeparate(amp, true)).toBe(true)
    expect(old.state.blueprint.links.filter(l => l.from === amp)).toHaveLength(ELEMENTS.length)
    expect(old.state.blueprint.links.filter(l => l.from === amp).every(l => l.to === 'n1')).toBe(true)
    expect(old.rate('mana').eq(before)).toBe(true)
    expect(old.setAmplifierSeparate(amp, false)).toBe(true)
    expect(old.state.blueprint.links.filter(l => l.from === amp)).toHaveLength(1)
    delete old.state.blueprint.nodes.find(n => n.id === amp)!.cfg
    const restored = new Game(deserialize(serialize(old.state)))
    expect(restored.flow.nodes.get(amp)?.ports.some(p => p.id === 'out')).toBe(true)
  })
})
