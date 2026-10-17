import Decimal from 'break_eternity.js'
import {
  R, defineFamiliar, defineNodeType, definePrestigeLayer, defineResearch, defineResource, defineStar, defineStat,
  defineTrial, defineUpgrade, defineWardTier,
} from '../../core/registry'
import { Game } from '../../core/economy/game'
import { inkColor } from '../../core/ink/pigment'
import { applyReset, resetRateLog } from '../../core/economy/reset'
import { crownGain, manaForCrowns } from '../../core/economy/prestige-ledger'
import type { WardRequirement } from '../../core/economy/types'
import { mulPow, type Modifier } from '../../core/stats/stats'
import { fmtMul, mulText } from '../../core/math/format'
import { FUSED_ELEMENTS, type FusedElementId } from '../../core/sigil/types'
import { FUSION_RECIPES } from '../../core/elements'
import { addFlow, compact, fuseFlow, fuseRecipeFlow, times, zeroFlow } from '../../core/graph/types'
import { BAL } from './balance'
import { unitTotal } from './nodes'
import { FMT, deepen } from './research'

// Chapter II — ward tier II: fused elements, the second constellation, trials, and ascension.
const C2 = BAL.ch2

// ── Fused elements ──────────────────────────────────────────────
const FUSED_META: Record<FusedElementId, { glyph: string; condense: number }> = {
  steam: { glyph: '汽', condense: C2.condense.steam },
  magma: { glyph: '熔', condense: C2.condense.magma },
  thunder: { glyph: '霆', condense: C2.condense.thunder },
  dust: { glyph: '砂', condense: C2.condense.dust },
}
for (const e of FUSED_ELEMENTS) {
  const m = FUSED_META[e]
  defineResource({ id: e, nameKey: `res.${e}`, glyph: m.glyph, color: inkColor(e), kind: 'element', element: e, condense: m.condense, resetOn: 'reforge' })
  defineStat({ id: `${e}.mul`, base: 1 })
}
defineResource({ id: 'crown', nameKey: 'res.crown', glyph: '冕', color: '#F3D9A0', kind: 'prestige', resetOn: 'unity' })
defineStat({ id: 'crown.mul', base: 1, nameKey: 'stat.crown' })
defineStat({ id: 'fusion.mul', base: 1, nameKey: 'stat.fusion' })
defineStat({ id: 'keep.skyI', base: 0 })
defineStat({ id: 'start.stardust', base: 0 })

// ── Fusion node: consumes two base elements, emits the fused element; the rest passes through ──
const RECIPES = FUSION_RECIPES
defineNodeType({
  id: 'fusion',
  nameKey: 'node.fusion',
  descKey: 'node.fusion.desc',
  icon: 'fusion',
  usesSlot: false,
  unlock: 'r.fusion',
  ports: () => [{ id: 'in', dir: 'in' }, { id: 'out', dir: 'out' }],
  solve(node, input, env) {
    const f = Object.values(input).reduce(addFlow, zeroFlow())
    const index=Math.max(0,Math.min(RECIPES.length-1,Math.floor(node.cfg?.recipe??0))),entry=RECIPES[index],recipe=entry.product
    if (entry.research && env.stats.get('tune.elements.' + recipe) < 1)
      return { out: { out: f }, produce: {}, info: { in: unitTotal(f, env), made: 0, recipe: index } }
    if (entry.ingredients.length === 3) {
      const multiplier = env.stats.getD('fusion.mul').mul(env.stats.getD(`${recipe}.mul`)).mul(entry.yield)
      const used = entry.ingredients.reduce((n, x) => Decimal.min(n, new Decimal(f[x.element]).div(x.amount)), new Decimal(Infinity))
      return { out: { out: fuseRecipeFlow(f, entry.ingredients, recipe, multiplier) }, produce: {},
        info: { in: unitTotal(f, env), made: compact(used.mul(multiplier)), recipe: index } }
    }
    const [a, b] = entry.ingredients.map(i=>i.element)
    const used = Decimal.min(f[a], f[b])
    // Apply the product's element bonus once, only to newly fused material.
    const made = times(compact(used.mul(entry.yield*2 * C2.fusionRatio)), compact(env.stats.getD('fusion.mul').mul(env.stats.getD(`${recipe}.mul`))))
    const out = fuseFlow(f, a, b, recipe, env.stats.getD('fusion.mul').mul(env.stats.getD(`${recipe}.mul`)).mul(entry.yield*2 * C2.fusionRatio))
    return { out: { out }, produce: {}, info: { in: unitTotal(f, env), made, recipe:index } }
  },
})

