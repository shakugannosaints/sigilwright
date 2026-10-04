import Decimal from 'break_eternity.js'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'

const prepared = (amount: string) => {
  const g = new Game(); g.state.ward = 2
  g.state.run.manaTotal = new Decimal(amount); g.state.run.time = 60
  g.state.automation.clockProtectAscend = false
  for (const familiar of R.familiars.all()) g.state.familiars[familiar.id] = false
  return g
}

describe('Decimal prestige-rate peaks', () => {
  it.each(['1e400', '1e1000000', 'ee1000', 'eee20'])('records and retains the working clock at unchanged rate %s', amount => {
    const g = prepared(amount), clock = R.familiars.must('fam.clock')
    clock.act!(g)
    const peak = Decimal.pow(10, g.state.run.clockPeakLg!)
    expect(peak.isFinite()).toBe(true)
    expect(peak.eq(g.reforgeRate())).toBe(true)
    clock.act!(g)
    expect(g.state.life.reforges).toBe(0)
    const back = new Game(deserialize(serialize(g.state)))
    expect(Decimal.pow(10, back.state.run.clockPeakLg!).eq(peak)).toBe(true)
    expect(serialize(deserialize(serialize(back.state)))).toBe(serialize(back.state))
  })
  it('still reforges when the multilayer rate actually falls', () => {
    const g = prepared('ee1000'), clock = R.familiars.must('fam.clock')
    clock.act!(g)
    g.state.run.manaTotal = g.state.run.manaTotal.sqrt()
    const reward = g.reforgeGain(); clock.act!(g)
    expect(g.state.life.reforges).toBe(1)
    expect(g.state.res.stardust.eq(reward)).toBe(true)
    expect(g.state.run.clockPeakLg).toBeUndefined()
  })
  it('does not mistake a constant multilayer yield for a declining rate', () => {
    const g = prepared('ee1000'), clock = R.familiars.must('fam.clock')
    clock.act!(g); clock.act!(g)
    expect(g.state.life.reforges).toBe(0)
  })
  it('cleans corrupted timing observations while preserving resources and investments', () => {
    const g = prepared('ee1000'); g.state.res.stardust = new Decimal('1e1000000'); g.state.upgrades['u.ink'] = 9
    const raw = JSON.parse(serialize(g.state)); raw.run.peakLg = 'Infinity'; raw.run.clockPeakLg = null
    const s = deserialize(JSON.stringify(raw))
    expect(s.run.peakLg).toBeUndefined(); expect(s.run.clockPeakLg).toBeUndefined()
    expect(s.res.stardust.eq(g.state.res.stardust)).toBe(true)
    expect(s.run.manaTotal.eq(g.state.run.manaTotal)).toBe(true)
    expect(s.upgrades['u.ink']).toBe(9)
  })
  it('keeps the continuous peak observation finite and identical across integration steps', () => {
    const coarse = prepared('ee1000'), fine = prepared('ee1000')
    for (const g of [coarse, fine]) vi.spyOn(g, 'produce', 'get').mockReturnValue({ mana: new Decimal('ee999') })
    coarse.tick(10)
    for (let i = 0; i < 20; i++) fine.tick(.5)
    expect(coarse.reforgePeak().isFinite()).toBe(true)
    expect(coarse.reforgePeak().eq(fine.reforgePeak())).toBe(true)
    expect(coarse.state.run.manaTotal.eq(fine.state.run.manaTotal)).toBe(true)
    expect(coarse.state.life.reforges).toBe(0)
  })
})
