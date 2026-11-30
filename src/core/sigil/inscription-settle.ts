import { R } from '../registry'
import { evalInscription, transliterate, type HouseDef } from './inscription'
import { ELEMENTS, type AnalysisLine, type AnalyzeContext, type ElementId, type SigilAnalysis, type SigilDoc } from './types'

/** Re-settle a geometry-only analysis; no intersections, cores or symmetry are rebuilt. */
export function settleInscription(base: SigilAnalysis, doc: SigilDoc, ctx: AnalyzeContext): SigilAnalysis {
  const tokens = ctx.ins && doc.ins?.text ? transliterate(doc.ins.text) : []
  const inscribed = !!ctx.ins && tokens.some(t => t.glyph)
  if (!inscribed && !base.ins) return base
  const present = (h: HouseDef) => h.target.kind === 'amp' ? base.kind === 'amplifier'
    : h.target.kind === 'capacity' ? base.shapesActive > 0
    : base.kind === 'generator' && h.target.elements.some(e => base.output[e] > 0)
  const ev = evalInscription(tokens, ctx.ins ?? { slots: 0, cap: 1, a: 0, p: 0, capRatio: 0 }, ctx, { symmetry: base.symmetry, kind: base.kind }, present)
  const capacity = ctx.capacity * ev.result.capacityMul
  const eta = base.load <= capacity || base.load === 0 ? 1 : (capacity / base.load) ** 2
  const output = Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Record<ElementId, number>
  const finals = new Map<string, number>()
  for (const { core, value } of base.cores) {
    const final = value * (core.kind === 'sub' ? 1 : base.factors?.global ?? 1) * eta
    output[core.element] += final
    finals.set(core.id, final)
  }
  const derive = R.rules.all().filter(r => r.phase === 'derive' && (r.tier ?? 1) <= (ctx.wardTier ?? 1)).sort((a, b) => a.order - b.order)
  const deriveIds = new Set(derive.map(r => r.id))
  const unknown = base.unknown.filter(id => !deriveIds.has(id)), pending = base.pending.filter(id => !deriveIds.has(id))
  const lines: AnalysisLine[] = base.lines.filter(l => l.phase !== 'derive' && l.phase !== 'inscription')
  lines.push(...ev.lines.map(l => ({ rule: l.rule, phase: 'inscription' as const, state: l.state, active: l.active, mul: l.mul, count: l.count, highlight: [], points: [] })))
  unknown.push(...ev.unknown); pending.push(...ev.pending)
  const features = { ...base.features, ctx, applied: new Set(base.features.applied) }
  for (const id of deriveIds) features.applied.delete(id)
  for (const rule of derive) {
    const state = ctx.ruleState(rule.id), hits = rule.derive?.(features, ctx, finals) ?? []
    if (!hits.length) continue
    const active = state === 'mastered'
    if (!active) (rule.discovery === 'explore' ? unknown : pending).push(rule.id)
    let value = 0
    for (const h of hits) for (const [e, v] of Object.entries(h.produce ?? {})) {
      value += v ?? 0
      if (active) output[e as ElementId] += v ?? 0
    }
    lines.push({ rule: rule.id, phase: 'derive', state, active, value, count: hits.length, highlight: [...new Set(hits.flatMap(h => h.highlight))], points: hits.flatMap(h => h.points ?? []) })
    if (active) features.applied.add(rule.id)
  }
  let { m, T, factors } = base
  if (base.kind === 'amplifier') {
    const { global, amp, ampK, ampBaseT, throughput } = base.factors!
    let weightShare = 0, throughputShare = 0
    for (const line of lines) {
      if (line.phase !== 'structure' || !line.active) continue
      weightShare += line.ampWeightShare ?? 0
      throughputShare += line.ampThroughputShare ?? 0
    }
    // Structure shares are geometric, but their contributions use the inscribed capacity.
    const structureWeight = capacity * weightShare
    const structureThroughput = ampBaseT * capacity * throughputShare * eta
    m = 1 + ampK * (base.weight + structureWeight) * amp * eta
    T = ampBaseT * throughput + structureThroughput
    factors = { global, amp, ampK, ampBaseT, throughput,
      ...(structureWeight || structureThroughput ? { structureWeight, structureThroughput } : {}) }
  }
  for (const h of ev.result.houses) {
    if (!h.applies) continue
    const def = R.houses.get(h.house)
    if (def?.target.kind === 'element') for (const e of def.target.elements) output[e] *= h.eff
    if (def?.target.kind === 'amp') m = 1 + (m - 1) * h.eff
  }
  return { ...base, output, total: ELEMENTS.reduce((sum, e) => sum + output[e], 0), m, T, factors, capacity, eta, lines, unknown, pending, features,
    ins: inscribed ? { ...ev.result, tokens, raw: base.ins?.raw ?? { total: base.total, m: base.m } } : undefined }
}
