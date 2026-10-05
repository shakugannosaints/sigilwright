import {
  R, defineResearch, defineResource, defineStar, defineStat, defineTrial, defineUpgrade, defineWardTier,
} from '../../core/registry'
import type { Game } from '../../core/economy/game'
import type { WardRequirement } from '../../core/economy/types'
import { type Modifier } from '../../core/stats/stats'
import { BAL } from './balance'
import { FMT, deepen } from './research'

// Chapter III — ward tier III «Nesting»: the fifth element (aether), pentagons, sub-sigils,
// harmonic ratios, the third constellation, the inner crown ring and three new trials.
const C3 = BAL.ch3
const T3 = 3

// ── Aether ──────────────────────────────────────────────────────
// Kept through reforge; spent on aether upgrades (which are also kept through reforge).
defineResource({ id: 'aether', nameKey: 'res.aether', glyph: '玄', color: '#CFC6F2', kind: 'element', element: 'aether', condense: 0, resetOn: 'ascend' })
defineStat({ id: 'aether.mul', base: 1, nameKey: 'stat.aether' })
defineStat({ id: 'sub.depth', base: 1, nameKey: 'stat.subDepth' })
defineStat({ id: 'sub.economicDepth', base: 1, nameKey: 'stat.subEconomicDepth' })
defineStat({ id: 'sub.full', base: 0 })
defineStat({ id: 'sub.reference', base: 100 })
defineStat({ id: 'sub.power', base: 0 })
defineStat({ id: 'sub.cycles', base: 0 })
defineStat({ id: 'sub.coupling', base: 0 })
defineStat({ id: 'amp.follow', base: 0 })
defineStat({ id: 'keep.skyII', base: 0 })

// ── Ward tier III ───────────────────────────────────────────────
const skyLit = (g: Game, sky: string) => g.state.stars.filter(id => (R.stars.get(id)?.sky ?? 'I') === sky).length
defineWardTier({
  id: 'ward.3', tier: 3, nameKey: 'ward.3', descKey: 'ward.3.desc',
  cost: {},
  requirements: (g): WardRequirement[] => {
    const asc = g.state.life.ascensions
    const crowns = skyLit(g, 'crown')
    const p = g.bestDesignP('generator')
    const fused = ['steam', 'magma', 'thunder', 'dust'].filter(id => g.state.res[id]?.gt(0)).length
    if (g.hasResearch('r.fusion') && fused >= 2) g.state.flags['ability.fusion'] = 1
    const organized = Boolean(g.state.flags['ability.fusion'])
    return [
      { key: 'ward.req.fusion', params: {}, progress: organized ? 1 : 0, ok: organized },
      { key: 'ward.req.ascend', params: { n: C3.ward.ascensions }, progress: Math.min(1, asc / C3.ward.ascensions), ok: asc >= C3.ward.ascensions },
      { key: 'ward.req.crown', params: { n: C3.ward.crownStars }, progress: Math.min(1, crowns / C3.ward.crownStars), ok: crowns >= C3.ward.crownStars },
      { key: 'ward.req.design', params: { p: C3.ward.designP }, progress: Math.min(1, p / C3.ward.designP), ok: p >= C3.ward.designP },
    ]
  },
})

// ── Research (ward tier III) ────────────────────────────────────
const RS = { pent: { insight: 5e10 }, sub: { insight: 2e11, aether: 20 }, symcap3: { insight: 1e12, aether: 100 } }
defineResearch({
  id: 'r.pent', branch: 'form', nameKey: 'rs.pent', descKey: 'rs.pent.desc', flavorKey: 'flavor.rs.pent', icon: 'pent',
  cost: RS.pent, requires: [], unlocks: { prims: ['pent'], rules: ['core.pent'] }, tier: T3, col: 4, row: 0,
})
defineResearch({
  id: 'r.sub', branch: 'form', nameKey: 'rs.sub', descKey: 'rs.sub.desc', flavorKey: 'flavor.rs.sub', icon: 'sub',
  cost: RS.sub, requires: ['r.pent'], unlocks: { prims: ['sub'], rules: ['core.sub'] }, tier: T3, col: 5, row: 0,
})
defineResearch({
  id: 'r.symcap3', branch: 'system', nameKey: 'rs.symcap3', descKey: 'rs.symcap3.desc', icon: 'symcap',
  cost: RS.symcap3, requires: ['r.symcap2'], unlocks: {}, tier: T3, col: 5, row: 1,
  mods: [{ stat: 'symCap', op: 'add', value: 6, source: 'r.symcap3' }],
})
deepen('pent', 'core.pent', 'core.pent.v', FMT.rate, 0, 3, T3)
deepen('harmony', 'st.harmony', 'st.harmony.per', FMT.pct, 1, 3, T3)
deepen('pentad', 'st.pentad', 'st.pentad.mul', FMT.mul, 2, 3, T3)
deepen('nest', 'st.nest', 'st.nest.mul', FMT.mul, 3, 3, T3)
deepen('sub', 'core.sub', 'core.sub.eff', FMT.mul, 4, 3, T3)

