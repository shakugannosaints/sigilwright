import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { modValue } from '../src/core/stats/stats'
import { curveCost, sumCosts } from '../src/core/economy/cost'
import { PROJECT_PRICES } from '../src/content/economy/project-prices'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

describe('finer engineering grades preserve paid progress', () => {
  it('remaps old v3 paid fractions and explicit queue targets once, without spending resources', () => {
    const g = new Game(), old = g.state
    old.ward = 6
    const levels = { 'r.course.2.1': 8, 'r.course.3.1': 3, 'r.course.4.1': 3, 'r.course.5.1': 12, 'r.album.0.1': 6 }
    old.research = Object.keys(levels); old.researchLv = { ...levels }
    Object.assign(old.flags, { 'fix.courseSteps.2': 16, 'fix.courseSteps.3': 6, 'fix.courseSteps.4': 6, 'fix.courseSteps.5': 24, 'fix.albumSteps': 12 })
    old.res.mana = new Decimal('eee20'); old.upgrades['u.ink'] = 230
    old.automation.queue = [{ kind: 'research', id: 'r.course.3.1', level: 4 },
      { kind: 'research', id: 'r.album.0.1', level: 12 }, { kind: 'upgrade', id: 'u.ink', level: 240 }]
    const migrated = deserialize(serialize(old))
    expect(migrated.researchLv).toEqual({ 'r.course.2.1': 8, 'r.course.3.1': 12, 'r.course.4.1': 12, 'r.course.5.1': 24, 'r.album.0.1': 12 })
    expect(migrated.automation.queue).toEqual([{ kind: 'research', id: 'r.course.3.1', level: 16 },
      { kind: 'research', id: 'r.album.0.1', level: 24 }, { kind: 'upgrade', id: 'u.ink', level: 240 }])
    expect(migrated.res.mana.eq(old.res.mana)).toBe(true)
    expect(migrated.upgrades).toEqual(old.upgrades)
    for (const id of Object.keys(levels)) {
      const modifier = R.research.must(id).modsAt!(migrated.researchLv[id]).find(m => m.stat === 'output.mul')!
      const expected = id.startsWith('r.album.') ? Decimal.pow(8 ** (1 / 12), 6) : new Decimal(2)
      expect(modValue(modifier).eq(expected)).toBe(true)
    }
    const saved = serialize(migrated)
    expect(serialize(deserialize(saved))).toBe(saved)
  })

  it('retains legacy grade effects while curve methods no longer require retired work', () => {
    const r = R.research.must('r.course.4.1')
    expect(r.levels).toBe(24)
    expect(modValue(r.modsAt!(1).find(m => m.stat === 'output.mul')!).gt(1)).toBe(true)
    const g = new Game(); g.state.ward = 4
    g.state.research = ['r.arc', 'r.course.4.1']; g.state.researchLv['r.course.4.1'] = 6
    g.invalidate(); expect(g.researchReady('r.rose')).toBe(true)
    expect(g.researchReady(r.id)).toBe(false)
    g.state.researchLv['r.course.4.1'] = 24
    g.invalidate(); expect(g.researchReady('r.rose')).toBe(true)
  })

  it('adds drawing room gradually in the early chapters', () => {
    const capacity = (id: string, level: number) => Number(R.research.must(id).modsAt!(level).find(m => m.stat === 'capacity')!.value)
    expect(capacity('r.course.1.1', 1)).toBe(2)
    expect([0, 3, 6, 8, 11, 14, 16].map(l => capacity('r.course.2.1', l))).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('restores learned early investment on the familiar clock, without buying a new grade', () => {
    const g = new Game(), id = 'u.condense'
    expect(g.hasGrant('familiar.restore')).toBe(false)
    g.state.upgrades[id] = 7; g.state.life.reforges = 1
    R.prestige.must('reforge').apply(g.state, g.stats); g.invalidate()
    expect(g.hasGrant('familiar.restore')).toBe(true)
    g.state.res.mana = g.upgradeBulk(id, 7).cost.mul(100)
    g.runFamiliars()
    expect(g.state.upgrades[id]).toBe(7)
    expect(g.nextPurchaseTime('workshop', true)).toBe(Infinity)
    const paid = g.state.res.mana.toString()
    g.runFamiliars(); expect(g.state.res.mana.toString()).toBe(paid)
    const off = new Game(deserialize(serialize(g.state)))
    off.state.upgrades[id] = 0; off.setFamiliarEnabled('fam.restore', false); off.runFamiliars()
    expect(off.state.upgrades[id]).toBe(0)
  })

  it('the first chart automates repetitive production investment and keeps its earned authorization', () => {
    const g = new Game()
    expect(g.hasGrant('familiar.condense')).toBe(false)
    expect(g.hasGrant('familiar.insight')).toBe(false)
    g.state.life.reforges = 1; g.state.flags.altar = 1; g.state.res.stardust = new Decimal(1000); g.invalidate()
    for (const id of ['s.dawn', 's.ward', 's.ink', 's.insight', 's.condense']) expect(g.lightStar(id)).toBe(true)
    for (const grant of ['familiar.condense', 'familiar.insight']) expect(g.hasGrant(grant)).toBe(true)
    g.state.res.mana = new Decimal('1e12'); g.runFamiliars()
    for (const id of ['u.condense', 'u.insight']) expect(g.state.upgrades[id]).toBeGreaterThan(0)
    const protectedGame = new Game(deserialize(serialize(g.state)))
    protectedGame.state.ward = 3
    protectedGame.createDesign('queue source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 1, rot: 0 }).doc)
    protectedGame.state.res.mana = protectedGame.upgradeCost('u.slots')
    protectedGame.enqueueGoal({ kind: 'upgrade', id: 'u.slots', level: 1 })
    protectedGame.runFamiliars()
    expect(protectedGame.state.upgrades['u.slots']).toBe(1)
    for (const id of ['u.condense', 'u.insight']) expect(protectedGame.state.upgrades[id]).toBe(g.state.upgrades[id])
    const restored = new Game(deserialize(serialize(g.state)))
    R.prestige.must('reforge').apply(restored.state, restored.stats); restored.invalidate()
    expect(restored.hasGrant('familiar.condense')).toBe(true)
    expect(restored.hasGrant('familiar.insight')).toBe(true)
    restored.setFamiliarEnabled('fam.condense', false)
    const old = restored.state.upgrades['u.condense'] ?? 0
    restored.state.res.mana = new Decimal('1e12'); restored.setFamiliarEnabled('fam.restore', false); restored.runFamiliars()
    expect(restored.state.upgrades['u.condense'] ?? 0).toBe(old)
  })

  it('distributes new method choices across earned engineering without withdrawing owned tools', () => {
    const g = new Game(); g.state.ward = 2; g.state.research = ['r.square', 'r.hex', 'r.symcap']
    expect(g.isUnlocked('prim', 'hex')).toBe(true)
    expect(g.researchReady('r.symcap2')).toBe(false)
    g.state.research.push('r.course.2.2'); g.state.researchLv['r.course.2.2'] = 8; g.invalidate()
    expect(g.researchReady('r.symcap2')).toBe(true)
  })

  it('the active fixed curves retain every complete observed Decimal bill', () => {
    const input = JSON.parse(readFileSync('docs/reviews/2026-10-04/economy-v3/data/fixed-current-price-input.json', 'utf8')) as {
      sourceProfile: number[]; prices: Record<string, Record<string,string>[]>
    }
    const rows = input.prices, oldSteps = input.sourceProfile
    expect(Object.keys(rows).sort()).toEqual(Object.keys(PROJECT_PRICES).sort())
    for (const [id, prices] of Object.entries(rows)) {
      const chapter = /^r\.course\.(\d+)\./.exec(id)?.[1], index = chapter ? Number(chapter) - 1 : 5
      const max = R.research.must(id).levels!, factor = max / oldSteps[index]
      expect(prices.length, id).toBe(oldSteps[index])
      expect(Number.isInteger(factor) && factor >= 1, id).toBe(true)
      for (let level = 0; level < prices.length; level++) for (const [currency, bill] of Object.entries(prices[level])) {
        const curve = PROJECT_PRICES[id][currency]
        const actual = sumCosts(n => curveCost(curve, n), level * factor, factor)
        expect(actual.sub(bill).abs().div(bill).lte('1e-10'), `${id}:${currency}:${level}`).toBe(true)
      }
    }
  })
})
