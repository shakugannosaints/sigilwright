import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { BAL } from '../src/content/economy/balance'
import { ascendManaCost } from '../src/content/economy/chapter2'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'

/** A ready clock with a genuinely falling rate, using the game's real reset requirements. */
function clockGame() {
  const g = new Game()
  g.state.ward = 2
  g.state.stars = ['s2.clock', 's2.gate']
  g.state.run.manaTotal = ascendManaCost(g.state.life.crownTotal).mul(100)
  g.state.run.time = 60
  g.state.run.clockPeakLg = g.reforgeRate().mul(2).log10().toNumber()
  return g
}

describe('saved familiar preferences', () => {
  it.each(R.familiars.all().filter(f => R.stars.all().some(s => s.grants?.includes(f.grant))).map(f => [f.id, f.grant]))('first unlock enables %s; relighting preserves a disabled choice', (id, grant) => {
    const star = R.stars.all().find(s => s.grants?.includes(grant))!
    const g = new Game()
    g.state.ward = 6
    g.state.stars = R.stars.all().filter(s => s.id !== star.id).map(s => s.id)
    g.state.res[g.starCurrency(star.id)] = new Decimal(1e10)
    expect(g.lightStar(star.id)).toBe(true)
    expect(g.state.familiars[id]).toBe(true)
    g.setFamiliarEnabled(id, false)
    g.state.stars = g.state.stars.filter(s => s !== star.id)
    expect(g.lightStar(star.id)).toBe(true)
    expect(g.familiarEnabled(id)).toBe(false)
  })

  it.each(['reforge', 'ascend', 'unify'] as const)('%s retains familiar preferences, research history and drafts through a save and relighting', reset => {
    const g = new Game()
    g.state.ward = 4
    g.state.stars = R.stars.all().filter(s => s.sky !== 'crown').map(s => s.id)
    g.state.research = R.research.all().filter(r => r.branch !== 'deepen').map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.res.insight = new Decimal(1e100)
    expect(g.research('r.d.incircle')).toBe(true)
    g.state.upgrades['u.capacity'] = 24
    g.state.prestige.crownCycle = new Decimal(BAL.ch4.unity.crown * 4)
    g.state.run.manaTotal = ascendManaCost(g.state.life.crownTotal).mul(100)
    g.state.run.time = 60
    g.state.run.clockPeakLg = 100
    const did = g.createDesign('Reuleaux', R.named.must('named.reuleaux').sample!())
    const draft = { designId: did, name: '正在绘制', doc: { ...g.state.designs[did].doc, ins: { text: 'sol' } }, trial: 't.single' }
    g.state.studioDraft = draft
    for (const [i, f] of R.familiars.all().entries()) g.setFamiliarEnabled(f.id, i % 2 === 0)
    g.setAutomation({ clockProtectAscend: false, scribeOnlyKnown: true })
    const prefs = { ...g.state.familiars }
    expect(g[reset]().gt(0)).toBe(true)
    expect(g.state.familiars).toEqual(prefs)
    expect(g.state.run.clockPeakLg).toBeUndefined()
    expect(g.state.researchHistory).toContain('r.d.incircle')
    expect(g.state.studioDraft).toEqual(draft)

    const back = new Game(importSave(exportSave(g.state)))
    expect(back.state.familiars).toEqual(prefs)
    expect(back.state.automation.clockProtectAscend).toBe(false)
    expect(back.state.automation.scribeOnlyKnown).toBe(true)
    expect(back.hasResearched('r.d.incircle')).toBe(true)
    expect(back.state.studioDraft).toEqual({ ...draft, solveEnabled: true })
    back.state.res.stardust = new Decimal(1e10)
    back.state.res.crown = new Decimal(1e10)
    for (const sky of ['I', 'II', 'crown'] as const) back.lightAll(sky)
    for (const f of R.familiars.all().filter(f => R.stars.all().some(s => s.grants?.includes(f.grant)))) expect(back.hasGrant(f.grant)).toBe(true)
    expect(back.state.familiars).toEqual(prefs)
    back.setFamiliarEnabled('fam.scribe', true)
    back.state.res.insight = new Decimal(1e100)
    const level = back.researchLevel('r.d.incircle')
    back.tick(0.5)
    expect(back.researchLevel('r.d.incircle')).toBe(level + 1)
    expect(back.hasResearch('r.d.rotation')).toBe(false)
  })

  it('retained enabled preferences cannot run a familiar whose grant has been lost', () => {
    const g = clockGame()
    g.setFamiliarEnabled('fam.clock', true)
    g.setFamiliarEnabled('fam.ink', true)
    g.state.stars = []
    g.state.res.mana = new Decimal(1e10)
    g.setAutomation({ clockProtectAscend: false })
    g.tick(1)
    expect(g.state.life.reforges).toBe(0)
    expect(g.state.upgrades['u.ink']).toBeUndefined()
    expect(g.familiarEnabled('fam.clock')).toBe(true)
    expect(g.familiarPauseReason('fam.clock')).toBeUndefined()
  })
})