// ── Aether upgrades (kept through reforge, reset on ascension) ──
const m = (stat: string, op: Modifier['op'], value: number, source: string): Modifier[] => [{ stat, op, value, source }]
const A = C3.aether
const vis = (s: { ward: number }) => s.ward >= 3
defineUpgrade({
  id: 'a.k', nameKey: 'up.a.k', descKey: 'up.a.k.desc', icon: 'resonance', group: 'aether', currency: 'aether',
  baseCost: A.k.base, growth: A.k.growth, max: A.k.max, order: 90, visible: vis,
  mods: L => (L ? m('k', 'add', A.k.eff * L, 'a.k') : []),
  show: L => ({ cur: `+${Number((A.k.eff * L).toFixed(2))}`, next: `+${Number((A.k.eff * (L + 1)).toFixed(2))}` }),
})
defineUpgrade({
  id: 'a.cap', nameKey: 'up.a.cap', descKey: 'up.a.cap.desc', icon: 'capacity', group: 'aether', currency: 'aether', resetOn: 'never',
  baseCost: A.cap.base, growth: A.cap.growth, max: A.cap.max, order: 91, visible: vis,
  mods: L => (L ? m('capacity', 'add', L, 'a.cap') : []),
  show: L => ({ cur: `+${L}`, next: `+${L + 1}` }),
})
defineUpgrade({
  id: 'a.eff', nameKey: 'up.a.eff', descKey: 'up.a.eff.desc', icon: 'sub', group: 'aether', currency: 'aether', resetOn: 'never',
  baseCost: A.eff.base, growth: A.eff.growth, growth2: A.eff.growth2, max: A.eff.max, order: 92, visible: vis,
  mods: L => m('tune.core.sub.eff', 'mul', 1 + A.eff.eff * Math.min(L, A.eff.max), 'a.eff'),
  show: L => ({ cur: `×${(1 + A.eff.eff * Math.min(L, A.eff.max)).toFixed(2)}`, next: `×${(1 + A.eff.eff * Math.min(L + 1, A.eff.max)).toFixed(2)}` }),
})
defineUpgrade({
  id: 'a.depth', nameKey: 'up.a.depth', descKey: 'up.a.depth.desc', icon: 'nest', group: 'aether', currency: 'aether', resetOn: 'never',
  baseCost: A.depth.base, growth: A.depth.growth, max: A.depth.max, order: 93, visible: vis,
  mods: L => (L ? m('sub.depth', 'add', L, 'a.depth') : []),
  show: L => ({ cur: `${1 + L}`, next: `${2 + L}` }),
})

// ── Third constellation (stardust, ward tier III) ───────────────
const S3 = C3.stars
const sm = (id: string, stat: string, op: Modifier['op'], value: number): Modifier => ({ stat, op, value, source: id })
const star = (id: string, cost: number, requires: string[], x: number, y: number, mods: Modifier[] = []) =>
  defineStar({ id, nameKey: `star.${id}`, descKey: `star.${id}.desc`, cost, requires, x, y, mods, sky: 'III' })