// ── Ward tier II ────────────────────────────────────────────────
const skyLit = (g: Game, sky: 'I' | 'II' | 'crown') => g.state.stars.filter(id => (R.stars.get(id)?.sky ?? 'I') === sky).length
defineWardTier({
  id: 'ward.2', tier: 2, nameKey: 'ward.2', descKey: 'ward.2.desc',
  cost: {},
  requirements: (g): WardRequirement[] => {
    const stars = skyLit(g, 'I')
    const p = g.bestDesignP('generator')
    const mana = g.state.run.manaTotal.toNumber()
    return [
      { key: 'ward.req.stars', params: { n: C2.ward.stars }, progress: Math.min(1, stars / C2.ward.stars), ok: stars >= C2.ward.stars },
      { key: 'ward.req.design', params: { p: C2.ward.designP }, progress: Math.min(1, p / C2.ward.designP), ok: p >= C2.ward.designP },
      { key: 'ward.req.mana', params: { n: C2.ward.runMana }, progress: Math.min(1, Math.log10(1 + mana) / Math.log10(C2.ward.runMana)), ok: mana >= C2.ward.runMana },
    ]
  },
})

// ── Research (ward tier II) ─────────────────────────────────────
const T2 = 2
defineResearch({
  id: 'r.fusion', branch: 'system', nameKey: 'rs.fusion', descKey: 'rs.fusion.desc', flavorKey: 'flavor.rs.fusion', icon: 'fusion',
  cost: BAL.research['r.fusion'], requires: [], unlocks: { nodes: ['fusion'] }, tier: T2, col: 3, row: 0,
})
defineResearch({
  id: 'r.symcap2', branch: 'system', nameKey: 'rs.symcap2', descKey: 'rs.symcap2.desc', icon: 'symcap',
  cost: BAL.research['r.symcap2'], requires: ['r.symcap'], unlocks: {}, tier: T2, col: 3, row: 1,
  mods: [{ stat: 'symCap', op: 'add', value: 6, source: 'r.symcap2' }],
})
defineResearch({
  id: 'r.junction2', branch: 'system', nameKey: 'rs.junction2', descKey: 'rs.junction2.desc', icon: 'junction',
  cost: BAL.research['r.junction2'], requires: [], unlocks: {}, tier: T2, col: 4, row: 0,
  mods: [{ stat: 'junctionCap', op: 'add', value: 15, source: 'r.junction2' }],
})
deepen('interstice', 'core.interstice', 'core.interstice.frac', FMT.pct, 0, 2, T2)
deepen('chamber', 'st.chamber', 'st.chamber.mul', FMT.mul, 1, 2, T2)
deepen('chain', 'st.chain', 'st.chain.mul', FMT.mul, 2, 2, T2)
deepen('concord', 'gl.concord', 'gl.concord.per', FMT.pct, 3, 2, T2)
deepen('confluence', 'dv.confluence', 'dv.confluence.coef', FMT.mul, 4, 2, T2)

