/** Pure helpers for the studio's "since last save" comparison (R6 · B1). */
import { designP } from '../../core/economy/game'
import { fmt, type NumberFormat } from '../../core/math/format'
import type { SigilAnalysis } from '../../core/sigil/types'

/** Quality P, compact: small values keep precision, large ones use the shared formatter. */
export function fmtP(p: number, nf: NumberFormat): string {
  return p < 10 ? p.toFixed(3) : p < 1000 ? p.toFixed(1) : fmt(p, nf, true)
}
export function pctDelta(a: number, b: number): string {
  if (a <= 0) return b > 0 ? '+∞' : '±0%'
  const d = (b / a - 1) * 100
  const s = Math.abs(d) >= 100 ? d.toFixed(0) : Math.abs(d) >= 10 ? d.toFixed(1) : d.toFixed(2)
  return `${d >= 0 ? '+' : ''}${s}%`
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

