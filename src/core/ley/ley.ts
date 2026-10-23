import { spellcraftAnalysis, spellcraftEvidence } from './spellcraft'
import { distinct, leyGeometry, settleLey, type LeyEvidence, type LeyGeometry } from './support'
import { leyWitnesses, type LeyPattern } from './incidence'

/**
 * Ley map (chapter V): a unit disk on which each slot-using facility has a position,
 * crossed by straight and circular tracks. Pure geometry, no economy imports.
 * All local and complete-structure proofs share physical evidence and occupancy.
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
export interface LeyPoint { id: string; x: number; y: number; /** Active generator: contributes to the mean multiplier. */ gen: boolean }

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
  geometry: LeyGeometry
}

export interface LeyRuleDef {
  id: string
  nameKey: string
  icon: string
  order: number
  /** Current coefficients used by the player-facing description. */
  params?(ctx: LeyCtx): Record<string, number>
  evidence(g: LeyGeometry, ctx: LeyCtx): LeyEvidence[]
}

export interface LeyNamedDef {
  id: string
  nameKey: string
  flavorKey?: string
  icon: string
  order: number
  /** Complete proof weight, distributed to its actual participants. */
  weight: number
  pattern?: LeyPattern
  /** Minor configuration ("curio"): collection reward. */
  minor?: import('../sigil/defs').CurioInfo
  detect?(m: LeyModel): boolean
}

export interface LeyAnalysis {
  model: LeyModel
  /** Final multiplier per point id. */
  mul: Record<string, number>
  /** Additive shares of the final bonus, indexed by family then blueprint node. */
  byFamily: Record<string, Record<string, number>>
  /** Drawn strokes belonging to physical tracks with accepted support. */
  supportingLines: string[]
  /** Allocated bonus by family, summarized over its participating arrays. */
  hits: { rule: string; mean: number; points: number }[]
  named: string[]
  /** Blueprint nodes at the actual witness positions, including coincident aliases. */
  namedMembers: Record<string, string[]>
  scores: Record<string, number>
  freedom: Record<string, number>
  /** Geometric mean multiplier across generator points (1 when there are none). */
  mean: number
  spellcraft: import('./spellcraft').SpellcraftAnalysis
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
  const geometry = leyGeometry(points, lines.slice(0, Math.max(0, ctx.maxLines)))
  const seen = new Set<number>()
  const infos: LeyLineInfo[] = lines.map((ln, i) => {
    const dormant = i >= ctx.maxLines
    const index = dormant ? -1 : geometry.tracks.findIndex(t => t.kind === 'segment' && t.ids.includes(ln.id))
    const track = geometry.tracks[index]
    const on = track ? geometry.members[index].map(j => ({ id: points[j].id, t: points[j].x * track.direction.x + points[j].y * track.direction.y }))
      .sort((a, b) => a.t - b.t) : []
    const active = on.length >= 3 && !seen.has(index)
    if (active) seen.add(index)
    return { id: ln.id, members: on.map(o => o.id), t: on.map(o => o.t), active, dormant }
  })
  const active = infos.filter(l => l.active)
  const degree = new Map<string, number>()
  for (const l of active) for (const id of l.members) degree.set(id, (degree.get(id) ?? 0) + 1)
  return { points, byId, aliases, lines: infos, active, degree, geometry }
}

export function analyzeLey(points: LeyPoint[], lines: LeyLine[], ctx: LeyCtx, rules: readonly LeyRuleDef[], named: readonly LeyNamedDef[]): LeyAnalysis {
  const model = buildLeyModel(points, lines, ctx)
  const g = model.geometry, evidence = [...rules].sort((a, b) => a.order - b.order).flatMap(r => r.evidence(g, ctx))
  const expand = (ids: string[]) => {
    const accepted = new Set(ids)
    return points.filter(p => accepted.has(model.aliases.get(p.id)!)).map(p => p.id)
  }
  evidence.push(...spellcraftEvidence(g, ctx.spellcraft))
  const found: string[] = [], namedMembers: Record<string, string[]> = {}
  const indices = g.tracks.flatMap((t, i) => t.kind === 'segment' && g.members[i].length >= 3 ? [i] : [])
  for (const n of [...named].sort((a, b) => a.order - b.order)) {
    const proofs = n.pattern ? leyWitnesses(n.pattern, g.points.length, indices.map(i => g.members[i])) : []
    if (!(n.pattern ? proofs.length : n.detect?.(model))) continue
    found.push(n.id)
    namedMembers[n.id] = expand(distinct(proofs.flatMap(p => p.points)).map(i => g.points[i].id))
    if (ctx.namedActive && !ctx.namedActive(n.id)) continue
    for (const proof of proofs) evidence.push({ family: `named.${n.id}`, receivers: proof.points, witnesses: proof.points,
      tracks: proof.tracks.map(i => indices[i]), weight: n.weight })
  }
  const settled = settleLey(g.points, evidence, points), spellcraft = spellcraftAnalysis(g, evidence, settled)
  const supportingLines = distinct(evidence.flatMap((proof, i) => settled.contributions[i].some(value => value > 0)
    ? proof.tracks.flatMap(t => g.tracks[t].ids) : []))
  const byId = new Map(g.points.map((p, i) => [p.id, i]))
  const perPoint = (values: number[]) => Object.fromEntries(points.map(p => [p.id, values[byId.get(model.aliases.get(p.id)!)!]]))
  const mul = perPoint(settled.mul), scores = perPoint(settled.scores), freedom = perPoint(settled.freedom)
  const byFamily = Object.fromEntries(Object.entries(settled.familyBonus).map(([family, values]) => [family, perPoint(values)]))
  for (const [id, canonical] of model.aliases) if (id !== canonical && spellcraft.bonus[canonical]) spellcraft.bonus[id] = spellcraft.bonus[canonical]
  for (const r of spellcraft.relations) { r.usedBy = expand(r.usedBy); r.points = expand(r.points) }
  const hits = Object.entries(byFamily).flatMap(([rule, values]) => {
    const used = Object.values(values).filter(v => v > 1e-12)
    return used.length ? [{ rule, points: used.length, mean: Math.exp(used.reduce((sum, v) => sum + Math.log1p(v), 0) / used.length) }] : []
  })
  const gens = points.filter(p => p.gen), logSum = gens.reduce((sum, p) => sum + Math.log(mul[p.id]), 0)
  return { model, mul, byFamily, supportingLines, hits, named: found, namedMembers, scores, freedom, mean: gens.length ? Math.exp(logSum / gens.length) : 1, spellcraft }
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