// ── Upgrades (ward tier II) ─────────────────────────────────────
const m = (stat: string, op: Modifier['op'], value: number, source: string): Modifier[] => [{ stat, op, value, source }]
const U2 = C2.up
defineUpgrade({
  id: 'u.ink2', nameKey: 'up.ink2', descKey: 'up.ink2.desc', icon: 'ink', group: 'workshop', currency: 'mana',
  baseCost: U2.ink2.base, growth: U2.ink2.growth, order: 50, visible: s => s.ward >= 2,
  mods: L => mulPow('output.mul', U2.ink2.eff, L, 'u.ink2'),
  show: L => ({ cur: mulText(U2.ink2.eff, L), next: mulText(U2.ink2.eff, L + 1) }),
})
defineUpgrade({
  id: 'u.capacity2', nameKey: 'up.capacity2', descKey: 'up.capacity2.desc', icon: 'capacity', group: 'workshop', currency: 'mana', resetOn: 'never',
  baseCost: U2.capacity2.base, growth: U2.capacity2.growth, max: U2.capacity2.max, order: 51, visible: s => s.ward >= 2,
  mods: L => (L ? m('capacity', 'add', L, 'u.capacity2') : []),
  show: L => ({ cur: `+${L}`, next: `+${L + 1}` }),
})
const FUSED_UP: [FusedElementId, string, string][] = [
  ['steam', 'condense.mul', 'condenser'], ['magma', 'output.mul', 'ink'], ['thunder', 'insight.mul', 'altar'], ['dust', 'ampT.mul', 'amplifier'],
]
FUSED_UP.forEach(([e, stat, icon], i) => {
  const u = U2.fused
  defineUpgrade({
    id: `u.${e}`, nameKey: `up.${e}`, descKey: `up.${e}.desc`, icon, group: 'element', currency: e,
    baseCost: u.base, growth: u.growth, growth2: u.growth2, order: 60 + i, visible: s => s.ward >= 2,
    mods: L => mulPow(stat, u.eff, L, `u.${e}`),
    show: L => ({ cur: mulText(u.eff, L), next: mulText(u.eff, L + 1) }),
  })
})

// ── Star forge (stardust; kept through reforge, reset on ascension) ──
const F = C2.forge
defineUpgrade({
  id: 'f.fire', nameKey: 'up.f.fire', descKey: 'up.f.fire.desc', icon: 'star', group: 'forge', currency: 'stardust',
  baseCost: F.fire.base, growth: F.fire.growth, growth2: F.fire.growth2, order: 80, visible: s => s.ward >= 2,
  mods: L => mulPow('output.mul', F.fire.eff, L, 'f.fire'),
  show: L => ({ cur: fmtMul(Decimal.pow(F.fire.eff, L).mul(Decimal.pow(BAL.progression.upgradeMilestone.effect, Math.floor(L / BAL.progression.upgradeMilestone.every)))),
    next: fmtMul(Decimal.pow(F.fire.eff, L + 1).mul(Decimal.pow(BAL.progression.upgradeMilestone.effect, Math.floor((L + 1) / BAL.progression.upgradeMilestone.every)))) }),
})
defineUpgrade({
  id: 'f.cap', nameKey: 'up.f.cap', descKey: 'up.f.cap.desc', icon: 'capacity', group: 'forge', currency: 'stardust', resetOn: 'never',
  baseCost: F.cap.base, growth: F.cap.growth, max: F.cap.max, order: 81, visible: s => s.ward >= 2,
  mods: L => (L ? m('capacity', 'add', L, 'f.cap') : []),
  show: L => ({ cur: `+${L}`, next: `+${L + 1}` }),
})
defineUpgrade({
  id: 'f.k', nameKey: 'up.f.k', descKey: 'up.f.k.desc', icon: 'resonance', group: 'forge', currency: 'stardust',
  baseCost: F.k.base, growth: F.k.growth, max: F.k.max, order: 82, visible: s => s.ward >= 2,
  mods: L => (L ? m('k', 'add', F.k.eff * L, 'f.k') : []),
  show: L => ({ cur: `+${Number((F.k.eff * L).toFixed(2))}`, next: `+${Number((F.k.eff * (L + 1)).toFixed(2))}` }),
})

