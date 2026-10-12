import type { Game } from '../../core/economy/game'
import { ELEMENTS } from '../../core/sigil/types'
import { INK_IDS } from '../../core/ink/types'
import Decimal from 'break_eternity.js'

/** Keep the original progression and production priorities until the player chooses an order. */
export function defaultResourceOrder(game: Game, rates?: Record<string, Decimal>): string[] {
  const s = game.state
  const rate = (id: string) => rates ? rates[id] ?? new Decimal(0) : game.rate(id)
  const prestige = ([['seal', s.res.seal?.gt(0) || s.life.unities > 0], ['crown', s.res.crown?.gt(0) || s.life.ascensions > 0], ['stardust', s.res.stardust.gt(0) || s.life.reforges > 0]] as [string, boolean][]).filter(x => x[1]).map(x => x[0])
  const elems = ELEMENTS.filter(e => s.res[e]?.gt(0) || rate(e).gt(0)).sort((a, b) => rate(b).cmp(rate(a)))
  const insight = s.res.insight.gt(0) || rate('insight').gt(0) ? ['insight'] : []
  const ink = s.inkWorld ? ['ink.raw', ...INK_IDS.filter(id => s.res[`ink.${id}`]?.gt(0) || game.hasResearch(`r.ink.${id}`)).map(id => `ink.${id}`)] : []
  return ['mana', ...prestige.slice(0, 1), ...insight, ...elems, ...prestige.slice(1), ...ink]
}

/** New resources follow the saved ones; unavailable resources retain their saved position. */
export function resourceOrder(available: string[], saved: unknown): string[] {
  const preferred = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
  const active = new Set(available)
  return [...new Set([...preferred, ...available])].filter(id => active.has(id))
}

export function moveResource(order: string[], id: string, target: number): string[] {
  const index = order.indexOf(id)
  if (index < 0) return order
  const next = order.filter(item => item !== id)
  next.splice(Math.max(0, Math.min(order.length - 1, target)), 0, id)
  return next
}

/** Retain currently unavailable preferences through prestige and later unlocks. */
export function saveResourceOrder(visible: string[], saved: unknown): string[] {
  const inactive = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string' && !visible.includes(id)) : []
  return [...new Set([...visible, ...inactive])]
}
