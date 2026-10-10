import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { transferSub } from '../src/core/sigil/economy'
import { BAL } from '../src/content/economy/balance'
import { powerGain } from '../src/core/math/powerGain'
import { createSubarraySample } from '../src/content/economy/subarray-samples'
import { albumCheck, albumCommission, enshrine, albumSlotsOpen } from '../src/content/economy/chapter6'
import { graduationSamples } from '../src/content/testing/graduationPresets'
import { goalStatus } from '../src/core/economy/goals'

function game() {
  const g = new Game(); g.state.ward = 4
  g.state.stars = ['s2.gate']; g.state.research = ['r.arc']
  g.bestCurveP = () => 2 // This fixture isolates settlement; real curve tests are separate.
  g.invalidate(); return g
}

describe('smooth Decimal subarray transfer', () => {
  it.each(['100', '100.0001', '101', '1e20', '1e1000000', 'ee1000'])('preserves monotonic upgrades and the logarithmic baseline at %s', value => {
    const x = new Decimal(value)
    const rows = [0, .5, .75, 1].map(power => transferSub(x, { reference: 100, power }))
    for (let i = 0; i < rows.length; i++) {
      expect(rows[i].isFinite()).toBe(true); expect(rows[i].lte(x)).toBe(true)
      if (i) expect(rows[i].gte(rows[i - 1])).toBe(true)
    }
    expect(rows[3].eq(x)).toBe(true)
    expect(transferSub(x, { reference: 1e5, power: .5 }).gte(rows[1])).toBe(true)
  })
  it('keeps the boundary continuous and its slope one', () => {
    for (const power of [0, .5, .75, 1]) {
      expect(transferSub(new Decimal(50), { reference: 100, power }).eq(50)).toBe(true)
      expect(transferSub(new Decimal(100.001), { reference: 100, power }).sub(100).div(.001).toNumber()).toBeCloseTo(1, 4)
    }
  })
  it('unlocks by application and keeps full transfer in chapter V', () => {
    const g = new Game(); g.state.ward = 3
    g.state.research.push('r.ray', 'r.pent', 'r.star', 'r.sub', 'r.amplifier')
    g.state.upgrades['u.capacity'] = 24; g.invalidate()
    expect(g.subTransfer()).toEqual({ reference: 100, power: 0, coupling: 'source' })
    expect(g.researchReady('r.sub.structure')).toBe(false)
    const ids = createSubarraySample(g, 'fire')
    g.checkUnlocks()
    expect(g.state.flags['ability.subSource']).toBe(1)
    g.state.res.aether = g.researchCost('r.sub.structure').aether
    expect(g.research('r.sub.structure')).toBe(true)
    const before = g.productionShape(ids.at(-1)!)!.economy!.total
    // Current geometry puts this source in the entry policy's linear range.
    // Raising the transfer threshold must preserve it, rather than manufacture growth.
    expect(g.productionShape(ids[0])!.economy!.total.lt(g.subTransfer().reference)).toBe(true)
    g.state.res.aether = g.researchCost('r.sub.bandwidth').aether
    expect(g.research('r.sub.bandwidth')).toBe(true)
    expect(g.productionShape(ids.at(-1)!)!.economy!.total.eq(before)).toBe(true)
    expect(g.researchReady('r.sub.full')).toBe(false)
    expect(g.subTransfer()).toEqual({ reference: 300, power: .25, coupling: 'structure' })
  })
})

