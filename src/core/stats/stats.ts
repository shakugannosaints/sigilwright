/**
 * Unified Stat / Modifier pipeline. Every tunable number in the game is a Stat with a base value
 * and a list of Modifiers. Upgrades, research, stars, named sigils and rules all emit Modifiers.
 * Order of application: set → add → mul → pow. Every result keeps a breakdown for UI tooltips.
 */
export type ModOp = 'set' | 'add' | 'mul' | 'pow'

export interface Modifier {
  stat: string
  op: ModOp
  value: number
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
  value: number
  base: number
  parts: { source: string; op: ModOp; value: number }[]
}

const OP_ORDER: Record<ModOp, number> = { set: 0, add: 1, mul: 2, pow: 3 }

export function computeStat(def: StatDef, mods: readonly Modifier[]): StatResult {
  const mine = mods.filter(m => m.stat === def.id).sort((a, b) => OP_ORDER[a.op] - OP_ORDER[b.op])
  let v = def.base
  for (const m of mine) {
    if (m.op === 'set') v = m.value
    else if (m.op === 'add') v += m.value
    else if (m.op === 'mul') v *= m.value
    else v = v ** m.value
  }
  if (def.min !== undefined) v = Math.max(def.min, v)
  if (def.max !== undefined) v = Math.min(def.max, v)
  return { value: v, base: def.base, parts: mine.map(m => ({ source: m.source, op: m.op, value: m.value })) }
}

/** A resolved bag of stats, recomputed whenever the modifier set changes. */
export class StatSheet {
  private cache = new Map<string, StatResult>()
  constructor(private defs: ReadonlyMap<string, StatDef>, private mods: readonly Modifier[]) {}
  get(id: string): number {
    return this.result(id).value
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
