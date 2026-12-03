import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { designIdentities } from '../src/core/sigil/sub-contract'
import { albumSlotsOpen } from '../src/content/economy/chapter6'
import { weightedFunding } from '../src/core/economy/supply'

function sourceGame() {
  const g = new Game(); g.state.ward = 3
  g.state.research.push('r.pent', 'r.sub', 'r.amplifier', 'r.amp.2')
  g.state.upgrades['u.slots'] = 2
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  for (const f of R.familiars.all()) g.state.familiars[f.id] = f.id === 'fam.queue'
  g.invalidate()
  const fire = g.createDesign('火源', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  const ether = g.createDesign('玄源', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  let ampDoc = emptyDoc()
  for (let i = 0; i < 4; i++) ampDoc = addShape(ampDoc, 'circle', { cx: 0, cy: 0, r: .4 + i * .1 }).doc
  const amp = g.createDesign('放大', ampDoc)
  g.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', design: fire, x: 0, y: 0 },
    { id: 'amp', type: 'sigil', design: amp, x: 1, y: 0 }], links: [{ id: 'link', from: 'source', fromPort: 'fire', to: 'amp', toPort: 'in' }] })
  expect(g.saveSourcePlan('fire', '火源', 'source', fire)).toBe(true)
  expect(g.saveSourcePlan('aether', '玄源', 'source', ether)).toBe(true)
  return { g, fire, ether, amp }
}

describe('subarray capability progression', () => {
  it('retires chapter III–VI receipts while retaining their paid effects and removing active prerequisites', () => {
    const g = new Game(); g.state.ward = 6; g.state.res.insight = new Decimal('ee20'); g.state.res.aether = new Decimal('ee20')
    g.invalidate()
    const retired = R.research.all().filter(r => r.retired)
    expect(retired.length).toBeGreaterThan(50)
    for (const r of retired) { expect(g.researchVisible(r.id)).toBe(false); expect(g.research(r.id)).toBe(false) }
    for (const r of R.research.all().filter(r => !r.retired))
      expect([...r.requires, ...Object.keys(r.requiresLevels ?? {})].some(id => R.research.get(id)?.retired), r.id).toBe(false)
    const before = g.stats.getD('output.mul')
    g.state.research.push('r.course.3.1'); g.state.researchLv['r.course.3.1'] = 24; g.invalidate()
    expect(g.stats.getD('output.mul').div(before).toNumber()).toBeCloseTo(4, 12)
  })
  it('pays once for each depth and requires full transfer in chapter V for the fifth layer', () => {
    const g = new Game(); g.state.ward = 4; g.state.research.push('r.pent', 'r.sub', 'r.arc'); g.invalidate()
    expect(g.economicSubDepth()).toBe(1); expect(g.stats.get('sub.cycles')).toBe(0)
    g.state.research.push('r.sub.structure', 'r.sub.bandwidth', 'r.sub.curve', 'r.sub.resonance')
    for (const key of ['ability.subSource', 'ability.subCurve', 'ability.subThree']) g.state.flags[key] = 1
    for (const [id, depth] of [['r.sub.depth2', 2], ['r.sub.depth3', 3], ['r.sub.cycle', 4]] as const) {
      const cost = g.researchCost(id)
      for (const [cur, amount] of Object.entries(cost)) g.state.res[cur] = amount
      expect(g.research(id)).toBe(true); expect(g.economicSubDepth()).toBe(depth)
      expect(g.research(id)).toBe(false)
      for (const cur of Object.keys(cost)) expect(g.state.res[cur].eq(0)).toBe(true)
    }
    expect(g.stats.get('sub.cycles')).toBe(1)
    expect(g.researchReady('r.sub.depth5')).toBe(false)
    g.state.flags['milestone.unity'] = 1
    expect(g.researchReady('r.sub.depth5')).toBe(false)
    g.state.ward = 5; g.state.research.push('r.sub.full'); g.invalidate()
    expect(g.researchReady('r.sub.depth5')).toBe(true)
    expect(g.upgradeCost('u.law.force').eq(1e22)).toBe(true)
  })
  it('migrates paid nesting, resources, recognition openings and queued goals exactly once', () => {
    const g = new Game(); g.state.schema = 6; g.state.economyVersion = 3; g.state.ward = 6
    g.state.research.push('r.sub', 'r.course.3.1', 'r.album.3.1')
    g.state.researchLv['r.course.3.1'] = 12; g.state.researchLv['r.album.3.1'] = 24
    g.state.upgrades['a.depth'] = 1; g.state.upgrades['rw.depth'] = 1; g.state.stars.push('s3.depth')
    g.state.res.insight = new Decimal('1e1000000'); g.state.res.seal = new Decimal(19)
    g.enqueueGoal({ kind: 'research', id: 'r.course.3.2' }); g.enqueueGoal({ kind: 'upgrade', id: 'u.ink', level: 20 })
    const next = new Game(deserialize(serialize(g.state)))
    expect(next.economicSubDepth()).toBe(4); expect(next.stats.get('sub.depth')).toBe(4)
    expect(next.hasResearch('r.sub.depth3')).toBe(true)
    expect(next.state.res).toEqual(g.state.res); expect(next.state.upgrades).toEqual(g.state.upgrades)
    expect(next.state.researchLv['r.course.3.1']).toBe(12)
    expect(albumSlotsOpen(next)).toBe(4)
    expect(next.state.automation.queue).toEqual([{ kind: 'upgrade', id: 'u.ink', level: 20 }])
    const saved = serialize(next.state); expect(serialize(deserialize(saved))).toBe(saved)
  })
  it('does not infer a seal refund from lower v4 prices when an old correction flag is missing', () => {
    const g = new Game(); g.state.schema = 6; g.state.economyVersion = 3
    g.state.life.sealTotal = new Decimal(500); g.state.res.seal = new Decimal(7)
    g.state.upgrades['rw.lens'] = 1; delete g.state.flags['fix.seals']
    const next = new Game(deserialize(serialize(g.state)))
    expect(next.state.res.seal.eq(7)).toBe(true)
    expect(next.state.upgrades['rw.lens']).toBe(1)
  })
  it('identifies renamed cyclic graphs by their finite contents, not IDs', () => {
    const frame = (child: number) => addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc,
      'sub', { cx: 0, cy: 0, r: .8, rot: 0, did: child }).doc
    const identities = designIdentities({ d1: { doc: frame(1) }, d2: { doc: frame(3) }, d3: { doc: frame(2) } })
    expect(identities.identity(1)).toBe(identities.identity(2))
    expect(identities.identity(2)).toBe(identities.identity(3))
  })
})

