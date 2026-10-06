import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { addFlow, amplifyFlow, elementFlow, flowDepths, fuseFlow, layeredFlow, scaleFlow, zeroFlow, type Blueprint, type Flow } from '../src/core/graph/types'
import { solveBlueprint } from '../src/core/graph/solve'
import { applyReset } from '../src/core/economy/reset'
import { deserialize, serialize } from '../src/core/save/save'
import { SCHEMA, ECONOMY_VERSION } from '../src/core/economy/state'

const fire = (n: string | number): Flow => ({ ...zeroFlow(), fire: new Decimal(n) })
const triple = (f: Flow) => scaleFlow(f, 3)
const boosted = (f: Flow, depth = 1) => layeredFlow(new Map([[depth, f]]))

describe('per-flow permanent amplifier depth', () => {
  it('keeps over-depth inputs flowing and expands one real stage per purchase', () => {
    const once = amplifyFlow(fire(10), 1, triple).flow
    expect(new Decimal(amplifyFlow(once, 1, triple).flow.fire).eq(30)).toBe(true)
    expect(new Decimal(amplifyFlow(once, 2, triple).flow.fire).eq(90)).toBe(true)
  })
  it('preserves mixed fresh and spent inputs through splits and element separation', () => {
    const mixed = addFlow(boosted(fire(30)), fire(20))
    const branch = elementFlow(scaleFlow(mixed, .5), 'fire')
    const r = amplifyFlow(branch, 1, triple)
    expect(new Decimal(r.flow.fire).eq(45)).toBe(true)
    expect(new Decimal(r.blocked.fire).eq(15)).toBe(true)
    expect([...flowDepths(r.flow).keys()]).toEqual([1])
    expect(new Decimal(amplifyFlow(r.flow, 1, triple).flow.fire).eq(45)).toBe(true)
  })
  it('shares one throughput budget across eligible depths', () => {
    let calls = 0
    const input = addFlow(fire(100), boosted(fire(100)))
    const out = amplifyFlow(input, 2, f => { calls++; return fire(new Decimal(f.fire).add(40).toString()) })
    expect(calls).toBe(1)
    expect(new Decimal(out.flow.fire).eq(240)).toBe(true)
    expect(new Decimal(flowDepths(out.flow).get(1)!.fire).eq(120)).toBe(true)
    expect(new Decimal(flowDepths(out.flow).get(2)!.fire).eq(120)).toBe(true)
  })
  it('carries the deeper ingredient into fused material, without relabeling leftovers', () => {
    const input = addFlow(boosted(fire(30), 2), { ...zeroFlow(), water: 10 })
    const out = fuseFlow(input, 'fire', 'water', 'steam', new Decimal(2))
    expect(new Decimal(out.steam).eq(20)).toBe(true)
    expect(new Decimal(out.fire).eq(20)).toBe(true)
    expect(new Decimal(out.water).eq(0)).toBe(true)
    expect(new Decimal(flowDepths(out).get(2)!.steam).eq(20)).toBe(true)
    expect(new Decimal(amplifyFlow(out, 2, triple).flow.steam).eq(20)).toBe(true)
  })
  it.each(['1e400', '1e1000000', 'ee20'])('preserves Decimal scale and exhausted depth at %s', n => {
    const input = boosted(fire(n))
    const out = amplifyFlow(elementFlow(scaleFlow(input, .5), 'fire'), 1, triple).flow
    expect(new Decimal(out.fire).div(new Decimal(n).mul(.5)).eq(1)).toBe(true)
    expect([...flowDepths(out).keys()]).toEqual([1])
  })
  it('uses the same provenance in real node solving, including a merger', () => {
    const g = new Game()
    g.state.research.push('r.amplifier'); g.invalidate()
    const base = analyze(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, r: .5, rot: 0 }).doc, defaultContext())
    const bp: Blueprint = { nodes: ['g1', 'a1', 'merge', 'a2'].map(id => ({ id, type: id === 'merge' ? 'merger' : 'sigil', x: 0, y: 0, cfg: { combined: 1 } })),
      links: [['g1', 'a1'], ['a1', 'merge'], ['merge', 'a2']].map(([from, to], i) => ({ id: `l${i}`, from, to, fromPort: 'out', toPort: 'in' })) }
    const run = () => solveBlueprint(bp, { type: id => R.nodes.get(id), active: () => true,
      env: node => ({ ...g.nodeEnv(node), unit: new Decimal(1), inv: 1, k: 1,
        analysis: node.id === 'g1' ? { ...base, kind: 'generator', economy: undefined, output: { ...base.output, fire: 10, earth: 0, water: 0, wind: 0 }, geometricFour: 10 }
          : { ...base, kind: 'amplifier', m: 3, T: 10000 } }) })
    expect(new Decimal(run().produce.fire).eq(30)).toBe(true)
    g.state.research.push('r.amp.2'); g.invalidate()
    expect(new Decimal(run().produce.fire).eq(90)).toBe(true)
    expect(new Decimal(run().nodes.get('a2')!.info.chainBlocked).eq(0)).toBe(true)
  })
})

