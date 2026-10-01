import { defineUpgrade } from '../../core/registry'
import type { GameState } from '../../core/economy/types'
import { mulPow, type Modifier } from '../../core/stats/stats'
import { mulText } from '../../core/math/format'
import { BAL } from './balance'

const mul = (x: number) => `×${Number(x.toPrecision(3))}`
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
  mods: L => mulPow('condense.mul', U.condense.eff, L, 'u.condense'),
  show: L => ({ cur: mulText(U.condense.eff, L), next: mulText(U.condense.eff, L + 1) }),
})
defineUpgrade({
  id: 'u.insight', nameKey: 'up.insight', descKey: 'up.insight.desc', icon: 'altar', group: 'workshop', currency: 'mana',
  baseCost: U.insight.base, growth: U.insight.growth, order: next(), visible: s => !!s.flags.altar,
  mods: L => mulPow('insight.mul', U.insight.eff, L, 'u.insight'),
  show: L => ({ cur: mulText(U.insight.eff, L), next: mulText(U.insight.eff, L + 1) }),
})
defineUpgrade({
  id: 'u.ampT', nameKey: 'up.ampT', descKey: 'up.ampT.desc', icon: 'amplifier', group: 'workshop', currency: 'mana',
  baseCost: U.ampT.base, growth: U.ampT.growth, order: next(), visible: s => has(s, 'r.amplifier'),
  mods: L => mulPow('ampT.mul', U.ampT.eff, L, 'u.ampT'),
  show: L => ({ cur: mulText(U.ampT.eff, L), next: mulText(U.ampT.eff, L + 1) }),
})

// ── Element upgrades ───────────────────────────────────────────

const affinity = (el: 'fire' | 'earth' | 'water' | 'wind', vis: (s: GameState) => boolean) =>
  defineUpgrade({
    id: `u.aff.${el}`, nameKey: `up.aff.${el}`, descKey: 'up.aff.desc', icon: el, group: 'element', currency: el,
    baseCost: U.affinity.base, growth: U.affinity.growth, growth2: U.affinity.growth2, order: next(), visible: vis,
    mods: L => mulPow(`${el}.mul`, U.affinity.eff, L, `u.aff.${el}`),
    show: L => ({ cur: mulText(U.affinity.eff, L), next: mulText(U.affinity.eff, L + 1) }),
  })
affinity('fire', s => s.flags.altar === 1 || s.life.reforges > 0)
affinity('earth', s => has(s, 'r.square'))
affinity('water', s => has(s, 'r.hex'))
affinity('wind', s => has(s, 'r.segment'))

defineUpgrade({
  id: 'u.junction', nameKey: 'up.junction', descKey: 'up.junction.desc', icon: 'junction', group: 'element', currency: 'wind',
  baseCost: U.junction.base, growth: U.junction.growth, max: U.junction.max, order: next(), visible: s => mastered(s, 'gl.junction'),
  mods: L => (L ? m('junctionCap', 'add', U.junction.eff * L, 'u.junction') : []),
  show: L => ({ cur: `${10 + U.junction.eff * L}`, next: `${10 + U.junction.eff * (L + 1)}` }),
})
