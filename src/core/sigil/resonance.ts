/**
 * Resonance signs: relations the design almost satisfies.
 *
 * The analyzer runs once more with a wider tolerance (RESONANCE_TOL, in ward units). Explore
 * rules and named figures that hold only under the wide tolerance are near-misses; a short
 * bisection finds the smallest tolerance at which each one holds, reported as its deviation.
 * The width is a fraction of the ward radius, so the judgement is independent of zoom:
 * 3% is loose enough to catch a hand-placed attempt and tight enough to stay quiet on
 * unrelated shapes.
 */
import { R } from '../registry'
import { EPS } from '../math/vec'
import { analyzeSteps } from './analyze'
import type { AnalyzeContext, SigilAnalysis, SigilDoc } from './types'

export const RESONANCE_TOL = 0.03

export interface ResonanceHint {
  kind: 'rule' | 'named'
  id: string
  /** Shapes involved in the near-miss. */
  shapes: string[]
  /** Smallest tolerance (ward units) at which the relation holds. */
  deviation: number
}

export interface ResonanceOptions {
  namedFound?: (id: string) => boolean
  namedReady?: (id: string) => boolean
  max?: number
  steps?: number
}

export function findResonance(doc: SigilDoc, ctx: AnalyzeContext, strict: SigilAnalysis, opts: ResonanceOptions = {}): ResonanceHint[] {
  const steps = resonanceSteps(doc, ctx, strict, opts)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

/** Strict and loose passes share the same cancellable exact computation. */
export function* resonanceSteps(doc: SigilDoc, ctx: AnalyzeContext, strict: SigilAnalysis, opts: ResonanceOptions = {}): Generator<void, ResonanceHint[]> {
  if (strict.shapesActive === 0) return []
  // Hidden/minor/locked/already-found figures cannot produce a hint. In a dense
  // drawing, fully recognizing them can cost far more than the useful pass.
  const namedFilter = (id: string) => { const def = R.named.get(id); return !def?.minor && !def?.hidden && !opts.namedFound?.(id) && (opts.namedReady?.(id) ?? true) }
  yield
  const loose = yield* analyzeSteps(doc, ctx, { tol: RESONANCE_TOL, namedFilter })
  const strictUnknown = new Set(strict.unknown)
  const strictNamed = new Set(strict.named.map(n => n.id))
  const found: ResonanceHint[] = []
  for (const id of loose.unknown) {
    if (strictUnknown.has(id)) continue
    const line = loose.lines.find(l => l.rule === id)
    if (line) found.push({ kind: 'rule', id, shapes: line.highlight.filter(s => s !== 'ward'), deviation: RESONANCE_TOL })
  }
  for (const n of loose.named) {
    if (strictNamed.has(n.id) || !namedFilter(n.id)) continue
    found.push({ kind: 'named', id: n.id, shapes: n.highlight, deviation: RESONANCE_TOL })
  }
  const max = opts.max ?? 2
  const steps = opts.steps ?? 6
  for (const h of found.slice(0, max * 2)) {
    let lo = EPS
    let hi = RESONANCE_TOL
    for (let i = 0; i < steps; i++) {
      const mid = Math.sqrt(lo * hi)
      yield
      const a = yield* analyzeSteps(doc, ctx, { tol: mid, namedFilter: id => h.kind === 'named' && id === h.id })
      const holds = h.kind === 'rule' ? a.unknown.includes(h.id) : a.named.some(n => n.id === h.id)
      if (holds) hi = mid
      else lo = mid
    }
    h.deviation = hi
  }
  return found.sort((a, b) => a.deviation - b.deviation).slice(0, max)
}
