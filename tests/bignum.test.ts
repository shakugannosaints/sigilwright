import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import '../src/content'
import { Decimal, fmt, fmtMul, fmtQuality, mulText, tidyNums } from '../src/core/math/format'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { computeStat, mulPow } from '../src/core/stats/stats'

/** Every plain number reachable from the state is finite (JSON would write Infinity/NaN as null). */
function finiteNumbers(x: unknown, path = '$', bad: string[] = []): string[] {
  if (typeof x === 'number') { if (!Number.isFinite(x)) bad.push(path) }
  else if (x instanceof Decimal) { if (!x.isFinite() || x.isNan()) bad.push(path) }
  else if (Array.isArray(x)) x.forEach((v, i) => finiteNumbers(v, `${path}[${i}]`, bad))
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) finiteNumbers(v, `${path}.${k}`, bad)
  return bad
}

const endgame = () => new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))

/** Pushes the levelled multipliers of a real end-game save far past the plain-number range. */
function overdrive(g: Game, L: number): Game {
  // This test isolates Decimal integration and manual purchasing from auto-buyers.
  for (const id of Object.keys(g.state.familiars)) g.state.familiars[id] = false
  for (const id of ['u.ink2', 'u.condense', 'u.insight', 'u.ampT', 'f.fire']) g.state.upgrades[id] = L
  g.invalidate('stats')
  return g
}

describe('number formatting at every magnitude', () => {
  it('formats plain, unit, scientific, huge-exponent and layered values', () => {
    expect(fmt(0)).toBe('0')
    expect(fmt(1234)).toBe('1.23e3')
    expect(fmt(1234, 'standard')).toBe('1.23K')
    expect(fmt(12345, 'chinese')).toBe('1.23万')
    expect(fmt(new Decimal('1.5e40'))).toBe('1.5e40')
    expect(fmt(new Decimal('2e308'))).toBe('2e308')
    expect(fmt(new Decimal('3.2e123456'))).toBe('3.2e123456')
    // Beyond a million digits the exponent itself is formatted.
    expect(fmt(new Decimal('1e2500000'))).toBe('e2.5e6')
    expect(fmt(new Decimal('1e2500000'), 'standard')).toBe('10K⁸³³³³³')
    expect(fmt(new Decimal('1e2500000'), 'scientific')).toBe('e2.5e6')
    expect(fmt(new Decimal('ee1e20'))).toMatch(/^ee/)
    expect(fmt(Decimal.dInf)).toBe('∞')
    expect(fmt(Infinity)).toBe('∞')
    expect(fmt(new Decimal('1e400'), 'chinese')).toBe('1万¹⁰⁰')
  })
  it('keeps the selected units past the old cutoff, including the actual paint star price', () => {
    const cost = new Game().starCost('s.paintDust.reference')
    expect(fmt(cost, 'chinese')).toBe('1.2万³⁰')
    expect(fmt(cost, 'standard')).toBe('1.2K⁴⁰')
    expect(fmt(cost, 'scientific')).toBe('1.2e120')
    expect(fmt('1e36', 'chinese')).toBe('1涧')
    expect(fmt('1e40', 'chinese')).toBe('1正')
    expect(fmt('1e44', 'chinese')).toBe('1载')
    expect(fmt('1e36', 'standard')).toBe('1K¹²')
    expect(fmt(99999999, 'chinese')).toBe('1亿')
    expect(fmtMul(cost, 'chinese')).toBe('×1.2万³⁰')
    expect(tidyNums('×1.2e+120', 'chinese')).toBe('×1.2万³⁰')
  })
  it.each(['standard', 'chinese'] as const)('keeps %s grouping for tiny and layered amounts', format => {
    expect(fmtQuality('1e-400', format)).toBe(fmt('1e-400', format))
    expect(fmt('1e-400', format)).not.toMatch(/e|^0$/)
    expect(fmt('ee20', format)).not.toContain('e')
    expect(tidyNums('×1.23e-4', format)).toBe('×0.000123')
  })
  it('multiplier helpers stay exact past 1e308', () => {
    expect(fmtMul(new Decimal('1e500'))).toBe('×1e500')
    expect(mulText(2, 10)).toBe('×1024')
    expect(mulText(10, 400)).toBe('×1e400')
    expect(tidyNums('×1.5e400 and 12345')).toBe('×1.5e400 and 1.23e4')
  })
  it('keeps passive crown resonance finite beyond a native-sized logarithm', () => {
    const g = endgame(); g.state.prestige.crownCycle = new Decimal('ee1000'); g.invalidate()
    expect(g.stats.getD('stardust.mul').isFinite()).toBe(true)
    expect(g.stats.getD('stardust.mul').gt('1e900')).toBe(true)
    expect(g.reforgeGain().isFinite()).toBe(true)
    const after = new Game(deserialize(serialize(g.state)))
    expect(after.stats.getD('stardust.mul').eq(g.stats.getD('stardust.mul'))).toBe(true)
  })
  it('levelled modifiers evaluate in Decimal', () => {
    const r = computeStat({ id: 'x.mul', base: 1 }, mulPow('x.mul', 10, 1000, 'u'))
    expect(r.d.log10().toNumber()).toBeCloseTo(1000, 6)
    expect(r.value).toBe(Infinity)
    expect(mulPow('x.mul', 10, 0, 'u')).toEqual([])
  })
})

