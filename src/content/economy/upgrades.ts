import { defineUpgrade } from '../../core/registry'
import type { GameState } from '../../core/economy/types'
import type { Modifier } from '../../core/stats/stats'
import { BAL } from './balance'

const mul = (x: number) => `×${Number(x.toPrecision(3))}`
const pct = (x: number) => `${Math.round(x * 100)}%`
const has = (s: GameState, r: string) => s.research.includes(r)
const mastered = (s: GameState, rule: string) => s.rules[rule] === 'mastered'
const m = (stat: string, op: Modifier['op'], value: number, source: string): Modifier[] => [{ stat, op, value, source }]
const U = BAL.up

let order = 0
const next = () => ++order

// ── Workshop (mana) ───────────────────────────────────────────
defineUpgrade({
  id: 'u.ink', nameKey: 'up.ink', descKey: 'up.ink.desc', icon: 'ink', group: 'workshop', currency: 'mana',
  baseCost: U.ink.base, growth: U.ink.growth, order: next(), visible: () => true,
  mods: L => (L ? m('output.mul', 'add', U.ink.eff * L, 'u.ink') : []),
  show: L => ({ cur: mul(1 + U.ink.eff * L), next: mul(1 + U.ink.eff * (L + 1)) }),
})
defineUpgrade({
  id: 'u.capacity', nameKey: 'up.capacity', descKey: 'up.capacity.desc', icon: 'capacity', group: 'workshop', currency: 'mana',
  baseCost: U.capacity.base, growth: U.capacity.growth, max: U.capacity.max, order: next(), visible: () => true,
  mods: L => (L ? m('capacity', 'add', U.capacity.eff * L, 'u.capacity') : []),
  show: L => ({ cur: `+${L}`, next: `+${L + 1}` }),
})
defineUpgrade({
  id: 'u.slots', nameKey: 'up.slots', descKey: 'up.slots.desc', icon: 'slots', group: 'workshop', currency: 'mana',
  baseCost: U.slots.base, growth: U.slots.growth, max: U.slots.max, order: next(), visible: s => s.designOrder.length > 0,
  mods: L => (L ? m('slots', 'add', L, 'u.slots') : []),
  show: L => ({ cur: `+${L}`, next: `+${L + 1}` }),
})
defineUpgrade({
  id: 'u.condense', nameKey: 'up.condense', descKey: 'up.condense.desc', icon: 'condenser', group: 'workshop', currency: 'mana',
  baseCost: U.condense.base, growth: U.condense.growth, order: next(), visible: s => s.run.manaTotal.gte(100) || s.life.reforges > 0,
  mods: L => (L ? m('condense.mul', 'mul', U.condense.eff ** L, 'u.condense') : []),
  show: L => ({ cur: mul(U.condense.eff ** L), next: mul(U.condense.eff ** (L + 1)) }),
})
defineUpgrade({
  id: 'u.insight', nameKey: 'up.insight', descKey: 'up.insight.desc', icon: 'altar', group: 'workshop', currency: 'mana',
  baseCost: U.insight.base, growth: U.insight.growth, order: next(), visible: s => !!s.flags.altar,
  mods: L => (L ? m('insight.mul', 'mul', U.insight.eff ** L, 'u.insight') : []),
  show: L => ({ cur: mul(U.insight.eff ** L), next: mul(U.insight.eff ** (L + 1)) }),
})
defineUpgrade({
  id: 'u.ampT', nameKey: 'up.ampT', descKey: 'up.ampT.desc', icon: 'amplifier', group: 'workshop', currency: 'mana',
  baseCost: U.ampT.base, growth: U.ampT.growth, order: next(), visible: s => has(s, 'r.amplifier'),
  mods: L => (L ? m('ampT.mul', 'mul', U.ampT.eff ** L, 'u.ampT') : []),
  show: L => ({ cur: mul(U.ampT.eff ** L), next: mul(U.ampT.eff ** (L + 1)) }),
})