star('s3.aether', S3[0], [], 500, 550, [sm('s3.aether', 'aether.mul', 'mul', 3)])
star('s3.k1', S3[1], ['s3.aether'], 260, 440, [sm('s3.k1', 'k', 'add', 0.05)])
star('s3.sub', S3[2], ['s3.aether'], 740, 440, [sm('s3.sub', 'tune.core.sub.eff', 'mul', 1.5)])
star('s3.cap', S3[3], ['s3.k1'], 160, 300, [sm('s3.cap', 'capacity', 'add', 4)])
star('s3.depth', S3[4], ['s3.sub'], 840, 300, [sm('s3.depth', 'sub.depth', 'add', 1)])
star('s3.fine', S3[5], ['s3.k1', 's3.sub'], 500, 420, [sm('s3.fine', 'precision', 'mul', 0.75)])
star('s3.slot', S3[6], ['s3.cap'], 260, 150, [sm('s3.slot', 'slots', 'add', 1)])
star('s3.sym', S3[7], ['s3.fine'], 500, 270, [sm('s3.sym', 'symCap', 'add', 6)])
star('s3.dust', S3[8], ['s3.depth'], 740, 150, [sm('s3.dust', 'stardust.mul', 'mul', 3)])
star('s3.k2', S3[9], ['s3.slot', 's3.sym'], 400, 90, [sm('s3.k2', 'k', 'add', 0.05)])
star('s3.crown', S3[10], ['s3.sym', 's3.dust'], 600, 90, [sm('s3.crown', 'crown.mul', 'mul', 1.5)])
star('s3.gate', S3[11], ['s3.k2', 's3.crown'], 500, 35, [sm('s3.gate', 'k', 'add', 0.1)])

// ── Inner crown ring (crowns, after the outer ring) ─────────────
const CR = C3.crownStars2
const inner = (i: number): [number, number] => {
  // Entry star sits just above the outer ring's last star (bottom); the ring closes at the top.
  const a = -Math.PI / 2 + Math.PI / 8 + (i * 2 * Math.PI) / 8
  return [500 + 150 * Math.cos(a), 320 - 150 * Math.sin(a) * 0.92]
}
const crown = (id: string, cost: number, requires: string[], i: number, mods: Modifier[] = []) =>
  defineStar({ id, nameKey: `star.${id}`, descKey: `star.${id}.desc`, cost, requires, x: inner(i)[0], y: inner(i)[1], mods, sky: 'crown', tier: 3 })
crown('c2.keep', CR[0], ['c.k2'], 0, [sm('c2.keep', 'keep.skyII', 'add', 1)])
crown('c2.aether', CR[1], ['c2.keep'], 1, [sm('c2.aether', 'aether.mul', 'mul', 3)])
crown('c2.k', CR[2], ['c2.keep'], 7, [sm('c2.k', 'k', 'add', 0.05)])
crown('c2.start', CR[3], ['c2.aether'], 2, [sm('c2.start', 'start.stardust', 'add', 5000)])
crown('c2.cap', CR[4], ['c2.k'], 6, [sm('c2.cap', 'capacity', 'add', 4)])
crown('c2.slot', CR[5], ['c2.start'], 3, [sm('c2.slot', 'slots', 'add', 1)])
crown('c2.crown', CR[6], ['c2.cap'], 5, [sm('c2.crown', 'crown.mul', 'mul', 2)])
crown('c2.k2', CR[7], ['c2.slot', 'c2.crown'], 4, [sm('c2.k2', 'k', 'add', 0.1)])

// ── Trials (ward tier III) ──────────────────────────────────────
const TR = C3.trials
defineTrial({ id: 't.pentad', nameKey: 'trial.pentad', descKey: 'trial.pentad.desc', icon: 'pent', order: 6, tier: T3, prims: ['pent', 'star', 'circle'], kind: 'generator', ref: TR.pentad, reward: { stat: 'aether.mul', coef: 0.5 } })
defineTrial({ id: 't.nest', nameKey: 'trial.nest', descKey: 'trial.nest.desc', icon: 'nest', order: 7, tier: T3, maxShapes: 7, kind: 'generator', ref: TR.nest, reward: { stat: 'tune.core.sub.eff', coef: 0.3 } })
defineTrial({ id: 't.pair', nameKey: 'trial.pair', descKey: 'trial.pair.desc', icon: 'harmony', order: 8, tier: T3, cores: 2, capacity: 6, kind: 'generator', ref: TR.pair, reward: { stat: 'stardust.mul', coef: 0.5 } })