describe('actual lower-currency reset ledgers', () => {
  it.each(['1e75', '1e110', '1e250', '1e1000000'])('keeps higher payouts orders below actual lower production at the same progress (%s)', mana => {
    const g = game(); g.state.run.manaTotal = new Decimal(mana)
    const dust = g.reforgeGain(), crown = g.ascendGain(), seal = g.unityGain()
    expect(crown.gt(0)).toBe(true); expect(seal.gt(0)).toBe(true)
    expect(dust.div(crown).gte(BAL.v5.prestige.crownDiv)).toBe(true)
    expect(crown.div(seal).gte(BAL.v5.prestige.sealDiv)).toBe(true)
    // Spending or settling the lower wallet must not erase that production.
    g.reforge(); g.state.res.stardust = new Decimal(0)
    expect(g.reforgeGain().eq(0)).toBe(true)
    expect(g.state.prestige.dustCycle.div(g.ascendGain()).gte(BAL.v5.prestige.crownDiv)).toBe(true)
    const paidCrown = g.ascend(); g.state.res.crown = new Decimal(0)
    expect(g.state.prestige.crownCycle.div(g.unityGain()).gte(BAL.v5.prestige.sealDiv)).toBe(true)
    expect(paidCrown.eq(crown)).toBe(true)
    expect(g.unify().eq(seal)).toBe(true)
  })
  it.each([1, 2, 4, 50, 1000])('settles integer conversion boundaries exactly (%s)', n => {
    expect(powerGain(new Decimal(1e6).mul(n ** 2), 1e6, .5, []).eq(n)).toBe(true)
    expect(powerGain(new Decimal(1e12).mul(n ** 4), 1e12, .75, []).eq(n ** 3)).toBe(true)
  })
  it('keeps spent production, atomically settles both lower layers, and forbids a zero-time second payout', () => {
    const g = game(); g.state.run.manaTotal = new Decimal('1e110')
    const dust = g.reforgeGain(), crowns = g.ascendGain(), seals = g.unityGain()
    expect(crowns.lte(dust.div(1e6))).toBe(true)
    expect(seals.lte(crowns.div(1e12))).toBe(true)
    expect(seals.gt(0)).toBe(true)
    expect(g.unify().eq(seals)).toBe(true)
    expect(g.state.life.stardustTotal.eq(dust)).toBe(true)
    expect(g.state.life.crownTotal.eq(crowns)).toBe(true)
    expect(g.state.prestige.crownCycle.eq(0)).toBe(true)
    expect(g.reforgeGain().eq(0)).toBe(true); expect(g.ascend().eq(0)).toBe(true); expect(g.unify().eq(0)).toBe(true)
    const second = game(); second.state.run.manaTotal = new Decimal('1e45')
    second.reforge(); second.state.res.stardust = new Decimal(0)
    expect(second.ascendGain().gt(0)).toBe(true)
    const payout = second.ascendGain(); expect(second.ascend().eq(payout)).toBe(true)
    second.state.res.crown = new Decimal(0)
    expect(second.state.prestige.crownCycle.eq(payout)).toBe(true)
  })
  it('curio advances use existing rights and cannot recursively create fresh production', () => {
    const g = game(); g.state.run.manaTotal = new Decimal('1e31')
    const crown = g.ascendGain(), dust = g.reforgeGain()
    for (let i = 0; i < 80; i++) g.grantCurio({ cut: { layer: 'ascend', frac: .5 } })
    expect(g.state.res.crown.add(g.ascendGain()).eq(crown)).toBe(true)
    expect(g.state.life.stardustTotal.eq(dust)).toBe(true)
    const remaining = g.ascendGain(); expect(g.ascend().eq(remaining)).toBe(true)
    expect(g.state.life.crownTotal.eq(crown)).toBe(true)
  })
  it('reserializes ledgers and restores old experimental rights without inventing wallet production', () => {
    const old = game(); old.state.schema = 7; old.state.economyVersion = 4; old.state.ward = 5
    old.state.research.push('r.sub', 'r.sub.depth6'); old.state.life.crownTotal = new Decimal('1e14')
    old.state.res.stardust = new Decimal('1e200'); old.state.res.seal = new Decimal(9)
    old.state.life.sealTotal = new Decimal(1000); old.state.upgrades['rw.lines'] = 2; delete old.state.flags['fix.seals']
    const migrated = new Game(deserialize(serialize(old.state)))
    expect(migrated.subTransfer().power).toBe(1); expect(migrated.economicSubDepth()).toBe(6)
    expect(migrated.stats.get('amp.follow')).toBe(.25)
    expect(migrated.stats.getD('output.mul').gte('1e100')).toBe(true)
    expect(migrated.state.prestige.dustCycle.eq(0)).toBe(true)
    expect(migrated.state.prestige.crownCycle.eq('1e14')).toBe(true)
    expect(migrated.state.res).toEqual(old.state.res)
    const saved = serialize(migrated.state)
    expect(serialize(deserialize(saved))).toBe(saved)
    expect(migrated.economicSnapshot().prestige.crownCycle.eq('1e14')).toBe(true)
  })
  it('keeps a funded material research goal ready after its unity prerequisite', () => {
    const g = game(); g.state.research.push('r.sub', 'r.sub.curve')
    expect(g.researchReady('r.sub.follow')).toBe(false)
    g.state.life.unities = 1; g.state.flags['milestone.unity'] = 1; g.invalidate()
    g.enqueueGoal({ kind: 'research', id: 'r.sub.follow' })
    const target = new Decimal(BAL.v7.researchCosts['r.sub.follow'].insight)
    g.state.res.insight = target
    // A queued material purchase is already ready and must be preserved.
    expect(g.researchReady('r.sub.follow')).toBe(true)
    expect(goalStatus(g, { kind: 'research', id: 'r.sub.follow' }).missing).toEqual([])
  })
  it('uses the same inverse and payout for a crown investment goal', () => {
    const g = game(); g.state.life.ascensions = 1
    g.enqueueGoal({ kind: 'upgrade', id: 'u.crown.force', level: 1 })
    const target = g.upgradeCost('u.crown.force')
    const mana = R.prestige.must('ascend').amountForGain!(g.state, g.stats, target, g.crystallizationFactor())
    g.state.run.manaTotal = mana.mul(1 + 1e-12)
    expect(g.ascendGain().gte(target)).toBe(true)
    expect(g.automaticResetReady('ascend')).toBe(true)
  })
  it('wakes for the queued seal bill instead of the cheaper permanent-upgrade default', () => {
    const g = game(); g.state.ward = 5; g.state.life.unities = 1
    g.state.research.push('r.sub', 'r.sub.flux'); g.state.flags['ability.subLens'] = 1; g.invalidate()
    g.enqueueGoal({ kind: 'upgrade', id: 'rw.lens', level: 1 }); g.rate = () => new Decimal('1e80')
    const mana = R.prestige.must('unity').amountForGain!(g.state, g.stats, g.upgradeCost('rw.lens'), g.crystallizationFactor())
    expect(g.nextPrestigeTime('unity')).toBeCloseTo(mana.div('1e80').toNumber(), 14)
    g.state.run.manaTotal = mana.mul(1.000001)
    expect(g.automaticResetReady('unity')).toBe(true)
  })
})

