import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R, validateRegistry } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { costBalanceRows } from '../src/core/economy/pin'

const BASICS = ['fire', 'earth', 'water', 'wind']
function available() {
  const g = new Game()
  g.state.flags['ink.0'] = 1
  g.state.research = ['r.ink.foundation', ...BASICS.map(id => `r.ink.${id}`)]
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e500')
  g.invalidate()
  return g
}
function cost(g: Game, id: string, level: number) {
  g.state.researchLv[id] = level
  if (level > 0 && !g.state.research.includes(id)) g.state.research.push(id)
  g.invalidate()
  return g.researchCost(id)
}
describe('fixed ink research bills', () => {
  it('uses independent raw, basic and secondary budgets with integer fixed bills', () => {
    const g = available(), totals: Record<string, number> = {}, materials = { raw: 0, basic: 0, secondary: 0 }
    for (const study of R.research.all().filter(r => r.branch === 'ink')) {
      let ink = 0
      for (let level = 0; level < (study.levels ?? 1); level++) {
        const bill = cost(g, study.id, level)
        for (const [currency, amount] of Object.entries(bill)) if (currency.startsWith('ink.')) {
          expect(Number.isInteger(amount.toNumber())).toBe(true)
          ink += amount.toNumber()
          materials[currency === 'ink.raw' ? 'raw' : BASICS.includes(currency.slice(4)) ? 'basic' : 'secondary'] += amount.toNumber()
        }
      }
      totals[study.id] = ink
    }
    expect(totals).toMatchObject({ 'r.ink.extraction': 2409, 'r.ink.efficiency': 530, 'r.ink.power': 35945,
      'r.ink.production': 23749, 'r.ink.mixer': 400, 'r.ink.similar': 1000, 'r.ink.opposite': 3000, 'r.ink.processing': 5 })
    expect(materials).toEqual({ raw: 3372, basic: 2640, secondary: 90114 })
    expect(cost(g, 'r.ink.extraction', 15)['ink.raw'].eq(844)).toBe(true)
    expect(cost(g, 'r.ink.power', 15)['ink.dust'].eq(11813)).toBe(true)
    expect(validateRegistry()).toEqual([])
  })
  it('rotates actual payments and displayed balances, and stops bulk purchases at the missing color', () => {
    const g = available()
    for (const id of BASICS) g.state.res[`ink.${id}`] = new Decimal(0)
    g.state.res['ink.fire'] = new Decimal(1000)
    const first = g.researchCost('r.ink.power')
    expect(Object.keys(first).filter(k => k.startsWith('ink.'))).toEqual(['ink.fire'])
    expect(g.researchBulk('r.ink.power').levels).toBe(1)
    expect(g.research('r.ink.power')).toBe(true)
    expect(g.state.res['ink.fire'].eq(992)).toBe(true)
    expect(g.research('r.ink.power')).toBe(false)
    expect(costBalanceRows(g, g.researchCost('r.ink.power')).filter(r => r.res.startsWith('ink.')).map(r => [r.res, r.need.toNumber()]))
      .toEqual([['ink.earth', 11]])
    g.state.res['ink.earth'] = new Decimal(11)
    g.state.res['ink.water'] = new Decimal(14)
    expect(g.researchBulk('r.ink.power')).toMatchObject({ levels: 2 })
    expect(g.researchN('r.ink.power', 2)).toBe(2)
    expect(g.state.res['ink.earth'].eq(0) && g.state.res['ink.water'].eq(0)).toBe(true)
    expect(Object.keys(g.researchCost('r.ink.power')).filter(k => k.startsWith('ink.'))).toEqual(['ink.wind'])
  })
  it('preserves paid levels through reload and prices the next level without an income forecast', () => {
    const g = available()
    g.state.research.push('r.ink.extraction'); g.state.researchLv['r.ink.extraction'] = 15
    g.state.res['ink.raw'] = new Decimal(1000)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.researchLevel('r.ink.extraction')).toBe(15)
    const bill = restored.researchCost('r.ink.extraction')
    expect(bill.mana.div('3e306').sub(1).abs().lt(1e-10)).toBe(true)
    expect(bill.seal.div('1.25e141').sub(1).abs().lt(1e-10)).toBe(true)
    expect(bill['ink.raw'].eq(844)).toBe(true)
    restored.state.upgrades['u.focus'] = 10000; restored.invalidate()
    expect(restored.researchCost('r.ink.extraction')).toEqual(bill)
    expect(restored.research('r.ink.extraction')).toBe(true)
    expect(restored.researchLevel('r.ink.extraction')).toBe(16)
    expect(restored.state.res['ink.raw'].eq(156)).toBe(true)
  })
  it('switches repeat investments to secondary ink without accepting basic ink as payment', () => {
    const g = available()
    expect(cost(g, 'r.ink.power', 7)['ink.wind'].eq(51)).toBe(true)
    for (const id of ['steam', 'magma', 'thunder', 'dust']) g.state.res[`ink.${id}`] = new Decimal(0)
    expect(cost(g, 'r.ink.power', 8)['ink.steam'].eq(900)).toBe(true)
    expect(g.research('r.ink.power')).toBe(false)
    g.state.res['ink.steam'] = new Decimal(900)
    expect(g.researchBulk('r.ink.power').levels).toBe(1)
    expect(g.research('r.ink.power')).toBe(true)
    expect(g.state.res['ink.steam'].eq(0)).toBe(true)
    expect(costBalanceRows(g, g.researchCost('r.ink.power')).filter(r => r.res.startsWith('ink.')).map(r => [r.res, r.need.toNumber()]))
      .toEqual([['ink.magma', 1350]])
    expect(cost(g, 'r.ink.production', 3)['ink.wind'].eq(66)).toBe(true)
    expect(cost(g, 'r.ink.production', 4)['ink.steam'].eq(400)).toBe(true)
  })
})
