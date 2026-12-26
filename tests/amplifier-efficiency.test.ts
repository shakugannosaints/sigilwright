import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { applyReset } from '../src/core/economy/reset'
import { deserialize, serialize } from '../src/core/save/save'
import { amplifyFlow, amplifierChainWeight, addFlow, scaleFlow, elementFlow, fuseFlow, layeredFlow, flowDepths, zeroFlow, type Flow } from '../src/core/graph/types'
import { R } from '../src/core/registry'
import { fireStack, circleAmp, independentProduction } from '../tools/audits/manual-economy-model'
import { calculationText } from '../src/ui/kit/calculations'
import { BAL } from '../src/content/economy/balance'
import { SCHEMA } from '../src/core/economy/state'

const fire = (n: number | string): Flow => ({ ...zeroFlow(), fire: new Decimal(n) })
const layer = (f: Flow, depth: number) => layeredFlow(new Map([[depth, f]]))
const full = (f: Flow) => scaleFlow(f, 100)
const rules = { efficiency: .5, fullDepth: 3 }
const close = (a: Decimal, b: Decimal) => b.eq(0) ? expect(a.eq(0)).toBe(true) : expect(a.div(b).toNumber()).toBeCloseTo(1, 10)

describe('declining gain of deep amplifier circuits', () => {
  it('keeps the three-stage foundation and attenuates the actual logarithmic gain after it', () => {
    let f = fire(1)
    for (let i = 0; i < 5; i++) f = amplifyFlow(f, 6, full, rules).flow
    // 100^(1 + 1 + 1 + 1/2 + 1/4), rather than 100^5.
    close(new Decimal(f.fire), new Decimal(100).pow(3.75))
    expect(amplifierChainWeight(0, .5, 3)).toBe(1)
    expect(amplifierChainWeight(3, .5, 3)).toBe(.5)
    expect(amplifierChainWeight(15, .8, 3)).toBeCloseTo(.8 ** 13, 12)
  })
  it('applies attenuation after throughput, including mixed histories sharing one budget', () => {
    const mixed = addFlow(fire(100), layer(fire(100), 3))
    let calls = 0
    const result = amplifyFlow(mixed, 4, f => { calls++; return scaleFlow(f, 3) }, rules)
    expect(calls).toBe(1)
    close(new Decimal(flowDepths(result.flow).get(1)!.fire), new Decimal(300))
    close(new Decimal(flowDepths(result.flow).get(4)!.fire), new Decimal(100).mul(Math.sqrt(3)))
    close(new Decimal(result.flow.fire), new Decimal(300 + 100 * Math.sqrt(3)))
    const exhausted = amplifyFlow(layer(fire(200), 4), 4, full, rules)
    expect(new Decimal(exhausted.flow.fire).eq(200)).toBe(true)
  })
  it('preserves the exponent through splitting, merging, element separation and fusion', () => {
    const f = layer(fire(40), 3)
    const split = addFlow(scaleFlow(f, .4), scaleFlow(f, .6))
    const picked = elementFlow(split, 'fire')
    const mixed = addFlow(picked, { ...zeroFlow(), water: 20 })
    const product = fuseFlow(mixed, 'fire', 'water', 'steam', new Decimal(2))
    const out = amplifyFlow(product, 4, full, rules).flow
    close(new Decimal(out.steam), new Decimal(400))
    expect([...flowDepths(out).keys()]).toEqual([4])
  })
  it.each(['1e400', '1e1000000', 'ee20'])('keeps Decimal scale for %s and reports a finite gain', value => {
    const out = amplifyFlow(layer(fire(value), 3), 5, full, rules).flow
    const ratio = new Decimal(out.fire).div(value)
    expect(ratio.isFinite()).toBe(true)
    // At multilayer scale additions may be below Decimal precision.
    if (value !== 'ee20') expect(ratio.toNumber()).toBeCloseTo(10, 7)
    expect(new Decimal(out.fire).gte(value)).toBe(true)
  })
})

