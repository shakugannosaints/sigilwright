import Decimal from 'break_eternity.js'
import { Game } from '../../core/economy/game'
import { elementBases, elementResearch, TERNARY_FUSIONS } from '../../core/elements'
import { R } from '../../core/registry'
import { deserialize, serialize } from '../../core/save/save'
import { EPS } from '../../core/math/vec'
import { addShape } from '../../core/sigil/ops'
import { ELEMENTS, emptyDoc, type ElementId, type SigilDoc } from '../../core/sigil/types'
import { amplifierCapacity, generatorRates } from '../../content/economy/nodes'

export type RecommendationTarget = { kind: 'generator'; elements: ElementId[] } | { kind: 'amplifier' }
export interface Recommendation {
  doc: SigilDoc
  family: 'nested' | 'chambers' | 'confluence' | 'rings'
  rates: Partial<Record<ElementId, string>>
  m: number; throughput: string; load: number; capacity: number; efficiency: number
  score: number
}
export interface RecommendationResult {
  context: string; target: RecommendationTarget; candidates: Recommendation[]; tested: number; elapsedMs: number
}
export const RECOMMENDATION_LIMIT = 96, RECOMMENDATION_SHAPES = 512
const DIRECT = {
  fire: { prim: 'tri', rule: 'core.tri', sides: 3, word: 'ABC' },
  earth: { prim: 'square', rule: 'core.square', sides: 4, word: 'GHI' },
  water: { prim: 'hex', rule: 'core.hex', sides: 6, word: 'DEF' },
  wind: { prim: 'segment', rule: 'core.spokes', sides: 6, word: 'KLM' },
  aether: { prim: 'pent', rule: 'core.pent', sides: 5, word: 'QRS' },
} as const
type DirectElement = keyof typeof DIRECT
const direct = (e: ElementId): e is DirectElement => e in DIRECT
const mastered = (g: Game, id: string) => g.ctx().ruleState(id) === 'mastered' && (R.rules.get(id)?.tier ?? 1) <= g.ctx().wardTier!

/** Only offer channels whose actual core / confluence licences are active. */
export function recommendationElements(g: Game): ElementId[] {
  const base = new Set(ELEMENTS.filter((e): e is DirectElement => direct(e)
    && g.isUnlocked('prim', DIRECT[e].prim) && mastered(g, DIRECT[e].rule)))
  return ELEMENTS.filter(e => {
    if (direct(e)) return base.has(e)
    const sources = elementBases(e), research = elementResearch(e)
    return !!sources?.every(x => base.has(x)) && g.isUnlocked('prim', 'circle')
      && mastered(g, e in TERNARY_FUSIONS ? 'dv.triconfluence' : 'dv.confluence')
      && (!research || g.ctx().tune('elements.' + e, 0) > 0)
  })
}

/** Excludes clocks, balances and library edits: generated drawings have no references or paid pigment. */
export function recommendationContext(g: Game): string {
  return JSON.stringify([g.economicContextKey(), R.primitives.all().filter(p => g.isUnlocked('prim', p.id)).map(p => p.id),
    ['k', 'output.mul', 'ampT.mul', ...ELEMENTS.map(e => e + '.mul')].map(id => g.stats.getD(id).toString())])
}
export function recommendationSnapshot(g: Game): string {
  // Album records also supply native income/capability modifiers, so retain them.
  return serialize({ ...g.state, designs: {}, designOrder: [], designFolders: [], studioDraft: undefined,
    speedrun: undefined, blueprint: { nodes: [], links: [] }, supplyPlans: {} })
}
function normalizeTarget(g: Game, target: RecommendationTarget): RecommendationTarget {
  if (target.kind === 'amplifier') return { kind: 'amplifier' }
  const elements = ELEMENTS.filter(e => target.elements.includes(e))
  const available = recommendationElements(g)
  if (!elements.length || elements.some(e => !available.includes(e))) throw new Error('recommendation.target')
  return { kind: 'generator', elements }
}