describe('in-place source scheduling', () => {
  it('reuses an element-separated amplifier chain without losing the new source at its first stage', () => {
    const { g, ether, amp } = sourceGame()
    g.state.upgrades['u.slots'] = 3; g.invalidate()
    g.setBlueprint({ nodes: [...g.state.blueprint.nodes.map(n => n.id === 'amp' ? { ...n, cfg: { separate: 1 } } : n),
      { id: 'second', type: 'sigil', design: amp, x: 2, y: 0, cfg: { separate: 1 } }],
      links: [...g.state.blueprint.links, { id: 'second-link', from: 'amp', fromPort: 'fire', to: 'second', toPort: 'in' }] })
    const truncated = g.supplyRates(g.state.supplyPlans.aether).aether
    expect(g.saveSourcePlan('aether', '共用全链', 'source', ether)).toBe(true)
    expect(g.state.blueprint.links.find(l => l.id === 'second-link')?.fromPort).toBe('out')
    expect(g.supplyRates(g.state.supplyPlans.aether).aether.gt(truncated)).toBe(true)
    expect(g.state.blueprint.nodes).toHaveLength(3)
    g.applySupplyPlan(g.state.supplyPlans.aether)
    expect(g.rate('aether').eq(g.supplyRates(g.state.supplyPlans.aether).aether)).toBe(true)
  })
  it('requires actual ley-powered amplifier delivery for the lens application', () => {
    const { g, amp } = sourceGame()
    g.state.ward = 5; g.state.research.push('r.ley', 'r.ley2', 'r.sub.depth6')
    g.state.upgrades['rw.lines'] = 1; g.state.upgrades['rw.lens'] = 1; g.state.upgrades['u.slots'] = 3
    g.invalidate()
    g.setBlueprint({ ...g.state.blueprint, nodes: [...g.state.blueprint.nodes, { id: 'third', type: 'sigil', design: amp, x: 2, y: 0 }] })
    g.setLey({ pos: { source: { x: -.5, y: 0 }, amp: { x: 0, y: 0 }, third: { x: .5, y: 0 } },
      lines: [{ id: 'line', a: { x: -.5, y: 0 }, b: { x: .5, y: 0 } }] })
    const links = g.state.blueprint.links
    g.setBlueprint({ ...g.state.blueprint, links: [] }); g.checkUnlocks()
    expect(g.state.flags['ability.subLens']).toBeUndefined()
    g.setBlueprint({ ...g.state.blueprint, links }); g.checkUnlocks()
    expect(g.state.flags['ability.subLens']).toBe(1)
    expect(g.state.flags['ability.subLey']).toBeUndefined()
  })
  it('forecasts mixed goals from the current phase and skips enormous full cycles algebraically', () => {
    const { g } = sourceGame(), f = g.supplyRates(g.state.supplyPlans.fire).fire, a = g.supplyRates(g.state.supplyPlans.aether).aether
    g.setAutomation({ supply: true, supplyMode: 'weights', supplyWeights: { fire: 1, aether: 3 } })
    g.tick(7.25)
    const cost = { fire: f.mul(40), aether: a.mul(40) }, forecast = weightedFunding(g, cost)!
    expect(forecast.missing).toEqual([]); expect(forecast.eta.toNumber()).toBeCloseTo(122.75, 8)
    g.tick(forecast.eta.toNumber() - .25)
    expect(g.state.res.fire.lt(cost.fire)).toBe(true)
    g.tick(.25)
    expect(g.state.res.fire.div(cost.fire).toNumber()).toBeCloseTo(1, 8)
    expect(g.state.res.aether.gte(cost.aether)).toBe(true)
    const huge = weightedFunding(g, { fire: f.mul('1e1000000') })!
    expect(huge.eta.div('4e1000000').toNumber()).toBeCloseTo(1, 8)
    expect(weightedFunding(g, { insight: new Decimal(1) })!.missing).toEqual(['insight'])
  })
  it('reuses the current chain and current ley instead of restoring stale equipment', () => {
    const { g, ether, amp } = sourceGame(), plan = g.state.supplyPlans.aether
    const before = g.supplyRates(plan).aether
    g.state.upgrades['u.slots'] = 3; g.invalidate()
    g.setBlueprint({ ...g.state.blueprint, nodes: [...g.state.blueprint.nodes, { id: 'second', type: 'sigil', design: amp, x: 2, y: 0 }],
      links: [...g.state.blueprint.links, { id: 'second-link', from: 'amp', fromPort: 'out', to: 'second', toPort: 'in' }] })
    expect(g.supplyRates(plan).aether.gt(before)).toBe(true)
    const links = structuredClone(g.state.blueprint.links), ley = structuredClone(g.state.ley)
    g.applySupplyPlan(plan)
    expect(g.state.blueprint.nodes.find(n => n.id === 'source')!.design).toBe(ether)
    expect(g.state.blueprint.nodes).toHaveLength(3); expect(g.state.blueprint.links).toEqual(links); expect(g.state.ley).toEqual(ley)
    g.deleteDesign(ether); expect(g.supplyPlanValid(plan)).toBe(false)
  })
  it('delivers independent nonlinear solutions only for their actual time share on every clock', () => {
    const { g } = sourceGame(), f = g.supplyRates(g.state.supplyPlans.fire).fire, a = g.supplyRates(g.state.supplyPlans.aether).aether
    g.setAutomation({ supply: true, supplyMode: 'weights', supplyWeights: { fire: 1, aether: 7 } })
    // A 7.5-second source slot must still switch on time in fast mode.
    g.enqueueGoal({ kind: 'research', id: 'r.sub.depth2' })
    const seed = serialize(g.state), fine = new Game(deserialize(seed)), offline = new Game(deserialize(seed)), fast = new Game(deserialize(seed))
    g.tick(120); offline.simulate(120); fast.simulate(120, true)
    for (let i = 0; i < 1200; i++) fine.tick(.1)
    for (const s of [g, fine, offline, fast]) {
      expect(s.state.res.fire.div(f.mul(15)).toNumber()).toBeCloseTo(1, 9)
      expect(s.state.res.aether.div(a.mul(105)).toNumber()).toBeCloseTo(1, 9)
      expect(s.state.blueprint.links).toHaveLength(1)
    }
    const restored = new Game(deserialize(serialize(fine.state)))
    restored.tick(7.25); fine.tick(7.25)
    expect(restored.state.res.fire.eq(fine.state.res.fire)).toBe(true)
  })
})
