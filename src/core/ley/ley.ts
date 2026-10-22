import { onStroke } from './geometry'
import { analyzeSpellcraft } from './spellcraft'

/**
 * Ley map (chapter V): a unit disk on which each slot-using facility has a position,
 * crossed by straight ley lines. Pure geometry, no economy imports.
 *
 * A line is *active* when at least three points lie on it (distance ≤ tol).
 * Ley rules turn incidences into per-point multipliers; named configurations
 * (complete quadrilateral, Pappus, Desargues …) grant a bonus to every generator point.
 */

export interface LeyVec { x: number; y: number }
export interface LeyLine {
  id: string; a: LeyVec; b: LeyVec
  /** Omitted on the original, disk-spanning straight ley lines. */
  kind?: 'segment' | 'arc'
  /** Signed tan(sweep / 4); circular arcs are at most 160 degrees. */
  bulge?: number
}
export interface LeyState {
  /** Node id → position in the unit disk. */
  pos: Record<string, LeyVec>
  lines: LeyLine[]
}
export interface LeyPoint { id: string; x: number; y: number; /** Generator sigil: receives the multiplier. */ gen: boolean }

export interface LeyCtx {
  tol: number
  /** Lines beyond this count (in drawing order) stay dormant. */
  maxLines: number
  tune(key: string, fallback: number): number
  /** Geometry remains recognized before its named configuration is formally collected. */
  namedActive?(id: string): boolean
  spellcraft?: import('./spellcraft').SpellcraftContext
}

export interface LeyLineInfo {
  id: string
  /** Point ids on the line, sorted along it. */
  members: string[]
  /** Position of each member along the line (same order). */
  t: number[]
  active: boolean
  dormant: boolean
}

export interface LeyModel {
  /** Co-located blueprint nodes share one geometric point. */
  aliases: Map<string, string>
  points: LeyPoint[]
  byId: Map<string, LeyPoint>
  lines: LeyLineInfo[]
  active: LeyLineInfo[]
  /** Point id → active lines through it. */
  degree: Map<string, number>
}

export interface LeyRuleDef {
  id: string
  nameKey: string
  icon: string
  order: number
  /** Current coefficients used by the player-facing description. */
  params?(ctx: LeyCtx): Record<string, number>
  /** Multipliers per point id (1 = neutral). */
  evaluate(m: LeyModel, ctx: LeyCtx): Record<string, number>
}

export interface LeyNamedDef {
  id: string
  nameKey: string
  flavorKey?: string
  icon: string
  order: number
  /** Multiplier applied to every generator point. */
  bonus: number
  /** Minor configuration ("curio"): constant-size reward; `bonus` stays 1. */
  minor?: import('../sigil/defs').CurioInfo
  detect(m: LeyModel): boolean
}

export interface LeyAnalysis {
  model: LeyModel
  /** Final multiplier per point id. */
  mul: Record<string, number>
  /** Per-rule contribution (geometric mean over generator points, and how many points it touched). */
  hits: { rule: string; mean: number; points: number }[]
  named: string[]
  /** Geometric mean multiplier across generator points (1 when there are none). */
  mean: number
  spellcraft: import('./spellcraft').SpellcraftAnalysis
}

const dist = (p: LeyVec, a: LeyVec, b: LeyVec) => {
  const dx = b.x - a.x, dy = b.y - a.y
  const L = Math.hypot(dx, dy)
  if (L < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y)
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / L
}

