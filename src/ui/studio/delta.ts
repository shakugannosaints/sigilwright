/** Pure helpers for the studio's "since last save" comparison (R6 · B1). */
import { designP } from '../../core/economy/game'
import { fmt, type NumberFormat } from '../../core/math/format'
import type { SigilAnalysis } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import Decimal, { type DecimalSource } from 'break_eternity.js'
import type { Game } from '../../core/economy/game'
import { amplifierCapacity } from '../../content/economy/nodes'
import { designRates, type ProductionAnalysis } from './metrics'

/** Quality P, compact: small values keep precision, large ones use the shared formatter. */
export function fmtP(p: number, nf: NumberFormat): string {
  return p < 10 ? p.toFixed(3) : p < 1000 ? p.toFixed(1) : fmt(p, nf, true)
}
export function pctDelta(a: DecimalSource, b: DecimalSource, nf?: NumberFormat): string {
  const before = new Decimal(a), after = new Decimal(b)
  if (before.lte(0)) return after.gt(0) ? '+∞' : '±0%'
  const delta = after.div(before).sub(1).mul(100)
  if (!delta.isFinite()) return delta.isNan() ? '—' : `${delta.sign < 0 ? '−' : '+'}∞%`
  if (delta.eq(0)) return '±0%'
  const d = Number(delta.toNumber().toPrecision(12))
  const s = delta.abs().gte(1e6) ? fmt(delta.abs(), nf, true)
    : Math.abs(d) >= 100 ? Math.abs(d).toFixed(0) : Math.abs(d) >= 10 ? Math.abs(d).toFixed(1) : Math.abs(d).toFixed(2)
  return `${delta.sign < 0 ? '-' : '+'}${s}%`
}
/** Compare one design at the same current workshop settings, before ley/links/chain routing. */
export function productionDelta(g: Game, base: ProductionAnalysis, cur: ProductionAnalysis) {
  const pair = (before: DecimalSource, after: DecimalSource) => {
    const a = new Decimal(before), b = new Decimal(after)
    return { a, b, same: a.eq(b) || a.sub(b).abs().lte(a.abs().max(b.abs()).mul(1e-12)) }
  }
  const before = designRates(base, g), after = designRates(cur, g)
  const elements = ELEMENTS.map(id => ({ id, ...pair(before[id], after[id]) }))
  const output = pair(ELEMENTS.reduce((s, id) => s.add(before[id]), new Decimal(0)), ELEMENTS.reduce((s, id) => s.add(after[id]), new Decimal(0)))
  const m = pair(base.m, cur.m), throughput = pair(amplifierCapacity({ stats: g.stats, analysis: base }), amplifierCapacity({ stats: g.stats, analysis: cur }))
  const kindChanged = base.kind !== cur.kind
  return { output, elements, m, throughput, kindChanged,
    same: !kindChanged && (cur.kind === 'generator' ? elements.every(e => e.same) : m.same && throughput.same) }
}
/** Diff of the working design against its saved version: P, load and rule set. */
export function designDelta(base: SigilAnalysis, cur: SigilAnalysis) {
  const key = (a: SigilAnalysis) => new Map(a.lines.filter(l => l.active && l.phase !== 'core' && l.rule !== 'ld.settle').map(l => [l.rule, l]))
  const kb = key(base), kc = key(cur)
  const added = [...kc.values()].filter(l => !kb.has(l.rule))
  const lost = [...kb.values()].filter(l => !kc.has(l.rule))
  const pa = designP(base), pb = designP(cur)
  const same = Math.abs(pa - pb) < 1e-9 && Math.abs(base.load - cur.load) < 1e-9 && !added.length && !lost.length && base.kind === cur.kind
  return { pa, pb, la: base.load, lb: cur.load, added, lost, same, pct: pctDelta(pa, pb) }
}

