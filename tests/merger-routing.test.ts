import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { ELEMENTS, emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { zeroFlow, type BPNode } from '../src/core/graph/types'
import { deserialize, serialize } from '../src/core/save/save'
import { solveBlueprint } from '../src/core/graph/solve'

const unlocked = () => {
  const g = new Game()
  g.state.research.push('r.splitter', 'r.merger'); g.invalidate()
  return g
}
const ports = (g: Game, n: BPNode) => R.nodes.must(n.type).ports(n, g.nodeEnv(n))

describe('merger classification and splitter distribution', () => {
  it('classifies all channels without changing amount, type or Decimal scale', () => {
    const g = unlocked(); g.state.ward = 6;g.state.research.push('r.dimension.binary','r.dimension.ternary'); g.invalidate()
    const n: BPNode = { id: 'm', type: 'merger', x: 0, y: 0, cfg: { separate: 1 } }
    const input = { ...zeroFlow(), fire: 40, water: 20, steam: 8, aether: new Decimal('ee1000') }
    const separated = R.nodes.must('merger').solve(n, { in: input }, g.nodeEnv(n)).out
    for (const e of ELEMENTS) for (const other of ELEMENTS)
      expect(new Decimal(separated[e][other]).eq(other === e ? input[e] : 0)).toBe(true)
    expect(ports(g, n).filter(p => p.dir === 'out')).toHaveLength(ELEMENTS.length)
    const combined = R.nodes.must('merger').solve({ ...n, cfg: { separate: 0 } }, { in: input }, g.nodeEnv(n)).out.out
    for (const e of ELEMENTS) expect(new Decimal(combined[e]).eq(input[e])).toBe(true)
    const split: BPNode = { ...n, type: 'splitter', cfg: { n: 2 } }
    const divided = R.nodes.must('splitter').solve(split, { in: input }, g.nodeEnv(split)).out
    expect(divided.o1.fire).toBe(20); expect(divided.o1.water).toBe(10)
    expect(divided.o2.fire).toBe(20); expect(divided.o2.water).toBe(10)
  })
  it('unlocks stable channels by chapter, not current flow or the splitter extension', () => {
    const g = unlocked(), id = g.addNode('merger', 0, 0)!
    const n = g.state.blueprint.nodes.find(n => n.id === id)!
    expect(n.cfg?.separate).toBe(1)
    expect(ports(g, n).filter(p => p.dir === 'out').map(p => p.id)).toEqual(['fire', 'earth', 'water', 'wind'])
    g.state.research.push('r.routing'); g.invalidate()
    expect(ports(g, n)).toHaveLength(5)
    g.state.ward = 2; g.invalidate(); expect(ports(g, n)).toHaveLength(9)
    g.state.ward = 3; g.invalidate(); expect(ports(g, n)).toHaveLength(10)
    g.pruneLinks(); expect(ports(g, n)).toHaveLength(10)
  })
  it('accepts many source lines into the same single input', () => {
    const g = unlocked(), m = g.addNode('merger', 0, 0)!
    for (let i = 0; i < 10; i++) {
      const source = g.addNode('splitter', 0, 0)!
      expect(g.connect(source, 'o1', m, 'in')).not.toBeNull()
    }
    expect(g.state.blueprint.links.filter(l => l.to === m)).toHaveLength(10)
    expect(g.canConnect(m, 'fire', m, 'in')).toBe(false)
  })
  it('routes fire independently and stores an unconnected water channel', () => {
    const g = unlocked(), input = { ...zeroFlow(), fire: 40, water: 20 }
    const bp = { nodes: [
      { id: 'source', type: 'source', x: 0, y: 0 },
      { id: 'm', type: 'merger', x: 0, y: 0, cfg: { separate: 1 } },
      { id: 'target', type: 'condenser', x: 0, y: 0 },
    ], links: [
      { id: 'input', from: 'source', fromPort: 'out', to: 'm', toPort: 'in' },
      { id: 'fire', from: 'm', fromPort: 'fire', to: 'target', toPort: 'in' },
    ] }
    const source = { id: 'source', nameKey: '', descKey: '', icon: '', usesSlot: false, unlock: null,
      ports: () => [{ id: 'out', dir: 'out' as const }], solve: () => ({ out: { out: input }, produce: {}, info: {} }) }
    const flow = solveBlueprint(bp, { type: id => id === 'source' ? source : R.nodes.get(id), env: n => g.nodeEnv(n), active: () => true })
    expect(flow.links.get('fire')!.fire).toBe(40)
    expect(flow.links.get('fire')!.water).toBe(0)
    expect(flow.produce.mana).toBe(40)
    expect(flow.stored.water).toBe(20)
    expect(flow.stored.fire).toBe(0)
  })
  it('converts mixed delivery to element lines and back without changing production', () => {
    const g = unlocked(), m = g.addNode('merger', 100, 0, undefined, { separate: 0 })!
    for (let i = 0; i < 2; i++) {
      const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
      const d = g.createDesign('炎', doc)
      g.state.upgrades['u.slots'] = 2; g.invalidate()
      const source = g.addNode('sigil', 0, 0, d)!
      expect(g.connect(source, 'fire', m, 'in')).not.toBeNull()
    }
    const target = g.state.blueprint.nodes.find(n => n.type === 'condenser')!.id
    const original = g.connect(m, 'out', target, 'in')!
    const before = g.rate('mana')
    expect(before.gt(0)).toBe(true)
    expect(g.setMergerSeparate(m, true)).toBe(true)
    expect(g.state.blueprint.links.filter(l => l.from === m)).toHaveLength(4)
    expect(g.state.blueprint.links.some(l => l.id === original)).toBe(true)
    expect(g.rate('mana').eq(before)).toBe(true)
    expect(g.setMergerSeparate(m, false)).toBe(true)
    expect(g.rate('mana').eq(before)).toBe(true)
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.rate('mana').eq(before)).toBe(true)
    expect(loaded.state.blueprint.nodes.find(n => n.id === m)?.cfg?.separate).toBe(0)
  })
  it('rejects merging partially connected or independently routed outputs, including generic config changes', () => {
    const g = unlocked(), m = g.addNode('merger', 0, 0)!
    const target = g.state.blueprint.nodes.find(n => n.type === 'condenser')!.id
    g.connect(m, 'fire', target, 'in')
    const before = JSON.stringify(g.state.blueprint)
    expect(g.setMergerSeparate(m, false)).toBe(false)
    g.setNodeCfg(m, { separate: 0, n: 6 })
    expect(JSON.stringify(g.state.blueprint)).toBe(before)
    const other = g.addNode('splitter', 0, 0)!
    for (const e of ['earth', 'water', 'wind']) g.connect(m, e, e === 'water' ? other : target, 'in')
    expect(g.setMergerSeparate(m, false)).toBe(false)
  })
  it('migrates old i1–i6 wires without losing ids, settings, output or downstream links', () => {
    const g = unlocked()
    const bp = { nodes: [
      { id: 'old', type: 'merger', x: 0, y: 0, cfg: { n: 6 } },
      ...['a', 'b'].map(id => ({ id, type: 'splitter', x: 0, y: 0 })),
      { id: 'target', type: 'condenser', x: 0, y: 0 },
    ], links: [
      { id: 'l1', from: 'a', fromPort: 'o1', to: 'old', toPort: 'i1' },
      { id: 'l6', from: 'b', fromPort: 'o1', to: 'old', toPort: 'i6' },
      { id: 'lo', from: 'old', fromPort: 'out', to: 'target', toPort: 'in' },
    ] }
    g.state.blueprint = structuredClone(bp)
    g.state.supplyPlans.fire = { name: '旧供给', blueprint: structuredClone(bp), ley: structuredClone(g.state.ley) }
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.state.blueprint.links.map(l => [l.id, l.toPort])).toEqual([['l1', 'in'], ['l6', 'in'], ['lo', 'in']])
    const n = loaded.state.blueprint.nodes[0]
    expect(n.cfg).not.toHaveProperty('n'); expect(ports(loaded, n).map(p => p.id)).toEqual(['in', 'out'])
    loaded.pruneLinks(); expect(loaded.state.blueprint.links).toHaveLength(3)
    expect(loaded.state.supplyPlans.fire.blueprint.links).toEqual(loaded.state.blueprint.links)
    g.setBlueprint(structuredClone(bp)); g.pruneLinks()
    expect(g.state.blueprint.links).toEqual(loaded.state.blueprint.links)
    const direct = new Game({ ...g.state, blueprint: structuredClone(bp) })
    expect(direct.state.blueprint.links).toEqual(loaded.state.blueprint.links)
  })
})