type Point = { x: number; y: number }
function drawing() {
  let doc = emptyDoc()
  const circles = new Set<string>()
  return {
    put(prim: string, p: Record<string, number>) { doc = addShape(doc, prim, p).doc },
    circle(c: Point, r: number) {
      if (Math.hypot(c.x, c.y) < 1e-9 && Math.abs(r - 1) < 1e-9) return
      const key = [c.x, c.y, r].map(x => Math.round(x * 1e9)).join(':')
      if (!circles.has(key)) { circles.add(key); doc = addShape(doc, 'circle', { cx: c.x, cy: c.y, r }).doc }
    },
    get doc() { return doc },
  }
}
type Drawing = ReturnType<typeof drawing>
const origin = { x: 0, y: 0 }, TAU = Math.PI * 2
const point = (c: Point, r: number, a: number) => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) })
function core(d: Drawing, e: DirectElement, c: Point, r: number, layers: number, rings: boolean | 'circum', rot: number) {
  const spec = DIRECT[e]
  if (e === 'wind') {
    const arms = Math.min(12, layers * 3 + 3)
    for (let i = 0; i < arms; i++) {
      const tip = point(c, r, rot + TAU * i / arms)
      d.put('segment', { x1: c.x, y1: c.y, x2: tip.x, y2: tip.y })
    }
    if (rings) d.circle(c, r)
    return
  }
  for (let i = 0; i < layers; i++) {
    const radius = r * Math.cos(Math.PI / spec.sides) ** i
    d.put(spec.prim, { cx: c.x, cy: c.y, R: radius, rot })
    if (rings) { d.circle(c, radius); if (rings === true) d.circle(c, radius * Math.cos(Math.PI / spec.sides)) }
  }
}
function unit(d: Drawing, e: ElementId, c: Point, r: number, layers: number, rings: boolean | 'circum', rot: number) {
  if (direct(e)) { core(d, e, c, r, layers, rings, rot); return }
  const sources = elementBases(e)!
  const count = sources.length, radius = r * .6
  for (let i = 0; i < count; i++) {
    const angle = rot + TAU * i / count
    // Equal discs at one-radius distance, with each source outside the other discs.
    const disc = point(c, count === 2 ? radius / 2 : radius / Math.sqrt(3), angle)
    const center = point(c, r * .65, angle)
    d.circle(disc, radius)
    core(d, sources[i], center, r * (count === 2 ? .23 : .2), layers, rings, angle)
  }
}
function leads(d: Drawing, n: number) {
  for (let i = 0; i < n; i++) d.put('ray', { x: 0, y: 0, a: Math.PI / 2 + TAU * i / n })
}
function generator(target: Extract<RecommendationTarget, { kind: 'generator' }>, layers: number, copies: number, rings: boolean, rays: number, rot: number): SigilDoc {
  const d = drawing(), units = Array.from({ length: copies }, () => target.elements).flat(), n = units.length
  const radius = n === 1 ? .94 : Math.min(.38, .56 * Math.sin(Math.PI / n))
  units.forEach((e, i) => unit(d, e, n === 1 ? origin : point(origin, .59, rot + TAU * i / n), radius, layers, rings, rot))
  leads(d, rays)
  return d.doc
}
function amplifier(circles: number, rays: number, chambers: boolean): SigilDoc {
  const d = drawing()
  for (let i = 0; i < circles; i++) {
    if (chambers) {
      const c = point(origin, .55, TAU * i / circles)
      d.circle(c, Math.min(.4, .52 * Math.sin(Math.PI / Math.max(2, circles))))
    } else d.circle(origin, .12 + .82 * i / Math.max(1, circles - 1))
  }
  leads(d, rays)
  return { ...d.doc, purpose: 'amplifier' }
}

