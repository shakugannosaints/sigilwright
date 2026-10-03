import Decimal from 'break_eternity.js'
import type { DecimalSource } from '../math/format'

/**
 * Unified Stat / Modifier pipeline. Every tunable number in the game is a Stat with a base value
 * and a list of Modifiers. Upgrades, research, stars, named sigils and rules all emit Modifiers.
 * Order of application: set → add → mul → pow. Every result keeps a breakdown for UI tooltips.
 */
export type ModOp = 'set' | 'add' | 'mul' | 'pow'

export interface Modifier {
  stat: string
  op: ModOp
  value: DecimalSource
  /** Repeat count: the modifier applies as `value ^ exp` (levelled upgrades). Evaluated in Decimal, so it never overflows. */
  exp?: number
  /** Content ID that produced this modifier (upgrade / research / star / named sigil …). */
  source: string
}

export interface StatDef {
  id: string
  base: number
  nameKey?: string
  /** Optional clamp. */
  min?: number
  max?: number
}

export interface StatResult {
  /** Plain-number value; may be ±Infinity once a multiplier passes ~1.8e308 — use `d` for economy maths. */
  value: number
  /** Exact value. */
  d: Decimal
  base: number
  parts: { source: string; op: ModOp; value: number; d: Decimal }[]
}

/** Effective magnitude of a modifier (`value ^ exp`). */
export function modValue(m: Modifier): Decimal {
  return m.exp === undefined ? new Decimal(m.value) : Decimal.pow(m.value, m.exp)
}

/** `value ^ L` as one modifier — the shape every levelled multiplicative upgrade uses. */
export function mulPow(stat: string, value: DecimalSource, L: number, source: string): Modifier[] {
  return L ? [{ stat, op: 'mul', value, exp: L, source }] : []
}

const OP_ORDER: Record<ModOp, number> = { set: 0, add: 1, mul: 2, pow: 3 }

export function computeStat(def: StatDef, mods: readonly Modifier[]): StatResult {
  const mine = mods.filter(m => m.stat === def.id).sort((a, b) => OP_ORDER[a.op] - OP_ORDER[b.op])
  let v = new Decimal(def.base)
  const parts: StatResult['parts'] = []
  for (const m of mine) {
    const x = modValue(m)
    if (m.op === 'set') v = x
    else if (m.op === 'add') v = v.add(x)
    else if (m.op === 'mul') v = v.mul(x)
    else v = v.pow(x)
    parts.push({ source: m.source, op: m.op, value: x.toNumber(), d: x })
  }
  if (def.min !== undefined && v.lt(def.min)) v = new Decimal(def.min)
  if (def.max !== undefined && v.gt(def.max)) v = new Decimal(def.max)
  return { value: v.toNumber(), d: v, base: def.base, parts }
}

/** A resolved bag of stats, recomputed whenever the modifier set changes. */
export class StatSheet {
  private cache = new Map<string, StatResult>()
  constructor(private defs: ReadonlyMap<string, StatDef>, private mods: readonly Modifier[]) {}
  get(id: string): number {
    return this.result(id).value
  }
  /** Exact value (Decimal) — use for the large global multipliers. */
  getD(id: string): Decimal {
    return this.result(id).d
  }
  result(id: string): StatResult {
    let r = this.cache.get(id)
    if (!r) {
      const def = this.defs.get(id) ?? { id, base: id.endsWith('.mul') ? 1 : 0 }
      r = computeStat(def, this.mods)
      this.cache.set(id, r)
    }
    return r
  }
  modifiers(): readonly Modifier[] {
    return this.mods
  }
}