export function buildLeyModel(points: LeyPoint[], lines: LeyLine[], ctx: LeyCtx): LeyModel {
  const byId = new Map(points.map(p => [p.id, p]))
  const aliases = new Map<string, string>()
  const unique: LeyPoint[] = []
  const buckets = new Map<string, number[]>()
  const eps = 1e-6
  for (const p of points) {
    const x = Math.floor(p.x / eps), y = Math.floor(p.y / eps)
    let first = Infinity
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const i of buckets.get(`${x + dx},${y + dy}`) ?? [])
        if (i < first && Math.hypot(unique[i].x - p.x, unique[i].y - p.y) <= eps) first = i
    if (first === Infinity) {
      first = unique.length
      unique.push(p)
      const key = `${x},${y}`, bucket = buckets.get(key)
      if (bucket) bucket.push(first)
      else buckets.set(key, [first])
    }
    aliases.set(p.id, unique[first].id)
  }
  points = unique
  const infos: LeyLineInfo[] = lines.map((ln, i) => {
    const dx = ln.b.x - ln.a.x, dy = ln.b.y - ln.a.y
    const L = Math.hypot(dx, dy) || 1
    const on = points.filter(p => ln.kind ? ln.kind === 'segment' && onStroke(ln, p, ctx.tol) : dist(p, ln.a, ln.b) <= ctx.tol)
      .map(p => ({ id: p.id, t: ((p.x - ln.a.x) * dx + (p.y - ln.a.y) * dy) / L }))
      .sort((u, v) => u.t - v.t)
    const dormant = i >= ctx.maxLines
    return { id: ln.id, members: on.map(o => o.id), t: on.map(o => o.t), active: !dormant && on.length >= 3, dormant }
  })
  // Two lines through the same member set count once (a redrawn line adds nothing).
  const seen = new Set<string>()
  for (const l of infos) {
    if (!l.active) continue
    const k = [...l.members].sort().join('|')
    if (seen.has(k)) l.active = false
    else seen.add(k)
  }
  const active = infos.filter(l => l.active)
  const degree = new Map<string, number>()
  for (const l of active) for (const id of l.members) degree.set(id, (degree.get(id) ?? 0) + 1)
  return { points, byId, aliases, lines: infos, active, degree }
}

export function analyzeLey(points: LeyPoint[], lines: LeyLine[], ctx: LeyCtx, rules: readonly LeyRuleDef[], named: readonly LeyNamedDef[]): LeyAnalysis {
  const model = buildLeyModel(points, lines, ctx)
  const mul: Record<string, number> = {}
  for (const p of points) mul[p.id] = 1
  const gens = points.filter(p => p.gen)
  const hits: LeyAnalysis['hits'] = []
  for (const r of [...rules].sort((a, b) => a.order - b.order)) {
    const m = r.evaluate(model, ctx)
    let logSum = 0, touched = 0
    for (const p of points) {
      const v = m[model.aliases.get(p.id) ?? p.id] ?? 1
      mul[p.id] += v - 1
      if (p.gen) { logSum += Math.log(v); if (v > 1 + 1e-9) touched++ }
    }
    if (touched) hits.push({ rule: r.id, mean: Math.exp(logSum / Math.max(1, gens.length)), points: touched })
  }
  const found: string[] = []
  let namedBonus = 1
  for (const n of [...named].sort((a, b) => a.order - b.order)) {
    if (!n.detect(model)) continue
    found.push(n.id)
    if (!ctx.namedActive || ctx.namedActive(n.id)) namedBonus = Math.max(namedBonus, n.bonus)
  }
  const spellcraft = analyzeSpellcraft(points, lines.slice(0, Math.max(0, ctx.maxLines)), ctx.spellcraft)
  for (const p of points) mul[p.id] = (mul[p.id] + (p.gen ? spellcraft.bonus[p.id] ?? 0 : 0)) * namedBonus
  let logSum = 0
  for (const p of gens) logSum += Math.log(mul[p.id])
  return { model, mul, hits, named: found, mean: gens.length ? Math.exp(logSum / gens.length) : 1, spellcraft }
}

/** Intersection of two infinite lines (null when parallel). */
export function lineCross(a: LeyLine, b: LeyLine): LeyVec | null {
  const d1x = a.b.x - a.a.x, d1y = a.b.y - a.a.y, d2x = b.b.x - b.a.x, d2y = b.b.y - b.a.y
  const den = d1x * d2y - d1y * d2x
  if (Math.abs(den) < 1e-12) return null
  const s = ((b.a.x - a.a.x) * d2y - (b.a.y - a.a.y) * d2x) / den
  return { x: a.a.x + s * d1x, y: a.a.y + s * d1y }
}

/** Where a line crosses the unit circle (for drawing it as a chord). */
export function chord(l: LeyLine): [LeyVec, LeyVec] | null {
  const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y
  const A = dx * dx + dy * dy
  if (A < 1e-12) return null
  const B = 2 * (l.a.x * dx + l.a.y * dy)
  const C = l.a.x * l.a.x + l.a.y * l.a.y - 1
  const D = B * B - 4 * A * C
  if (D <= 0) return null
  const s = Math.sqrt(D)
  const t1 = (-B - s) / (2 * A), t2 = (-B + s) / (2 * A)
  return [{ x: l.a.x + t1 * dx, y: l.a.y + t1 * dy }, { x: l.a.x + t2 * dx, y: l.a.y + t2 * dy }]
}
