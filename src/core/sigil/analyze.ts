import { R } from '../registry'
import { discoveryResearchForRule } from '../economy/research-discovery'
import { measurePerformance } from '../performance'
import { buildFeatures } from './features'
import { interweaves } from '../geometry/work-domains'
import { canonicalSubDoc } from './sub-contract'
import { symmetryGeometry } from './symmetry-geometry'
import { boundaryHighlights, boundaryIndex, coreBoundary, withBoundaries, withBoundarySteps } from '../geometry/entities'
import { finishSteps } from '../steps'
import { evalInscription, transliterate, type HouseDef, type InscriptionResult } from './inscription'
import type { RuleDef } from './defs'
import {
  ELEMENTS, type AnalysisLine, type AnalyzeContext, type Core, type CoreResult, type ElementId, type Features, type RulePhase, type SigilAnalysis, type SigilDoc,
} from './types'

const PHASES: RulePhase[] = ['core', 'structure', 'global', 'load', 'derive', 'inscription']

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
  /** Optional recognition scope for diagnostics that consume only selected names. */
  namedFilter?: (id: string) => boolean
}

/** Recognition consumes the already settled geometric facts. It never reruns
 * economic delivery or changes the settled output, load and amplifier terms. */
export function recognizeNamed(f: Features, filter?: AnalyzeOptions['namedFilter']): SigilAnalysis['named'] {
  return withBoundaries(f, () => recognizeNamedMeasured(f, filter))
}
function recognizeNamedMeasured(f: Features, filter?: AnalyzeOptions['namedFilter']): SigilAnalysis['named'] {
  const named: SigilAnalysis['named'] = []
  f.detectionKeys = new Map()
  try {
    for (const def of R.named.all()) {
      if (filter && !filter(def.id)) continue
      const ids = def.detect(f)
      if (ids) named.push({ id: def.id, highlight: boundaryHighlights(f, ids) })
    }
  } finally { delete f.detectionKeys }
  return named
}

export function analyze(doc: SigilDoc, ctx: AnalyzeContext, opts: AnalyzeOptions = {}): SigilAnalysis {
  return measurePerformance('solve', () => finishSteps(analyzeSteps(doc, ctx, opts)))
}

