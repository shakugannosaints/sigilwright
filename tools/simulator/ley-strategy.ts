import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { analyzeLey, chord, type LeyAnalysis, type LeyLine, type LeyPoint, type LeyState, type LeyVec } from '../../src/core/ley/ley'
import { makeArc, polar, strokePoints, tangentStroke, validStroke } from '../../src/core/ley/geometry'
import { cloneLey } from '../../src/core/ley/presets'
import { SPELLCRAFT_EXAMPLES } from '../../src/content/ley/spellcraft-examples'
import { desarguesLayout, gridLayout, pappusLayout, quadLayout, type LeyLayout } from './ley_layouts'

export interface LeyStrategyCandidate {
  id: string
  layout: LeyState
  /** One multiplier per supplied physical instance, in exactly the supplied order. */
  multipliers: number[]
  named: string[]
  mean: number
  families: string[]
  spellcraftRelations: number
}
export interface LeyStrategyOptions { limit?: number }

const legalPoint = (p: LeyVec) => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.hypot(p.x, p.y) <= 1 + 1e-10
const caches = new WeakMap<Game, Map<string, LeyAnalysis>>()

/** Geometry-only key. Callers must additionally key their own production/economy inputs. */
export function leyStrategyContextKey(g: Game): string {
  const ctx = g.leyCtx()
  return JSON.stringify([g.leyOpen(), ctx.maxLines, ctx.tol, ctx.spellcraft,
    R.leyRules.all().map(r => [r.id, r.params?.(ctx)]),
    R.leyNamed.all().map(n => [n.id, n.weight, ctx.namedActive?.(n.id)])])
}

/** Fill spare sites on existing tracks, favouring separation instead of repeating core sites. */
function fillSites(seed: LeyVec[], lines: LeyLine[], count: number): LeyVec[] {
  const sites = seed.map(p => ({ x: p.x, y: p.y }))
  const onTracks = lines.flatMap(line => strokePoints(line, 32)).filter(p => legalPoint(p) && Math.hypot(p.x, p.y) <= .98)
  // Straight tracks have only their two boundary endpoints; sample their whole chord.
  for (const line of lines) if (!line.kind) {
    const ends = chord(line)
    if (ends) for (let i = 1; i < 32; i++) onTracks.push({ x: ends[0].x + (ends[1].x - ends[0].x) * i / 32, y: ends[0].y + (ends[1].y - ends[0].y) * i / 32 })
  }
  const fallback = Array.from({ length: Math.max(64, count * 4) }, (_, i) => polar({ x: 0, y: 0 }, .94 * Math.sqrt((i + .5) / Math.max(64, count * 4)), i * 2.399963229728653))
  while (sites.length < count) {
    const distance = (p: LeyVec) => Math.min(...sites.map(q => Math.hypot(p.x - q.x, p.y - q.y)))
    let pool = onTracks.filter(p => distance(p) > .115)
    if (!pool.length) pool = fallback.filter(p => distance(p) > 1e-6)
    const best = pool.reduce<LeyVec | undefined>((a, b) => !a || distance(b) > distance(a) ? b : a, undefined)
    if (!best) break
    sites.push({ ...best })
  }
  return sites
}

function boundedLines(lines: LeyLine[]): LeyLine[] {
  return lines.flatMap(line => {
    if (line.kind) return validStroke(line, 1 + 1e-10) ? [line] : []
    const ends = chord(line)
    return ends ? [{ ...line, a: ends[0], b: ends[1] }] : []
  })
}

/** Finite, deterministic family shortlist. It ranks no resource and grants no capability.
 * The default eight retain the baseline, spread line and each unlocked family;
 * extra slots add other named layouts and reversed site assignment, never mean-based pruning.
 * Generated strokes fit the active budget; an existing baseline retains dormant strokes.
 */
