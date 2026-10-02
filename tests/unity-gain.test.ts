import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'
import { sealBonus } from '../src/content/economy/chapter4'

function fixture(crowns: number | string, mean = 1) {
  const s = newState()
  s.ward = 5
  s.research.push('r.ley')
  s.life.crownTotal = new Decimal(crowns)
  s.stars = ['s4.gate']
  const g = new Game(s)
  g.bestCurveP = () => BAL.ch4.unity.designP + 1
  // Isolate payout arithmetic from geometry; use the real ley factor formula.
  const ley = g.ley()
  g.ley = () => ({ ...ley, mean })
  return g
}

describe('unity payout', () => {
  it('applies the ley factor before flooring the final payout', () => {
    const g = fixture(2400, 4)
    expect(g.stats.get('seal.mul')).toBe(1.6)
    expect(g.leySealFactor()).toBe(1.5)
    expect(g.unityGain().toNumber()).toBe(4)
  })

  it('still floors when ley is closed or its mean is one', () => {
    const g = fixture(2400)
    expect(g.unityGain().toNumber()).toBe(2)
    g.state.ward = 4
    g.invalidate()
    expect(g.unityGain().toNumber()).toBe(2)
  })

  it.each(['1e400', '1e600'])('keeps finite payouts for %s crowns', crowns => {
    const g = fixture(crowns, 4)
    const gain = g.unityGain()
    const expected = new Decimal(crowns).div(BAL.ch4.unity.crown).pow(BAL.ch4.unity.pow).mul(1.6).mul(1.5).floor()
    expect(gain.isFinite()).toBe(true)
    expect(gain.eq(expected)).toBe(true)
    expect(g.canUnify()).toBe(true)
  })

  it('awards the preview once, keeps the cycle accounting, and round-trips huge seals', () => {
    const g = fixture('1e600', 4)
    g.state.res.crown = new Decimal(0)
    const preview = g.unityGain()
    expect(g.unify().eq(preview)).toBe(true)
    expect(g.state.res.seal.eq(preview)).toBe(true)
    expect(g.state.life.sealTotal.eq(preview)).toBe(true)
    expect(g.state.life.crownTotal.eq(0)).toBe(true)
    expect(g.unify().eq(0)).toBe(true)
    expect(g.stats.getD('output.mul').isFinite()).toBe(true)
    const back = new Game(deserialize(serialize(g.state)))
    expect(back.state.res.seal.eq(preview)).toBe(true)
    expect(back.state.life.sealTotal.eq(preview)).toBe(true)
    expect(back.stats.getD('output.mul').isFinite()).toBe(true)
  })

  it('keeps the logarithmic lifetime bonus finite past the number range', () => {
    const b = sealBonus(new Decimal('1e400'))
    expect(Number.isFinite(b.output)).toBe(true)
    expect(b.output).toBeCloseTo(1 + 0.15 * 400 * Math.log2(10), 8)
  })

  it('cannot bypass the crown threshold through multipliers', () => {
    const g = fixture(1199, 4)
    expect(g.unityGain().eq(0)).toBe(true)
    expect(g.canUnify()).toBe(false)
  })
})