// ── Element upgrades ───────────────────────────────────────────
export const PRECISION_STEPS = [0.12, 0.08, 0.05, 0.03]
defineUpgrade({
  id: 'u.precision', nameKey: 'up.precision', descKey: 'up.precision.desc', icon: 'precision', group: 'element', currency: 'earth',
  baseCost: U.precision.base, growth: U.precision.growth, max: U.precision.max, order: next(), visible: s => has(s, 'r.square'),
  mods: L => (L ? m('precision', 'mul', PRECISION_STEPS[L] / PRECISION_STEPS[0], 'u.precision') : []),
  show: L => ({ cur: pct(PRECISION_STEPS[L]), next: pct(PRECISION_STEPS[Math.min(L + 1, 3)]) }),
})

const affinity = (el: 'fire' | 'earth' | 'water' | 'wind', vis: (s: GameState) => boolean) =>
  defineUpgrade({
    id: `u.aff.${el}`, nameKey: `up.aff.${el}`, descKey: 'up.aff.desc', icon: el, group: 'element', currency: el,
    baseCost: U.affinity.base, growth: U.affinity.growth, order: next(), visible: vis,
    mods: L => (L ? m(`${el}.mul`, 'mul', U.affinity.eff ** L, `u.aff.${el}`) : []),
    show: L => ({ cur: mul(U.affinity.eff ** L), next: mul(U.affinity.eff ** (L + 1)) }),
  })
affinity('fire', s => s.flags.altar === 1 || s.life.reforges > 0)
affinity('earth', s => has(s, 'r.square'))
affinity('water', s => has(s, 'r.hex'))
affinity('wind', s => has(s, 'r.segment'))

const tuned = (id: string, key: string, currency: string, p: { base: number; growth: number; eff: number; max?: number }, vis: (s: GameState) => boolean, show?: (L: number) => { cur: string; next: string }) =>
  defineUpgrade({
    id, nameKey: `up.${id.slice(2)}`, descKey: `up.${id.slice(2)}.desc`, icon: id.slice(2), group: 'element', currency,
    baseCost: p.base, growth: p.growth, max: p.max, order: next(), visible: vis,
    mods: L => (L ? m(key, 'mul', p.eff ** L, id) : []),
    show: show ?? (L => ({ cur: mul(p.eff ** L), next: mul(p.eff ** (L + 1)) })),
  })

tuned('u.echo', 'tune.st.echo.a', 'fire', U.echo, s => has(s, 'r.concentric'))
tuned('u.harmony', 'tune.gl.rotation.k', 'water', U.harmony, s => has(s, 'r.hex'))
defineUpgrade({
  id: 'u.junction', nameKey: 'up.junction', descKey: 'up.junction.desc', icon: 'junction', group: 'element', currency: 'wind',
  baseCost: U.junction.base, growth: U.junction.growth, max: U.junction.max, order: next(), visible: s => mastered(s, 'gl.junction'),
  mods: L => (L ? m('junctionCap', 'add', U.junction.eff * L, 'u.junction') : []),
  show: L => ({ cur: `${10 + U.junction.eff * L}`, next: `${10 + U.junction.eff * (L + 1)}` }),
})
tuned('u.anchor', 'tune.ld.anchor.mul', 'earth', U.anchor, s => mastered(s, 'ld.anchor'), L => ({ cur: mul(0.8 * U.anchor.eff ** L), next: mul(0.8 * U.anchor.eff ** (L + 1)) }))
tuned('u.starglow', 'tune.st.starglow.per', 'fire', U.starglow, s => has(s, 'r.star'))
tuned('u.vesica', 'tune.st.vesica.mul', 'water', U.vesica, s => mastered(s, 'st.vesica'), L => ({ cur: mul(3 * U.vesica.eff ** L), next: mul(3 * U.vesica.eff ** (L + 1)) }))