export function leyStrategyCandidates(g: Game, points: LeyPoint[] = g.leyPoints(), baseline: LeyState = g.state.ley,
  options: LeyStrategyOptions = {}): LeyStrategyCandidate[] {
  const limit = Math.max(1, Math.min(20, Math.floor(options.limit ?? 8))), open = g.leyOpen(), ctx = g.leyCtx()
  const budget = Math.max(0, Math.floor(ctx.maxLines)), count = points.length, contextKey = leyStrategyContextKey(g)
  const candidates: LeyStrategyCandidate[] = [], seen = new Set<string>()
  let cache = caches.get(g)
  if (!cache) { cache = new Map(); caches.set(g, cache) }
  const add = (id: string, layout: LeyState) => {
    if (candidates.length >= limit) return
    const actual = points.map(p => { const site = layout.pos[p.id] ?? p; return { ...p, x: site.x, y: site.y } })
    const key = JSON.stringify([contextKey, actual, layout.lines.map(({ id: _id, ...line }) => line)])
    if (seen.has(key)) return
    seen.add(key)
    let analysis = cache.get(key)
    if (!analysis) {
      analysis = analyzeLey(actual, layout.lines, { ...ctx, maxLines: open ? budget : 0 }, R.leyRules.all(), R.leyNamed.all())
      cache.set(key, analysis)
      if (cache.size > 128) cache.delete(cache.keys().next().value!)
    }
    candidates.push({ id, layout: cloneLey(layout), multipliers: actual.map(p => analysis!.mul[p.id] ?? 1), named: [...analysis.named], mean: analysis.mean,
      families: [...new Set(analysis.spellcraft.relations.filter(r => r.usedBy.length).map(r => r.family))],
      spellcraftRelations: analysis.spellcraft.relations.filter(r => r.usedBy.length).length })
  }
  add('baseline', { pos: { ...baseline.pos, ...Object.fromEntries(points.map(p => [p.id, { x: p.x, y: p.y }])) }, lines: baseline.lines })
  if (!open || !budget || count < 2 || limit === 1) return candidates
  const templates: LeyLayout[] = []
  const template = (id: string, seed: LeyVec[], strokes: LeyLine[], complete = false) => {
    if (seed.length > count || !seed.every(legalPoint) || complete && strokes.length > budget) return
    const lines = boundedLines(strokes.slice(0, budget))
    if (!lines.length) return
    const pts = fillSites(seed, lines, count)
    if (pts.length === count) templates.push({ id, pts, lines })
  }
  const spread = Array.from({ length: count }, (_, i) => ({ x: -.95 + 1.9 * i / Math.max(1, count - 1), y: 0 }))
  template('spread-line', spread, [{ id: 'strategy-line', a: { x: -.95, y: 0 }, b: { x: .95, y: 0 } }])
  const named = [desarguesLayout(), pappusLayout(), gridLayout(), quadLayout()].filter(l => l.pts.length <= count && l.lines.length <= budget)
  if (named[0]) template(`named-${named[0].id}`, named[0].pts, named[0].lines, true)
  if (ctx.spellcraft?.tangent) {
    const pair = [{ x: -.44, y: 0 }, { x: .44, y: 0 }]
    template('tangent-pair', pair, [1, -1].map(side => tangentStroke(`strategy-tangent-${side}`, pair[0], pair[1], side)!))
  }
  if (ctx.spellcraft?.orbit && count >= 5) {
    const focus = { x: -.3, y: 0 }, pts = [focus, ...[.3, .6].flatMap(r => [-.7, .7].map(a => polar(focus, r, a)))]
    const lines = [.3, .6].map((r, i) => makeArc(`strategy-orbit-${i}`, focus, r, -.9, 1.8))
    template('orbit-layers', pts, [...lines, ...[3, 4].map(i => ({ id: `strategy-radial-${i}`, a: focus, b: pts[i] }))])
  }
  if (ctx.spellcraft?.junction && count >= 3) {
    const pts = [{ x: 0, y: 0 }, { x: .55, y: 0 }, { x: 0, y: .55 }]
    template('junction-cross', pts, [{ id: 'strategy-cross-x', a: { x: -.8, y: 0 }, b: { x: .8, y: 0 } },
      { id: 'strategy-cross-y', a: { x: 0, y: -.8 }, b: { x: 0, y: .8 } }])
  }
  if (ctx.spellcraft?.tangent && ctx.spellcraft.orbit && ctx.spellcraft.junction) {
    const example = SPELLCRAFT_EXAMPLES.find(e => e.id === 'combined')!
    template('spellcraft-combined', example.points, example.strokes)
  }
  for (const other of named.slice(1)) template(`named-${other.id}`, other.pts, other.lines, true)
  if (ctx.spellcraft?.orbit) {
    const example = SPELLCRAFT_EXAMPLES.find(e => e.id === 'orbits')!
    template('orbit-three-layers', example.points, example.strokes)
  }
  for (const reverse of [false, true]) for (const layout of templates) {
    if (reverse && layout.id === 'spread-line') continue
    const sites = reverse ? [...layout.pts].reverse() : layout.pts
    add(layout.id + (reverse ? '-reversed' : ''), { pos: Object.fromEntries(points.map((p, i) => [p.id, sites[i]])), lines: layout.lines })
  }
  return candidates
}

export interface LeySelectionOptions extends LeyStrategyOptions {
  /** Registry ID, e.g. 'desargues'. Recognition is checked on the actual candidate. */
  requireNamed?: string
  /** Exact full-blueprint projection for this currency; winner and baseline are verified natively. */
  evaluate?: (g: Game, candidate: LeyStrategyCandidate) => Decimal
}

/** Select by the requested currency's entire current blueprint, and leave its winning layout applied.
 * Passing an independent delivery evaluator limits native flow solves to baseline and winner.
 * Candidate analysis is cached; production scores are freshly evaluated for every call.
 */
export function selectLeyStrategy(g: Game, currency: string, options: LeySelectionOptions = {}) {
  const original = cloneLey(g.state.ley), candidates = leyStrategyCandidates(g, undefined, undefined, options)
  const available = candidates.filter(c => !options.requireNamed || c.named.includes(options.requireNamed))
  if (!available.length) throw new Error(`No legal ley candidate for ${options.requireNamed}`)
  const evaluations: { id: string; rate: string }[] = []
  let nativeEvaluations = 0
  try {
    let winner = available[0], best: Decimal | undefined
    for (const candidate of available) {
      g.setLey(candidate.layout)
      const rate = options.evaluate ? options.evaluate(g, candidate) : (nativeEvaluations++, g.rate(currency))
      if (!rate.isFinite() || rate.lt(0)) throw new Error(`Invalid ley production score: ${candidate.id}/${currency}`)
      evaluations.push({ id: candidate.id, rate: rate.toString() })
      if (!best || rate.gt(best)) { winner = candidate; best = rate }
    }
    g.setLey(candidates[0].layout)
    const baselineRate = g.rate(currency); nativeEvaluations++
    g.setLey(winner.layout)
    const rate = g.rate(currency); nativeEvaluations++
    if (options.evaluate && rate.sub(best!).abs().div(rate.max(best!).max(1)).gt(1e-8))
      throw new Error(`Ley projection differs from native ${currency}: ${winner.id}`)
    if (!options.requireNamed && rate.lt(baselineRate.mul(1 - 1e-10)))
      throw new Error(`Ley selection reduced native ${currency} production`)
    return { candidate: winner, rate, baselineRate, evaluations, candidatesCount: candidates.length, nativeEvaluations }
  } catch (error) { g.setLey(original); throw error }
}
