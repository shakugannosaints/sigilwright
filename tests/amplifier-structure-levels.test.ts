import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { analyze } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'
import { exampleDrawing, exampleForRule } from '../src/ui/codex/referenceExamples'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'

const coefficients = {
  wheel: { weight: .8, throughput: 0 },
  petals: { weight: 3.2, throughput: 0 },
  tangent: { weight: 0, throughput: 7.5 },
  align: { weight: 2, throughput: 1.2 },
  outlets: { weight: 0, throughput: .25 },
}
const drawing = (law: string) => exampleDrawing(exampleForRule(`amp.${law}`)!).doc
function ready(law: string) {
  const g = new Game(), r = R.research.must(`r.amp.${law}`)
  g.state.ward = 6
  g.state.research = [...r.requires]
  g.state.stars = ['s.fine']
  g.invalidate()
  return g
}
function pay(g: Game, id: string) {
  const cost = g.researchCost(id)
  for (const [currency, amount] of Object.entries(cost)) g.state.res[currency] = new Decimal(amount)
  expect(g.research(id)).toBe(true)
  for (const currency of Object.keys(cost)) expect(g.state.res[currency].eq(0)).toBe(true)
}

describe('graded amplifier structure research', () => {
  it.each(Object.entries(coefficients))('%s buys five equal portions of the original effect and updates worker previews', (law, maximum) => {
    const g = ready(law), id = `r.amp.${law}`, rule = R.rules.must(`amp.${law}`), doc = drawing(law)
    const before = g.analyzeDoc(doc), engine = new PreviewEngine()
    expect(before.lines.some(l => l.rule === rule.id && l.active)).toBe(false)
    let key = g.geometryContextKey()
    for (let level = 1; level <= 5; level++) {
      pay(g, id)
      expect(g.researchLevel(id)).toBe(level)
      expect(g.geometryContextKey()).not.toBe(key)
      key = g.geometryContextKey()
      const a = g.analyzeDoc(doc), hit = a.lines.find(l => l.rule === rule.id && l.active)!
      expect(hit).toBeDefined()
      expect(hit.value).toBeGreaterThan(0)
      expect(hit.ampWeightShare ?? 0).toBeCloseTo(maximum.weight * level / 5 * hit.value!, 12)
      expect(hit.ampThroughputShare ?? 0).toBeCloseTo(maximum.throughput * level / 5 * hit.value!, 12)
      const params = rule.params!(g.ctx())
      for (const [key, coefficient] of Object.entries(maximum)) {
        if (coefficient) expect(params[key]).toBeCloseTo(coefficient * level / 5, 12)
        else expect(params).not.toHaveProperty(key)
      }
      const preview = unpackPreview(engine.compute({ id: level, snapshot: serialize(g.state), doc, namedFound: [] }))
      expect(preview.m).toBeCloseTo(a.m, 10)
      expect(preview.T).toBeCloseTo(a.T, 10)
      const full = analyze(doc, { ...g.ctx(), tune: (key, fallback) => key === `amp.${law}.strength` ? 1 : g.ctx().tune(key, fallback) })
      expect(a.m - before.m).toBeCloseTo((full.m - before.m) * level / 5, 9)
      expect(a.T - before.T).toBeCloseTo((full.T - before.T) * level / 5, 9)
      const restored = new Game(deserialize(serialize(g.state)))
      expect(restored.researchLevel(id)).toBe(level)
      expect(restored.analyzeDoc(doc).m).toBeCloseTo(a.m, 10)
    }
    expect(g.researchMaxed(id)).toBe(true)
    expect(g.research(id)).toBe(false)
  })

  it('discounts only the first level, and bulk payment matches five individual mixed-currency bills', () => {
    const batch = ready('wheel'), id = 'r.amp.wheel'
    batch.notice(batch.analyzeDoc(drawing('wheel')))
    expect(batch.researchDiscount(id)).toBe(.5)
    expect(batch.researchCost(id).stardust.eq(20)).toBe(true)
    const single = new Game(deserialize(serialize(batch.state)))
    const total: Record<string, Decimal> = {}
    for (let level = 0; level < 5; level++) {
      const bill = single.researchCost(id)
      for (const [currency, amount] of Object.entries(bill)) total[currency] = (total[currency] ?? new Decimal(0)).add(amount)
      pay(single, id)
      expect(single.researchDiscount(id)).toBe(1)
      if (!level) expect(single.researchCost(id).aether.eq('5.94e20')).toBe(true)
    }
    for (const [currency, amount] of Object.entries(total)) batch.state.res[currency] = new Decimal(amount)
    const plan = batch.researchBulk(id)
    expect(plan.levels).toBe(5)
    expect(plan.cost).toEqual(total)
    expect(batch.researchN(id)).toBe(5)
    for (const currency of Object.keys(total)) expect(batch.state.res[currency].eq(0)).toBe(true)
    expect(batch.analyzeDoc(drawing('wheel')).m).toBe(single.analyzeDoc(drawing('wheel')).m)
  })

  it('uses fixed chapter-scale bills with no added chain prerequisite and refuses an unfunded next currency', () => {
    const g = ready('wheel'), id = 'r.amp.wheel'
    expect(R.research.must(id).requires).toEqual(['r.amplifier'])
    expect(g.researchCost(id).stardust.eq(40)).toBe(true)
    pay(g, id)
    g.state.res.stardust = new Decimal('1e300')
    expect(g.research(id)).toBe(false)
    expect(g.researchLevel(id)).toBe(1)
    const expected = [{ aether: '5.94e20' }, { insight: '8e118' }, { aether: '4.22e38' }, { insight: '2.74e196' }]
    for (const bill of expected) {
      const actual = g.researchCost(id)
      expect(Object.keys(actual)).toEqual(Object.keys(bill))
      for (const [currency, amount] of Object.entries(bill)) expect(actual[currency].div(amount).toNumber()).toBeCloseTo(1, 12)
      pay(g, id)
    }
  })

  it('preserves the full paid prototype effect once, without turning discoveries into purchases', () => {
    const old = ready('wheel')
    delete old.state.flags['fix.amplifierStructureLevels']
    old.state.research.push('r.amp.wheel', 'r.amp.petals')
    old.state.researchLv['r.amp.petals'] = 1
    old.state.rules['amp.wheel'] = 'mastered'
    old.state.rules['amp.petals'] = 'mastered'
    old.state.rules['amp.tangent'] = 'aware'
    old.state.researchDiscoveries = ['r.amp.tangent']
    old.state.res.mana = new Decimal(123)
    const restored = new Game(deserialize(serialize(old.state)))
    expect(restored.researchLevel('r.amp.wheel')).toBe(5)
    expect(restored.researchLevel('r.amp.petals')).toBe(5)
    expect(restored.researchLevel('r.amp.tangent')).toBe(0)
    expect(restored.researchDiscount('r.amp.tangent')).toBe(.5)
    expect(restored.state.res.mana.eq(123)).toBe(true)
    const saved = serialize(restored.state)
    expect(serialize(deserialize(saved))).toBe(saved)
  })

  it('refreshes a connected output port after every purchase using the settled multiplier and throughput', () => {
    const g = ready('outlets'), id = 'r.amp.outlets'
    g.state.research.push('r.amplifier')
    g.state.upgrades['u.slots'] = 2
    g.invalidate()
    const generator = g.createDesign('source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
    const doc = drawing('outlets'), amplifier = g.createDesign('amplifier', doc)
    const source = g.addNode('sigil', 0, 0, generator)!, amp = g.addNode('sigil', 200, 0, amplifier)!
    expect(source).toBeTruthy(); expect(amp).toBeTruthy()
    expect(g.connect(source, 'fire', amp, 'in')).toBeTruthy()
    expect(g.connect(amp, 'fire', 'n1', 'in')).toBeTruthy()
    let previousT = g.analyzeDoc(doc).T
    for (let level = 1; level <= 5; level++) {
      pay(g, id)
      const a = g.analyzeDoc(doc), node = g.flow.nodes.get(amp)!
      expect(a.T).toBeGreaterThan(previousT); previousT = a.T
      const incoming = new Decimal(node.input.in.fire)
      expect(incoming.gt(0)).toBe(true)
      const capacity = g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(a.T).div(g.flowUnit().unit)
      const expected = incoming.add(Decimal.min(incoming, capacity.add(incoming.mul(g.stats.get('amp.follow')))).mul(a.m - 1))
      const output = new Decimal(node.out.fire.fire)
      expect(output.div(expected).toNumber()).toBeCloseTo(1, 10)
      expect(new Decimal(g.flow.nodes.get('n1')!.input.in.fire).eq(output)).toBe(true)
      const restored = new Game(deserialize(serialize(g.state)))
      expect(new Decimal(restored.flow.nodes.get(amp)!.out.fire.fire).div(output).toNumber()).toBeCloseTo(1, 10)
    }
  })
})