export function* analyzeSteps(doc: SigilDoc, ctx: AnalyzeContext, opts: AnalyzeOptions = {}): Generator<void, SigilAnalysis> {
  const f = buildFeatures(canonicalSubDoc(doc, ctx), ctx, opts.tol)
  yield
  return yield* withBoundarySteps(f, analyzeFeatureSteps(doc, f, ctx, opts))
}
function* analyzeFeatureSteps(doc: SigilDoc, f: Features, ctx: AnalyzeContext, opts: AnalyzeOptions): Generator<void, SigilAnalysis> {
  f.ctx = ctx
  f.geometry ??= symmetryGeometry([...f.src.values()], ctx, new Map(f.active.map(s => [s.id, s.geom])), boundaryIndex(f))
  const tier = ctx.wardTier ?? 1
  const deriveRules: RuleDef[] = []
  const lines: AnalysisLine[] = []
  const unknown: string[] = []
  const pending: string[] = []
  const coreMuls = new Map<string, { rule: string; mul: number }[]>()
  const globalMuls: { rule: string; mul: number; amp: number }[] = []
  const loadMuls = new Map<string, number>()
  let tMul = 1
  let ampWeightShare = 0, ampThroughputShare = 0
  let symmetry: SigilAnalysis['symmetry'] = { n: f.geometry.order, mirror: f.geometry.axis !== undefined, axis: f.geometry.axis }
  let leads = 0
  let junctions = 0
  const candidates: Core[] = []
  let coresSettled = false
  const settleCores = function* (): Generator<void> {
    if (coresSettled) return
    coresSettled = true
    const index = boundaryIndex(f), selected = new Map<string, Core>()
    let work = 0
    for (const core of candidates) {
      if (++work % 128 === 0) yield
      const entity = coreBoundary(f, core, index)
      if (entity) {
        core.geometryId = entity.id
        // Keep highlights in drawing order even if the canonical owner was drawn later.
        core.shapeIds = [...entity.sourceIds].sort((a, b) => f.byId.get(a)!.seq - f.byId.get(b)!.seq)
      }
      const key = entity ? `${entity.id}:${core.element}` : core.id
      const previous = selected.get(key)
      // Licences compete for one boundary/channel. The strongest earned source
      // wins; rule order resolves equal bases, independently of drawing order.
      if (!previous || core.base > previous.base) selected.set(key, core)
    }
    for (const core of selected.values()) (core.kind === 'sub' ? f.subCores : f.cores).push(core)
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i]
      if (line.phase !== 'core' || !line.active) continue
      const own = [...f.cores, ...f.subCores].filter(k => k.rule === line.rule)
      if (!own.length) { lines.splice(i, 1); f.applied.delete(line.rule); continue }
      line.count = own.length; line.value = own[0].base
      line.highlight = [...new Set(own.flatMap(k => k.shapeIds))]
    }
  }

  for (const rule of sortedRules()) {
    if (rule.phase !== 'core') yield* settleCores()
    if ((rule.tier ?? 1) > tier) continue
    if (rule.phase === 'derive') { deriveRules.push(rule); continue }
    if (rule.phase === 'inscription') continue
    const state = ctx.ruleState(rule.id)
    const productionHits = rule.evaluateSteps ? yield* rule.evaluateSteps(f, ctx) : rule.evaluate(f, ctx)
    const hits = productionHits.length || state === 'mastered' ? productionHits : rule.recognize?.(f, ctx) ?? productionHits
    if (hits.length === 0) continue
    const active = state === 'mastered'
    if (active) f.applied.add(rule.id)
    if (!active) {
      if (rule.discovery === 'explore') unknown.push(rule.id)
      else pending.push(rule.id)
    }
    const highlight = boundaryHighlights(f, [...new Set(hits.flatMap(h => h.highlight))])
    // Per-core hits can share the same full junction array. It describes one
    // overlay, not core × junction copies to clone and scan on every hover.
    const pointArrays = new Set(hits.flatMap(h => h.points ? [h.points] : []))
    const points = [...new Set([...pointArrays].flat())]
    const line: AnalysisLine = { rule: rule.id, phase: rule.phase, state, active, highlight, points, count: hits.length }
    if (rule.phase === 'structure' || rule.phase === 'load') line.hits = hits.map(h => ({
      highlight: boundaryHighlights(f, h.highlight), mul: h.mul ?? h.loadMul?.mul,
      ...(h.ampWeightShare !== undefined ? { ampWeightShare: h.ampWeightShare, ampThroughputShare: h.ampThroughputShare } : {}),
    }))
    if (rule.phase === 'core') {
      line.value = hits[0].newCore?.base
      if (active) for (const h of productionHits) if (h.newCore) candidates.push(h.newCore)
    } else if (rule.phase === 'structure') {
      line.mul = Math.max(...hits.map(h => h.mul ?? 1))
      if (hits.some(h => h.ampWeightShare !== undefined || h.ampThroughputShare !== undefined)) {
        line.ampWeightShare = hits.reduce((n, h) => n + (h.ampWeightShare ?? 0), 0)
        line.ampThroughputShare = hits.reduce((n, h) => n + (h.ampThroughputShare ?? 0), 0)
        line.count = hits[0].count ?? hits.length
        line.value = hits[0].value
        if (active) { ampWeightShare += line.ampWeightShare; ampThroughputShare += line.ampThroughputShare }
      }
      const amp = hits.reduce((n, h) => n * (h.ampMul ?? 1), 1)
      if (amp > 1) {
        line.ampMul = amp
        if (active) globalMuls.push({ rule: rule.id, mul: 1, amp })
      }
      if (active) for (const h of hits) if (h.core && h.mul) {
        const arr = coreMuls.get(h.core) ?? []
        arr.push({ rule: rule.id, mul: h.mul })
        coreMuls.set(h.core, arr)
      }
    } else if (rule.phase === 'global') {
      const h = hits[0]
      line.mul = h.mul
      line.ampMul = h.ampMul
      line.tMul = h.tMul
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
    yield
  }
  yield* settleCores()

  // Load settlement
  const pointLoad = ctx.tune('load.point', 0.05)
  const physical = (s: Features['active'][number], field: 'load' | 'weight') =>
    Math.max(s[field], ...(f.aliases?.get(s.id) ?? []).map(id => f.byId.get(id)?.[field] ?? 0))
  let load = f.points.length * pointLoad
  for (const s of f.active) {
    const discount = loadMuls.get(s.id) ?? 1
    // Production anchors reduce the entire local reference cost, including the
    // child's area-scaled settled load. Fixed quality keeps its original basis.
    s.settledLoad = s.prim === 'sub' && !ctx.localSubLoad
      ? Math.max(0, s.load - 1) + discount : physical(s, 'load') * discount
    load += s.settledLoad
  }
  load = Math.round(load * 1000) / 1000
  const expandedLoad = f.points.length * pointLoad + f.active.reduce((sum, s) => {
    if (s.prim !== 'sub') return sum + physical(s, 'load')
    const info = ctx.sub?.(f.src.get(s.id)!.p.did)
    return sum + 1 + (info?.expandedLoad ?? info?.load ?? 0)
  }, 0)
  const hasCores = f.cores.length + f.subCores.length > 0
  const purposeSwitchable = !hasCores && interweaves(f).length > 0
  const kind: SigilAnalysis['kind'] = hasCores ? 'generator'
    : purposeSwitchable && doc.purpose === 'processing' ? 'processing' : 'amplifier'
  const weight = f.active.reduce((a, s) => a + (s.retraced ? 0 : physical(s, 'weight')), 0)
  const S = globalMuls.reduce((a, g) => a * g.amp, 1)
  const gMul = globalMuls.reduce((a, g) => a * g.mul, 1)

  /** Settle load against a capacity: η, core values, derive-phase production and amplifier m. */
  const settle = (capacity: number, record: boolean) => {
    const eta = load <= capacity || load === 0 ? 1 : (capacity / load) ** 2
    const output = Object.fromEntries(ELEMENTS.map(e => [e, 0])) as Record<ElementId, number>
    const cores: CoreResult[] = []
    const finals = new Map<string, number>()
    for (const core of [...f.cores, ...f.subCores]) {
      const muls = coreMuls.get(core.id) ?? []
      const value = muls.reduce((a, m) => a * m.mul, core.base)
      cores.push({ core, value, muls })
      // Imported geometry already carries its own global rewards. Parent globals
      // reward local cores; explicit structure rules handle parent-child interaction.
      const global = core.kind === 'sub' ? 1 : gMul
      output[core.element] += value * global * eta
      finals.set(core.id, value * global * eta)
    }
    // Derive phase: rules that read final core values and produce elements directly.
    for (const rule of deriveRules) {
      const state = ctx.ruleState(rule.id)
      const hits = rule.derive?.(f, ctx, finals) ?? []
      if (hits.length === 0) continue
      const active = state === 'mastered'
      if (record && !active) {
        if (rule.discovery === 'explore') unknown.push(rule.id)
        else pending.push(rule.id)
      }
      let sum = 0
      for (const h of hits) for (const [e, v] of Object.entries(h.produce ?? {})) {
        sum += v ?? 0
        if (active) output[e as ElementId] += v ?? 0
      }
      if (!record) continue
      const highlight = [...new Set(hits.flatMap(h => h.highlight))]
      const pointArrays = new Set(hits.flatMap(h => h.points ? [h.points] : []))
      lines.push({ rule: rule.id, phase: rule.phase, state, active, highlight, points: [...new Set([...pointArrays].flat())], count: hits.length, value: sum })
      if (active) f.applied.add(rule.id)
    }
    const m = kind === 'amplifier' ? 1 + ctx.tune('amp.k', 0.3) * (weight + capacity * ampWeightShare) * S * eta : 1
    return { eta, output, cores, m }
  }

  // Ring inscription: acts after the geometry is known; one house adds capacity, so settle twice.
  let ins: InscriptionResult | undefined
  let fin: ReturnType<typeof settle>
  let capacity = ctx.capacity
  let geometricFour: number
  const tokens = ctx.ins && doc.ins?.text ? transliterate(doc.ins.text) : []
  if (ctx.ins && tokens.some(t => t.glyph)) {
    const raw = settle(ctx.capacity, false)
    geometricFour = ELEMENTS.filter(e => e !== 'aether').reduce((n,e) => n + raw.output[e],0)
    const present = (h: HouseDef) => h.target.kind === 'amp' ? kind === 'amplifier'
      : h.target.kind === 'capacity' ? f.active.length > 0
      : kind === 'generator' && h.target.elements.some(e => raw.output[e] > 0)
    const ev = evalInscription(tokens, ctx.ins, ctx, { symmetry: { n: symmetry.n, mirror: symmetry.mirror }, kind }, present)
    for (const l of ev.lines) lines.push({ rule: l.rule, phase: 'inscription', state: l.state, active: l.active, mul: l.mul, count: l.count, highlight: [], points: [] })
    unknown.push(...ev.unknown)
    pending.push(...ev.pending)
    capacity = ctx.capacity * ev.result.capacityMul
    fin = settle(capacity, true)
    for (const h of ev.result.houses) {
      if (!h.applies) continue
      const def = R.houses.get(h.house)
      if (def?.target.kind === 'element') for (const e of def.target.elements) fin.output[e] *= h.eff
      if (def?.target.kind === 'amp') fin.m = 1 + (fin.m - 1) * h.eff
    }
    ins = { ...ev.result, tokens, raw: { total: ELEMENTS.reduce((a, e) => a + raw.output[e], 0), m: raw.m } }
  } else {
    fin = settle(ctx.capacity, true)
    geometricFour = ELEMENTS.filter(e => e !== 'aether').reduce((n,e) => n + fin.output[e],0)
  }
  const { eta, output, cores, m } = fin
  const structureWeight = kind === 'amplifier' ? capacity * ampWeightShare : 0
  const structureThroughput = kind === 'amplifier' ? ctx.tune('amp.T', 2) * capacity * ampThroughputShare * eta : 0
  const T = kind === 'amplifier' ? ctx.tune('amp.T', 2) * tMul + structureThroughput : 0
  const total = ELEMENTS.reduce((a, e) => a + output[e], 0)

  const named = recognizeNamed(f, opts.namedFilter)

  // Research observations use this layer's real, already settled geometry.
  // Future rules supply evidence only: their cores and effects never enter the
  // feature graph used by subsequent observations or by production settlement.
  const observations: NonNullable<SigilAnalysis['observations']> = []
  for (const rule of sortedRules()) {
    const research = discoveryResearchForRule(rule.id)
    if (!research.length || (ctx.researchPending
      ? !research.some(r => ctx.researchPending!(r.id))
      : ctx.ruleState(rule.id) === 'mastered')) continue
    const recognized = rule.recognize?.(f, ctx)
    const hits = recognized?.length ? recognized : rule.evaluate(f, ctx)
    if (!hits.length) continue
    observations.push({ rule: rule.id, highlight: boundaryHighlights(f, [...new Set(hits.flatMap(h => h.highlight))]) })
  }

  return {
    kind, purposeSwitchable, output, total, geometricFour, m, T, load, expandedLoad, capacity, eta, symmetry, leads, junctions, weight,
    factors: { global: gMul, amp: S, ampK: ctx.tune('amp.k', 0.3), ampBaseT: ctx.tune('amp.T', 2), throughput: tMul,
      ...(structureWeight || structureThroughput ? { structureWeight, structureThroughput } : {}) },
    cores, lines, unknown, pending, named, ins, observations,
    shapesActive: f.active.length, shapesTotal: f.shapes.filter(s => s.reason !== 'guide').length, features: f,
  }
}
