import Decimal from 'break_eternity.js'
import {
  R, definePrestigeLayer, defineResearch, defineResource, defineStar, defineStat, defineTrial, defineUpgrade, defineWardTier,
} from '../../core/registry'
import { Game } from '../../core/economy/game'
import { newRun } from '../../core/economy/state'
import type { WardRequirement } from '../../core/economy/types'
import type { Modifier } from '../../core/stats/stats'
import { powerGain } from '../../core/math/powerGain'
import { BAL } from './balance'
import { FMT, deepen } from './research'

// Chapter IV — ward tier IV «Curves»: arcs, roses, hypocycloids and the golden spiral; the fourth
// constellation; and Unity, the third reset, which pays seals spent on permanent rule rewrites.
const C4 = BAL.ch4
const T4 = 4

// ── Seals ───────────────────────────────────────────────────────
defineResource({ id: 'seal', nameKey: 'res.seal', glyph: '印', color: '#E9D7B0', kind: 'prestige', resetOn: 'never' })
defineStat({ id: 'seal.mul', base: 1, nameKey: 'stat.seal' })
defineStat({ id: 'unity.designP', base: C4.unity.designP })
defineStat({ id: 'keep.unity.skyI', base: 0 })
defineStat({ id: 'crown.curveDiv', base: C4.crownCurveDiv })
defineStat({ id: 'crown.curveBonus', base: C4.crownCurveBonus })
defineStat({ id: 'precision.keep', base: 0 })

// ── Ward tier IV ────────────────────────────────────────────────
defineWardTier({
  id: 'ward.4', tier: 4, nameKey: 'ward.4', descKey: 'ward.4.desc',
  cost: {},
  requirements: (g): WardRequirement[] => {
    const crowns = g.state.life.crownTotal.toNumber()
    const p = g.bestNestedP()
    return [
      { key: 'ward.req.crownTotal', params: { n: C4.ward.crownTotal }, progress: Math.min(1, crowns / C4.ward.crownTotal), ok: crowns >= C4.ward.crownTotal },
      { key: 'ward.req.nested', params: { p: C4.ward.designP }, progress: Math.min(1, p / C4.ward.designP), ok: p >= C4.ward.designP },
    ]
  },
})

// ── Research (ward tier IV) ─────────────────────────────────────
const RS = C4.research
defineResearch({
  id: 'r.arc', branch: 'form', nameKey: 'rs.arc', descKey: 'rs.arc.desc', flavorKey: 'flavor.rs.arc', icon: 'arc',
  cost: RS.arc, requires: [], unlocks: { prims: ['arc'], rules: ['st.stream', 'st.width'] }, tier: T4, col: 6, row: 0,
})
defineResearch({
  id: 'r.rose', branch: 'form', nameKey: 'rs.rose', descKey: 'rs.rose.desc', flavorKey: 'flavor.rs.rose', icon: 'rose',
  cost: RS.rose, requires: ['r.arc'], unlocks: { prims: ['rose'], rules: ['st.petal'] }, tier: T4, col: 7, row: 0,
})
defineResearch({
  id: 'r.cycloid', branch: 'form', nameKey: 'rs.cycloid', descKey: 'rs.cycloid.desc', flavorKey: 'flavor.rs.cycloid', icon: 'cycloid',
  cost: RS.cycloid, requires: ['r.rose'], unlocks: { prims: ['cycloid'], rules: ['st.lock'] }, tier: T4, col: 6, row: 1,
})
defineResearch({
  id: 'r.spiral', branch: 'form', nameKey: 'rs.spiral', descKey: 'rs.spiral.desc', flavorKey: 'flavor.rs.spiral', icon: 'spiral',
  cost: RS.spiral, requires: ['r.cycloid'], unlocks: { prims: ['spiral'], rules: ['st.growth'] }, tier: T4, col: 7, row: 1,
})
deepen('stream', 'st.stream', 'st.stream.per', FMT.pct, 0, 4, T4)
deepen('width', 'st.width', 'st.width.mul', FMT.mul, 1, 4, T4)
deepen('petal', 'st.petal', 'st.petal.mul', FMT.mul, 2, 4, T4)
deepen('lock', 'st.lock', 'st.lock.per', FMT.pct, 3, 4, T4)
deepen('growth', 'st.growth', 'st.growth.per', FMT.pct, 4, 4, T4)