describe('workshop progression and migration', () => {
  it('retires chapter II courses and leaves no live prerequisite pointing at them', () => {
    const g = new Game(); g.state.ward = 2
    const retired = R.research.all().filter(r => r.tier === 2 && r.id.startsWith('r.course.'))
    expect(retired).toHaveLength(8)
    for (const r of retired) { expect(r.retired).toBe(true); expect(g.researchReady(r.id)).toBe(false) }
    for (const r of R.research.all().filter(r => !r.retired))
      for (const id of [...r.requires, ...Object.keys(r.requiresLevels ?? {})]) expect(R.research.get(id)?.retired, `${r.id} requires ${id}`).not.toBe(true)
  })
  it('purchases permanent depth after the first reforge, with no zero-time repeat reward', () => {
    const g = new Game(); g.state.research.push('r.amplifier'); g.state.res.stardust = new Decimal(200)
    expect(g.research('r.amp.2')).toBe(false)
    g.state.life.reforges = 1; g.checkUnlocks()
    expect(g.research('r.amp.2')).toBe(true)
    expect(g.stats.get('amp.chain')).toBe(2)
    expect(g.state.res.stardust.eq(0)).toBe(true)
    expect(g.research('r.amp.2')).toBe(false)
    for (const layer of ['reforge', 'ascend', 'unity'] as const) { applyReset(g.state, g.stats, layer); g.invalidate(); expect(g.stats.get('amp.chain')).toBe(2) }
  })
  it('preserves paid course effects, learned slot capacity, queues, and migration idempotence', () => {
    const g = new Game(); g.state.upgrades['u.slots'] = 5; g.state.ward = 3
    for (let i = 1; i <= 8; i++) { const id = `r.course.2.${i}`; g.state.research.push(id); g.state.researchLv[id] = 16 }
    g.state.automation.queue = [{ kind: 'research', id: 'r.course.2.1' }, { kind: 'research', id: 'r.pent' }]
    g.state.pin = 'r.d.chain'; g.invalidate()
    const before = g.stats.getD('output.mul'), capacity = g.stats.get('capacity')
    const raw = JSON.parse(serialize(g.state)); raw.schema = 9; raw.economyVersion = 6
    const state = deserialize(JSON.stringify(raw)), next = new Game(state)
    expect(next.stats.get('amp.chain')).toBeGreaterThanOrEqual(5)
    expect(next.stats.get('capacity')).toBe(capacity)
    expect(next.stats.getD('output.mul').eq(before)).toBe(true)
    expect(next.hasResearch('r.crown.integration')).toBe(true)
    expect(state.automation.queue).toEqual([{ kind: 'research', id: 'r.pent' }]); expect(state.pin).toBe('r.d.chain')
    expect(serialize(deserialize(serialize(state)))).toBe(serialize(state))
    expect(state.schema).toBe(SCHEMA); expect(state.economyVersion).toBe(ECONOMY_VERSION)
  })
  it('opens the supply queue in chapter II and offers deepening as an optional investment', () => {
    const g = new Game(); g.state.ward = 2; g.state.research.push('r.fusion.control')
    g.state.rules['st.chain'] = 'mastered'; g.invalidate()
    expect(g.hasGrant('automation.queue')).toBe(true)
    expect(g.ctx().tune('st.chain.mul', 1.25)).toBeCloseTo(1.25)
    expect(g.researchLevel('r.d.chain')).toBe(0)
    expect(g.researchReady('r.d.chain')).toBe(true)
  })
  it('recognizes any crown investment and retains that chapter accomplishment after reset', () => {
    const g = new Game(); g.state.ward = 2; g.state.upgrades['u.crown.yield'] = 1; g.checkUnlocks()
    expect(g.state.flags['ability.crownInvestment']).toBe(1)
    applyReset(g.state, g.stats, 'unity'); g.checkUnlocks()
    expect(g.state.flags['ability.crownInvestment']).toBe(1)
  })
  it('provides a facility for the final sixteenth amplifier stage', () => {
    const g = new Game(); g.state.research.push('r.amp.15'); g.invalidate()
    const slots = g.slotsMax()
    g.state.research.push('r.amp.16'); g.invalidate()
    expect(g.stats.get('amp.chain')).toBe(16)
    expect(g.slotsMax()).toBe(slots + 1)
    applyReset(g.state, g.stats, 'unity'); g.invalidate()
    expect(g.slotsMax()).toBe(slots + 1)
  })
  it('lets the eighth stage fund chapter IV after resonance, before deep nesting or cycles', () => {
    const g = new Game(); g.state.ward = 4; g.state.research.push('r.amp.7'); g.invalidate()
    expect(g.researchReady('r.amp.8')).toBe(false)
    g.state.research.push('r.sub.resonance'); g.invalidate()
    g.state.res.insight = new Decimal(g.researchCost('r.amp.8').insight!)
    expect(g.research('r.amp.8')).toBe(true)
    expect(g.stats.get('amp.chain')).toBe(8)
    expect(g.hasResearch('r.sub.depth3')).toBe(false)
    expect(g.hasResearch('r.sub.cycle')).toBe(false)
    expect(g.state.res.insight.eq(0)).toBe(true)
  })
  it('separates first chart investment from rapid restoration and honors cheaper old receipts', () => {
    const g = new Game(); g.state.ward = 3; g.state.research.push('r.pent', 'r.sub'); g.invalidate()
    const price = g.starCost('s3.aether')
    expect(price.eq('1e57')).toBe(true)
    g.state.res.stardust = price
    expect(g.lightStar('s3.aether')).toBe(true)
    expect(g.state.res.stardust.eq(0)).toBe(true)
    expect(g.state.starCosts['s3.aether'].eq(price)).toBe(true)
    expect(g.starCost('s3.aether').eq('1e26')).toBe(true)
    g.state.starCosts['s3.aether'] = new Decimal(100)
    expect(g.starCost('s3.aether').eq(100)).toBe(true)
    expect(new Game(deserialize(serialize(g.state))).starCost('s3.aether').eq(100)).toBe(true)
  })
})