describe('clock ascension protection', () => {
  it('defaults to waiting for ascension, including offline simulation, without switching the clock off', () => {
    const g = clockGame()
    const total = g.state.run.manaTotal, gain = g.ascendGain(), peak = g.state.run.clockPeakLg
    expect(g.canAscend()).toBe(true)
    expect(g.familiarPauseReason('fam.clock')).toBe('fam.clock.waitingAscend')
    g.tick(0.5)
    g.simulate(120)
    expect(g.state.life.reforges).toBe(0)
    expect(g.state.run.manaTotal.eq(total)).toBe(true)
    expect(g.ascendGain().eq(gain)).toBe(true)
    expect(g.state.run.clockPeakLg).toBe(peak)
    expect(g.familiarEnabled('fam.clock')).toBe(true)
  })

  it('switching off protection restores automatic reforging and its original reward', () => {
    const g = clockGame(), gain = g.reforgeGain()
    g.setAutomation({ clockProtectAscend: false })
    expect(g.familiarPauseReason('fam.clock')).toBeUndefined()
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(1)
    expect(g.state.res.stardust.eq(gain)).toBe(true)
    expect(g.state.run.manaTotal.eq(0)).toBe(true)
    expect(g.state.run.clockPeakLg).toBeUndefined()
    expect(g.familiarEnabled('fam.clock')).toBe(true)
  })

  it('waiting for ascension still allows other enabled familiars to work', () => {
    const g = clockGame()
    g.state.stars.push('s.ink')
    g.state.res.mana = new Decimal(1e6)
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(0)
    expect(g.state.upgrades['u.ink']).toBeGreaterThan(0)
    expect(g.familiarPauseReason('fam.clock')).toBe('fam.clock.waitingAscend')
  })

  it.each(['mana', 'gate'] as const)('keeps automatic reforging while the ascension %s requirement is pending', missing => {
    const g = clockGame()
    if (missing === 'mana') g.state.run.manaTotal = ascendManaCost(g.state.life.crownTotal).div(2)
    else g.state.stars = ['s2.clock']
    g.state.run.clockPeakLg = g.reforgeRate().mul(2).log10().toNumber()
    const gain = g.reforgeGain()
    expect(g.canAscend()).toBe(false)
    expect(g.familiarPauseReason('fam.clock')).toBeUndefined()
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(1)
    expect(g.state.res.stardust.eq(gain)).toBe(true)
  })

  it('protects at the exact current ascension cost, including later crown cycles', () => {
    const g = clockGame()
    g.state.life.crownTotal = new Decimal(1000)
    g.state.run.manaTotal = ascendManaCost(g.state.life.crownTotal)
    g.state.run.clockPeakLg = g.reforgeRate().mul(2).log10().toNumber()
    expect(g.canAscend()).toBe(true)
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(0)
  })

  it('a disabled clock stays off even when the ascension protection option is off', () => {
    const g = clockGame()
    g.setFamiliarEnabled('fam.clock', false)
    g.setAutomation({ clockProtectAscend: false })
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(0)
    expect(g.familiarPauseReason('fam.clock')).toBeUndefined()
  })

  it('manual ascension resumes a retained clock with a fresh peak', () => {
    const g = clockGame()
    g.state.stars.push('c2.keep')
    g.invalidate('stats')
    expect(g.ascend().gt(0)).toBe(true)
    expect(g.hasGrant('familiar.clock')).toBe(true)
    expect(g.familiarPauseReason('fam.clock')).toBeUndefined()
    expect(g.state.run.clockPeakLg).toBeUndefined()
    g.state.run.manaTotal = new Decimal(BAL.reforge.firstThreshold * 10)
    g.state.run.time = 30
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(0)
    expect(g.state.run.clockPeakLg).toBeCloseTo(g.reforgeRate().log10().toNumber())
  })

  it('keeps the 30-second minimum and the same peak-drop rule', () => {
    const g = clockGame()
    g.setAutomation({ clockProtectAscend: false })
    g.state.run.time = 28
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(0)
    g.state.run.time = 30
    g.state.run.clockPeakLg = g.reforgeRate().div(2).log10().toNumber()
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(0)
    expect(g.state.run.clockPeakLg).toBeCloseTo(g.reforgeRate().log10().toNumber())
    g.state.run.time *= 2
    g.tick(0.5)
    expect(g.state.life.reforges).toBe(1)
  })
})

describe('automation save compatibility', () => {
  it.each([{ 'clock.peakLg': 400 }, { 'clock.peak': 1e12 }])('migrates old clock observations %j into the run', flags => {
    const old = JSON.parse(serialize(newState()))
    delete old.automation
    old.flags = flags
    old.familiars = { 'fam.clock': false, 'fam.ink': true }
    const s = deserialize(JSON.stringify(old))
    expect(s.automation.clockProtectAscend).toBe(true)
    expect(s.familiars).toEqual(old.familiars)
    expect(s.run.clockPeakLg).toBe('clock.peakLg' in flags ? 400 : 12)
    expect(s.flags).not.toHaveProperty('clock.peak')
    expect(s.flags).not.toHaveProperty('clock.peakLg')
    expect(deserialize(serialize(s)).run.clockPeakLg).toBe(s.run.clockPeakLg)
  })

  it('preserves a current run peak over legacy flags and retains settings in share codes', () => {
    const g = clockGame()
    g.state.flags['clock.peakLg'] = 999
    g.setAutomation({ clockProtectAscend: false })
    g.setFamiliarEnabled('fam.clock', false)
    const back = new Game(importSave(exportSave(g.state)))
    expect(back.state.run.clockPeakLg).toBe(g.state.run.clockPeakLg)
    expect(back.state.automation.clockProtectAscend).toBe(false)
    expect(back.familiarEnabled('fam.clock')).toBe(false)
    expect(back.state.flags).not.toHaveProperty('clock.peakLg')
  })
})
