/** Pure helpers for the studio's "since last save" comparison (R6 · B1). */
import { designP } from '../../core/economy/game'
import { fmt, type NumberFormat } from '../../core/math/format'
import type { SigilAnalysis } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import Decimal, { type DecimalSource } from 'break_eternity.js'
import type { Game } from '../../core/economy/game'
import { amplifierCapacity, amplifierElementMultiplier } from '../../content/economy/nodes'
import { designRates, type ProductionAnalysis } from './metrics'
import { t } from '../../i18n'

// Keep the former studio export for consumers; formatting now belongs to the shared math module.
export { fmtQuality as fmtP } from '../../core/math/format'
/** Relative tolerance only removes arithmetic noise; small nonzero values still matter. */
function deltaPair(before: DecimalSource, after: DecimalSource) {
  const a = new Decimal(before), b = new Decimal(after)
  return { a, b, same: a.eq(b) || a.sub(b).abs().lte(a.abs().max(b.abs()).mul(1e-12)) }
}
export function pctDelta(a: DecimalSource, b: DecimalSource, nf?: NumberFormat): string {
  const { a: before, b: after, same } = deltaPair(a, b)
  if (!before.isFinite() || !after.isFinite()) return '—'
  if (same) return '±0%'
  if (before.eq(0)) return after.gt(0) ? t('studio.delta.new') : '—'
  if (before.lt(0) || after.lt(0)) return '—'
  const delta = after.div(before).sub(1).mul(100)
  if (!delta.isFinite()) return delta.isNan() ? '—' : `${delta.sign < 0 ? '−' : '+'}∞%`
  // A surviving value must not look like complete loss, even if subtraction rounds to -100.
  if (after.gt(0) && delta.lte(-99.95)) {
    const rounded = delta.toNumber().toFixed(2)
    return rounded === '-100.00' ? '>-100%' : `${rounded}%`
  }
  const d = Number(delta.toNumber().toPrecision(12))
  const s = delta.abs().gte(1e6) || delta.abs().lt(.01) ? fmt(delta.abs(), nf, true)
    : Math.abs(d) >= 100 ? Math.abs(d).toFixed(0) : Math.abs(d) >= 10 ? Math.abs(d).toFixed(1) : Math.abs(d).toFixed(2)
  return `${delta.sign < 0 ? '-' : '+'}${s}%`
}
/** Compare one design at the same current workshop settings, before ley/links/chain routing. */
export function productionDelta(g: Game, base: ProductionAnalysis, cur: ProductionAnalysis) {
  const before = designRates(base, g), after = designRates(cur, g)
  const elements = ELEMENTS.map(id => ({ id, ...deltaPair(before[id], after[id]) }))
  const output = deltaPair(ELEMENTS.reduce((s, id) => s.add(before[id]), new Decimal(0)), ELEMENTS.reduce((s, id) => s.add(after[id]), new Decimal(0)))
  const m = deltaPair(base.m, cur.m), throughput = deltaPair(amplifierCapacity({ stats: g.stats, analysis: base }), amplifierCapacity({ stats: g.stats, analysis: cur }))
  const amplifierElements = ELEMENTS.map(id => ({ id, ...deltaPair(amplifierElementMultiplier(base, id), amplifierElementMultiplier(cur, id)) }))
  const follow = deltaPair(base.economy?.paint?.amplifier?.follow ?? 0, cur.economy?.paint?.amplifier?.follow ?? 0)
  const kindChanged = base.kind !== cur.kind
  return { output, elements, amplifierElements, m, throughput, follow, kindChanged,
    same: !kindChanged && (cur.kind === 'generator' ? elements.every(e => e.same) : amplifierElements.every(e => e.same) && throughput.same && follow.same) }
}
/** Diff of the working design against its saved version: P, load and rule set. */
export function designDelta(base: SigilAnalysis, cur: SigilAnalysis) {
  const key = (a: SigilAnalysis) => new Map(a.lines.filter(l => l.active && l.phase !== 'core' && l.rule !== 'ld.settle').map(l => [l.rule, l]))
  const kb = key(base), kc = key(cur)
  const added = [...kc.values()].filter(l => !kb.has(l.rule))
  const lost = [...kb.values()].filter(l => !kc.has(l.rule))
  const pa = designP(base), pb = designP(cur)
  const qualitySame = deltaPair(pa, pb).same
  const same = qualitySame && Math.abs(base.load - cur.load) < 1e-9 && !added.length && !lost.length && base.kind === cur.kind
  return { pa, pb, qualitySame, la: base.load, lb: cur.load, added, lost, same, pct: pctDelta(pa, pb) }
}

