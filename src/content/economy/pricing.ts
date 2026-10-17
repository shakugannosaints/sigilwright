import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import { PROJECT_PRICES } from './project-prices'
import { BAL } from './balance'
import { PLANAR_PRICES } from './planar-prices'
import { curveCost, type CostCurve } from '../../core/economy/cost'

for (const [sky, prices] of [['II', BAL.v7.sky2], ['III', BAL.v7.sky3], ['IV', BAL.v7.sky4], ['V', BAL.v7.sky5]] as const)
  R.stars.all().filter(s => s.sky === sky && s.id !== 's2.aff').forEach((s, i) => { s.rebuildCost = s.cost; s.cost = prices[i] })
for (const [id, requires] of Object.entries(BAL.v7.starResearch)) R.stars.must(id).requiresResearch = [...requires]
for (const [ids, prices] of [
  [['c.hand', 'c.k', 'c.cap', 'c.keep', 'c.dust', 'c.fused', 'c.insight', 'c.slot', 'c.crown', 'c.k2'], BAL.v8.crownStars],
  [['c2.keep', 'c2.aether', 'c2.k', 'c2.start', 'c2.cap', 'c2.slot', 'c2.crown', 'c2.k2'], BAL.v8.crownStars2],
] as const) ids.forEach((id, i) => {
  const star = R.stars.must(id); star.rebuildCost = star.cost; star.cost = prices[i]
})
for (const [id, rewards] of Object.entries(BAL.v8.starEconomy)) {
  const star = R.stars.must(id)
  star.mods = [...(star.mods ?? []), ...Object.entries(rewards).map(([stat, value]) => ({ stat, op: 'mul' as const, value, source: id }))]
}

/** Apply fixed v3 price profiles after content registration; effects stay untouched. */
for (const u of R.upgrades.all()) {
  const oldQuadratic = Math.log10(u.growth2 ?? 1)
  u.costCurve = { base: u.baseCost, linear: Math.log10(u.growth) + oldQuadratic,
    quadratic: u.max === undefined ? Math.max(2 * oldQuadratic, BAL.v3.upgradeQuadratic) : 2 * oldQuadratic,
    slopes: u.max === undefined ? BAL.v3.upgradeKnots : [] }
}
for (const r of R.research.all()) {
  const course = /^r\.course\.(\d+)\.(\d+)$/.exec(r.id)
  const album = /^r\.album\.(\d+)\.(\d+)$/.exec(r.id)
  const curves: Record<string,CostCurve> = Object.fromEntries(Object.entries(r.cost).map(([currency, base]) => {
    const log = course ? (currency === 'aether' ? BAL.v3.courseAetherLog : BAL.v3.courseLog)[Number(course[1]) - 1]
      : album ? currency === 'aether' ? BAL.v3.albumAetherLog : BAL.v3.albumLog : 0
    if (course || album) {
      const chapter = course ? Number(course[1]) - 1 : 5
      const index = course ? Number(course[2]) - 1 : Number(album![1]) * 3 + Number(album![2]) - 1
      const n = index * (r.levels ?? 1)
      const slope = course ? (currency === 'aether' ? BAL.v3.courseAetherSlope : BAL.v3.courseSlope)[chapter]
        : currency === 'aether' ? BAL.v3.albumAetherSlope : BAL.v3.albumSlope
      const q = course ? BAL.v3.courseQuadratic[chapter] : BAL.v3.albumQuadratic
      const original = course ? BAL.progression.courses[chapter].base : currency === 'aether' ? BAL.ch6.album.researchAether : BAL.ch6.album.researchBase
      const root = currency === 'aether' && course ? BAL.progression.courseAether[(chapter + 1) as 3 | 4 | 5].base : original
      const start = curveCost({ base: new Decimal(root).mul(Decimal.pow(10, log)), linear: slope, quadratic: q }, n)
      return [currency, { base: start, linear: slope + q * n, quadratic: q }]
    }
    return [currency, { base, linear: Math.log10(r.growth ?? 1), quadratic: BAL.v3.researchQuadratic }]
  }))
  for (const [currency, curve] of Object.entries(PROJECT_PRICES[r.id] ?? {})) {
    curves[currency] = { ...curve }
  }
  if (course || album) for (const curve of Object.values(curves))
    curve.base = new Decimal(curve.base).mul(Decimal.pow(10, BAL.v3.projectPriceLog[(r.tier ?? 1) - 1]))
  r.costCurves = curves
}

// Basic drawing methods and drafting aids keep their native prerequisite chains
// and prices: players need them to improve supply before expensive engineering.
// Chapter II drafting capacity now accompanies one-shot workshop abilities.
R.research.must('r.symcap2').requires.push('r.forge.expand')
R.research.must('r.junction2').requires.push('r.matrix.composite')
// Late capabilities now have their own one-shot prerequisites. No retired
// course levels may remain in purchase visibility or completion requirements.
for (const id of ['r.ins2', 'r.symcap3']) R.research.must(id).requires.push('r.sub.depth2')
for (const id of ['r.ins3', 'r.ins.free']) R.research.must(id).requires.push('r.sub.depth2')
for (const [id, base, growth] of [['rw.lines', BAL.v6.lineCost, BAL.v6.lineGrowth], ['rw.lens', BAL.v6.lensCost, 1]] as const) {
  const u = R.upgrades.must(id)
  u.baseCost = base; u.growth = growth
  u.costCurve = { base, linear: Math.log10(growth), quadratic: 0 }
}
for (const [id, cost] of Object.entries({ ...BAL.v7.researchCosts, ...BAL.v8.workshopCosts, ...BAL.v8.researchCosts, ...BAL.v9.researchCosts })) {
  const r = R.research.must(id)
  r.cost = cost; r.costCurves = Object.fromEntries(Object.entries(cost).map(([currency, base]) => [currency, { base, linear: 0 }]))
}
// Replace only stale currency bases. Finite optional research keeps its full
// original growth curve; the shared purchase/queue/UI bill reads this same data.
for (const [id, currencies] of Object.entries({ ...BAL.v11.researchCosts,...PLANAR_PRICES.research })) {
  const r = R.research.must(id)
  r.cost = { ...r.cost, ...currencies }
  for (const [currency, base] of Object.entries(currencies))
    r.costCurves![currency] = { ...r.costCurves![currency], base }
}
for (const [id, cost] of Object.entries(BAL.v11.starCosts)) {
  const star = R.stars.must(id)
  star.rebuildCost ??= star.cost
  star.cost = cost
}
for (const u of R.upgrades.all()) if (u.group === 'law' || u.group === 'crown')
  u.costCurve = { ...u.costCurve!, quadratic: .02 }
for (const [key, base] of Object.entries(BAL.v6.law.base)) {
  const u = R.upgrades.must(`u.law.${key}`)
  u.baseCost = base; u.growth = BAL.v6.law.growth
  u.costCurve = { base, linear: Math.log10(u.growth), quadratic: BAL.v6.law.quadratic }
}
for (const u of R.upgrades.all()) if (u.group === 'rewrite' && !['rw.lines', 'rw.lens', 'rw.depth'].includes(u.id)) {
  u.baseCost = new Decimal(u.baseCost).mul(BAL.v6.rewriteScale)
  u.costCurve = { ...u.costCurve!, base: u.baseCost }
}