// ── Second constellation (stardust, ward tier II) ───────────────
const S2 = C2.stars
const star = (id: string, cost: number, requires: string[], x: number, y: number, mods: Modifier[] = [], grants?: string[]) =>
  defineStar({ id, nameKey: `star2.${id.slice(3)}`, descKey: `star2.${id.slice(3)}.desc`, cost, requires, x, y, mods, grants, sky: 'II' })
const sm = (id: string, stat: string, op: Modifier['op'], value: number): Modifier => ({ stat, op, value, source: id })
star('s2.lens', S2[0], [], 140, 320, [sm('s2.lens', 'fusion.mul', 'mul', 1.5)])
star('s2.k1', S2[1], ['s2.lens'], 290, 200, [sm('s2.k1', 'k', 'add', 0.05)])
star('s2.fused', S2[2], ['s2.lens'], 290, 440, FUSED_ELEMENTS.map(e => sm('s2.fused', `${e}.mul`, 'mul', 2)))
star('s2.clock', S2[3], ['s2.k1'], 440, 110, [], ['familiar.clock'])
star('s2.cap', S2[4], ['s2.k1'], 440, 260, [sm('s2.cap', 'capacity', 'add', 2)])
star('s2.scribe', S2[5], ['s2.fused'], 440, 380, [], ['familiar.scribe'])
star('s2.aff', C2.elementStar, ['s2.fused'], 300, 550, [], ['familiar.element'])
star('s2.night', S2[6], ['s2.fused'], 440, 530, [sm('s2.night', 'offline.cap', 'add', 8)])
star('s2.slot', S2[7], ['s2.cap', 's2.scribe'], 620, 320, [sm('s2.slot', 'slots', 'add', 1)])
star('s2.k2', S2[8], ['s2.clock'], 620, 110, [sm('s2.k2', 'k', 'add', 0.05)])
star('s2.fine', S2[9], ['s2.night'], 620, 530, [sm('s2.fine', 'precision', 'mul', 0.75)])
star('s2.dust', S2[10], ['s2.k2', 's2.slot'], 820, 210, [sm('s2.dust', 'stardust.mul', 'mul', 2)])
star('s2.gate', S2[11], ['s2.slot', 's2.fine'], 820, 430, [sm('s2.gate', 'k', 'add', 0.05)])

// ── Crown ring (crown, from the first ascension) ────────────────
const CR = C2.crownStars
const crown = (id: string, cost: number, requires: string[], x: number, y: number, mods: Modifier[] = [], grants?: string[]) =>
  defineStar({ id, nameKey: `star.${id}`, descKey: `star.${id}.desc`, cost, requires, x, y, mods, grants, sky: 'crown' })
const ring = (i: number, r = 230) => {
  const a = Math.PI / 2 + (i * Math.PI * 2) / 10
  return [500 + r * Math.cos(a), 320 - r * Math.sin(a) * 0.92] as const
}
crown('c.hand', CR[0], [], ...ring(0), [], ['familiar.workshop'])
crown('c.k', CR[1], ['c.hand'], ...ring(1), [sm('c.k', 'k', 'add', 0.05)])
crown('c.cap', CR[2], ['c.hand'], ...ring(9), [sm('c.cap', 'capacity', 'add', 3)])
crown('c.keep', CR[3], ['c.k'], ...ring(2), [sm('c.keep', 'keep.skyI', 'add', 1)])
crown('c.dust', CR[4], ['c.cap'], ...ring(8), [sm('c.dust', 'stardust.mul', 'mul', 3), sm('c.dust', 'start.stardust', 'add', 20)])
crown('c.fused', CR[5], ['c.keep'], ...ring(3), FUSED_ELEMENTS.map(e => sm('c.fused', `${e}.mul`, 'mul', 3)))
crown('c.insight', CR[6], ['c.dust'], ...ring(7), [sm('c.insight', 'insight.mul', 'mul', 5)])
crown('c.slot', CR[7], ['c.fused'], ...ring(4), [sm('c.slot', 'slots', 'add', 1)])
crown('c.crown', CR[8], ['c.insight'], ...ring(6), [sm('c.crown', 'crown.mul', 'mul', C2.crownGain)])
crown('c.k2', CR[9], ['c.slot', 'c.crown'], ...ring(5), [sm('c.k2', 'k', 'add', 0.1)])

