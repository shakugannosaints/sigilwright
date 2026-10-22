import type { LeyLine, LeyPoint } from './ley'
import { distance, LEY_ARC_LIMIT, LEY_GEOMETRY_TOL as TOL, LEY_RADIUS as RADIUS, onTrack, physicalTracks, trackDirection, type LeyTrack } from './geometry'

export type SpellcraftFamily = 'tangent' | 'orbit' | 'junction'
export const SPELLCRAFT_FAMILIES: SpellcraftFamily[] = ['tangent', 'orbit', 'junction']
export interface SpellcraftContext {
  tangent: boolean; orbit: boolean; junction: boolean
  /** Each family shares the same bounded completion pool. */
  strength: number
  familyStrength: Record<SpellcraftFamily, number>
  /** Existing line / ratio and crossing coefficients supply a same-ink reference. */
  strokeValue: number; crossingValue: number
}
export interface SpellcraftRelation {
  id: string; family: SpellcraftFamily; type: 'tangent' | 'paired' | 'orbit' | 'radial' | 'junction'
  points: string[]; lines: string[]; tracks: number[]; completion: number
  /** Points selecting this relation for their bonus; the economy applies role and unlock requirements. */
  usedBy: string[]
}
export interface SpellcraftAnalysis {
  relations: SpellcraftRelation[]
  bonus: Record<string, number>
  completion: Record<string, number>
  support: Record<string, number>
  blocked: string[]
}
export const emptySpellcraft = (): SpellcraftAnalysis => ({ relations: [], bonus: {}, completion: {}, support: {}, blocked: [] })
const unique = <T,>(xs: T[]): T[] => [...new Set(xs)]