/** A hexagonal lattice keeps productive cells separate as the drawing grows. */
function cells(count: number) {
  const side = Math.ceil(Math.sqrt(count)), points: Point[] = []
  for (let y = -side; y <= side; y++) for (let x = -side; x <= side; x++) points.push({ x: x + y / 2, y: y * Math.sqrt(3) / 2 })
  points.sort((a, b) => a.x * a.x + a.y * a.y - b.x * b.x - b.y * b.y || Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x))
  const chosen = points.slice(0, count), scale = .94 / (Math.max(...chosen.map(p => Math.hypot(p.x, p.y))) + .46)
  return chosen.map(p => ({ c: { x: p.x * scale, y: p.y * scale }, r: .46 * scale, rot: Math.atan2(p.y, p.x) + Math.PI / 2 }))
}
function packedGenerator(target: Extract<RecommendationTarget, { kind: 'generator' }>, copies: number, layers: number, incircle: boolean): SigilDoc {
  const d = drawing(), elements = Array.from({ length: copies }, () => target.elements).flat()
  cells(elements.length).forEach(({ c, r, rot }, i) => unit(d, elements[i], c,
    elements.length === 1 && elements[i] !== 'wind' ? 1 : r, layers, incircle ? true : 'circum', rot))
  return d.doc
}
function packedAmplifier(count: number): SigilDoc {
  const d = drawing()
  for (const { c, r } of cells(count)) d.circle(c, r)
  return { ...d.doc, purpose: 'amplifier' }
}
function withRays(doc: SigilDoc, count: number): SigilDoc {
  const d = drawing()
  for (const shape of doc.shapes) if (shape.prim !== 'ray') d.put(shape.prim, shape.p)
  leads(d, count)
  return { ...d.doc, ins: doc.ins, purpose: doc.purpose }
}
/** Optional rings/layers below the player's precision must not discard a usable layout. */
function preciseDrawing(g: Game, doc: SigilDoc): SigilDoc {
  const precision = g.ctx().precision
  return { ...doc, shapes: doc.shapes.filter(shape => {
    const geom = R.primitives.must(shape.prim).geom(shape.p)
    return geom.size >= precision - 1e-9 && geom.extent <= 1 + 2 * EPS
  }) }
}
function* templates(g: Game, target: RecommendationTarget): Generator<{ doc: SigilDoc; family: Recommendation['family'] }> {
  const ray = g.isUnlocked('prim', 'ray'), rays = ray ? [0, 3, 6, 12] : [0]
  if (target.kind === 'amplifier') {
    for (const count of [1, 3, 6, 10, 16, 24, 36, 48]) for (const n of rays)
      yield { doc: amplifier(count, n, false), family: 'rings' }
    for (const count of [3, 6]) for (const n of rays)
      yield { doc: amplifier(count, n, true), family: 'chambers' }
  } else {
    for (const layers of [1, 2, 3, 4]) for (const rings of [false, true]) for (const n of rays)
      yield { doc: generator(target, layers, 1, rings, n, Math.PI / 2), family: target.elements.some(e => !direct(e)) ? 'confluence' : 'nested' }
    for (const copies of [2, 3]) for (const rings of [false, true]) for (const n of rays)
      yield { doc: generator(target, 1, copies, rings, n, Math.PI / 2), family: 'chambers' }
  }
}
const word = (chars: string, n: number) => n < 3 ? chars[1].repeat(n) : chars[0] + chars[1].repeat(n - 2) + chars[2]
function inscriptions(g: Game, target: RecommendationTarget): string[] {
  const slots = Math.min(72, Math.floor(g.ctx().ins?.slots ?? 0))
  if (!slots) return []
  const words = target.kind === 'amplifier' ? ['TVW'] : [...new Set(target.elements.map(e => direct(e) ? DIRECT[e].word : 'NOP'))]
  const phrase = (size: number) => words.map((chars, i) => word(chars, Math.floor(size / words.length) + (i < size % words.length ? 1 : 0))).filter(Boolean).join(' ')
  return [...new Set([phrase(slots), word('XYZ', slots), phrase(Math.ceil(slots / 2)) + ' ' + word('XYZ', Math.floor(slots / 2))])]
}
function log(value: Decimal): number { return Math.max(-1e100, Math.min(1e100, value.log10().toNumber())) }

