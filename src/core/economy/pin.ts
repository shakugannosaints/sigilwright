import Decimal from 'break_eternity.js'
import type { Game } from './game'
import { R } from '../registry'

/** One resource line of a research cost: held / needed / still missing. */
export interface CostBalanceRow {
  res: string
  have: Decimal
  need: Decimal
  gap: Decimal
}
export interface CostRow extends CostBalanceRow { rate: Decimal }

export interface PinInfo {
  id: string
  rows: CostRow[]
  /** Every resource is covered and the prerequisites are met. */
  afford: boolean
  ready: boolean
  /** Estimated wait at the current rates (ms); null while a missing resource has no income. */
  eta: number | null
  /** Missing resources that currently have zero income. */
  idle: string[]
}

function balanceRow(game: Game, res: string, value: Decimal | number): CostBalanceRow {
  const need = new Decimal(value)
  const have = game.state.res[res] ?? new Decimal(0)
  const gap = Decimal.max(0, need.sub(have))
  return { res, have, need, gap }
}

export function costBalanceRows(game: Game, cost: Record<string, Decimal | number>): CostBalanceRow[] {
  return Object.entries(cost).map(([res, value]) => balanceRow(game, res, value))
}

/** Income is needed by pinned targets, but not by a held / needed / missing table. */
export function costRows(game: Game, cost: Record<string, Decimal | number>): CostRow[] {
  return Object.entries(cost).map(([res, value]) => ({ ...balanceRow(game, res, value), rate: game.rate(res) }))
}

/** Status of the pinned research target, or undefined when nothing (valid) is pinned. */
export function pinInfo(game: Game): PinInfo | undefined {
  const id = game.state.pin
  if (!id || !game.researchVisible(id)) return undefined
  const levels = R.research.get(id)?.levels ?? 1
  if (game.researchLevel(id) >= levels) return undefined
  const rows = costRows(game, game.researchCost(id))
  const ready = game.researchReady(id)
  const idle: string[] = []
  let eta = 0
  for (const r of rows) {
    if (r.gap.lte(0)) continue
    if (!r.rate.gt(0)) { idle.push(r.res); continue }
    const s = r.gap.div(r.rate).toNumber()
    eta = Math.max(eta, Number.isFinite(s) ? s * 1000 : Infinity)
  }
  return { id, rows, ready, afford: ready && rows.every(r => r.gap.lte(0)), eta: idle.length ? null : eta, idle }
}

/** Pin (or unpin, when already pinned) a research entry. */
export function togglePin(game: Game, id: string): void {
  game.state.pin = game.state.pin === id ? undefined : id
  game.recordAction('pin', { id, enabled: game.state.pin === id })
  game.bus.emit('change', undefined)
}
