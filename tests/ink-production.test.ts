import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { R, defineNodeType } from '../src/core/registry'
import { compact, zeroFlow } from '../src/core/graph/types'
import { ELEMENTS, emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'
import { queueInk } from '../src/core/ink/production'
import { executeTestCode } from '../src/content/testing/cheats'
import { runCommand } from '../src/core/commands/parse'

const REFERENCE_RATE = .013014830909554286

// Deterministic real element streams exercise the full graph, wallet and clock.
defineNodeType({ id: 'test-ink-feed', nameKey: 'node.sigil', descKey: 'node.sigil.desc', icon: 'sigil', usesSlot: false, unlock: null,
  ports: () => [{ id: 'out', dir: 'out' }], solve: (node, _input, env) => {
    const element = ELEMENTS[node.cfg?.element ?? 0], unit = element === 'aether' ? env.aetherUnit ?? new Decimal(1) : env.unit
    return { out: { out: { ...zeroFlow(), [element]: compact(Decimal.pow(10, node.cfg?.exponent ?? 18).div(unit)) } }, produce: {}, info: {} }
  } })
function setup() {
  const g = new Game()
  g.state.flags['ink.0'] = 1; g.state.flags.started = 1; g.state.flags.altar = 1
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.research = ['r.splitter', 'r.ink.foundation', 'r.ink.fire', 'r.ink.earth', 'r.ink.water', 'r.ink.wind', 'r.ink.mixer']
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  g.state.res['ink.raw'] = new Decimal(1)
  g.invalidate()
  const source = g.addNode('ink-source', 0, 0)!
  return { g, source }
}
function feed(g: Game, to: string, element = 'fire', exponent = 18) {
  const id = g.addNode('test-ink-feed', 0, 0)!
  g.setNodeCfg(id, { element: ELEMENTS.indexOf(element as typeof ELEMENTS[number]), exponent })
  expect(g.connect(id, 'out', to, 'in')).toBeTruthy()
  return id
}
function dyer(g: Game, color = 0) {
  const id = g.addNode(color < 4 ? 'ink-dyer' : 'ink-mixer', 0, 0)!
  g.setNodeCfg(id, { color, auto: 1 })
  return id
}
const close = (a: Decimal, b: Decimal) => expect(a.sub(b).abs().div(b.abs().max(1)).toNumber()).toBeLessThan(1e-9)

describe('element-fed ink production', () => {
  it('advances the time code with research automation while raw ink has a negative net rate', () => {
    const { g } = setup(), id = dyer(g)
    feed(g, id)
    g.state.stars.push('s2.scribe')
    g.state.familiars['fam.scribe'] = true
    g.invalidate()
    expect(g.rate('ink.raw').lt(0)).toBe(true)
    expect(g.hasGrant('familiar.scribe')).toBe(true)
    expect(g.affordability({ 'ink.raw': 2 }).missing).toEqual(['ink.raw'])
    expect(g.timeToAfford({ 'ink.raw': 2 })).toBe(Infinity)
    const result = runCommand('fkxqsvivo50', { doc: emptyDoc(), selection: [], num: Number,
      unlocked: (kind, id) => g.isUnlocked(kind, id), runTestCode: input => executeTestCode(g, input) })
    expect(result.ok).toBe(true)
    expect(g.state.life.playTime).toBeCloseTo(3000, 8)
    expect(g.state.res['ink.fire'].gt(0)).toBe(true)
    expect(g.state.res['ink.raw'].gte(0)).toBe(true)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.inkWorld).toEqual(g.state.inkWorld)
    expect(restored.state.res['ink.fire'].eq(g.state.res['ink.fire'])).toBe(true)
    expect(() => restored.tick(.5)).not.toThrow()
  })

  it('keeps natural production slow and makes actual incoming throughput accelerate the unique source', () => {
    const { g, source } = setup()
    expect(g.rate('ink.raw').mul(60).toNumber()).toBeCloseTo(.01, 10)
    feed(g, source)
    expect(g.rate('ink.raw').mul(60).toNumber()).toBeCloseTo(REFERENCE_RATE, 10)
    expect(g.rate('fire').eq(0)).toBe(true)
    g.simulate(60)
    expect(g.state.res['ink.raw'].toNumber()).toBeCloseTo(1 + REFERENCE_RATE, 9)
    expect(g.state.res.fire.eq(0)).toBe(true)
  })
  it('requires matching connected elements even with enormous stocks, and returns wrong elements to storage', () => {
    const { g } = setup(), id = dyer(g)
    g.state.res.fire = new Decimal('1e100')
    g.simulate(60)
    expect(g.state.res['ink.fire'].eq(0)).toBe(true)
    feed(g, id, 'water')
    g.simulate(1)
    expect(g.state.res['ink.fire'].eq(0)).toBe(true)
    expect(g.state.res.water.eq('1e18')).toBe(true)
    expect(g.productionFor().devices.get(id)?.limitedBy).toBe('element')
  })
  it('produces faster from a stronger connected stream and preserves extreme Decimal flow units', () => {
    const { g } = setup(), id = dyer(g), pump = feed(g, id)
    const first = g.rate('ink.fire')
    g.setNodeCfg(pump, { exponent: 19 })
    const next = g.rate('ink.fire')
    expect(next.gt(first.mul(1.5))).toBe(true)
    // Raising an unrelated global scale must not erase this real element input.
    g.state.upgrades['u.focus'] = 1000; g.invalidate()
    close(g.rate('ink.fire'), next)
    g.setNodeCfg(pump, { exponent: 400 })
    expect(g.rate('ink.fire').isFinite()).toBe(true)
    expect(g.rate('ink.fire').mul(60).toNumber()).toBeCloseTo(11.1262, 8)
    expect(g.rate('ink.fire').gt(next)).toBe(true)
    g.state.res['ink.raw'] = new Decimal(100)
    g.setNodeCfg(pump, { exponent: 800 })
    expect(g.rate('ink.fire').mul(60).toNumber()).toBeCloseTo(38.4062, 8)
  })
  it('queues batches without charging or producing instantly, completes exactly, and persists across reloads', () => {
    const { g } = setup(), id = dyer(g)
    feed(g, id)
    g.setNodeCfg(id, { auto: 0 })
    const before = g.state.res['ink.raw']
    expect(queueInk(g, id, .1)).toBe(true)
    expect(g.state.res['ink.raw'].eq(before)).toBe(true)
    expect(g.state.res['ink.fire'].eq(0)).toBe(true)
    g.tick(30)
    expect(g.state.res['ink.fire'].toNumber()).toBeCloseTo(REFERENCE_RATE / 2, 10)
    const restored = new Game(deserialize(serialize(g.state)))
    restored.simulate(600)
    expect(restored.state.res['ink.fire'].toNumber()).toBeCloseTo(.1, 10)
    expect(restored.state.blueprint.nodes.find(n => n.id === id)!.cfg!.queued).toBe(0)
    expect(restored.rate('ink.fire').eq(0)).toBe(true)
    expect(restored.rate('fire').eq('1e18')).toBe(true)
    expect(queueInk(restored, id, NaN)).toBe(false)
    expect(queueInk(restored, id, -1)).toBe(false)
    expect(queueInk(restored, id, Infinity)).toBe(false)
  })
  it('does not multiply capacity when one supply is split among free same-color devices', () => {
    const a = setup().g, b = setup().g, single = dyer(a), split = b.addNode('splitter', 0, 0)!
    feed(a, single); feed(b, split)
    for (const port of ['o1', 'o2']) expect(b.connect(split, port, dyer(b), 'in')).toBeTruthy()
    close(a.rate('ink.fire'), b.rate('ink.fire'))
    a.simulate(60); b.simulate(60)
    close(a.state.res['ink.fire'], b.state.res['ink.fire'])
    close(a.state.res.fire, b.state.res.fire)
  })
  it('requires secondary elements and consumes both base inks in their exact recipe', () => {
    const { g } = setup(), mixer = dyer(g, 4)
    g.state.res['ink.fire'] = new Decimal(1); g.state.res['ink.water'] = new Decimal(1)
    g.state.res.steam = new Decimal('1e100')
    g.simulate(60)
    expect(g.state.res['ink.steam'].eq(0)).toBe(true)
    feed(g, mixer, 'steam')
    expect(queueInk(g, mixer, 2)).toBe(true)
    g.simulate(10000)
    expect(g.state.res['ink.steam'].toNumber()).toBeCloseTo(2, 9)
    expect(g.state.res['ink.fire'].eq(0)).toBe(true)
    expect(g.state.res['ink.water'].eq(0)).toBe(true)
  })
  it('leaves unused incoming elements in storage when material supply is the bottleneck', () => {
    const { g } = setup(), id = dyer(g)
    feed(g, id); g.state.res['ink.raw'] = new Decimal(0)
    const status = g.productionFor().devices.get(id)!
    expect(status.limitedBy).toBe('ink.raw')
    expect(status.rate.mul(60).toNumber()).toBeCloseTo(.01, 10)
    g.simulate(60)
    expect(g.state.res['ink.fire'].toNumber()).toBeCloseTo(.01, 9)
    expect(g.state.res['ink.raw'].eq(0)).toBe(true)
    expect(g.state.res.fire.gt('5e19')).toBe(true)
  })
  it('inverts the new pressure curve to consume only the flow used by a material-limited dyer', () => {
    const { g, source } = setup(), id = dyer(g)
    feed(g, source, 'water', 17); feed(g, id, 'fire', 18)
    g.state.res['ink.raw'] = new Decimal(0)
    expect(g.rate('ink.fire').mul(60).toNumber()).toBeCloseTo(.01041401251930148, 12)
    // The source converts 1e17/s; the dyer must use exactly that same pressure,
    // leaving the other 90% of its 1e18/s input in the ordinary wallet.
    close(g.rate('fire'), new Decimal('9e17'))
    g.simulate(60)
    close(g.state.res.fire, new Decimal('5.4e19'))
    expect(g.state.res['ink.raw'].eq(0)).toBe(true)
    expect(g.state.res['ink.fire'].toNumber()).toBeCloseTo(.01041401251930148, 10)
  })
  it('matches the measured graduation scale and keeps research separate from natural output', () => {
    const { g, source } = setup(), id = dyer(g)
    feed(g, source, 'fire', Math.log10(1.5548453468687382) + 273)
    feed(g, id, 'fire', Math.log10(1.5548453468687382) + 273)
    g.state.res['ink.raw'] = new Decimal(100)
    expect(g.productionFor().devices.get(source)!.rate.mul(60).toNumber()).toBeCloseTo(5.818056732738317, 10)
    g.state.research.push('r.ink.extraction', 'r.ink.production')
    g.state.researchLv['r.ink.extraction'] = 16; g.state.researchLv['r.ink.production'] = 12; g.invalidate()
    expect(g.productionFor().devices.get(source)!.rate.mul(60).toNumber()).toBeCloseTo(29.050283663691584, 10)
    expect(g.productionFor().devices.get(id)!.capacity.mul(60).toNumber()).toBeCloseTo(23.24222693095327, 10)
  })
  it('caps balanced-four synergy at the intended research coefficient for the same total supply', () => {
    const { g, source } = setup()
    g.state.research.push('r.ink.extraction'); g.state.researchLv['r.ink.extraction'] = 16; g.invalidate()
    for (const id of ['fire', 'earth', 'water', 'wind']) feed(g, source, id, Math.log10(1.5548453468687382 / 4) + 273)
    expect(g.rate('ink.raw').mul(60).toNumber()).toBeCloseTo(42.98961982226354, 9)
  })
  it('shares scarce stocks fairly and does not block an independent mixer recipe', () => {
    const { g } = setup(), steam = dyer(g, 4), dust = dyer(g, 7)
    feed(g, steam, 'steam'); feed(g, dust, 'dust')
    g.state.res['ink.fire'] = new Decimal(1); g.state.res['ink.water'] = new Decimal(0)
    g.state.res['ink.earth'] = new Decimal(1); g.state.res['ink.wind'] = new Decimal(1)
    g.simulate(60)
    expect(g.state.res['ink.steam'].eq(0)).toBe(true)
    expect(g.state.res['ink.dust'].toNumber()).toBeCloseTo(REFERENCE_RATE, 9)
    expect(g.state.res['ink.fire'].eq(1)).toBe(true)
  })
  it('matches online ticks and long offline intervals through depletion, queues and live premixing', () => {
    const { g } = setup(), fire = dyer(g), water = dyer(g, 2), steam = dyer(g, 4)
    feed(g, fire); feed(g, water, 'water'); feed(g, steam, 'steam')
    g.state.res['ink.raw'] = new Decimal(.12)
    expect(queueInk(g, fire, .15)).toBe(true)
    const online = new Game(deserialize(serialize(g.state))), offline = new Game(deserialize(serialize(g.state)))
    for (let i = 0; i < 1200; i++) online.tick(.5)
    offline.simulate(600)
    for (const res of ['ink.raw', 'ink.fire', 'ink.water', 'ink.steam', 'fire', 'water', 'steam']) {
      expect(online.state.res[res].sub(offline.state.res[res]).abs().div(offline.state.res[res].abs().max(1)).toNumber(),
        `${res}: online=${online.state.res[res]}, offline=${offline.state.res[res]}`).toBeLessThan(1e-9)
    }
    close(new Decimal(online.state.blueprint.nodes.find(n => n.id === fire)!.cfg!.queued!), new Decimal(offline.state.blueprint.nodes.find(n => n.id === fire)!.cfg!.queued!))
  })
  it('changes feed efficiency through research while natural raw output stays slow', () => {
    const { g, source } = setup(), id = dyer(g)
    feed(g, source, 'water'); feed(g, id)
    g.state.res['ink.raw'] = new Decimal(10)
    const raw = g.productionFor().devices.get(source)!.rate, color = g.rate('ink.fire')
    g.state.research.push('r.ink.extraction', 'r.ink.production')
    g.state.researchLv['r.ink.extraction'] = 1; g.state.researchLv['r.ink.production'] = 1; g.invalidate()
    expect(g.productionFor().devices.get(source)!.rate.gt(raw)).toBe(true)
    expect(g.rate('ink.fire').gt(color)).toBe(true)
    g.removeNodes(g.state.blueprint.nodes.filter(n => n.type === 'test-ink-feed').map(n => n.id))
    expect(g.rate('ink.raw').mul(60).toNumber()).toBeCloseTo(.01, 10)
  })
  it('matches clocks when a finite order finishes inside a shared same-color supply pool', () => {
    const { g } = setup(), split = g.addNode('splitter', 0, 0)!, first = dyer(g), second = dyer(g)
    feed(g, split)
    g.connect(split, 'o1', first, 'in'); g.connect(split, 'o2', second, 'in')
    g.state.res['ink.raw'] = new Decimal(10)
    expect(queueInk(g, first, .1)).toBe(true)
    const online = new Game(deserialize(serialize(g.state))), offline = new Game(deserialize(serialize(g.state)))
    for (let i = 0; i < 2400; i++) online.tick(.5)
    offline.simulate(1200)
    expect(offline.state.blueprint.nodes.find(n => n.id === first)!.cfg!.queued).toBe(0)
    close(online.state.res['ink.fire'], offline.state.res['ink.fire'])
    close(online.state.res['ink.raw'], offline.state.res['ink.raw'])
    close(online.state.res.fire, offline.state.res.fire)
    expect(offline.state.res['ink.fire'].gt(.2)).toBe(true)
  })
  it('rewards balanced multiple inputs after extraction research and cancels old batches on a recipe change', () => {
    const a = setup(), b = setup()
    for (const x of [a, b]) { x.g.state.research.push('r.ink.extraction'); x.g.state.researchLv['r.ink.extraction'] = 4; x.g.invalidate() }
    const one = feed(a.g, a.source), p = feed(b.g, b.source), q = feed(b.g, b.source, 'water')
    // Equal total feed: 1e18 versus two streams of 5e17.
    b.g.setNodeCfg(p, { exponent: Math.log10(5e17) }); b.g.setNodeCfg(q, { exponent: Math.log10(5e17) })
    expect(b.g.rate('ink.raw').gt(a.g.rate('ink.raw'))).toBe(true)
    const id = dyer(a.g)
    expect(queueInk(a.g, id, 1)).toBe(true)
    a.g.setNodeCfg(id, { color: 2 })
    expect(a.g.state.blueprint.nodes.find(n => n.id === id)!.cfg!.queued).toBe(0)
    expect(a.g.state.blueprint.nodes.some(n => n.id === one)).toBe(true)
  })
})
