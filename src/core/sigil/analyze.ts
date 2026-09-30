import { R } from '../registry'
import { buildFeatures } from './features'
import type { RuleDef } from './defs'
import {
  ELEMENTS, type AnalysisLine, type AnalyzeContext, type CoreResult, type ElementId, type RulePhase, type SigilAnalysis, type SigilDoc,
} from './types'

const PHASES: RulePhase[] = ['core', 'structure', 'global', 'load', 'derive']

export function sortedRules(): RuleDef[] {
  return [...R.rules.all()].sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase) || a.order - b.order)
}

/** Default context: fresh save values. */
export function defaultContext(overrides: Partial<AnalyzeContext> = {}): AnalyzeContext {
  return {
    capacity: 8,
    precision: 0.12,
    symCap: 6,
    junctionCap: 10,
    ruleState: () => 'mastered',
    tune: (_k, f) => f,
    ...overrides,
  }
}

export interface AnalyzeOptions {
  /** Relation tolerance (ward units); defaults to the strict EPS. */
  tol?: number
}

export function analyze(doc: SigilDoc, ctx: AnalyzeContext, opts: AnalyzeOptions = {}): SigilAnalysis {
  const f = buildFeatures(doc, ctx, opts.tol)
  f.ctx = ctx
  const tier = ctx.wardTier ?? 1
  const deriveRules: RuleDef[] = []
  const lines: AnalysisLine[] = []
  const unknown: string[] = []
  const pending: string[] = []
  const coreMuls = new Map<string, { rule: string; mul: number }[]>()
  const globalMuls: { rule: string; mul: number; amp: number }[] = []
  const loadMuls = new Map<string, number>()
  let tMul = 1
  let symmetry: SigilAnalysis['symmetry'] = { n: 1, mirror: false }
  let leads = 0
  let junctions = 0

  for (const rule of sortedRules()) {
    if ((rule.tier ?? 1) > tier) continue
    if (rule.phase === 'derive') { deriveRules.push(rule); continue }
    const state = ctx.ruleState(rule.id)
    const hits = rule.evaluate(f, ctx)
    if (hits.length === 0) continue
    const active = state === 'mastered'
    if (active) f.applied.add(rule.id)
    if (!active) {
      if (rule.discovery === 'explore') unknown.push(rule.id)
      else pending.push(rule.id)
    }
    const highlight = [...new Set(hits.flatMap(h => h.highlight))]
    const points = hits.flatMap(h => h.points ?? [])
    const line: AnalysisLine = { rule: rule.id, phase: rule.phase, state, active, highlight, points, count: hits.length }
    if (rule.phase === 'core') {
      line.value = hits[0].newCore?.base
      if (active) for (const h of hits) if (h.newCore) (h.newCore.kind === 'sub' ? f.subCores : f.cores).push(h.newCore)
    } else if (rule.phase === 'structure') {
      line.mul = Math.max(...hits.map(h => h.mul ?? 1))
      if (active) for (const h of hits) if (h.core && h.mul) {
        const arr = coreMuls.get(h.core) ?? []
        arr.push({ rule: rule.id, mul: h.mul })
        coreMuls.set(h.core, arr)
      }
    } else if (rule.phase === 'global') {
      const h = hits[0]
      line.mul = h.mul
      line.value = h.value
      line.count = h.count
      if (active) {
        globalMuls.push({ rule: rule.id, mul: h.mul ?? 1, amp: h.ampMul ?? h.mul ?? 1 })
        if (h.tMul) tMul *= h.tMul
        if (rule.id === 'gl.rotation') symmetry = { ...symmetry, n: h.value ?? 1 }
        if (rule.id === 'gl.mirror') symmetry = { ...symmetry, mirror: true, axis: h.value }
        if (rule.id === 'gl.lead') leads = h.count ?? 0
        if (rule.id === 'gl.junction') junctions = h.count ?? 0
      }
    } else {
      line.mul = hits[0].loadMul?.mul
      if (active) for (const h of hits) if (h.loadMul) {
        const prev = loadMuls.get(h.loadMul.shape) ?? 1
        loadMuls.set(h.loadMul.shape, Math.min(prev, h.loadMul.mul))
      }
    }
    lines.push(line)
  }

  // Load settlement
  const pointLoad = ctx.tune('load.point', 0.05)
  let load = f.points.length * pointLoad
  for (const s of f.active) load += s.load * (loadMuls.get(s.id) ?? 1)
  load = Math.round(load * 1000) / 1000
  const eta = load <= ctx.capacity || load === 0 ? 1 : (ctx.capacity / load) ** 2

  const output = Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Record<ElementId, number>
  const cores: CoreResult[] = []
  const gMul = globalMuls.reduce((a, g) => a * g.mul, 1)
  const finals = new Map<string, number>()
  for (const core of [...f.cores, ...f.subCores]) {
    const muls = coreMuls.get(core.id) ?? []
    const value = muls.reduce((a, m) => a * m.mul, core.base)
    cores.push({ core, value, muls })
    output[core.element] += value * gMul * eta
    finals.set(core.id, value * gMul * eta)
  }
  // Derive phase: rules that read final core values and produce elements directly.
  for (const rule of deriveRules) {
    const state = ctx.ruleState(rule.id)
    const hits = rule.derive?.(f, ctx, finals) ?? []
    if (hits.length === 0) continue
    const active = state === 'mastered'
    if (!active) {
      if (rule.discovery === 'explore') unknown.push(rule.id)
      else pending.push(rule.id)
    }
    let sum = 0
    for (const h of hits) for (const [e, v] of Object.entries(h.produce ?? {})) {
      sum += v ?? 0
      if (active) output[e as ElementId] += v ?? 0
    }
    const highlight = [...new Set(hits.flatMap(h => h.highlight))]
    lines.push({ rule: rule.id, phase: rule.phase, state, active, highlight, points: hits.flatMap(h => h.points ?? []), count: hits.length, value: sum })
    if (active) f.applied.add(rule.id)
  }
  const kind: SigilAnalysis['kind'] = f.cores.length + f.subCores.length > 0 ? 'generator' : 'amplifier'
  const weight = f.active.reduce((a, s) => a + s.weight, 0)
  const S = globalMuls.reduce((a, g) => a * g.amp, 1)
  const m = kind === 'amplifier' ? 1 + ctx.tune('amp.k', 0.3) * weight * S * eta : 1
  const T = kind === 'amplifier' ? ctx.tune('amp.T', 2) * tMul : 0
  const total = ELEMENTS.reduce((a, e) => a + output[e], 0)

  const named: SigilAnalysis['named'] = []
  for (const def of R.named.all()) {
    const ids = def.detect(f)
    if (ids) named.push({ id: def.id, highlight: ids })
  }

  return {
    kind, output, total, m, T, load, capacity: ctx.capacity, eta, symmetry, leads, junctions, weight,
    cores, lines, unknown, pending, named,
    shapesActive: f.active.length, shapesTotal: f.shapes.filter(s => s.reason !== 'guide').length, features: f,
  }
}
