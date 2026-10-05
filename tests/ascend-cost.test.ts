import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { serialize, deserialize } from '../src/core/save/save'
import { ASCEND_THRESHOLD, ascendManaCost } from '../src/content/economy/chapter2'

const ready = () => {
  const g = new Game()
  g.state.ward = 3
  g.state.stars = ['s2.gate', 'c2.keep']
  g.state.run.manaTotal = new Decimal(ASCEND_THRESHOLD).mul(256)
  g.invalidate()
  return g
}

describe('ascension rebuild cost', () => {
  it('earning crowns preserves the threshold and equal-performance gains', () => {
    const g = ready(), mana = g.state.run.manaTotal, first = g.ascendGain()
    expect(ascendManaCost(g.state.life.crownTotal).eq(ASCEND_THRESHOLD)).toBe(true)
    expect(g.ascend().eq(first)).toBe(true)
    expect(ascendManaCost(g.state.life.crownTotal).eq(ASCEND_THRESHOLD)).toBe(true)
    g.state.run.manaTotal = mana; g.invalidate()
    expect(g.ascendGain().gt(0)).toBe(true)
    expect(g.ascendGain().gte(first)).toBe(true)
  })

  it('spending crowns or reloading cannot lower the rebuild cost', () => {
    const g = ready()
    g.ascend()
    const cost = R.prestige.must('ascend').amountForGain!(g.state, g.stats, new Decimal(1), g.crystallizationFactor())
    g.state.res.crown = new Decimal(0)
    const back = new Game(deserialize(serialize(g.state)))
    expect(R.prestige.must('ascend').amountForGain!(back.state, back.stats, new Decimal(1), back.crystallizationFactor()).eq(cost)).toBe(true)
    back.state.run.manaTotal = cost.mul(0.999); back.invalidate()
    expect(back.canAscend()).toBe(false)
    expect(back.ascendGain().eq(0)).toBe(true)
    back.state.run.manaTotal = cost; back.invalidate()
    expect(back.canAscend()).toBe(true)
    expect(back.ascendGain().gt(0)).toBe(true)
  })

  it('unity starts a new rebuild price cycle without reclaiming already earned seals', () => {
    const g = ready()
    g.state.life.crownTotal = new Decimal(2000)
    g.state.life.sealTotal = new Decimal(10)
    g.state.res.seal = new Decimal(10)
    const before = ascendManaCost(g.state.life.crownTotal)
    R.prestige.must('unity').apply(g.state, g.stats)
    expect(before.eq(ASCEND_THRESHOLD)).toBe(true)
    expect(ascendManaCost(g.state.life.crownTotal).eq(ASCEND_THRESHOLD)).toBe(true)
    expect(g.state.life.sealTotal.eq(10)).toBe(true)
    expect(g.state.res.seal.eq(10)).toBe(true)
  })

  it('large legacy crown balances use finite Decimal costs rather than overflowing numbers', () => {
    const cost = ascendManaCost(new Decimal('1e200'))
    expect(cost.eq(ASCEND_THRESHOLD)).toBe(true)
    expect(cost.isFinite()).toBe(true)
  })
})
