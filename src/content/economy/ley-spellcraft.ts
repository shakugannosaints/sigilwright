import Decimal from 'break_eternity.js'
import { defineResearch, defineStar, defineStat, defineUpgrade, R } from '../../core/registry'

// Register after planar pricing: optional studies use the current paid chapter-V bills.
const bill = (source: string, fraction: number) => Object.fromEntries(Object.entries(R.research.must(source).cost)
  .map(([currency, amount]) => [currency, new Decimal(amount).mul(fraction).toString()]))
for (const [family, prerequisite, source, fraction, col] of [
  ['tangent', 'r.ley', 'r.ley', .15, 8],
  ['orbit', 'r.ley.tangent', 'r.ley2', .25, 9],
  ['junction', 'r.ley.orbit', 'r.ley2', .4, 10],
] as const) defineResearch({
  id: `r.ley.${family}`, nameKey: `rs.ley.${family}`, descKey: `rs.ley.${family}.desc`, icon: family === 'tangent' ? 'segment' : family === 'orbit' ? 'arc' : 'junction',
  branch: 'system', tier: 5, col, row: 14, cost: bill(source, fraction), requires: [prerequisite], unlocks: {},
})

defineStat({ id: 'ley.spellcraft', base: 1 })
for (const family of ['tangent', 'orbit', 'junction']) defineStat({ id: `ley.spellcraft.${family}`, base: 1 })
defineResearch({
  id: 'r.d.ley.spellcraft', nameKey: 'rs.d.ley.spellcraft', descKey: 'rs.d.ley.spellcraft.desc', icon: 'deepen',
  branch: 'deepen', tier: 5, col: 5, row: 5, requires: ['r.ley.junction'], unlocks: {},
  cost: bill('r.ley2', .1), levels: 5, growth: 8,
  modsAt: level => [{ stat: 'ley.spellcraft', op: 'add', value: .04 * level, source: 'r.d.ley.spellcraft' }],
  show: level => ({ cur: `+${4 * level}%`, next: `+${4 * Math.min(5, level + 1)}%` }),
})
const stars = [
  ['tangent', 's5.k', 1010, 420, .15, 's5.lines'],
  ['orbit', 's5.spellcraft.tangent', 1240, 320, .15, 's5.ratio'],
  ['junction', 's5.spellcraft.orbit', 1450, 450, .25, 's5.seal'],
] as const
for (const [family, parent, x, y, value, pricedLike] of stars) defineStar({
  id: `s5.spellcraft.${family}`, nameKey: `star.s5.spellcraft.${family}`, descKey: `star.s5.spellcraft.${family}.desc`,
  sky: 'V', requires: [parent], requiresResearch: [`r.ley.${family}`], x, y,
  cost: Decimal.max(new Decimal(R.stars.must(pricedLike).cost).mul(.6), R.stars.must(parent).cost).toString(),
  mods: [{ stat: `ley.spellcraft.${family}`, op: 'add', value, source: `s5.spellcraft.${family}` }],
})
defineUpgrade({
  id: 'rw.spellcraft', nameKey: 'up.rw.spellcraft', descKey: 'up.rw.spellcraft.desc', icon: 'ley', group: 'rewrite', currency: 'seal',
  baseCost: new Decimal(R.upgrades.must('rw.lines').baseCost).mul(1.5).toString(), growth: 3, max: 3, order: 112,
  visible: s => s.ward >= 5 && s.research.includes('r.ley.tangent'),
  mods: level => [{ stat: 'ley.spellcraft', op: 'add', value: .05 * level, source: 'rw.spellcraft' }],
  show: level => ({ cur: `+${5 * level}%`, next: `+${5 * Math.min(3, level + 1)}%` }),
})
