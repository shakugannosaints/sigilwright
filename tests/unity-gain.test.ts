import Decimal from 'break_eternity.js'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'
import { sealBonus } from '../src/content/economy/chapter4'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { ascendManaCost } from '../src/content/economy/chapter2'

function curveDoc() {
  let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.7, rot: Math.PI / 2 }).doc
  doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: 0.7 }).doc
  doc = addShape(doc, 'arc', { x1: -0.9, y1: 0, x2: 0.9, y2: 0, h: 0.9 }).doc
  return addShape(doc, 'arc', { x1: 0.9, y1: 0, x2: -0.9, y2: 0, h: 0.9 }).doc
}

function realFixture(crowns = 19200) {
  const s = newState()
  s.ward = 5
  s.research = ['r.arc', 'r.ley']
  s.life.crownTotal = new Decimal(crowns)
  const g = new Game(s)
  g.createDesign('流线三角', curveDoc())
  return g
}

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
  it.each([2, 4, 6, 8, 12, 50])('pays the exact integer at a fourth-power crown boundary (%i)', n => {
    const g = fixture(1200 * n ** 4)
    g.state.stars = []
    g.invalidate()
    expect(g.unityGain().toNumber()).toBe(n ** 3)
  })

  it('keeps the crown resonance finite before a huge unity', () => {
    const g = fixture('1e600')
    expect(g.stats.getD('stardust.mul').isFinite()).toBe(true)
    expect(g.stats.result('stardust.mul').parts.find(p => p.source === 'crown')!.value)
      .toBeCloseTo(1 + BAL.ch2.crownLog * 600 * Math.log2(10), 8)
  })

  it('counts curio crowns towards the current unity cycle', () => {
    const g = fixture(1200)
    g.state.run.manaTotal = new Decimal('1e40')
    g.state.stars = ['s2.gate']
    g.invalidate()
    const before = g.state.life.crownTotal
    const amount = g.ascendGain().mul(0.2).floor()
    expect(amount.gt(0)).toBe(true)
    g.grantCurio({ cut: { layer: 'ascend', frac: 0.2 } })
    expect(g.state.res.crown.eq(amount)).toBe(true)
    expect(g.state.life.crownTotal.eq(before.add(amount))).toBe(true)
  })

  it.each([Infinity, NaN])('does not award a non-finite payout from an invalid ley mean (%s)', mean => {
    const g = fixture(2400, mean)
    expect(g.unityGain().eq(0)).toBe(true)
    expect(g.canUnify()).toBe(false)
    expect(g.unify().eq(0)).toBe(true)
  })

  it('the registered unity layer also returns the complete integer payout', () => {
    const g = fixture(2400)
    expect(R.prestige.must('unity').gain(g.state, g.stats).toNumber()).toBe(2)
  })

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

  it.each([['1e400', 400], ['1e600', 600], ['1e1000000', 1000000], ['ee20', 1e20]] as const)
    ('keeps finite payouts for %s crowns', (crowns, exponent) => {
      const g = fixture(crowns, 4)
      const gain = g.unityGain()
      expect(gain.isFinite()).toBe(true)
      // Independent logarithmic check; do not reuse the payout implementation as the oracle.
      const expectedLog = 0.75 * (exponent - Math.log10(1200)) + Math.log10(2.4)
      expect(gain.log10().div(expectedLog).toNumber()).toBeCloseTo(1, 12)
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

  it('checks 900 exact boundaries and adjacent integer crowns without a blanket epsilon', () => {
    const g = fixture(1200)
    g.state.stars = []
    g.invalidate()
    for (let n = 1; n <= 300; n++) {
      const crowns = 1200 * n ** 4
      for (const delta of [-1, 0, 1]) {
        g.state.life.crownTotal = new Decimal(crowns + delta)
        expect(g.unityGain().toNumber(), `n=${n}, delta=${delta}`).toBe(n ** 3 - (delta < 0 ? 1 : 0))
      }
    }
  })

  it('checks 5,760 boundaries across every seal star, rewrite, album and ley combination', () => {
    for (const s4 of [false, true]) for (const s5 of [false, true])
      for (const L of [0, 1, 2]) for (const album of [false, true])
        for (const mean of [1, 4]) for (const leyStar of [false, true]) {
          const g = fixture(1200, mean)
          g.state.stars = [...(s4 ? ['s4.gate'] : []), ...(s5 ? ['s5.gate'] : []), ...(leyStar ? ['s5.seal'] : [])]
          g.state.upgrades['rw.seal'] = L
          if (album) g.state.album = [{ id: 'a', did: 'd', name: 'a', doc: emptyDoc(), P: 100, sig: [], named: [], at: 0 }]
          g.invalidate()
          // The oracle uses the exact rational values of the declared content, independently of stats/pow.
          const numerator = (s4 ? 8n : 1n) * (s5 ? 5n : 1n) * 6n ** BigInt(L) * (album ? 6n : 1n)
            * (mean === 4 ? (leyStar ? 2n : 3n) : 1n)
          const denominator = (s4 ? 5n : 1n) * (s5 ? 2n : 1n) * 5n ** BigInt(L) * (album ? 5n : 1n)
            * (mean === 4 && !leyStar ? 2n : 1n)
          expect(g.stats.get('seal.mul')).toBeCloseTo((s4 ? 1.6 : 1) * (s5 ? 2.5 : 1) * 1.2 ** L * (album ? 1.2 : 1), 10)
          for (let k = 1; k <= 20; k++) {
            const n = 50 * k, crowns = 1200 * n ** 4
            const exact = BigInt(n) ** 3n * numerator
            expect(exact % denominator).toBe(0n)
            const boundary = Number(exact / denominator)
            for (const delta of [-1, 0, 1]) {
              g.state.life.crownTotal = new Decimal(crowns + delta)
              expect(g.unityGain().toNumber(), JSON.stringify({ s4, s5, L, album, mean, leyStar, n, delta }))
                .toBe(boundary - (delta < 0 ? 1 : 0))
            }
          }
        }
  })

  it.each([-1e-9, 0, 1e-9])('respects a fractional crown value next to the boundary (%s)', delta => {
    const g = fixture(19200 + delta)
    g.state.stars = []
    g.invalidate()
    expect(g.unityGain().toNumber()).toBe(delta < 0 ? 7 : 8)
  })

  it.each(['NaN', 'Infinity', '-Infinity', '-1', '0'])('cannot unify with invalid or insufficient crowns (%s)', crowns => {
    const g = fixture(crowns, 4)
    expect(g.unityGain().eq(0)).toBe(true)
    expect(g.canUnify()).toBe(false)
    expect(g.unify().eq(0)).toBe(true)
    expect(g.state.res.seal.eq(0)).toBe(true)
  })

  it('spending and save/load preserve the cycle total and the preview', () => {
    const g = realFixture()
    g.state.res.crown = new Decimal(100)
    const preview = g.unityGain()
    expect(g.lightStar('c.hand')).toBe(true)
    expect(g.state.res.crown.lt(100)).toBe(true)
    expect(g.state.life.crownTotal.eq(19200)).toBe(true)
    expect(g.unityGain().eq(preview)).toBe(true)
    const back = new Game(deserialize(serialize(g.state)))
    expect(back.canUnify()).toBe(true)
    expect(back.unityGain().eq(preview)).toBe(true)
    expect(back.unify().eq(preview)).toBe(true)
  })

  it('awards from the pre-reset multipliers and preserves seal stock, lifetime total and rewrites', () => {
    const g = realFixture(750000)
    g.state.stars = ['s4.gate', 's5.gate', 's5.seal']
    g.state.upgrades['rw.seal'] = 2
    g.state.res.seal = new Decimal(7)
    g.state.life.sealTotal = new Decimal(20)
    g.invalidate()
    const preview = g.unityGain()
    expect(preview.toNumber()).toBe(720)
    let emitted = new Decimal(0)
    g.bus.on('unity', e => { emitted = e.gain })
    expect(g.unify().eq(preview)).toBe(true)
    expect(emitted.eq(preview)).toBe(true)
    expect(g.state.res.seal.eq(7 + 720)).toBe(true)
    expect(g.state.life.sealTotal.eq(20 + 720)).toBe(true)
    expect(g.state.stars).toEqual([])
    expect(g.state.upgrades['rw.seal']).toBe(2)
    expect(g.stats.get('seal.mul')).toBe(1.44)
    expect(ascendManaCost(g.state.life.crownTotal).eq(ascendManaCost(new Decimal(0)))).toBe(true)
    expect(g.unify().eq(0)).toBe(true)
    g.state.life.crownTotal = new Decimal(750000)
    g.invalidate()
    expect(g.unityGain().toNumber()).toBe(180)
    expect(g.unify().toNumber()).toBe(180)
    expect(g.state.life.unities).toBe(2)
    expect(g.state.life.sealTotal.toNumber()).toBe(920)
  })

  it('spending seals strengthens the next unity without reducing the lifetime output bonus', () => {
    const g = realFixture()
    g.state.life.unities = 1
    g.state.res.seal = new Decimal(10)
    g.state.life.sealTotal = new Decimal(10)
    g.invalidate()
    const bonus = g.stats.get('output.mul')
    expect(g.buyUpgrade('rw.seal')).toBe(true)
    expect(g.state.life.sealTotal.toNumber()).toBe(10)
    expect(g.state.res.seal.toNumber()).toBe(8)
    expect(g.stats.get('output.mul')).toBe(bonus)
    expect(g.unityGain().toNumber()).toBe(9)
  })

  it('blocks real designs until ward, available curves and quality conditions are met', () => {
    const g = realFixture()
    expect(g.bestCurveP()).toBeGreaterThan(1)
    expect(g.canUnify()).toBe(true)
    g.state.ward = 3; g.invalidate()
    expect(g.canUnify()).toBe(false)
    g.state.ward = 4; g.state.research = []; g.invalidate()
    expect(g.canUnify()).toBe(false)
    g.state.research = ['r.arc']; g.invalidate()
    expect(g.canUnify()).toBe(true)
    const id = g.state.designOrder[0]
    g.saveDesign(id, { ...curveDoc(), shapes: curveDoc().shapes.filter(s => s.seq !== 4) }, '单一装饰曲线')
    expect(g.canUnify()).toBe(false)
    expect(g.unify().eq(0)).toBe(true)
  })

  it('uses the geometric mean of active generators and responds to graph, ley and star changes', () => {
    const g = realFixture(750000), did = g.state.designOrder[0]
    g.state.stars = ['s.slot', 's2.slot', 's3.slot', 's4.slot']
    g.invalidate()
    const ids = Array.from({ length: 4 }, (_, i) => g.addNode('sigil', i * 100, 0, did)!)
    expect(ids.every(Boolean)).toBe(true)
    const pos = Object.fromEntries(ids.map((id, i) => [id, { x: i < 3 ? -0.5 + i * 0.5 : 0, y: i < 3 ? 0 : 0.7 }]))
    pos.n1 = { x: 0.8, y: 0.4 }
    g.setLey({ pos, lines: [{ id: 'l', a: { x: -0.9, y: 0 }, b: { x: 0.9, y: 0 } }] })
    expect(g.leyPoints().filter(p => p.gen)).toHaveLength(4)
    expect(g.ley().mean).toBeCloseTo(1.4 ** 0.75, 10)
    const f = 1 + 0.25 * 0.75 * Math.log2(1.4)
    expect(g.leySealFactor()).toBeCloseTo(f, 10)
    expect(g.unityGain().toNumber()).toBe(Math.floor(125 * f))
    g.state.stars.push('s5.seal'); g.invalidate()
    expect(g.leySealFactor()).toBeCloseTo(1 + 0.5 * 0.75 * Math.log2(1.4), 10)
    const boosted = g.unityGain()
    expect(boosted.gt(125)).toBe(true)
    g.setLey({ pos, lines: [] })
    expect(g.leySealFactor()).toBe(1)
    expect(g.unityGain().toNumber()).toBe(125)
    g.state.research = ['r.arc']; g.invalidate()
    expect(g.leyOpen()).toBe(false)
    expect(g.leySealFactor()).toBe(1)
  })

  it('settles a first ley crown discovery before previewing unity and rewards it only once', () => {
    const s = deserialize(readFileSync('tests/fixtures/sim/ch4_120h.txt', 'utf8'))
    s.ward = 5; s.research.push('r.ley')
    s.life.crownTotal = new Decimal(1200)
    s.run.manaTotal = new Decimal('1e100')
    const g = new Game(s)
    g.createDesign('流线三角', curveDoc())
    const pts = g.leyPoints().slice(0, 6)
    const A = { x: -0.6, y: -0.4 }, B = { x: 0.6, y: -0.4 }, C = { x: 0, y: 0.6 }
    const at = [A, B, C, { x: 0, y: -0.4 }, { x: 0.3, y: 0.1 }, { x: -0.3, y: 0.1 }]
    const pos = Object.fromEntries(pts.map((p, i) => [p.id, at[i]]))
    const crowns = g.ascendGain().mul(BAL.curio.ltrio.cut.frac).floor()
    expect(crowns.gt(0)).toBe(true)
    g.setLey({ pos, lines: [{ id: 'a', a: A, b: B }, { id: 'b', a: B, b: C }, { id: 'c', a: C, b: A }] })
    const preview = g.unityGain()
    expect(g.state.flags['ley.c.ltrio']).toBe(1)
    expect(g.state.life.crownTotal.eq(new Decimal(1200).add(crowns))).toBe(true)
    expect(g.canUnify()).toBe(true)
    expect(g.unityGain().eq(preview)).toBe(true)
    expect(g.state.life.crownTotal.eq(new Decimal(1200).add(crowns))).toBe(true)
    expect(g.unify().eq(preview)).toBe(true)
  })

  it('reproduces 3,980 → 5,430 crowns and 25 → 6 seals when ascension removes seal stars', () => {
    const g = fixture(3980, 2 ** 1.2)
    g.state.stars = ['s2.gate', 's4.gate', 's5.gate', 's5.seal']
    g.state.upgrades['rw.seal'] = 1
    g.state.album = [{ id: 'a', did: 'd', name: 'a', doc: emptyDoc(), P: 10 ** 3.5, sig: [], named: [], at: 0 }]
    g.invalidate()
    const baseCrowns = Math.ceil(1450 / g.crownCurveFactor())
    const surplus = ((baseCrowns + 0.5) / g.stats.get('crown.mul')) ** (1 / BAL.ch2.ascend.pow)
      - Math.log10(BAL.ch2.ascend.threshold) + BAL.ch2.ascend.offset
    g.state.run.manaTotal = ascendManaCost(g.state.life.crownTotal).mul(Decimal.pow(10, surplus))
    expect(g.ascendGain().toNumber()).toBe(1450)
    expect(g.unityGain().toNumber()).toBe(25)
    expect(g.stats.get('seal.mul')).toBeCloseTo(6.48, 10)
    expect(g.leySealFactor()).toBeCloseTo(1.6, 10)
    expect(g.ascend().toNumber()).toBe(1450)
    expect(g.state.life.crownTotal.toNumber()).toBe(5430)
    expect(g.state.upgrades['rw.seal']).toBe(1)
    expect(g.state.album[0].P).toBe(10 ** 3.5)
    expect(g.ley().mean).toBe(2 ** 1.2)
    expect(g.state.stars).not.toContain('s4.gate')
    expect(g.state.stars).not.toContain('s5.gate')
    expect(g.stats.get('seal.mul')).toBeCloseTo(1.62, 10)
    expect(g.leySealFactor()).toBeCloseTo(1.3, 10)
    expect(g.unityGain().toNumber()).toBe(6)
    g.state.stars.push('s4.gate', 's5.gate', 's5.seal'); g.invalidate()
    expect(g.unityGain().toNumber()).toBe(32)
  })

  it('is monotone across the reported crown range when every effective multiplier stays fixed', () => {
    for (const mean of [1, 2 ** 1.2, 4]) {
      const g = fixture(3980, mean)
      g.state.stars.push('s5.gate', 's5.seal')
      g.state.upgrades['rw.seal'] = 2
      g.invalidate()
      let previous = new Decimal(0)
      for (let crowns = 3980; crowns <= 5430; crowns++) {
        g.state.life.crownTotal = new Decimal(crowns)
        const gain = g.unityGain()
        expect(gain.gte(previous), `mean=${mean}, crowns=${crowns}`).toBe(true)
        previous = gain
      }
    }
  })

  it('rebuys all stars and ley research through real purchases across four saved unity cycles without a 25-seal cap', () => {
    let g = realFixture(0)
    g.state.life.unities = 1
    g.state.res.seal = new Decimal(100)
    g.state.life.sealTotal = new Decimal(100)
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.invalidate()
    expect(g.buyUpgradeN('rw.seal', 2)).toBe(2)
    const restore = () => {
      // Provision test purchase currencies; no changes to the cycle's earned-crown ledger.
      g.state.res.stardust = new Decimal('1e120')
      g.state.res.insight = new Decimal('1e120')
      g.state.res.crown = g.state.res.crown.max(10000)
      for (const s of R.stars.all()) if (!g.state.stars.includes(s.id)) expect(g.lightStar(s.id), s.id).toBe(true)
      for (const r of R.research.all().filter(r => r.id.startsWith('r.d.ley.')))
        while (!g.researchMaxed(r.id)) expect(g.research(r.id), r.id).toBe(true)
    }
    restore()
    const did = g.state.designOrder[0]
    const ids = Array.from({ length: 4 }, (_, i) => g.addNode('sigil', i * 100, 0, did)!)
    expect(ids.every(Boolean)).toBe(true)
    const pos = Object.fromEntries(ids.map((id, i) => [id, { x: i < 3 ? -0.5 + i * 0.5 : 0, y: i < 3 ? 0 : 0.7 }]))
    pos.n1 = { x: 0.8, y: 0.4 }
    g.setLey({ pos, lines: [{ id: 'l', a: { x: -0.9, y: 0 }, b: { x: 0.9, y: 0 } }] })
    const mul = g.stats.get('seal.mul'), ley = g.leySealFactor()
    let previous = new Decimal(0)
    for (const target of [3980, 5430, 12000, 1000000]) {
      restore()
      // Produce a real ascension near this target, using the actual mana price and crown multipliers.
      const base = Math.ceil(target / g.crownCurveFactor())
      const surplus = ((base + 0.5) / g.stats.get('crown.mul')) ** (1 / BAL.ch2.ascend.pow)
        - Math.log10(BAL.ch2.ascend.threshold) + BAL.ch2.ascend.offset
      g.state.run.manaTotal = ascendManaCost(g.state.life.crownTotal).mul(Decimal.pow(10, surplus))
      const crowns = g.ascend()
      expect(crowns.gt(0)).toBe(true)
      expect(g.state.life.crownTotal.eq(crowns)).toBe(true)
      restore()
      expect(g.stats.get('seal.mul')).toBe(mul)
      expect(g.leySealFactor()).toBe(ley)
      const preview = g.unityGain()
      expect(preview.toNumber()).toBe(Math.floor((crowns.toNumber() / 1200) ** 0.75 * mul * ley))
      expect(preview.gt(previous)).toBe(true)
      const seals = g.state.res.seal, total = g.state.life.sealTotal
      expect(g.unify().eq(preview)).toBe(true)
      expect(g.state.res.seal.eq(seals.add(preview))).toBe(true)
      expect(g.state.life.sealTotal.eq(total.add(preview))).toBe(true)
      expect(g.state.life.crownTotal.eq(0)).toBe(true)
      expect(g.unityGain().eq(0)).toBe(true)
      previous = preview
      g = new Game(deserialize(serialize(g.state)))
    }
    expect(previous.gt(25)).toBe(true)
    expect(g.state.life.unities).toBe(5)
  })
})
