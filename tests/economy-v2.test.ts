import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { graduationHex, graduationSamples } from '../src/content/testing/graduationPresets'
import { albumCheck, albumSlotsOpen, enshrine, graduationCount } from '../src/content/economy/chapter6'
import { unitTotal } from '../src/content/economy/nodes'
import { zeroFlow } from '../src/core/graph/types'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

function production() {
  const g = new Game(), did = g.createDesign('test', graduationHex(2))
  g.setBlueprint({ nodes: [{ id: 'g', type: 'sigil', design: did, x: 0, y: 0 }, { id: 'c', type: 'condenser', x: 1, y: 0 }],
    links: [{ id: 'l', from: 'g', fromPort: 'fire', to: 'c', toPort: 'in' }] })
  return g
}
describe('economy version 2', () => {
  it('retains paid chapter II research effects without allowing further repeated purchases', () => {
    const g = production(); g.state.ward = 2; g.state.research.push('r.fusion')
    g.state.res.insight = new Decimal('1e400'); g.state.res.aether = new Decimal('1e100'); g.invalidate()
    const before = g.rate('mana'), output = g.stats.getD('output.mul'), id = g.state.designOrder[0], P = g.designQuality(id)
    expect(g.research('r.course.2.1')).toBe(false)
    g.state.research.push('r.course.2.1'); g.state.researchLv['r.course.2.1'] = 1; g.invalidate()
    const steps = R.research.must('r.course.2.1').levels!
    expect(g.rate('mana').div(before).toNumber()).toBeCloseTo(4 ** (1 / steps))
    expect(g.designQuality(id)).toBe(P)
    expect(g.researchReady('r.course.2.2')).toBe(false)
    g.state.researchLv['r.course.2.1'] = steps; g.invalidate()
    expect(g.stats.getD('output.mul').div(output).toNumber()).toBeCloseTo(4)
    expect(g.rate('mana').div(before).toNumber()).toBeGreaterThanOrEqual(4)
    expect(g.researchReady('r.course.2.2')).toBe(false)
    delete g.state.flags['fix.courseStages']; delete g.state.researchLv['r.course.2.1']
    const legacy = deserialize(serialize(g.state))
    expect(legacy.researchLv['r.course.2.1']).toBe(steps)
    expect(serialize(deserialize(serialize(legacy)))).toBe(serialize(legacy))
  })
  it('learns paid production recipes without retaining investment or discounting new levels', () => {
    const g = production(); g.state.ward = 4; g.state.life.unities = 1
    const ids = ['u.ink', 'u.condense', 'u.aff.fire', 'u.ink2', 'f.fire']
    for (const id of ids) g.state.upgrades[id] = 30
    const full = Object.fromEntries(ids.map(id => [id, g.upgradeCost(id, 30)]))
    R.prestige.must('unity').apply(g.state, g.stats); g.invalidate()
    for (const id of ids) {
      expect(g.state.upgrades[id]).toBeUndefined(); expect(g.state.flags[`rebuild.${id}`]).toBe(30)
      expect(g.upgradeCost(id, 29).lt(full[id])).toBe(true)
      expect(g.upgradeCost(id, 30).eq(full[id])).toBe(true)
    }
    const seed = serialize(g.state); expect(serialize(deserialize(seed))).toBe(seed)
  })
  it('keeps paid fractions and completed work research when increasing research granularity', () => {
    const g = new Game(); g.state.research = ['r.course.2.1', 'r.course.3.1', 'r.album.0.1']
    g.state.researchLv = { 'r.course.2.1': 1, 'r.course.3.1': 3, 'r.album.0.1': 3 }
    delete g.state.flags['fix.courseGranularity']
    delete g.state.flags['fix.albumSteps']
    // Recreate the actual old format, which predates per-chapter step markers.
    for (const id of Object.keys(g.state.flags)) if (id.startsWith('fix.courseSteps.')) delete g.state.flags[id]
    const state = deserialize(serialize(g.state))
    expect(state.researchLv['r.course.2.1']).toBe(8)
    expect(state.researchLv['r.course.3.1']).toBe(R.research.must('r.course.3.1').levels)
    expect(state.researchLv['r.album.0.1']).toBe(R.research.must('r.album.0.1').levels)
    expect(serialize(deserialize(serialize(state)))).toBe(serialize(state))
  })
  it('expands learned drawing budgets without changing fixed trial scoring', () => {
    const g = production(); g.state.ward = 3; g.state.research.push('r.sub', 'r.sub.bandwidth'); g.state.flags['ability.subSource'] = 1
    g.invalidate()
    const doc = g.state.designs[g.state.designOrder[0]].doc
    const capacity = g.stats.get('capacity'), trial = g.trialCheck('t.light', doc)?.score
    g.state.res.insight = new Decimal('1e400'); g.state.res.aether = new Decimal('1e100')
    expect(g.research('r.sub.depth2')).toBe(true)
    expect(g.stats.get('capacity')).toBe(capacity + 6)
    expect(g.trialCheck('t.light', doc)?.score).toBe(trial)
    R.prestige.must('unity').apply(g.state, g.stats); g.invalidate()
    expect(g.stats.get('capacity')).toBe(capacity + 6)
  })
  it('funds the entire forge rebuild before resetting and protects funded automatic research', () => {
    const g = production(); g.state.ward = 4; g.state.life.unities = 1
    g.state.flags['rebuild.f.fire'] = 12; g.state.automation.clockProtectAscend = false
    const total = g.upgradeBulk('f.fire', 12).cost
    const amount = R.prestige.must('reforge').amountForGain!(g.state, g.stats, total)
    g.state.run.manaTotal = amount.div(4)
    expect(g.nextForgeRecoveryTime()).toBeGreaterThan(0)
    g.state.run.manaTotal = amount.mul(1.01)
    expect(g.nextForgeRecoveryTime()).toBe(0)
    g.state.research.push('r.arc', 'r.sub.depth3'); g.state.flags['ability.subThree'] = 1; g.state.automation.target = 'r.sub.cycle'
    for (const [currency, amount] of Object.entries(g.researchCost('r.sub.cycle'))) g.state.res[currency] = amount
    expect(g.nextForgeRecoveryTime()).toBe(Infinity)
    g.state.automation.target = ''
    R.familiars.must('fam.forge').act!(g)
    expect(g.state.life.reforges).toBe(1)
    expect(g.state.upgrades['f.fire']).toBeGreaterThanOrEqual(12)
  })
  it('funds the full crown rebuild and completes the working foundation before ascending again', () => {
    const g = production(); g.state.ward = 4; g.state.life.unities = 1
    g.state.stars = ['s2.gate']; g.state.upgrades['u.law.force'] = 20
    for (const id of ['u.crown.force', 'u.crown.dust', 'u.crown.yield']) g.state.flags[`rebuild.${id}`] = 8
    g.state.flags['rebuild.u.ink'] = 100; g.invalidate()
    g.state.run.manaTotal = R.prestige.must('ascend').amountForGain!(g.state, g.stats, g.crownRebuildCost().div(2), g.crystallizationFactor())
    expect(g.canAscend()).toBe(true); expect(g.automaticResetReady('ascend')).toBe(false)
    g.state.run.manaTotal = R.prestige.must('ascend').amountForGain!(g.state, g.stats, g.crownRebuildCost().ceil().mul(1.001), g.crystallizationFactor())
    R.familiars.must('fam.ascend').act!(g)
    expect(g.state.life.ascensions).toBe(1)
    R.familiars.must('fam.crown').act!(g)
    expect(g.crownRebuildCost().eq(0)).toBe(true)
    expect(g.state.upgrades['u.crown.force']).toBe(8)
    g.state.run.manaTotal = new Decimal('1e100')
    R.familiars.must('fam.ascend').act!(g)
    expect(g.state.life.ascensions).toBe(1)
    expect(g.automaticResetReady('ascend')).toBe(false)
    g.state.upgrades['u.ink'] = 100; g.invalidate()
    expect(g.automaticResetReady('ascend')).toBe(true)
  })
  it('reserves paid chart recovery funds before buying new forge levels', () => {
    const g = production(); g.state.ward = 4; g.state.life.unities = 1
    g.state.research.push('r.arc'); g.state.automation.clockProtectAscend = false
    g.state.starHistory = R.stars.all().filter(s => s.sky === 'IV').map(s => s.id)
    g.state.flags['rebuild.f.fire'] = 12; g.invalidate()
    const budget = g.stardustRebuildCost()
    g.state.run.manaTotal = R.prestige.must('reforge').amountForGain!(g.state, g.stats, budget).mul(1.000001)
    R.familiars.must('fam.forge').act!(g)
    expect(g.state.life.reforges).toBe(1)
    expect(g.state.upgrades['f.fire']).toBeGreaterThanOrEqual(12)
    expect(g.state.res.stardust.gte(g.stardustRebuildCost())).toBe(true)
    R.familiars.must('fam.chart').act!(g)
    expect(g.state.stars).toEqual(expect.arrayContaining(g.state.starHistory))
    expect(g.stardustRebuildCost().eq(0)).toBe(true)
    R.familiars.must('fam.forge').act!(g)
    expect(g.state.life.reforges).toBe(1)
  })
  it('preserves historical chart prices and migrates them only once', () => {
    const g = new Game(); g.state.ward = 5
    const fifth = R.stars.all().find(s => s.sky === 'V')!.id
    g.state.stars = ['s4.arc', fifth]; g.state.starHistory = [...g.state.stars]
    const old = JSON.parse(serialize(g.state)); old.schema = 4; delete old.starCosts
    const restored = new Game(deserialize(JSON.stringify(old)))
    expect(restored.starCost('s4.arc').toNumber()).toBe(1e6)
    expect(restored.starCost(fifth).toNumber()).toBe(1e7)
    const before = serialize(restored.state)
    expect(serialize(deserialize(before))).toBe(before)
    restored.state.stars = []; restored.state.research.push('r.arc')
    restored.state.res.stardust = new Decimal(1e6); restored.invalidate()
    expect(restored.lightStar('s4.arc')).toBe(true)
    expect(restored.state.res.stardust.eq(0)).toBe(true)
    expect(restored.starCost('s4.arc').toNumber()).toBe(1e6)
  })
  it('waits for earned dust even when the remaining rebuild ETA is below a nanosecond', () => {
    const g = production(); g.state.ward = 4; g.state.life.unities = 1
    g.state.starHistory = ['s4.arc']; g.state.upgrades['u.law.force'] = 180
    g.state.automation.clockProtectAscend = false
    g.state.run.manaTotal = new Decimal('1e10'); g.invalidate()
    expect(g.nextForgeRecoveryTime()).toBeGreaterThan(0)
    expect(g.nextForgeRecoveryTime()).toBeLessThan(1e-9)
    expect(g.reforgeGain().lt(g.stardustRebuildCost())).toBe(true)
    R.familiars.must('fam.forge').act!(g)
    expect(g.state.life.reforges).toBe(0)
    g.tick(.5)
    R.familiars.must('fam.forge').act!(g)
    expect(g.state.life.reforges).toBe(1)
    R.familiars.must('fam.chart').act!(g)
    expect(g.state.stars).toContain('s4.arc')
  })
  it('records only paid crown levels at unity, discounts rebuilding and preserves the next new price', () => {
    const g = new Game(); g.state.ward = 4; g.state.life.unities = 1
    g.state.upgrades['u.crown.force'] = 9
    const next = g.upgradeCost('u.crown.force', 9)
    R.prestige.must('unity').apply(g.state, g.stats); g.invalidate()
    expect(g.state.upgrades['u.crown.force']).toBeUndefined()
    expect(g.state.flags['rebuild.u.crown.force']).toBe(9)
    expect(g.upgradeCost('u.crown.force', 8).eq(Decimal.pow(BAL.progression.crownRebuildGrowth, 8).floor())).toBe(true)
    expect(g.upgradeCost('u.crown.force', 0).toNumber()).toBe(1)
    expect(g.upgradeCost('u.crown.force', 9).eq(next)).toBe(true)
    const seed = serialize(g.state)
    expect(serialize(deserialize(seed))).toBe(seed)
    g.state.upgrades['u.crown.force'] = 10
    expect(deserialize(serialize(g.state)).flags['rebuild.u.crown.force']).toBe(9)
  })
  it('invalidates cached geometry when inscription coefficients change', () => {
    const g = production(), id = g.state.designOrder[0]
    g.saveDesign(id, { ...g.state.designs[id].doc, ins: { text: 'ABC'.repeat(8) } })
    let coefficient = .1
    const hook = () => [{ stat: 'ins.slots', op: 'set' as const, value: 1, source: 'test' },
      { stat: 'ins.cap', op: 'set' as const, value: 24, source: 'test' },
      { stat: 'ins.a', op: 'set' as const, value: coefficient, source: 'test' }]
    Game.modHooks.push(hook)
    try {
      g.invalidate(); const prior = g.analysisFor(id)
      coefficient = .5; g.invalidate()
      const current = g.analysisFor(id)!
      expect(current).not.toBe(prior)
      expect(current.total).toBeCloseTo(g.analyzeDoc(g.state.designs[id].doc, id).total, 10)
    } finally { Game.modHooks.splice(Game.modHooks.indexOf(hook), 1) }
  })
  it('keeps ordinary element flow when raw aether is much larger than flow units', () => {
    const g = production()
    const flow = { ...zeroFlow(), fire: 100, water: 50, aether: 1e50 }
    expect(unitTotal(flow, { stats: g.stats, k: 1, unit: new Decimal('1e80'), inv: 1e-80 })).toBe(150)
  })
  it('keeps geometry fixed while chapters and repeatable growth raise actual production', () => {
    const g = production(), id = g.state.designOrder[0], P = g.designQuality(id), rate = g.rate('mana')
    g.state.upgrades['u.law.force'] = 5; g.state.upgrades['u.crown.force'] = 3; g.invalidate()
    expect(g.designQuality(id)).toBe(P)
    expect(g.rate('mana').div(rate).toNumber()).toBeCloseTo(4 ** 8)
    for (let chapter = 2; chapter <= 6; chapter++) {
      const before = g.rate('mana'); g.state.ward = chapter; g.invalidate()
      expect(g.rate('mana').div(before).toNumber()).toBeGreaterThanOrEqual(100)
    }
  })
  it('retains permanent skills and higher rewards, clearing only corresponding investments', () => {
    const s = newState(); s.ward = 5; s.life.unities = 1; s.life.ascensions = 1
    s.upgrades = { 'u.ink': 5, 'u.capacity': 4, 'f.fire': 3, 'a.eff': 2, 'u.crown.force': 2, 'u.law.force': 1 }
    s.stars = ['s.dawn', 's2.clock', 's3.gate', 's4.gate', 's5.seal']
    s.research.push('r.sub', 'r.d.nest'); s.researchLv['r.d.nest'] = 3
    const g = new Game(s), sealed = g.stats.get('seal.mul')
    R.prestige.must('ascend').apply(s, g.stats); g.invalidate()
    expect(g.stats.get('seal.mul')).toBe(sealed)
    expect(s.upgrades).toEqual({ 'u.capacity': 4, 'f.fire': 3, 'a.eff': 2, 'u.crown.force': 2, 'u.law.force': 1 })
    R.prestige.must('unity').apply(s, g.stats); g.invalidate()
    expect(s.upgrades).toEqual({ 'u.capacity': 4, 'a.eff': 2, 'u.law.force': 1 })
    expect(s.stars).toContain('s4.gate'); expect(s.stars).not.toContain('s5.seal')
    expect(s.researchLv['r.d.nest']).toBe(3)
  })
  it('has identical automation opportunities online, offline and after saving a partial clock', () => {
    const source = production()
    source.state.stars = ['s.hand']; source.state.starHistory = ['s.hand']
    source.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, f.id === 'fam.ink']))
    source.tick(.2)
    const seed = serialize(source.state)
    const fast = new Game(deserialize(seed)), fine = new Game(deserialize(seed)), offline = new Game(deserialize(seed))
    fast.tick(120); offline.simulate(120)
    for (let i = 0; i < 1200; i++) fine.tick(.1)
    for (const g of [fine, offline]) {
      expect(g.state.upgrades).toEqual(fast.state.upgrades)
      for (const key of Object.keys(g.state.res)) expect(g.state.res[key].sub(fast.state.res[key]).abs().div(fast.state.res[key].max(1)).toNumber()).toBeLessThan(1e-8)
      expect(g.state.automationPhase).toBeCloseTo(fast.state.automationPhase, 7)
    }
  })
  it('matches preview and receipt at exact boundaries, with no second zero-time award', () => {
    const g = production(); g.state.ward = 2; g.state.stars.push('s2.gate'); g.invalidate()
    g.state.run.manaTotal = new Decimal(BAL.ch2.ascend.threshold).mul(16 ** 4)
    const preview = g.prestigePreview('ascend')
    expect(preview.gain.toNumber()).toBe(16)
    expect(g.ascend().eq(preview.gain)).toBe(true); expect(g.ascend().eq(0)).toBe(true)
    g.state.upgrades['u.law.force'] = 1000; g.invalidate()
    expect(g.rate('mana').isFinite()).toBe(true); expect(g.rate('mana').gt('1e500')).toBe(true)
    const again = deserialize(serialize(g.state))
    expect(serialize(deserialize(serialize(again)))).toBe(serialize(again))
  })
  it('recognizes all earned grades in seven submissions and rewards each grade only once', () => {
    const g = new Game(); g.state.ward = 6
    g.state.research = R.research.all().filter(r => !r.id.startsWith('r.album.')).map(r => r.id)
    for (const r of R.research.all()) if (r.levels) g.state.researchLv[r.id] = r.levels
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.upgrades['u.capacity'] = 40; g.state.res.insight = new Decimal('1e1000000'); g.state.res.aether = new Decimal('1e1000000'); g.invalidate()
    const child = g.createDesign('child', graduationHex(4))
    const works = graduationSamples(Number(child.slice(1))).map(w => ({ ...w, did: g.createDesign(w.name, w.doc) }))
    expect(albumSlotsOpen(g)).toBe(3)
    for (const work of works) {
      expect(enshrine(g, work.did, work.slot), work.name).toBe(true)
      for (let stage = 1; stage <= 3; stage++) expect(g.state.flags[`album.${work.slot}.${stage}`]).toBe(1)
    }
    expect(graduationCount(g.state.album)).toBe(7); expect(g.state.flags.ending).toBe(1)
    // Later grade rewards can improve this first drawing's junction cap. Bring
    // its frozen score up to date before checking repeat-submission rewards.
    const current = albumCheck(g, works[0].did, 0)!, frozen = g.state.album.find(e => e.slot === 0)!
    if (current.P > frozen.P) expect(enshrine(g, works[0].did, 0)).toBe(true)
    const multiplier = g.stats.getD('output.mul')
    expect(enshrine(g, works[0].did, 0)).toBe(false)
    g.state.album = g.state.album.filter(e => e.slot !== 0)
    expect(enshrine(g, works[0].did, 0)).toBe(true)
    expect(g.stats.getD('output.mul').eq(multiplier)).toBe(true)
  }, 30_000)
  it('preserves legacy openings, paid resources and versioned timing on repeated migration', () => {
    const old = newState(); old.schema = 4; old.ward = 6; old.life.unities = 2
    old.life.sealTotal = new Decimal(200); old.res.seal = new Decimal(31)
    old.upgrades['rw.lens'] = 1; old.flags['fix.seals'] = 1
    old.res.aether = new Decimal('1e40'); old.research = ['r.sub', 'r.arc', 'r.ley']
    const migrated = deserialize(serialize(old))
    expect(migrated.res.seal.eq(31)).toBe(true); expect(migrated.res.aether.eq('1e40')).toBe(true)
    expect(migrated.upgrades['rw.lens']).toBe(1); expect(migrated.legacyAlbumSlots).toBe(7)
    expect(migrated.research).toContain('r.course.5.12')
    expect(serialize(deserialize(serialize(migrated)))).toBe(serialize(migrated))
  })
  it('keeps enormous aether exact on its own scale and gives each resource its declared reset layer', () => {
    const g = production(); g.state.ward = 3; g.state.research = ['r.pent']
    const pent = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc
    g.state.rules['core.pent'] = 'mastered'
    const did = g.createDesign('aether', pent)
    g.setBlueprint({ nodes: [{ id: 'g', type: 'sigil', design: did, x: 0, y: 0 }, { id: 'c', type: 'condenser', x: 1, y: 0 }],
      links: [{ id: 'l', from: 'g', fromPort: 'aether', to: 'c', toPort: 'in' }] })
    g.state.upgrades['u.law.aether'] = 1100; g.invalidate()
    expect(g.rate('aether').isFinite()).toBe(true); expect(g.rate('aether').gt('1e320')).toBe(true)
    for (const r of R.resources.all()) g.state.res[r.id] = new Decimal(7)
    R.prestige.must('ascend').apply(g.state, g.stats)
    for (const r of R.resources.all()) expect(g.state.res[r.id].toNumber(), r.id).toBe(['never', 'unity'].includes(r.resetOn) ? 7 : 0)
  })
  it('does not create a spurious eighth-level price cliff', () => {
    const g = new Game()
    const ratio = g.upgradeCost('u.law.force', 8).div(g.upgradeCost('u.law.force', 7)).toNumber()
    expect(ratio).toBeGreaterThan(BAL.v6.law.growth)
    const previous = g.upgradeCost('u.law.force', 7).div(g.upgradeCost('u.law.force', 6)).toNumber()
    expect(ratio / previous).toBeCloseTo(10 ** BAL.v6.law.quadratic)
  })
  it('runs upper-layer automation on the same clock and protects funded automatic research goals', () => {
    const source = production(); source.state.ward = 5; source.state.life.unities = 1
    source.state.research = R.research.all().filter(r => (r.tier ?? 1) <= 5 && !r.id.startsWith('r.course.5.')).map(r => r.id)
    source.state.stars = R.stars.all().map(s => s.id)
    source.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    source.createDesign('curve', graduationSamples(1)[4].doc)
    source.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, ['fam.crown', 'fam.ascend', 'fam.unity'].includes(f.id)]))
    source.state.prestige.crownCycle = new Decimal('1e55')
    source.state.run.manaTotal = new Decimal(BAL.ch2.ascend.threshold).mul(256)
    source.invalidate()
    const seed = serialize(source.state), coarse = new Game(deserialize(seed)), fine = new Game(deserialize(seed))
    coarse.tick(5)
    for (let i = 0; i < 50; i++) fine.tick(.1)
    expect(coarse.state.life.unities).toBeGreaterThan(1)
    expect(fine.state.life.unities).toBe(coarse.state.life.unities)
    expect(fine.state.life.ascensions).toBe(coarse.state.life.ascensions)
    expect(fine.state.upgrades).toEqual(coarse.state.upgrades)
    for (const key of Object.keys(fine.state.res)) expect(fine.state.res[key].sub(coarse.state.res[key]).abs().div(coarse.state.res[key].max(1)).toNumber()).toBeLessThan(1e-8)
    const protectedGame = new Game(deserialize(seed))
    protectedGame.state.research = protectedGame.state.research.filter(id => id !== 'r.sub.full')
    protectedGame.state.flags['ability.subLens'] = 1
    protectedGame.invalidate()
    protectedGame.setAutomation({ target: 'r.sub.full' })
    for (const [currency, amount] of Object.entries(protectedGame.researchCost('r.sub.full'))) protectedGame.state.res[currency] = amount
    protectedGame.tick(5)
    expect(protectedGame.state.life.unities).toBe(1); expect(protectedGame.state.life.ascensions).toBe(0)
    const rebuilding = new Game(deserialize(seed))
    rebuilding.state.flags['rebuild.u.ink'] = 100
    expect(rebuilding.recoveryInvestmentsReady()).toBe(false)
    expect(rebuilding.automaticResetReady('unity')).toBe(false)
    expect(rebuilding.unify().gt(0)).toBe(true)
  })
  it('protects research money from automatic purchases while allowing manual spending', () => {
    const g = production(); g.state.flags.altar = 1
    g.state.stars = ['s.hand']; g.state.starHistory = ['s.hand']
    g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, f.id === 'fam.ink']))
    g.state.automation.target = 'r.square'; g.state.res.insight = new Decimal(80)
    g.state.automation.target = 'u.condense'; g.state.res.mana = new Decimal(500)
    g.runFamiliars()
    expect(g.state.res.mana.toNumber()).toBe(500)
    expect(g.buyUpgrade('u.ink')).toBe(true)
    expect(g.state.res.mana.lt(500)).toBe(true)
  })
  it('forecasts a reset without changing its source save or recording imaginary actions', () => {
    const g = production(); g.state.ward = 2; g.state.stars = ['s2.gate']
    g.state.upgrades['u.ink'] = 10; g.state.run.manaTotal = new Decimal('1e20'); g.invalidate()
    g.rate('mana') // Precision recognition belongs to ordinary analysis, before the forecast.
    const before = serialize(g.state), preview = g.prestigePreview('ascend')
    expect(preview.recoverySeconds).toBeGreaterThanOrEqual(0)
    expect(serialize(g.state)).toBe(before)
  })
  it('projects rebuilds when working purchases take less than a nanosecond', () => {
    const g = production(); g.state.ward = 4; g.state.life.unities = 1
    g.state.research = R.research.all().filter(r => (r.tier ?? 1) <= 4).map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.stars = ['s2.gate']; g.state.starHistory = [...g.state.stars]
    g.state.upgrades = { 'u.law.force': 40, 'u.crown.force': 4, 'f.fire': 10, 'u.ink': 100, 'u.condense': 30 }
    g.state.prestige.crownCycle = new Decimal(BAL.v5.prestige.sealDiv * 10)
    g.createDesign('curve', graduationSamples(1)[4].doc); g.invalidate()
    expect(g.canUnify()).toBe(true)
    g.rate('mana')
    const before = serialize(g.state), forecast = g.prestigePreview('unity')
    expect(Number.isFinite(forecast.recoverySeconds)).toBe(true)
    expect(forecast.recoverySeconds).toBeLessThan(900)
    expect(serialize(g.state)).toBe(before)
  })
  it('identifies an absent material supply instead of treating its recovery as idle waiting', () => {
    const g = production(); g.state.ward = 2; g.state.stars = ['s2.gate']
    g.state.research.push('r.fusion'); g.state.upgrades['u.magma'] = 50
    g.state.run.manaTotal = new Decimal('1e40'); g.invalidate(); g.rate('mana')
    const before = serialize(g.state), forecast = g.prestigePreview('ascend')
    expect(forecast.recoverySeconds).toBe(Infinity)
    expect(g.recoveryMissingIncome('ascend')).toContain('magma')
    const returned = g.recoveryMissingIncome('ascend'); returned.length = 0
    expect(g.recoveryMissingIncome('ascend')).toContain('magma')
    expect(serialize(g.state)).toBe(before)
    g.state.upgrades['u.magma'] = 0; g.invalidate()
    expect(g.recoveryMissingIncome('ascend')).toEqual([])
  })
  it('forecasts enabled saved supply phases without changing resources, drawings or progress', () => {
    const g = production(); g.state.ward = 3
    g.state.research = ['r.pent', 'r.sub']; g.state.stars = R.stars.all().filter(s => ['I', 'II'].includes(s.sky ?? 'I')).map(s => s.id)
    // These synthetic charts were paid before v7; rebuilding uses that receipt.
    for (const id of g.state.stars) g.state.starCosts[id] = new Decimal(100)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    // Synthetic fast-rebuild fixture, including the v5 dust-to-crown conversion.
    g.state.upgrades = { 'u.ink': 30, 'a.k': 6, 'u.law.aether': 10, 'u.law.force': 5 }
    g.state.run.manaTotal = new Decimal('1e60'); g.invalidate()
    expect(g.saveSupplyPlan('mana', '法力')).toBe(true)
    const id = g.createDesign('玄质', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
    g.setBlueprint({ nodes: [{ id: 'g', type: 'sigil', design: id, x: 0, y: 0 }, { id: 'c', type: 'condenser', x: 1, y: 0 }],
      links: [{ id: 'l', from: 'g', fromPort: 'aether', to: 'c', toPort: 'in' }] })
    expect(g.saveSupplyPlan('aether', '玄质')).toBe(true)
    g.setAutomation({ supply: true, ascendTarget: 'u.crown.dust' }); g.setFamiliarEnabled('fam.queue', true)
    expect(g.rate('mana').eq(0)).toBe(true)
    for (const plan of Object.values(g.state.supplyPlans)) g.supplyRates(plan)
    const before = serialize(g.state), forecast = g.prestigePreview('ascend')
    expect(Number.isFinite(forecast.recoverySeconds)).toBe(true)
    expect(forecast.recoverySeconds).toBeLessThan(900)
    expect(g.recoveryMissingIncome('ascend')).toEqual([])
    expect(serialize(g.state)).toBe(before)
    g.setAutomation({ supply: false })
    expect(g.prestigePreview('ascend').recoverySeconds).toBe(Infinity)
    g.setAutomation({ supply: true }); g.setFamiliarEnabled('fam.queue', false)
    expect(g.prestigePreview('ascend').recoverySeconds).toBe(Infinity)
  })
  it('invalidates the recovery view when a saved plan changes and ignores invalid plans', () => {
    const g = production(); g.state.ward = 3; g.state.research = ['r.pent', 'r.sub']
    g.invalidate(); const flow = g.flow
    expect(g.saveSupplyPlan('mana', '法力')).toBe(true)
    expect(g.flow).not.toBe(flow)
    const savedFlow = g.flow
    expect(g.removeSupplyPlan('mana')).toBe(true)
    expect(g.flow).not.toBe(savedFlow)
    expect(g.removeSupplyPlan('mana')).toBe(false)
    expect(g.saveSupplyPlan('mana', '法力')).toBe(true)
    const plan = g.state.supplyPlans.mana
    g.state.supplyPlans.mana = { ...plan, blueprint: { ...plan.blueprint, nodes: plan.blueprint.nodes.map(n => n.type === 'sigil' ? { ...n, design: 'missing-design' } : n) } }
    expect(g.supplyPlanValid(g.state.supplyPlans.mana)).toBe(false)
    g.setAutomation({ supply: true }); g.setFamiliarEnabled('fam.queue', true)
    g.setBlueprint({ nodes: [], links: [] })
    g.state.run.manaTotal = new Decimal('1e60')
    expect(g.prestigePreview('ascend').recoverySeconds).toBe(Infinity)
  })
  it('delivers aether through an amplifier even below the four-element floating-point scale', () => {
    const g = new Game(); g.state.upgrades['u.law.force'] = 1000; g.invalidate()
    const a = { kind: 'amplifier', m: 3, T: 100 } as unknown as import('../src/core/sigil/types').SigilAnalysis
    const input = { ...zeroFlow(), aether: 7 }
    const result = R.nodes.must('sigil').solve({ id: 'amp', type: 'sigil', x: 0, y: 0 }, { in: input },
      { stats: g.stats, analysis: a, k: 1, unit: new Decimal('1e1000'), aetherUnit: new Decimal(1), inv: 0 })
    expect(result.out.out.aether).toBe(21)
  })
})