describe('economy past the plain-number range', () => {
  it('end-game save as shipped: magnitudes and headroom', () => {
    const g = endgame()
    const lg = g.rate('insight').log10().toNumber()
    expect(g.rate('insight').gt(0)).toBe(true)
    expect(Number.isFinite(lg)).toBe(true)
    // Node-level plain numbers stay in flow units (small), whatever the real magnitude.
    for (const v of Object.values(g.flow.produce)) expect(new Decimal(v).abs().toNumber()).toBeLessThan(1e30)
  })
  it('flows, ticks, purchases, reforge and saves stay exact at ~1e1000', () => {
    const g = overdrive(endgame(), 12000)
    expect(g.stats.getD('output.mul').log10().toNumber()).toBeGreaterThan(308)
    const mana = g.rate('mana')
    const insight = g.rate('insight')
    expect(mana.isFinite() && mana.log10().toNumber() > 400).toBe(true)
    expect(insight.isFinite() && insight.log10().toNumber() > 400).toBe(true)
    for (const v of Object.values(g.flow.produce)) expect(new Decimal(v).isFinite()).toBe(true)
    const m0 = g.state.res.mana
    g.simulate(120)
    expect(g.state.res.mana.gt(m0)).toBe(true)
    expect(g.state.res.mana.log10().toNumber()).toBeGreaterThan(400)
    expect(g.reforgeGain().isFinite()).toBe(true)
    expect(g.reforgeRate().gt(0)).toBe(true)
    // Buying works on Decimal costs (affordable at these amounts).
    const before = g.state.upgrades['u.ink'] ?? 0
    expect(g.buyUpgrade('u.ink')).toBe(true)
    expect(g.state.upgrades['u.ink']).toBe(before + 1)
    // State never holds a non-finite plain number, and a save round-trips exactly.
    expect(finiteNumbers(g.state)).toEqual([])
    const text = serialize(g.state)
    expect(text).not.toMatch(/null|Infinity|NaN/)
    const h = new Game(deserialize(text))
    expect(h.state.res.mana.eq(g.state.res.mana)).toBe(true)
    expect(h.rate('mana').div(g.rate('mana')).toNumber()).toBeCloseTo(1, 9)
    expect(fmt(h.rate('mana'))).toMatch(/^\d(\.\d+)?e\d{3,}$/)
  })
  it('keeps aether on its own scale while elements are astronomically large', () => {
    const g = endgame()
    const a0 = g.rate('aether').toNumber()
    overdrive(g, 4000)
    expect(g.rate('aether').toNumber()).toBeCloseTo(a0, 6)
  })
  it('runs past a hundred thousand digits', () => {
    const g = overdrive(endgame(), 4_000_000)
    expect(g.stats.getD('output.mul').log10().toNumber()).toBeGreaterThan(1e5)
    g.simulate(30)
    expect(g.state.res.mana.isFinite()).toBe(true)
    expect(g.state.res.mana.gt(0)).toBe(true)
    expect(finiteNumbers(g.state)).toEqual([])
    expect(fmt(g.state.res.mana)).not.toMatch(/NaN|Infinity|undefined/)
  })
})