describe('one-time graduation commissions', () => {
  it('recognizes free geometry first, charges one final bill, and preserves a paid commission on replacement', () => {
    const g = new Game(); g.state.ward = 6; g.state.research.push('r.pent', 'r.sub', 'r.itri', 'r.rose')
    // This fixture must meet the current graduation power threshold before testing its bill.
    for (const id of ['r.d.incircle', 'r.d.rotation']) {
      g.state.research.push(id); g.state.researchLv[id] = R.research.must(id).levels!
    }
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.state.upgrades['u.capacity'] = 24; g.invalidate()
    const d = g.createDesign('内切试制', graduationSamples(1)[0].doc)
    expect(enshrine(g, d, 0, 2)).toBe(true)
    expect(enshrine(g, d, 0, 3)).toBe(false)
    for (const [id, price] of Object.entries(albumCommission(g, 0))) g.state.res[id] = price
    expect(enshrine(g, d, 0, 3)).toBe(true)
    expect(g.state.res.insight.eq(0)).toBe(true)
    expect(albumCommission(g, 0)).toEqual({})
    // Grade progression may improve current geometric quality. Replacing that
    // score neither charges the final bill again nor grants the grade twice.
    const flags = { ...g.state.flags }, check = albumCheck(g, d, 0, 3)!
    if (check.P > g.state.album[0].P) expect(enshrine(g, d, 0, 3)).toBe(true)
    expect(g.state.flags).toEqual(flags)
    expect(g.state.res.insight.eq(0)).toBe(true)
    expect(enshrine(g, d, 0, 3)).toBe(false)
    expect(g.economicSubDepth()).toBe(7)
    expect(albumSlotsOpen(g)).toBe(3)
    g.state.flags['album.1.3'] = 1; g.state.flags['album.2.3'] = 1; g.invalidate()
    expect(albumSlotsOpen(g)).toBe(4)
  })
})