/** Whole, separated array footprints participate; each physical track is counted once. */
export function analyzeSpellcraft(points: LeyPoint[], lines: LeyLine[], ctx?: SpellcraftContext): SpellcraftAnalysis {
  const result = emptySpellcraft()
  if (!ctx || (!ctx.tangent && !ctx.orbit && !ctx.junction) || !lines.some(l => l.kind)) return result
  const occupied = points.filter(p => points.some(q => q.id !== p.id && distance(p, q) < 2 * RADIUS + TOL))
  result.blocked = occupied.map(p => p.id)
  const blocked = new Set(result.blocked), nodes = points.filter(p => !blocked.has(p.id))
  const tracks = physicalTracks(lines)
  const members = tracks.map(t => nodes.filter(p => onTrack(t, p)))
  const traces = tracks.map((_, i) => i).filter(i => members[i].length >= 2)
  const add = (relation: Omit<SpellcraftRelation, 'lines' | 'usedBy'>) => {
    result.relations.push({ ...relation, usedBy: [], points: unique(relation.points), tracks: unique(relation.tracks), lines: unique(relation.tracks.flatMap(i => tracks[i].ids)) })
  }
  if (ctx.tangent) for (const a of nodes) for (const b of nodes) {
    if (a === b) continue
    const sides = new Map<number, number>()
    tracks.forEach((tr, i) => {
      if (tr.kind !== 'segment' || !onTrack(tr, a, RADIUS)) return
      const u = tr.direction, normal = { x: -u.y, y: u.x }
      const signed = (b.x - tr.origin.x) * normal.x + (b.y - tr.origin.y) * normal.y
      if (Math.abs(Math.abs(signed) - RADIUS) > TOL) return
      const q = { x: b.x - signed * normal.x, y: b.y - signed * normal.y }
      if (!onTrack(tr, q, .45 * RADIUS)) return
      const side = Math.sign((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x))
      const previous = sides.get(side)
      // Same-side near duplicates are one relationship, independent of draw order.
      if (previous === undefined || trackSize(tr) < trackSize(tracks[previous])) sides.set(side, i)
    })
    if (sides.size) add({ id: `tangent:${a.id}:${b.id}`, family: 'tangent', type: sides.size > 1 ? 'paired' : 'tangent',
      points: [a.id, b.id], tracks: [...sides.values()], completion: sides.size > 1 ? .4 : .15 })
  }
  if (ctx.orbit) for (const focus of nodes) {
    const circles = traces.filter(i => tracks[i].kind === 'arc' && distance(tracks[i].origin, focus) <= TOL)
      .sort((a, b) => tracks[a].radius - tracks[b].radius)
    const layers: number[] = []
    for (const i of circles) if (!layers.length || tracks[i].radius - tracks[layers.at(-1)!].radius >= 2 * RADIUS + TOL) layers.push(i)
    if (!layers.length) continue
    // Three clear layers form the full pattern; extra arcs can support other focal arrays.
    const chosen = layers.slice(0, 3)
    add({ id: `orbit:${focus.id}`, family: 'orbit', type: 'orbit', points: [focus.id, ...chosen.flatMap(i => members[i].map(p => p.id))],
      tracks: chosen, completion: chosen.length === 1 ? .2 : chosen.length === 2 ? .8 : .95 })
    tracks.forEach((tr, i) => {
      if (tr.kind !== 'segment' || !onTrack(tr, focus, RADIUS)) return
      for (const side of [-1, 1]) {
        const aligned = chosen.flatMap(layer => members[layer].filter(p => onTrack(tr, p) &&
          side * ((p.x - focus.x) * tr.direction.x + (p.y - focus.y) * tr.direction.y) > RADIUS).map(p => ({ layer, p })))
        const through = unique(aligned.map(p => p.layer))
        if (through.length >= 2) add({ id: `radial:${focus.id}:${i}:${side}`, family: 'orbit', type: 'radial',
          points: [focus.id, ...aligned.map(p => p.p.id)], tracks: [i, ...through], completion: through.length === 2 ? .7 : .8 })
      }
    })
  }
  if (ctx.junction) for (const p of nodes) {
    const through = traces.filter(i => onTrack(tracks[i], p, RADIUS))
    const arcs = through.filter(i => tracks[i].kind === 'arc')
    let best: number[] = []
    const separated = (a: number, b: number) => {
      const u = trackDirection(tracks[a], p), v = trackDirection(tracks[b], p)
      return Math.abs(u.x * v.y - u.y * v.x) >= Math.sin(Math.PI / 12)
    }
    for (const a of arcs) for (const b of through) if (a !== b && separated(a, b)) {
      if (best.length < 2) best = [a, b]
      for (const c of through) if (c !== a && c !== b && separated(a, c) && separated(b, c)) { best = [a, b, c]; break }
      if (best.length === 3) break
    }
    if (best.length >= 2) add({ id: `junction:${p.id}`, family: 'junction', type: 'junction', points: [p.id], tracks: best,
      completion: best.length === 3 ? .35 : .2 })
  }
  for (const p of nodes) {
    const relations = result.relations.filter(r => r.points.includes(p.id))
    const tangents = relations.filter(r => r.family === 'tangent').sort((a, b) => b.completion - a.completion || a.id.localeCompare(b.id)).slice(0, 2)
    const best = (type: SpellcraftRelation['type']) => relations.filter(r => r.type === type).sort((a, b) => b.completion - a.completion || a.id.localeCompare(b.id)).slice(0, 1)
    const orbit = [...best('orbit'), ...best('radial')], junction = best('junction')
    const chosen = [...tangents, ...orbit, ...junction]
    if (!chosen.length) continue
    for (const relation of chosen) relation.usedBy.push(p.id)
    const families = [tangents, orbit, junction].map((rs, i) => rs.reduce((v, r) => v + r.completion, 0) * ctx.familyStrength[SPELLCRAFT_FAMILIES[i]]).sort((a, b) => b - a)
    // A main structure carries the effect, supporting families refine it. All share a hard ceiling.
    const completion = Math.min(2.5, (families[0] + .35 * (families[1] + families[2])) * Math.min(1.5, Math.max(0, ctx.strength)))
    const support = unique(chosen.flatMap(r => r.tracks)).reduce((n, i) => n + trackSize(tracks[i]), 0)
    const reference = 1 + support * Math.max(0, ctx.strokeValue) + Math.max(0, ctx.crossingValue)
    result.completion[p.id] = completion
    result.support[p.id] = support
    result.bonus[p.id] = reference * completion
  }
  return result
}

/** Splitting/retracing one arc cannot increase its physical drawing allowance. */
function trackSize(t: LeyTrack): number { return t.kind === 'segment' ? 1 : Math.max(1, Math.ceil((t.hi - t.lo - 1e-7) / LEY_ARC_LIMIT)) }
