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
  it('keeps the complete research budget at 3364 ink, with integer independent ink prices', () => {
    const g = available(), totals: Record<string, number> = {}
    for (const study of R.research.all().filter(r => r.branch === 'ink')) {
      let ink = 0
      for (let level = 0; level < (study.levels ?? 1); level++) {
        const bill = cost(g, study.id, level)
        for (const [currency, amount] of Object.entries(bill)) if (currency.startsWith('ink.')) {
          expect(Number.isInteger(amount.toNumber())).toBe(true)
          ink += amount.toNumber()
        }
      }
      totals[study.id] = ink
    }
    expect(totals).toMatchObject({ 'r.ink.extraction': 1099, 'r.ink.efficiency': 377, 'r.ink.power': 444,
      'r.ink.production': 377, 'r.ink.mixer': 40, 'r.ink.similar': 40, 'r.ink.opposite': 80, 'r.ink.processing': 5 })
    expect(totals['r.ink.domains']).toBe(20); expect(totals['r.ink.coordination']).toBe(30)
    expect(totals).toMatchObject({'r.ink.contour':16,'r.ink.closed':30,'r.ink.junctions':60,'r.ink.envelope':35,'r.ink.hierarchy':80,'r.ink.arrays':100,'r.ink.correspondence':120})
    expect(totals).toMatchObject({'r.ink.rooms':31,'r.ink.weaving':70,'r.ink.holeCorrespondence':95,'r.ink.multicentre':215})
    expect(Object.values(totals).reduce((n, x) => n + x, 0)).toBe(3364)
    expect(cost(g, 'r.ink.extraction', 15)['ink.raw'].eq(256)).toBe(true)
    expect(cost(g, 'r.ink.power', 15)['ink.wind'].eq(103)).toBe(true)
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
    expect(g.state.res['ink.fire'].eq(998)).toBe(true)
    expect(g.research('r.ink.power')).toBe(false)
    expect(costBalanceRows(g, g.researchCost('r.ink.power')).filter(r => r.res.startsWith('ink.')).map(r => [r.res, r.need.toNumber()]))
      .toEqual([['ink.earth', 3]])
    g.state.res['ink.earth'] = new Decimal(3)
    g.state.res['ink.water'] = new Decimal(4)
    expect(g.researchBulk('r.ink.power')).toMatchObject({ levels: 2 })
    expect(g.researchN('r.ink.power', 2)).toBe(2)
    expect(g.state.res['ink.earth'].eq(0) && g.state.res['ink.water'].eq(0)).toBe(true)
    expect(Object.keys(g.researchCost('r.ink.power')).filter(k => k.startsWith('ink.'))).toEqual(['ink.wind'])
  })
  it('preserves paid levels through reload and prices the next level without an income forecast', () => {
    const g = available()
    g.state.research.push('r.ink.extraction'); g.state.researchLv['r.ink.extraction'] = 15
    g.state.res['ink.raw'] = new Decimal(300)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.researchLevel('r.ink.extraction')).toBe(15)
    const bill = restored.researchCost('r.ink.extraction')
    expect(bill.mana.div('3e301').sub(1).abs().lt(1e-10)).toBe(true)
    expect(bill.seal.div('1.25e140').sub(1).abs().lt(1e-10)).toBe(true)
    expect(bill['ink.raw'].eq(256)).toBe(true)
    restored.state.upgrades['u.focus'] = 10000; restored.invalidate()
    expect(restored.researchCost('r.ink.extraction')).toEqual(bill)
    expect(restored.research('r.ink.extraction')).toBe(true)
    expect(restored.researchLevel('r.ink.extraction')).toBe(16)
    expect(restored.state.res['ink.raw'].eq(44)).toBe(true)
  })
})
