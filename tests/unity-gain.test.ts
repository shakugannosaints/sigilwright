import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { powerGain } from '../src/core/math/powerGain'
import { createSubarraySample } from '../src/content/economy/subarray-samples'

function fixture(crowns: number | string = '1e14', real = false) {
  const g = new Game(); g.state.ward = 5
  g.state.research = ['r.arc', 'r.ley', 'r.sub']; g.state.stars = ['s2.gate']
  g.state.prestige.crownCycle = new Decimal(crowns); g.state.life.crownTotal = new Decimal(crowns)
  if (real) createSubarraySample(g, 'curve')
  else g.bestCurveP = () => BAL.ch4.unity.designP + 1
  g.invalidate(); return g
}

describe('unity from actual crown production', () => {
  it.each([1, 2, 4, 8, 12, 50])('settles a fourth-power ledger boundary (%i)', n => {
    expect(fixture(new Decimal(BAL.v5.prestige.sealDiv).mul(n ** 4).toString()).unityGain().eq(n ** 3)).toBe(true)
  })
  it('retains 900 exact and adjacent integer checks in the shared power arithmetic', () => {
    for (let n = 1; n <= 300; n++) for (const delta of [-1, 0, 1])
      expect(powerGain(new Decimal(1200 * n ** 4 + delta), 1200, .75, []).toNumber()).toBe(n ** 3 - (delta < 0 ? 1 : 0))
  })
  it('retains rational multiplier boundary checks without an epsilon reward', () => {
    for (const mul of [1, 1.2, 1.6, 2.4, 4]) for (let n = 10; n <= 200; n += 10) for (const delta of [-1, 0, 1])
      expect(powerGain(new Decimal(1200 * n ** 4 + delta), 1200, .75, [new Decimal(mul)]).toNumber()).toBe(n ** 3 * mul - (delta < 0 ? 1 : 0))
  })
  it.each(['1e400', '1e600', '1e1000000', 'ee20'])('keeps a finite payout beyond native range (%s)', crowns => {
    const g = fixture(crowns), gain = g.unityGain(), log = new Decimal(crowns).log10().sub(12).mul(.75)
    expect(gain.isFinite()).toBe(true); expect(gain.log10().div(log).toNumber()).toBeCloseTo(1, 12)
    expect(gain.lt(new Decimal(crowns).div('1e12'))).toBe(true); expect(g.canUnify()).toBe(true)
  })
  it.each(['NaN', 'Infinity', '-Infinity', '-1', '0', '999999999999'])('does not pay from invalid or insufficient production (%s)', crowns => {
    const g = fixture(crowns); expect(g.unityGain().eq(0)).toBe(true); expect(g.unify().eq(0)).toBe(true)
  })
  it('keeps the preview when spending crowns and saving, and pays it once', () => {
    const g = fixture('1e14', true); g.state.res.crown = new Decimal(100)
    const preview = g.unityGain(); expect(g.lightStar('c.hand')).toBe(true); expect(g.unityGain().eq(preview)).toBe(true)
    const back = new Game(deserialize(serialize(g.state)))
    expect(back.canUnify()).toBe(true); expect(back.unify().eq(preview)).toBe(true)
    expect(back.state.prestige.crownCycle.eq(0)).toBe(true); expect(back.state.life.crownTotal.eq('1e14')).toBe(true)
    expect(back.state.life.sealTotal.eq(preview)).toBe(true); expect(back.unify().eq(0)).toBe(true)
    expect(new Game(deserialize(serialize(back.state))).state.res.seal.eq(preview)).toBe(true)
  })
  it('applies seal stars, rewrites and ley upstream through real dust and crowns', () => {
    for (const stars of [[], ['s4.gate'], ['s4.gate', 's5.gate']]) for (const rewrite of [0, 1, 2]) for (const mean of [1, 4]) {
      const g = fixture(0); g.state.stars.push(...stars); g.state.upgrades['rw.seal'] = rewrite
      g.state.run.manaTotal = new Decimal('1e100'); g.invalidate()
      const ley = g.ley(); g.ley = () => ({ ...ley, mean })
      // Independent log-chain oracle, including the location of every factor.
      const dustLog = .5 * (100 - 7) + g.stats.getD('stardust.mul').log10().toNumber()
        + 2 * g.stats.getD('crown.mul').log10().toNumber() + 8 / 3 * g.stats.getD('seal.mul').log10().toNumber()
        + 2 * Math.log10(g.crownCurveFactor()) + 8 / 3 * Math.log10(g.leySealFactor())
      const crownLog = .5 * (dustLog - 6), sealLog = .75 * (crownLog - 12)
      expect(g.reforgeGain().log10().toNumber()).toBeCloseTo(dustLog, 10)
      expect(g.ascendGain().log10().toNumber()).toBeCloseTo(crownLog, 10)
      expect(g.unityGain().eq(new Decimal(10).pow(sealLog).floor())).toBe(true)
      expect(R.prestige.must('unity').gain(g.state, g.stats, g.crystallizationFactor()).eq(g.unityGain())).toBe(true)
    }
  })
  it('does not multiply previously crystallized crown rights again after buying a rewrite', () => {
    const g = fixture('1e14'); g.state.life.unities = 1; g.state.res.seal = g.upgradeCost('rw.seal')
    const previous = g.unityGain(); expect(g.buyUpgrade('rw.seal')).toBe(true); expect(g.unityGain().eq(previous)).toBe(true)
    g.state.run.manaTotal = new Decimal('1e100'); g.invalidate(); const boosted = g.unityGain()
    g.state.upgrades['rw.seal'] = 0; g.invalidate(); expect(boosted.gt(g.unityGain())).toBe(true)
  })
  it('preserves accrued unity value and rewrites through an intermediate ascension', () => {
    const g = fixture('1e14'); g.state.run.manaTotal = new Decimal('1e100')
    g.state.stars.push('s4.gate', 's5.gate'); g.state.upgrades['rw.seal'] = 1; g.invalidate()
    const preview = g.unityGain(), crowns = g.ascendGain(); expect(g.ascend().eq(crowns)).toBe(true)
    expect(g.unityGain().eq(preview)).toBe(true); expect(g.state.stars).toContain('s4.gate'); expect(g.state.stars).toContain('s5.gate')
    expect(g.state.upgrades['rw.seal']).toBe(1)
  })
  it('only accepts genuinely contributing available curves at the proper chapter', () => {
    const g = fixture('1e14', true); expect(g.canUnify()).toBe(true)
    g.state.ward = 3; g.invalidate(); expect(g.canUnify()).toBe(false)
    g.state.ward = 4; g.state.research = []; g.invalidate(); expect(g.canUnify()).toBe(false)
    g.state.research = ['r.arc', 'r.sub']; g.invalidate(); expect(g.canUnify()).toBe(true)
    for (const id of g.state.designOrder) g.saveDesign(id, addShape(emptyDoc(), 'arc', { x1: -.9, y1: 0, x2: .9, y2: 0, h: .9 }).doc)
    expect(g.canUnify()).toBe(false)
  })
  it('settles four increasing real cycles with the shared inverse and no repeated payout', () => {
    let g = fixture(0, true), previous = new Decimal(0), lifetime = new Decimal(0)
    for (const target of [2, 8, 27, 64]) {
      g.state.stars.push('s2.gate'); g.invalidate()
      const mana = R.prestige.must('unity').amountForGain!(g.state, g.stats, new Decimal(target), g.crystallizationFactor())
      g.state.run.manaTotal = mana.mul(1.000001)
      const crowns = g.ascendGain(), dust = g.reforgeGain(), preview = g.unityGain()
      expect(preview.gte(target)).toBe(true); expect(preview.gt(previous)).toBe(true)
      expect(dust.gte(crowns.mul(1e6))).toBe(true); expect(crowns.gte(preview.mul(1e12))).toBe(true)
      expect(g.unify().eq(preview)).toBe(true); lifetime = lifetime.add(preview)
      expect(g.state.life.sealTotal.eq(lifetime)).toBe(true); expect(g.unityGain().eq(0)).toBe(true); previous = preview
      g = new Game(deserialize(serialize(g.state)))
    }
    expect(g.state.life.unities).toBe(4)
  })
})