// ── Fourth constellation (stardust, ward tier IV) ───────────────
const S4 = C4.stars
const sm = (id: string, stat: string, op: Modifier['op'], value: number): Modifier => ({ stat, op, value, source: id })
const star = (id: string, cost: number, requires: string[], x: number, y: number, mods: Modifier[] = []) =>
  defineStar({ id, nameKey: `star.${id}`, descKey: `star.${id}.desc`, cost, requires, x, y, mods, sky: 'IV' })
star('s4.arc', S4[0], [], 500, 300, [sm('s4.arc', 'tune.st.stream.per', 'add', 0.2)])
star('s4.k1', S4[1], ['s4.arc'], 350, 320, [sm('s4.k1', 'k', 'add', 0.06)])
star('s4.petal', S4[2], ['s4.arc'], 650, 280, [sm('s4.petal', 'tune.st.petal.mul', 'mul', 1.2)])
star('s4.cap', S4[3], ['s4.k1'], 250, 430, [sm('s4.cap', 'capacity', 'add', 6)])
star('s4.lock', S4[4], ['s4.petal'], 770, 180, [sm('s4.lock', 'tune.st.lock.per', 'add', 0.1)])
star('s4.fine', S4[5], ['s4.k1', 's4.petal'], 500, 410, [sm('s4.fine', 'precision', 'mul', 0.7)])
star('s4.slot', S4[6], ['s4.cap'], 380, 530, [sm('s4.slot', 'slots', 'add', 1)])
star('s4.width', S4[7], ['s4.fine'], 650, 460, [sm('s4.width', 'tune.st.width.mul', 'mul', 1.25)])
// Redistribute IV/V rewards without increasing their combined multiplier.
star('s4.crown', S4[8], ['s4.lock'], 620, 70, [sm('s4.crown', 'crown.mul', 'mul', 1.6)])
star('s4.growth', S4[9], ['s4.slot', 's4.width'], 700, 540, [sm('s4.growth', 'tune.st.growth.per', 'add', 0.1)])
star('s4.dust', S4[10], ['s4.width', 's4.crown'], 850, 400, [sm('s4.dust', 'stardust.mul', 'mul', 4)])
star('s4.gate', S4[11], ['s4.growth', 's4.dust'], 880, 210, [sm('s4.gate', 'seal.mul', 'mul', 1.6)])

// ── Unity (third reset) ─────────────────────────────────────────
// Clears the whole ascension layer (crowns, charts, upgrades, stardust, aether) and keeps research,
// rules, techniques, designs, trials, ward tier and rewrites. Seals scale with the crowns of the cycle.
const U = C4.unity
definePrestigeLayer({
  id: 'unity',
  nameKey: 'unity.name',
  currency: 'seal',
  canReset: s => s.ward >= 4 && s.life.crownTotal.gte(U.crown),
  gain: (s, stats, factor = 1) => {
    const seal = stats.result('seal.mul')
    // Preserve the individual decimal multipliers for exact integer-boundary comparisons.
    const factors = seal.parts.every(p => p.op === 'mul')
      ? [new Decimal(seal.base), ...seal.parts.map(p => p.d)] : [seal.d]
    return powerGain(s.life.crownTotal, U.crown, U.pow, [...factors, new Decimal(factor)])
  },
  apply: (s, stats) => {
    const keepI = stats.get('keep.unity.skyI') > 0
    for (const r of R.resources.all()) if (r.id !== 'seal') s.res[r.id] = new Decimal(0)
    s.upgrades = Object.fromEntries(Object.entries(s.upgrades).filter(([id]) => R.upgrades.get(id)?.group === 'rewrite'))
    s.stars = s.stars.filter(id => keepI && (R.stars.get(id)?.sky ?? 'I') === 'I')
    s.research = s.research.filter(id => R.research.get(id)?.branch !== 'deepen')
    s.researchLv = {}
    s.life.crownTotal = new Decimal(0)
    s.run = newRun()
  },
})

/** Every seal ever earned strengthens every later cycle. */
// Logarithmic in seals: matches the linear form near a dozen seals and keeps unity cycles from compounding.
export const sealBonus = (seals: number | Decimal) => {
  const l = new Decimal(seals).mul(C4.sealMul).add(1).log2().toNumber()
  return { output: 1 + 0.15 * l, dust: 1, crown: 1 }
}
Game.modHooks.push(g => {
  const n = g.state.life.sealTotal ?? new Decimal(0)
  if (n.lte(0)) return []
  const b = sealBonus(n)
  return [
    { stat: 'output.mul', op: 'mul', value: b.output, source: 'seal' },
    { stat: 'stardust.mul', op: 'mul', value: b.dust, source: 'seal' },
    { stat: 'crown.mul', op: 'mul', value: b.crown, source: 'seal' },
  ]
})