/** Uses the native read-only economic settlement, including overlap taxes and overload. */
export function* measureRecommendation(g: Game, target: RecommendationTarget, doc: SigilDoc, family: Recommendation['family']): Generator<void, Recommendation | undefined> {
  if (!doc.shapes.length || doc.shapes.length > RECOMMENDATION_SHAPES || !g.designToolsAvailable(doc)) return
  const settled = yield* g.inspectEconomicDocSteps(doc)
  const a = g.draftAnalysis(doc, 'd-1'), economy = settled?.economy
  if (!a || !economy || a.kind !== target.kind || a.features.active.length !== doc.shapes.length) return
  const env = { stats: g.stats, k: g.stats.get('k'), analysis: { ...a, economy }, ...g.flowUnit() }
  const flow = generatorRates(env), rates: Recommendation['rates'] = {}
  for (const e of ELEMENTS) if (new Decimal(flow[e]).gt(0)) rates[e] = g.produceUnit(e).mul(flow[e]).toString()
  const throughput = amplifierCapacity(env)
  let score: number
  if (target.kind === 'generator') {
    if (target.elements.some(e => !rates[e] || !new Decimal(rates[e]!).isFinite())) return
    score = target.elements.reduce((sum, e) => sum + log(new Decimal(rates[e]!)), 0) / target.elements.length
  } else {
    if (!(a.m > 1) || !Number.isFinite(a.m) || !throughput.gt(0) || !throughput.isFinite()) return
    score = Math.log10(a.m - 1) + .5 * log(throughput)
  }
  return { doc, family, rates, m: a.m, throughput: throughput.toString(), load: a.load, capacity: a.capacity, efficiency: a.eta, score }
}

