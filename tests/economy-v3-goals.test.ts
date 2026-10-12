import Decimal from 'break_eternity.js'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { actGoal, goalStatus } from '../src/core/economy/goals'
import { serialize, deserialize } from '../src/core/save/save'
import { graduationHex } from '../src/content/testing/graduationPresets'
import { SCHEMA, ECONOMY_VERSION } from '../src/core/economy/state'

describe('projects, queues and legacy rights', () => {
  it('executes funded goals and rejects blocked goals without forecasting production', () => {
    const g = new Game(), forecast = vi.spyOn(g, 'goalFunding').mockImplementation(() => { throw new Error('Unneeded forecast') })
    const goal = { kind: 'upgrade' as const, id: 'u.ink', level: 1 }
    expect(actGoal(g, goal)).toBe(false)
    expect(actGoal(g, { kind: 'research', id: 'r.sub' })).toBe(false)
    g.state.res.mana = new Decimal(1e6)
    expect(goalStatus(g, goal).eta.eq(0)).toBe(true)
    expect(actGoal(g, goal)).toBe(true)
    expect(g.state.upgrades['u.ink']).toBe(1)
    expect(actGoal(g, goal)).toBe(false)
    expect(forecast).not.toHaveBeenCalled()
  })
  it('organizes all chapters into the specified real research and work milestones', () => {
    expect([1,2,3,4,5,6].map(ch => R.projects.all().filter(p => p.chapter === ch).length)).toEqual([5,7,8,11,10,10])
    expect(R.projects.all().flatMap(p => p.goals).every(g => g.kind === 'album' || g.kind === 'milestone' || !!R.research.get(g.id) || !!R.upgrades.get(g.id))).toBe(true)
  })
  it('uses identical operation opportunities for coarse and fine queue advances', () => {
    const base = new Game(); base.state.ward = 3; base.state.res.mana = new Decimal(1e6)
    for (const f of R.familiars.all()) base.state.familiars[f.id] = false
    base.state.familiars['fam.queue'] = true
    base.enqueueGoal({ kind: 'upgrade', id: 'u.ink', level: 12 })
    const a = new Game(deserialize(serialize(base.state))), b = new Game(deserialize(serialize(base.state)))
    a.tick(10); for (let i = 0; i < 20; i++) b.tick(.5)
    expect(a.state.upgrades).toEqual(b.state.upgrades)
    expect(a.state.res.mana.eq(b.state.res.mana)).toBe(true)
    expect(a.activeGoal()).toBeUndefined()
    expect(a.state.upgrades['u.ink']).toBe(12)
  })
  it('supports disabling queues and distinguishes missing supply from readiness', () => {
    const g = new Game(); g.state.ward = 3
    g.enqueueGoal({ kind: 'research', id: 'r.square' })
    expect(goalStatus(g, g.activeGoal()!).missing).toEqual(['insight'])
    expect(goalStatus(g, g.activeGoal()!).seconds).toBe(Infinity)
    g.state.res.insight = new Decimal(1000); g.setFamiliarEnabled('fam.queue', false)
    g.tick(1); expect(g.hasResearch('r.square')).toBe(false)
    g.setFamiliarEnabled('fam.queue', true); g.tick(.5)
    expect(g.hasResearch('r.square')).toBe(true)
  })
  it('allows a supply investment which shortens a reserved research goal', () => {
    const g = new Game(); g.state.flags.altar = 1
    g.state.research.push('r.hex', 'r.segment', 'r.ray', 'r.course.1.3')
    g.state.researchLv['r.course.1.3'] = 1
    const did = g.createDesign('fire', graduationHex(2))
    g.setBlueprint({ nodes: [{ id: 'g', type: 'sigil', design: did, x: 0, y: 0 }], links: [] })
    g.enqueueGoal({ kind: 'research', id: 'r.star' })
    g.state.res.insight = new Decimal('1e10'); g.state.res.fire = g.upgradeCost('u.aff.fire')
    g.invalidate()
    expect(g.researchReady('r.star')).toBe(true)
    expect(g.canAutomatePurchase({ fire: g.upgradeCost('u.aff.fire') }, 'u.aff.fire')).toBe(true)
    g.state.res.fire = new Decimal(40000)
    expect(g.canAutomatePurchase({ fire: g.upgradeCost('u.aff.fire') }, 'u.aff.fire')).toBe(false)
    g.runGoalQueue(); expect(g.hasResearch('r.star')).toBe(true)
  })
  it('migrates schema 5 without changing output, balances or paid production levels', () => {
    const g = new Game(); g.state.ward = 5; g.state.life.unities = 3
    const did = g.createDesign('old', graduationHex(2))
    g.setBlueprint({ nodes: [{ id: 'g', type: 'sigil', design: did, x: 0, y: 0 }], links: [] })
    g.state.upgrades['u.ink'] = 80; g.state.upgrades['u.aff.fire'] = 20
    g.state.res.mana = new Decimal('1e1000000'); g.invalidate()
    const old = JSON.parse(serialize(g.state)); old.schema = 5; old.economyVersion = 2
    const state = deserialize(JSON.stringify(old)), after = new Game(state)
    expect(state.schema).toBe(SCHEMA); expect(state.economyVersion).toBe(ECONOMY_VERSION)
    expect(after.rate('fire').gte(g.rate('fire'))).toBe(true)
    expect(state.res.mana.eq(g.state.res.mana)).toBe(true)
    expect(state.flags['rebuild.u.ink']).toBe(80)
    expect(state.flags['legacy.project.project.sub.4.5']).toBe(1)
    expect(after.hasGrant('familiar.unity')).toBe(true)
    expect(serialize(deserialize(serialize(state)))).toBe(serialize(state))
  })
  it('keeps affordable drawing capabilities available while saving for a distant project', () => {
    const g = new Game(); g.state.ward = 3; g.state.research.push('r.pent', 'r.sub', 'r.sub.bandwidth'); g.state.flags['ability.subSource'] = 1
    const did = g.createDesign('small', graduationHex(1))
    g.setBlueprint({ nodes: [{ id: 'g', type: 'sigil', design: did, x: 0, y: 0 }], links: [] })
    g.state.res.aether = new Decimal('1e20'); g.state.res.insight = new Decimal('1e40')
    g.enqueueGoal({ kind: 'research', id: 'r.sub.depth2' })
    const rate = g.rate('mana'), state = serialize(g.state)
    g.investmentRates('u.ink')
    expect(serialize(g.state)).toBe(state)
    expect(g.rate('mana').eq(rate)).toBe(true)
    expect(g.canAutomatePurchase({ aether: g.upgradeCost('a.cap') }, 'a.cap')).toBe(true)
  })
  it('keeps finite huge ETAs distinct from absent income and invalid arithmetic', () => {
    const g = new Game(); g.rate = () => new Decimal(1)
    const huge = g.affordability({ mana: '1e1000000' })
    expect(huge.eta.isFinite()).toBe(true); expect(huge.missing).toEqual([])
    expect(g.timeToAfford({ mana: '1e1000000' })).toBe(Infinity)
    g.rate = () => new Decimal(0)
    expect(g.affordability({ mana: 2 }).missing).toEqual(['mana'])
    g.rate = () => new Decimal(-1)
    expect(g.affordability({ mana: 2 }).missing).toEqual(['mana'])
    expect(g.affordability({ mana: 2 }).eta.toNumber()).toBe(Infinity)
    g.state.res.mana = new Decimal(2)
    expect(g.timeToAfford({ mana: 2 })).toBe(0)
    g.state.res.mana = new Decimal(0)
    expect(() => g.affordability({ mana: 'NaN' })).toThrow('Invalid economic price')
    g.rate = () => new Decimal('NaN')
    expect(() => g.affordability({ mana: 2 })).toThrow('Invalid economic income')
  })
  it('protects accumulated mixed-currency research funds from a lower reset', () => {
    const g = new Game(); g.state.ward = 3; g.state.research.push('r.pent', 'r.sub', 'r.sub.bandwidth'); g.state.flags['ability.subSource'] = 1
    g.enqueueGoal({ kind: 'research', id: 'r.sub.depth2' })
    g.researchCost = () => ({ insight: new Decimal('1e9'), aether: new Decimal('1e8') })
    g.rate = id => new Decimal(id === 'insight' ? 100 : id === 'aether' ? 1000 : 0)
    g.investmentRates = () => ({ insight: new Decimal(200), aether: new Decimal(1000) })
    g.state.res.insight = new Decimal('9e8')
    expect(g.automationProtected('ascend')).toBe(true)
    g.state.res.insight = new Decimal(0)
    expect(g.automationProtected('ascend')).toBe(false)
  })
  it('records cheap reconstruction at the reset that clears a paid recipe', () => {
    const g = new Game(); g.state.upgrades['u.ink'] = 80; g.state.run.manaTotal = new Decimal('1e20')
    const newCost = g.upgradeCost('u.ink', 79)
    expect(g.reforge().gt(0)).toBe(true)
    expect(g.state.flags['rebuild.u.ink']).toBe(80)
    expect(g.upgradeCost('u.ink', 79).lt(newCost)).toBe(true)
    expect(g.upgradeCost('u.ink', 80).gt(newCost)).toBe(true)
    g.state.ward = 3; g.state.stars.push('s2.gate'); g.state.upgrades['f.fire'] = 100
    g.state.run.manaTotal = new Decimal('1e40'); g.invalidate()
    expect(g.ascend().gt(0)).toBe(true)
    expect(g.state.flags['rebuild.f.fire']).toBe(100)
    expect(g.state.upgrades['f.fire']).toBeUndefined()
    g.state.run.manaTotal = new Decimal('1e40')
    expect(g.automaticResetReady('ascend')).toBe(false)
  })
  it('allows an unfunded short grade to coexist with upper growth and protects its payable boundary', () => {
    const g = new Game(); g.state.ward = 3; g.state.research.push('r.pent', 'r.sub', 'r.sub.bandwidth'); g.state.flags['ability.subSource'] = 1
    g.enqueueGoal({ kind: 'research', id: 'r.sub.depth2' })
    g.state.automation.target = 'r.sub.depth2'
    g.researchCost = () => ({ insight: new Decimal(420), aether: new Decimal(420) })
    g.rate = () => new Decimal(1)
    expect(goalStatus(g, g.activeGoal()!).seconds).toBe(420)
    expect(g.automationProtected('unity')).toBe(false)
    g.state.res.insight = new Decimal(400)
    g.investmentRates = () => ({ insight: new Decimal(2), aether: new Decimal(1) })
    expect(g.automationProtected('unity')).toBe(true)
    g.state.res.insight = new Decimal(420); g.state.res.aether = new Decimal(420)
    expect(g.automationProtected('unity')).toBe(true)
    g.state.automation.queue = []; g.state.automation.target = ''; g.state.pin = 'r.sub.depth2'
    expect(g.automationProtected('unity')).toBe(true)
  })
  it('allows useful early ascensions before queues unlock while protecting automatic research money', () => {
    const g = new Game(); g.state.ward = 2; g.state.life.ascensions = 1; g.state.research.push('r.fusion')
    expect(g.hasGrant('automation.queue')).toBe(false)
    g.state.automation.target = 'r.fusion.control'
    g.researchCost = () => ({ insight: new Decimal(420) })
    g.rate = () => new Decimal(1)
    g.investmentRates = () => ({ insight: new Decimal(4) })
    expect(g.automationProtected('ascend')).toBe(false)
    g.state.res.insight = new Decimal(210)
    expect(g.automationProtected('ascend')).toBe(false)
    g.state.res.insight = new Decimal(400)
    expect(g.automationProtected('ascend')).toBe(true)
    g.state.res.insight = new Decimal(420)
    expect(g.automationProtected('ascend')).toBe(true)
    g.state.res.insight = new Decimal(0); g.state.automation.target = ''; g.state.pin = 'r.fusion.control'
    expect(g.automationProtected('ascend')).toBe(true)
  })
  it('copies internal routing and independent configuration within the actual slot budget', () => {
    const g = new Game(); g.state.research.push('r.splitter')
    const n = g.addNode('splitter', 0, 0, undefined, { n: 2, w1: 2, w2: 1 })!
    const c = g.addNode('condenser', 1, 0)!
    g.connect(n, 'o1', c, 'in')
    const made = g.duplicateNodes([n, c], 3)
    expect(made).toHaveLength(6)
    expect(g.state.blueprint.links).toHaveLength(4)
    const copy = g.state.blueprint.nodes.find(x => x.id === made[0])!
    copy.cfg!.w1 = 8
    expect(g.state.blueprint.nodes.find(x => x.id === n)!.cfg!.w1).toBe(2)
  })
})
