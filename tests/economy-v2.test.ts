import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { graduationHex, graduationSamples } from '../src/content/testing/graduationPresets'
import { albumSlotsOpen, enshrine, graduationCount } from '../src/content/economy/chapter6'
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
    s.upgrades = { 'u.ink': 5, 'u.capacity': 4, 'f.fire': 3, 'u.crown.force': 2, 'u.law.force': 1 }
    s.stars = ['s.dawn', 's2.clock', 's3.gate', 's4.gate', 's5.seal']
    s.research.push('r.sub', 'r.d.nest'); s.researchLv['r.d.nest'] = 3
    const g = new Game(s), sealed = g.stats.get('seal.mul')
    R.prestige.must('ascend').apply(s, g.stats); g.invalidate()
    expect(g.stats.get('seal.mul')).toBe(sealed)
    expect(s.upgrades).toEqual({ 'u.capacity': 4, 'f.fire': 3, 'u.crown.force': 2, 'u.law.force': 1 })
    R.prestige.must('unity').apply(s, g.stats); g.invalidate()
    expect(s.upgrades).toEqual({ 'u.capacity': 4, 'u.law.force': 1 })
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
  it('requires 21 ordered reviews and awards permanent growth once per review', () => {
    const g = new Game(); g.state.ward = 6
    g.state.research = R.research.all().filter(r => !r.id.startsWith('r.album.')).map(r => r.id)
    for (const r of R.research.all()) if (r.levels) g.state.researchLv[r.id] = r.levels
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.upgrades['u.capacity'] = 40; g.state.res.insight = new Decimal('1e400'); g.state.res.aether = new Decimal('1e100'); g.invalidate()
    const child = g.createDesign('child', graduationHex(4))
    const works = graduationSamples(Number(child.slice(1))).map(w => ({ ...w, did: g.createDesign(w.name, w.doc) }))
    expect(albumSlotsOpen(g)).toBe(3)
    for (const work of works) for (let stage = 1; stage <= 3; stage++) {
      const id = `r.album.${work.slot}.${stage}`
      for (let part = 0; part < BAL.ch6.album.researchLevels; part++) {
        expect(enshrine(g, work.did, work.slot), id).toBe(false)
        expect(g.research(id), id).toBe(true)
      }
      expect(enshrine(g, work.did, work.slot), id).toBe(true)
      expect(g.state.flags[`album.${work.slot}.${stage}`]).toBe(1)
    }
    expect(graduationCount(g.state.album)).toBe(7); expect(g.state.flags.ending).toBe(1)
    const multiplier = g.stats.getD('output.mul')
    expect(enshrine(g, works[0].did, 0)).toBe(false)
    g.state.album = g.state.album.filter(e => e.slot !== 0)
    expect(enshrine(g, works[0].did, 0)).toBe(true)
    expect(g.stats.getD('output.mul').eq(multiplier)).toBe(true)
  })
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
    expect(ratio).toBe(BAL.progression.law.force.growth * BAL.progression.bands.factor)
  })
  it('runs upper-layer automation on the same clock and protects explicit research goals', () => {
    const source = production(); source.state.ward = 5; source.state.life.unities = 1
    source.state.research = R.research.all().filter(r => (r.tier ?? 1) <= 5 && !r.id.startsWith('r.course.5.')).map(r => r.id)
    source.state.stars = R.stars.all().map(s => s.id)
    source.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    source.createDesign('curve', graduationSamples(1)[4].doc)
    source.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, ['fam.ascend', 'fam.unity'].includes(f.id)]))
    source.state.life.crownTotal = new Decimal(1200)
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
    protectedGame.setAutomation({ target: 'r.course.5.1' }); protectedGame.tick(5)
    expect(protectedGame.state.life.unities).toBe(1); expect(protectedGame.state.life.ascensions).toBe(0)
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
  it('delivers aether through an amplifier even below the four-element floating-point scale', () => {
    const g = new Game(); g.state.upgrades['u.law.force'] = 1000; g.invalidate()
    const a = { kind: 'amplifier', m: 3, T: 100 } as unknown as import('../src/core/sigil/types').SigilAnalysis
    const input = { ...zeroFlow(), aether: 7 }
    const result = R.nodes.must('sigil').solve({ id: 'amp', type: 'sigil', x: 0, y: 0 }, { in: input },
      { stats: g.stats, analysis: a, k: 1, unit: new Decimal('1e1000'), aetherUnit: new Decimal(1), inv: 0 })
    expect(result.out.out.aether).toBe(21)
  })
})
