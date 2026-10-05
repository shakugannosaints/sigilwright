import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import { PROJECT_PRICES } from './project-prices'
import { BAL } from './balance'
import { curveCost, type CostCurve } from '../../core/economy/cost'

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

// New drawing methods enter through completed engineering work. Previously
// purchased research remains effective; prerequisites govern new purchases only.
// Basic elements arrive across chapter I; refinements then accompany chapter II
// engineering rather than all appearing together at a chapter transition.
for (const [id, chapter, course, level] of [
  ['r.hex', 1, 1, 1], ['r.div6', 1, 1, 1],
  ['r.segment', 1, 2, 1], ['r.symcap', 1, 2, 1], ['r.div12', 1, 2, 1],
  ['r.ray', 1, 3, 1], ['r.star', 1, 3, 1], ['r.precision', 1, 3, 1],
  ['r.div5', 2, 1, 8], ['r.d.interstice', 2, 1, 3], ['r.d.chamber', 2, 1, 16],
  ['r.symcap2', 2, 2, 8], ['r.div7', 2, 2, 8], ['r.d.chain', 2, 2, 16],
  ['r.div16', 2, 3, 8], ['r.junction2', 2, 4, 8], ['r.div10', 2, 4, 8],
  ['r.d.concord', 2, 4, 16], ['r.div24', 2, 6, 8], ['r.d.confluence', 2, 6, 16],
  ['r.d.pent', 3, 1, 3], ['r.ins', 3, 1, 12],
  ['r.d.harmony', 3, 2, 3], ['r.symcap3', 3, 2, 12],
  ['r.d.sub', 3, 3, 3], ['r.ins2', 3, 3, 24],
  ['r.d.pentad', 3, 4, 3], ['r.ins.free', 3, 5, 12],
  ['r.d.nest', 3, 6, 3], ['r.ins3', 3, 7, 12],
  ['r.ins4', 4, 1, 12],
] as const) {
  const r = R.research.must(id)
  r.requiresLevels = { ...r.requiresLevels, [`r.course.${chapter}.${course}`]: level }
}
for (const [id, course] of [
  ['r.rose', 'r.course.4.1'], ['r.cycloid', 'r.course.4.4'],
  ['r.spiral', 'r.course.4.8'], ['r.ley2', 'r.course.5.9'],
] as const) R.research.must(id).requiresLevels = { ...R.research.must(id).requiresLevels, [course]: R.research.must(course).levels! }
for (const [id, course] of [['rw.lines', 'r.course.5.3'], ['rw.lens', 'r.course.5.6']] as const) {
  const u = R.upgrades.must(id), original = u.visible
  u.visible = s => original(s) && ((s.upgrades[id] ?? 0) > 0 || (s.researchLv[course] ?? 0) >= R.research.must(course).levels! || !!s.flags['legacy.economy2'])
}
const depth = R.upgrades.must('a.depth'), depthVisible = depth.visible
depth.visible = s => depthVisible(s) && ((s.upgrades['a.depth'] ?? 0) > 0 || !!s.flags['legacy.economy2'] ||
  (s.researchLv['r.course.3.3'] ?? 0) >= BAL.progression.courses[2].steps)
depth.levelCap = s => !!s.flags['legacy.economy2'] ||
  (s.researchLv['r.course.3.7'] ?? 0) >= BAL.progression.courses[2].steps ? 2 : 1
depth.lockedKey = 'up.a.depth.locked'
