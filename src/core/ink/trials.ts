import type { TrialDef } from '../economy/types'
import type { AnalyzeContext, SigilDoc } from '../sigil/types'
import { defaultContext } from '../sigil/analyze'
import { analyzeProcessing } from './processing'
import { dyeCost } from './production'
import { validInkBands } from './pigment'
import { inkTotal, type InkId } from './types'
import { withPurpose } from '../sigil/ops'

const contexts = new WeakMap<TrialDef, AnalyzeContext>()
/** Stable, fixed contexts keep the native geometry cache independent of live investments and rewards. */
export function processingTrialContext(t: TrialDef): AnalyzeContext {
  let ctx = contexts.get(t)
  if (!ctx) {
    ctx = defaultContext({ capacity: t.capacity ?? 80, precision: .00001, wardTier: 6,
      symCap: 24, junctionCap: 40, ruleState: () => 'mastered', tune: (_k, f) => f,
      sub: () => null, ink: t.processing!.ink })
    contexts.set(t, ctx)
  }
  return ctx
}

export interface ProcessingTrialResult {
  used: number
  budget: number
  rows: { recipe: InkId; E: number; Y: number; capacity: number; rate: number }[]
  /** Each recipe's output under equal orders and shared ingredient supply. */
  score: number
  issues: { key: string; params?: Record<string, number> }[]
}

export function checkProcessingTrial(doc: SigilDoc, t: TrialDef): ProcessingTrialResult {
  doc = withPurpose(doc, 'processing')
  const spec = t.processing!, ctx = processingTrialContext(t), issues: ProcessingTrialResult['issues'] = []
  let used = 0
  for (const shape of doc.shapes) if (shape.ink) {
    if (!validInkBands(shape.ink)) { issues.push({ key: 'trial.issue.ink' }); break }
    // Even inactive or guide strokes count: hiding pigment cannot enlarge the budget.
    used += shape.ink.reduce((n, band) => n + inkTotal(band.amounts), 0)
  }
  if (used > spec.pigmentBudget + 1e-8) issues.push({ key: 'trial.issue.budget', params: { n: spec.pigmentBudget } })
  if (doc.shapes.some(s => !s.guide && s.prim === 'sub')) issues.push({ key: 'trial.issue.references' })
  if (issues.some(i => i.key === 'trial.issue.ink')) return { used, budget: spec.pigmentBudget, rows: [], score: 0, issues }
  const rows: ProcessingTrialResult['rows'] = [], units: Record<string, number> = {}
  for (const recipe of spec.recipes) {
    const a = analyzeProcessing(doc, recipe, ctx)
    if (a.load > a.capacity && !issues.some(i => i.key === 'trial.issue.capacity')) issues.push({ key: 'trial.issue.capacity' })
    if (a.warning && a.warning !== 'kind' && !issues.some(i => i.key === 'trial.issue.processing')) issues.push({ key: 'trial.issue.processing' })
    const costs = dyeCost(recipe, 1, a.yield)
    for (const [id, amount] of Object.entries(costs)) units[id] = (units[id] ?? 0) + amount
    const capacity = spec.capacityPerMinute * a.factor
    rows.push({ recipe, E: a.factor, Y: a.yield, capacity, rate: 0 })
  }
  // Equal orders share the same ingredient stock, including basic ink reused by two recipes.
  const score = Math.max(0, Math.min(...rows.map(r => r.capacity), ...Object.values(units).map(n => spec.materialPerMinute / n)))
  for (const row of rows) row.rate = score
  return { used, budget: spec.pigmentBudget, rows, score: Number.isFinite(score) ? score : 0, issues }
}