// ── Familiars with custom behaviour ─────────────────────────────
defineFamiliar({
  id: 'fam.clock', nameKey: 'fam.clock', descKey: 'fam.clock.desc', grant: 'familiar.clock',
  pauseReason: g => g.automationProtected('reforge') ? 'fam.clock.waitingAscend' : undefined,
  // Before eligibility the clock cannot act or record a peak. Other familiars
  // still wake on their own schedule; eligible runs retain every half-second pulse.
  nextIn: g => {
    const mature = Math.max(0, 30 - g.state.run.time)
    if (g.canReforge()) return mature
    const rate = g.rate('mana')
    if (!rate.gt(0)) return Infinity
    const layer = R.prestige.must('reforge')
    const required = layer.amountForGain!(g.state, g.stats, new Decimal(1), g.crystallizationFactor())
    return Math.max(mature, required.sub(g.state.run.manaTotal).max(0).div(rate).toNumber())
  },
  // Reforges once the stardust rate of the run has passed its peak.
  act: g => {
    if (!g.canReforge() || g.state.run.time < 30) return
    // The logarithm can itself exceed an ordinary float at multilayer magnitudes.
    const rate = g.reforgeRate()
    const lg = g.state.run.clockPeakLg
    const peak = lg !== undefined ? Decimal.pow(10, lg) : new Decimal(0)
    if (peak.gt(0) && rate.lt(peak.mul(C2.clockDrop))) g.reforge()
    else if (rate.gt(0) && rate.gt(peak)) g.state.run.clockPeakLg = resetRateLog(rate)
  },
})
defineFamiliar({
  id: 'fam.scribe', nameKey: 'fam.scribe', descKey: 'fam.scribe.desc', grant: 'familiar.scribe',
  nextIn: g => g.nextResearchTime(),
  // Researches whatever is ready and affordable, cheapest first.
  act: g => {
    const ready = R.research.all().filter(r => g.researchReady(r.id) && (!g.state.automation.scribeOnlyKnown || g.hasResearched(r.id)))
      .map(r => ({ id: r.id, cost: g.researchCost(r.id).insight ?? new Decimal(0) }))
      .sort((a, b) => a.cost.cmp(b.cost))
    for (const r of ready) g.research(r.id)
  },
})
defineFamiliar({
  id: 'fam.workshop', nameKey: 'fam.workshop', descKey: 'fam.workshop.desc', grant: 'familiar.workshop',
  nextIn: g => g.nextPurchaseTime('workshop'),
  act: g => {
    for (const u of R.upgrades.all().filter(u => u.group === 'workshop' && u.visible(g.state)))
      g.buyUpgradeN(u.id, Math.max(0, (g.state.flags[`rebuild.${u.id}`] ?? 0) - (g.state.upgrades[u.id] ?? 0)))
    for (let guard = 0; guard < 40; guard++) {
      const cands = R.upgrades.all().filter(u => u.group === 'workshop' && u.visible(g.state) && !g.upgradeMaxed(u.id)
        && g.canAutomatePurchase({ [u.currency]: g.upgradeCost(u.id) }, u.id))
        .sort((a, b) => g.upgradeCost(a.id).cmp(g.upgradeCost(b.id)))
      if (!cands.length || !g.buyUpgrade(cands[0].id, true)) break
    }
  },
})