describe('permanent, finite circuit efficiency investments', () => {
  it('buys one grade once, strengthens the same installed circuit and survives all resets', () => {
    const g = new Game(); g.state.ward = 2; g.state.research.push('r.amplifier', 'r.amp.4'); g.invalidate()
    const before = amplifyFlow(layer(fire(1), 3), 4, full, { efficiency: g.stats.get('amp.efficiency'), fullDepth: g.stats.get('amp.fullDepth') }).flow
    g.state.res.crown = g.researchCost('r.amp.eff.1').crown
    expect(g.research('r.amp.eff.1')).toBe(true)
    expect(g.research('r.amp.eff.1')).toBe(false)
    expect(g.state.res.crown.eq(0)).toBe(true)
    const after = amplifyFlow(layer(fire(1), 3), 4, full, { efficiency: g.stats.get('amp.efficiency'), fullDepth: g.stats.get('amp.fullDepth') }).flow
    expect(new Decimal(after.fire).gt(before.fire)).toBe(true)
    for (const type of ['reforge', 'ascend', 'unity'] as const) {
      applyReset(g.state, g.stats, type); g.invalidate()
      expect(g.hasResearch('r.amp.eff.1')).toBe(true)
      expect(g.stats.get('amp.efficiency')).toBeCloseTo(.5, 10)
    }
    expect(BAL.v9.amplifier.tuning).toHaveLength(5)
  })
  it('preserves learned old stages without extending their exemption to new stages', () => {
    const g = new Game(); g.state.schema = 10; g.state.economyVersion = 8
    g.state.research.push('r.amplifier', 'r.amp.6'); g.invalidate()
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.state.schema).toBe(SCHEMA)
    expect(loaded.stats.get('amp.fullDepth')).toBe(6)
    let f = fire(1)
    for (let i = 0; i < 6; i++) f = amplifyFlow(f, 6, full, { efficiency: loaded.stats.get('amp.efficiency'), fullDepth: loaded.stats.get('amp.fullDepth') }).flow
    close(new Decimal(f.fire), new Decimal(100).pow(6))
    loaded.state.research.push('r.amp.7'); loaded.state.researchHistory.push('r.amp.7'); loaded.invalidate()
    const next = amplifyFlow(f, 7, full, { efficiency: loaded.stats.get('amp.efficiency'), fullDepth: loaded.stats.get('amp.fullDepth') }).flow
    close(new Decimal(next.fire), new Decimal(100).pow(6.4))
    expect(serialize(deserialize(serialize(loaded.state)))).toBe(serialize(loaded.state))
  })
})

describe('real circuit delivery and player formulas', () => {
  it.each([0, .25])('independently verifies fresh deep stages and inherited histories with follow %s', follow => {
    const g = new Game(); g.state.ward = 4
    g.state.research.push('r.amplifier', 'r.amp.6'); g.state.upgrades['u.slots'] = 7
    g.state.flags['legacy.ampFollow'] = follow; g.invalidate()
    const source = g.createDesign('source', fireStack(2)), amp = g.createDesign('amp', circleAmp(8))
    const nodes = [{ id: 'source', type: 'sigil', design: source, cfg: { combined: 1 }, x: 0, y: 0 },
      ...Array.from({ length: 5 }, (_, i) => ({ id: `a${i}`, type: 'sigil', design: amp, x: i + 1, y: 0 })),
      { id: 'merge', type: 'merger', x: 6, y: 0 }, { id: 'fresh', type: 'sigil', design: source, cfg: { combined: 1 }, x: 6, y: 1 },
      { id: 'tail', type: 'sigil', design: amp, x: 7, y: 0 }, { id: 'sink', type: 'condenser', x: 8, y: 0 }]
    const pairs = [['source','a0'],['a0','a1'],['a1','a2'],['a2','a3'],['a3','a4'],['a4','merge'],['fresh','merge'],['merge','tail'],['tail','sink']]
    g.setBlueprint({ nodes, links: pairs.map(([from,to], i) => ({id:`l${i}`,from,to,fromPort:'out',toPort:'in'})) })
    const compare = () => {
      const manual = independentProduction(g)
      for (const id of Object.keys(g.produce)) close(g.rate(id), manual[id] ?? new Decimal(0))
      expect(new Decimal(g.flow.nodes.get('a3')!.info.effectiveM).gte(1)).toBe(true)
    }
    compare()
    const before = g.rate('mana'), blueprint = JSON.stringify(g.state.blueprint)
    g.state.research.push('r.amp.eff.1', 'r.amp.eff.2'); g.invalidate(); compare()
    expect(g.rate('mana').gt(before)).toBe(true)
    expect(JSON.stringify(g.state.blueprint)).toBe(blueprint)
    expect(g.flow.nodes.get('tail')!.info.chainEfficiency).toBeCloseTo(.56, 10)
  })
  it('keeps efficiency targets finite and exposes the actual layered formula', () => {
    const g = new Game(); g.state.ward = 6; g.state.res.insight = new Decimal('1e1000000')
    expect(g.research('r.amp.eff.5')).toBe(false)
    for (const node of BAL.v9.amplifier.tuning) {
      expect(R.research.must(`r.amp.eff.${node.grade}`).levels ?? 1).toBe(1)
      expect(R.projects.must(`project.amp.eff.${node.grade}`).chapter).toBe(node.tier)
    }
    const text = calculationText('amplifier')
    expect(text).toContain('本层输出 = 输入 + 处理量 ×（m − 1）')
    expect(text).toContain('G^[串联效率^max(0, n + 1 − D)]')
    expect(text).toContain(`新存档的完整增幅深度 D=${BAL.v9.amplifier.fullDepth}`)
    expect(text).toContain(`初始串联效率为 ${BAL.v9.amplifier.efficiency * 100}%`)
  })
})