// ── Rule rewrites (seals; permanent) ────────────────────────────
const m = (stat: string, op: Modifier['op'], value: number, source: string): Modifier[] => [{ stat, op, value, source }]
const vis = (s: { life: { unities: number } }) => s.life.unities > 0
const rewrite = (id: string, icon: string, cost: number, mods: (L: number) => Modifier[], show: (L: number) => { cur: string; next: string }, max = 1, growth = 1, order = 0) =>
  defineUpgrade({ id, nameKey: `up.${id}`, descKey: `up.${id}.desc`, icon, group: 'rewrite', currency: 'seal', baseCost: cost, growth, max, order: 100 + order, visible: vis, mods, show })
const flag = (L: number) => ({ cur: L ? '✓' : '—', next: '✓' })
rewrite('rw.harmony', 'harmony', 1, L => (L ? m('tune.rw.harmony', 'add', 1, 'rw.harmony') : []), flag, 1, 1, 0)
rewrite('rw.echo', 'ring', 1, L => (L ? m('tune.st.echo.decay', 'add', 0.1, 'rw.echo') : []), L => ({ cur: L ? '0.7' : '0.6', next: '0.7' }), 1, 1, 1)
rewrite('rw.k', 'resonance', 1, L => (L ? m('k', 'add', 0.05 * L, 'rw.k') : []), L => ({ cur: `+${(0.05 * L).toFixed(2)}`, next: `+${(0.05 * (L + 1)).toFixed(2)}` }), 3, 2, 2)
rewrite('rw.cap', 'capacity', 1, L => (L ? m('capacity', 'add', 4 * L, 'rw.cap') : []), L => ({ cur: `+${4 * L}`, next: `+${4 * (L + 1)}` }), 3, 2, 3)
rewrite('rw.petal', 'rose', 2, L => (L ? m('tune.rw.petal', 'add', 1, 'rw.petal') : []), L => ({ cur: L ? '2' : '1', next: '2' }), 1, 1, 4)
rewrite('rw.lock', 'cycloid', 2, L => (L ? m('tune.rw.lock', 'add', 1, 'rw.lock') : []), flag, 1, 1, 5)
rewrite('rw.keep', 'star', 2, L => (L ? m('keep.unity.skyI', 'add', 1, 'rw.keep') : []), flag, 1, 1, 6)
// «恒精»: shown once the player has been through unity twice; priced so it lands after several rebuilds.
defineUpgrade({ id: 'rw.fine', nameKey: 'up.rw.fine', descKey: 'up.rw.fine.desc', icon: 'precision', group: 'rewrite', currency: 'seal', baseCost: C4.fineCost, growth: 1, max: 1, order: 107, visible: s => s.life.unities >= 2, mods: L => (L ? m('precision.keep', 'add', 1, 'rw.fine') : []), show: flag })
rewrite('rw.seal', 'seal', 2, L => (L ? m('seal.mul', 'mul', C4.rewriteSeal ** L, 'rw.seal') : []), L => ({ cur: `×${Number((C4.rewriteSeal ** L).toFixed(2))}`, next: `×${Number((C4.rewriteSeal ** (L + 1)).toFixed(2))}` }), 2, 3, 7)
rewrite('rw.stream', 'arc', 3, L => (L ? m('tune.rw.stream', 'add', 1, 'rw.stream') : []), L => ({ cur: L ? '√m' : 'm', next: '√m' }), 1, 1, 8)
rewrite('rw.depth', 'nest', 3, L => (L ? m('sub.depth', 'add', 1, 'rw.depth') : []), L => ({ cur: `+${L}`, next: `+${L + 1}` }), 1, 1, 9)

// ── Trials (ward tier IV) ───────────────────────────────────────
defineTrial({ id: 't.bloom', nameKey: 'trial.bloom', descKey: 'trial.bloom.desc', icon: 'rose', order: 9, tier: T4, maxShapes: 7, kind: 'generator', ref: 5, reward: { stat: 'output.mul', coef: 0.3 } })
defineTrial({ id: 't.width', nameKey: 'trial.width', descKey: 'trial.width.desc', icon: 'reuleaux', order: 10, tier: T4, prims: ['tri', 'pent', 'arc', 'circle'], kind: 'generator', ref: 5, reward: { stat: 'crown.mul', coef: 0.3 } })