defineFamiliar({
  id: 'fam.element', nameKey: 'fam.element', descKey: 'fam.element.desc', grant: 'familiar.element',
  nextIn: g => Math.min(g.nextPurchaseTime('element'), ...R.upgrades.all().filter(u => u.group === 'aether'
    && (g.state.upgrades[u.id] ?? 0) < (g.state.flags[`rebuild.${u.id}`] ?? 0))
    .map(u => g.timeToAfford({ [u.currency]: g.upgradeCost(u.id) }))),
  // Each element upgrade has its own currency: buy the one that costs the smallest share of its stock first.
  act: g => {
    for (const u of R.upgrades.all().filter(u => ['element', 'aether'].includes(u.group) && u.visible(g.state)))
      g.buyUpgradeN(u.id, Math.max(0, (g.state.flags[`rebuild.${u.id}`] ?? 0) - (g.state.upgrades[u.id] ?? 0)))
    for (let guard = 0; guard < 60; guard++) {
      const cands = R.upgrades.all()
        .filter(u => u.group === 'element' && u.visible(g.state) && !g.upgradeMaxed(u.id))
        .map(u => ({ id: u.id, cost: g.upgradeCost(u.id), have: g.state.res[u.currency] }))
        .filter(c => c.have && c.have.gte(c.cost) && g.canAutomatePurchase({ [R.upgrades.must(c.id).currency]: c.cost }, c.id))
        .sort((a, b) => a.cost.div(a.have!).cmp(b.cost.div(b.have!)))
      if (!cands.length || !g.buyUpgrade(cands[0].id, true)) break
    }
  },
})
// ── Trials ──────────────────────────────────────────────────────
const TR = C2.trials
defineTrial({ id: 't.light', nameKey: 'trial.light', descKey: 'trial.light.desc', icon: 'capacity', order: 1, tier: 2, capacity: 4, kind: 'generator', ref: TR.light, reward: { stat: 'output.mul', coef: 0.3 } })
defineTrial({ id: 't.lines', nameKey: 'trial.lines', descKey: 'trial.lines.desc', icon: 'spokes', order: 2, tier: 2, prims: ['segment', 'ray'], kind: 'generator', ref: TR.lines, reward: { stat: 'wind.mul', coef: 0.6 } })
defineTrial({ id: 't.single', nameKey: 'trial.single', descKey: 'trial.single.desc', icon: 'tri', order: 3, tier: 2, cores: 1, kind: 'generator', ref: TR.single, reward: { stat: 'insight.mul', coef: 0.4 } })
defineTrial({ id: 't.ten', nameKey: 'trial.ten', descKey: 'trial.ten.desc', icon: 'hex', order: 4, tier: 2, maxShapes: 10, kind: 'generator', ref: TR.ten, reward: { stat: 'condense.mul', coef: 0.3 } })
defineTrial({ id: 't.circles', nameKey: 'trial.circles', descKey: 'trial.circles.desc', icon: 'circle', order: 5, tier: 2, prims: ['circle'], kind: 'amplifier', ref: TR.circles, reward: { stat: 'ampT.mul', coef: 0.5 } })

// Crown resonance: every crown ever earned speeds up the stardust loop.
Game.modHooks.push(g => {
  // An advance cannot improve the crystallization that financed that advance.
  const c = g.state.prestige.crownCycle.sub(g.state.prestige.crownClaimed).max(0)
  return c.gt(0) ? [{ stat: 'stardust.mul', op: 'mul', value: c.add(1).log2().mul(C2.crownLog).add(1), source: 'crown' }] : []
})

// ── Ascension ───────────────────────────────────────────────────
export const ASCEND_THRESHOLD = new Decimal(C2.ascend.threshold)
/** Ascension always uses the same mana baseline, independent of crowns already earned. */
export const ascendCostFactor = (_crowns: Decimal) => new Decimal(1)
export const ascendManaCost = (_crowns: Decimal) => ASCEND_THRESHOLD
definePrestigeLayer({
  id: 'ascend',
  nameKey: 'ascend.name',
  currency: 'crown',
  canReset: s => s.ward >= 2 && s.stars.includes('s2.gate'),
  gain: (s, stats, factor = 1) => crownGain(s, stats, BAL.v5.prestige, factor),
  amountForGain: (s, stats, gain, factor = 1) => manaForCrowns(s, stats, BAL.v5.prestige, gain, factor),
  apply: (s, stats) => applyReset(s, stats, 'ascend'),
})