/** Bounded template/parameter search. It never advances time, buys rights or publishes drafts. */
export function* recommendSigils(g: Game, requested: RecommendationTarget, progress?: (tested: number) => void,
  budget = { candidates: RECOMMENDATION_LIMIT, ms: 8_000 }): Generator<void, RecommendationResult> {
  const target = normalizeTarget(g, requested), context = recommendationContext(g), start = performance.now()
  let tested = 0
  const found: Recommendation[] = [], seen = new Map<string, Recommendation | undefined>()
  const exhausted = () => tested >= budget.candidates || performance.now() - start >= budget.ms
  function* consider(doc: SigilDoc, family: Recommendation['family']): Generator<void, Recommendation | undefined> {
    if (doc.shapes.length > RECOMMENDATION_SHAPES) return
    doc = preciseDrawing(g, doc)
    const key = JSON.stringify(doc)
    if (seen.has(key)) return seen.get(key)
    if (exhausted()) return
    tested++
    const candidate = yield* measureRecommendation(g, target, doc, family)
    seen.set(key, candidate)
    if (candidate) found.push(candidate)
    progress?.(tested)
    yield
    return candidate
  }
  for (const { doc, family } of templates(g, target)) {
    if (exhausted()) break
    yield* consider(doc, family)
  }
  const compare = (a: Recommendation, b: Recommendation) => b.score - a.score || a.doc.shapes.length - b.doc.shapes.length
  const texts = inscriptions(g, target)
  // Fit useful construction counts against native load, including contact load,
  // anchoring discounts and the current inscription's capacity effect.
  function* fit(build: (count: number) => SigilDoc, family: Recommendation['family'], guess: number, max: number): Generator<void> {
    if (max < 1) return
    let lower = 0, upper = max + 1, count = Math.max(1, Math.min(max, Math.round(guess)))
    const visited = new Set<number>()
    for (let step = 0; step < 7 && !exhausted() && !visited.has(count); step++) {
      visited.add(count)
      const doc = build(count)
      // Include production inscriptions before expensive capacity fitting so
      // even a time-limited search retains fully equipped candidates.
      const candidate = yield* consider(!doc.ins && texts.length ? { ...doc, ins: { text: texts[0], layout: 'ring' } } : doc, family)
      if (!candidate) { upper = Math.min(upper, count) }
      else {
        const ratio = candidate.load / candidate.capacity
        if (Math.abs(1 - ratio) < .002) break
        if (ratio < 1) lower = count; else upper = count
        const estimate = ratio < 1 ? Math.max(count + 1, Math.round(count / Math.max(.01, ratio)))
          : Math.min(count - 1, Math.round(count / ratio))
        if (estimate > lower && estimate < upper && !visited.has(estimate)) { count = estimate; continue }
      }
      if (upper - lower <= 1) break
      count = Math.floor((lower + upper) / 2)
    }
  }
  function* fitRays(seed: Recommendation): Generator<void> {
    const base = yield* consider(withRays(seed.doc, 0), seed.family)
    const rays = seed.doc.shapes.filter(s => s.prim === 'ray').length
    const per = base && rays ? Math.max(.5, (seed.load - base.load) / rays) : 1.5
    yield* fit(n => withRays(seed.doc, n), seed.family,
      (seed.capacity - (base?.load ?? seed.load)) / per, RECOMMENDATION_SHAPES - seed.doc.shapes.filter(s => s.prim !== 'ray').length)
  }
  if (target.kind === 'amplifier') {
    for (const rays of [0, ...(g.isUnlocked('prim', 'ray') ? [12] : [])])
      yield* fit(n => amplifier(n, rays, false), 'rings', g.ctx().capacity, RECOMMENDATION_SHAPES - rays)
    yield* fit(packedAmplifier, 'chambers', g.ctx().capacity, RECOMMENDATION_SHAPES)
  } else {
    if (g.isUnlocked('prim', 'ray')) {
      const seeds = [...found].sort(compare).slice(0, 2)
      for (const seed of seeds) yield* fitRays(seed)
    }
    for (const layers of [1, 2]) {
      const build = (copies: number) => packedGenerator(target, copies, layers, mastered(g, 'st.incircle'))
      const sample = build(2), perCopy = sample.shapes.reduce((n, shape) => n + R.primitives.must(shape.prim).load(shape.p), 0) / 2
      yield* fit(build, 'chambers', g.ctx().capacity / perCopy,
        Math.max(1, Math.floor(RECOMMENDATION_SHAPES / (sample.shapes.length / 2))))
    }
  }
  // Refine a small shortlist with the player's current inscription slots.
  const seeds = [...found].sort(compare).slice(0, 3)
  for (const seed of seeds) for (const text of texts) {
    if (exhausted()) break
    yield* consider({ ...seed.doc, ins: { text, layout: 'ring' } }, seed.family)
  }
  // Spend small residual budgets on additional producing cores, reusing the
  // existing circle and mirrored orientation rather than adding decoration.
  if (target.kind === 'generator') {
    const seeds = [...found].sort(compare).filter(c => c.load < c.capacity).slice(0, 2)
    for (const seed of seeds) {
      const cores = seed.doc.shapes.filter(s => target.elements.some(e => direct(e) && DIRECT[e].prim === s.prim))
        .filter(s => s.prim !== 'segment').sort((a, b) => a.p.R - b.p.R)
      for (const index of new Set([0, Math.floor(cores.length / 2), cores.length - 1])) {
        if (exhausted()) break
        const shape = cores[index], spec = shape && Object.values(DIRECT).find(spec => spec.prim === shape.prim)
        if (spec) yield* consider(addShape(seed.doc, shape.prim, { ...shape.p, rot: shape.p.rot + Math.PI / spec.sides }).doc, seed.family)
      }
    }
  }
  // Capacity inscriptions can open new room after the first fitting pass.
  if (target.kind === 'generator' && g.isUnlocked('prim', 'ray'))
    for (const seed of [...found].sort(compare).slice(0, 2).filter(c => c.load < c.capacity * .98)) yield* fitRays(seed)
  found.sort(compare)
  // Keep three readable alternatives, including the strongest measured candidate.
  const candidates: Recommendation[] = []
  for (const candidate of found) {
    if (candidates.some(c => c.family === candidate.family && c.doc.shapes.length === candidate.doc.shapes.length)) continue
    candidates.push(candidate)
    if (candidates.length === 3) break
  }
  return { context, target, candidates, tested, elapsedMs: performance.now() - start }
}

export function recommendationGame(snapshot: string): Game { return new Game(deserialize(snapshot)) }

/** Copies only a currently usable, independently editable drawing through the ordinary save API. */
export function copyRecommendation(g: Game, result: RecommendationResult, index: number, name: string): string | undefined {
  const candidate = result.candidates[index]
  if (!candidate || recommendationContext(g) !== result.context || !g.designToolsAvailable(candidate.doc)) return
  normalizeTarget(g, result.target)
  return g.createDesign(name, candidate.doc)
}
