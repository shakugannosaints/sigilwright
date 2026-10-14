import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { DIMENSION_CHAPTERS } from '../spatial/chapter'
import { isRetiredInfinityResearch } from '../save/retiredInfinity'
import type { Game } from './game'

export type ProgressGoal = { kind: 'research' | 'upgrade' | 'star'; id: string; level?: number }
  | { kind: 'album'; id: string; slot: number; stage: number }
  | { kind: 'milestone'; id: string }
export interface GoalStatus {
  complete: boolean; ready: boolean; cost: Record<string, Decimal>
  seconds: number; eta: Decimal; missing: string[]
}
export interface GoalHandler {
  complete?(g: Game, goal: ProgressGoal): boolean
  status(g: Game, goal: ProgressGoal): Omit<GoalStatus, 'seconds' | 'eta' | 'missing'>
  act(g: Game, goal: ProgressGoal): boolean
}
/** Content supplies its own settlement API; core does not import chapter modules. */
export const GOAL_HANDLERS = new Map<string, GoalHandler>()

/** Earned progress only: no candidate solving, production or funding forecast. */
export function goalComplete(g: Game, goal: ProgressGoal): boolean {
  if (goal.kind === 'research') {
    const r = R.research.get(goal.id)
    return isRetiredInfinityResearch(goal.id) || !!r && (r.retired === true || r.disabled === true || g.researchLevel(goal.id) >= Math.min(goal.level ?? r.levels ?? 1, r.levels ?? 1))
  }
  if (goal.kind === 'upgrade') return R.upgrades.has(goal.id) && (g.state.upgrades[goal.id] ?? 0) >= (goal.level ?? 1)
  if (goal.kind === 'star') return g.state.stars.includes(goal.id)
  if (goal.kind === 'milestone') return !!g.state.flags[goal.id]
  const handler = GOAL_HANDLERS.get(goal.kind)
  return handler?.complete?.(g, goal) ?? handler?.status(g, goal).complete ?? false
}

/** Current prerequisites and price, without a production or funding forecast. */
export function goalProgress(g: Game, goal: ProgressGoal): Omit<GoalStatus, 'seconds' | 'eta' | 'missing'> {
  let complete = false, ready = false, cost: Record<string, Decimal> = {}
  if (goal.kind === 'research') {
    const r = R.research.get(goal.id)
    complete = isRetiredInfinityResearch(goal.id) || !!r && (r.retired === true || r.disabled === true || g.researchLevel(goal.id) >= Math.min(goal.level ?? r.levels ?? 1, r.levels ?? 1))
    ready = !!r && !complete && g.researchReady(goal.id)
    if (r && !complete) cost = g.researchCost(goal.id)
  } else if (goal.kind === 'upgrade') {
    const u = R.upgrades.get(goal.id)
    complete = !!u && (g.state.upgrades[goal.id] ?? 0) >= (goal.level ?? 1)
    ready = !!u && !complete && g.upgradeReady(goal.id)
    if (u && !complete) cost = { [u.currency]: g.upgradeCost(goal.id) }
  } else if (goal.kind === 'star') {
    complete = g.state.stars.includes(goal.id)
    ready = !complete && g.starReady(goal.id)
    if (R.stars.has(goal.id) && !complete) cost = { [g.starCurrency(goal.id)]: g.starCost(goal.id) }
  } else if (goal.kind === 'milestone') {
    complete = !!g.state.flags[goal.id]
  } else {
    const custom = GOAL_HANDLERS.get(goal.kind)?.status(g, goal)
    if (custom) ({ complete, ready, cost } = custom)
  }
  return { complete, ready, cost }
}

export function goalStatus(g: Game, goal: ProgressGoal): GoalStatus {
  const { complete, ready, cost } = goalProgress(g, goal)
  const { eta, missing } = g.canAfford(cost) ? { eta: new Decimal(0), missing: [] } : g.goalFunding(cost)
  return { complete, ready, cost, missing, eta: complete ? new Decimal(0) : eta,
    seconds: complete ? 0 : ready ? eta.toNumber() : Infinity }
}

export function actGoal(g: Game, goal: ProgressGoal): boolean {
  const s = goalProgress(g, goal)
  if (s.complete || !s.ready || !g.canAfford(s.cost)) return false
  return goal.kind === 'research' ? g.research(goal.id) : goal.kind === 'upgrade' ? g.buyUpgrade(goal.id)
    : goal.kind === 'star' ? g.lightStar(goal.id) : GOAL_HANDLERS.get(goal.kind)?.act(g, goal) ?? false
}

/** Unknown future goals remain suspended instead of being executed as a different kind. */
export function cleanGoal(raw: unknown): ProgressGoal | undefined {
  const g = raw as ProgressGoal | undefined
  if (!g || typeof g.id !== 'string' || !['research', 'upgrade', 'star', 'album', 'milestone'].includes(g.kind)) return
  if (g.kind === 'research' && (isRetiredInfinityResearch(g.id) || R.research.get(g.id)?.disabled)) return
  if (g.kind === 'milestone') return ['ability.subLey', 'ability.crownInvestment', ...DIMENSION_CHAPTERS.map(c=>'dimension.practice.'+c.practice)].includes(g.id) ? { kind: 'milestone', id: g.id } : undefined
  if (g.kind === 'album') return Number.isInteger(g.slot) && g.slot >= 0 && g.slot < 7 && Number.isInteger(g.stage) && g.stage >= 1 && g.stage <= 3 ? { ...g } : undefined
  return g.level === undefined || Number.isSafeInteger(g.level) && g.level >= 1 ? { ...g } : undefined
}
