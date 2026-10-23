import { analyzeLey, type LeyLine, type LeyPoint } from './ley'
import { distance, LEY_GEOMETRY_TOL as TOL, LEY_RADIUS as RADIUS, onTrack } from './geometry'
import { crossingEvidence, distinct, type LeyEvidence, type LeyGeometry, type LeySettlement } from './support'

export type SpellcraftFamily = 'tangent' | 'orbit' | 'junction'
export const SPELLCRAFT_FAMILIES: SpellcraftFamily[] = ['tangent', 'orbit', 'junction']
export interface SpellcraftContext {
  tangent: boolean; orbit: boolean; junction: boolean
  strength: number
  familyStrength: Record<SpellcraftFamily, number>
  /** Existing crossing support is part of an enriched junction proof. */
  crossingValue: number
}
export interface SpellcraftRelation {
  id: string; family: SpellcraftFamily; type: 'tangent' | 'paired' | 'orbit' | 'radial' | 'junction'
  points: string[]; lines: string[]; tracks: number[]; weight: number
  usedBy: string[]
}
export interface SpellcraftAnalysis {
  relations: SpellcraftRelation[]
  /** Allocated share of the final point bonus, after common evidence settlement. */
  bonus: Record<string, number>
}
export const emptySpellcraft = (): SpellcraftAnalysis => ({ relations: [], bonus: {} })

/** Enumerate geometric proofs; all array roles and occupancies use this provider. */
export function spellcraftEvidence(g: LeyGeometry, ctx?: SpellcraftContext): LeyEvidence[] {
  if (!ctx) return []
  const { points, tracks, members } = g, relations: LeyEvidence[] = []
  const value = (family: SpellcraftFamily) => ctx[family] ? Math.max(0, ctx.strength * ctx.familyStrength[family]) : 0
  const add = (family: SpellcraftFamily, type: SpellcraftRelation['type'], receivers: number[], witnesses: number[], ts: number[], weight: number) => {
    if (weight > 0) relations.push({ family, craft: { family, type }, receivers: distinct(receivers), witnesses: distinct(witnesses), tracks: distinct(ts), weight })
  }
  if (ctx.tangent) for (let a = 0; a < points.length; a++) for (let b = 0; b < points.length; b++) if (a !== b) {
    const sides: number[][] = [[], []]
    tracks.forEach((tr, t) => {
      if (tr.kind !== 'segment' || !onTrack(tr, points[a], RADIUS)) return
      const u = tr.direction, normal = { x: -u.y, y: u.x }
      const signed = (points[b].x - tr.origin.x) * normal.x + (points[b].y - tr.origin.y) * normal.y
      if (Math.abs(Math.abs(signed) - RADIUS) > TOL) return
      const q = { x: points[b].x - signed * normal.x, y: points[b].y - signed * normal.y }
      if (!onTrack(tr, q, .45 * RADIUS)) return
      const side = (points[b].x - points[a].x) * (q.y - points[a].y) - (points[b].y - points[a].y) * (q.x - points[a].x)
      sides[side < 0 ? 0 : 1].push(t)
      add('tangent', 'tangent', [a, b], [a, b], [t], value('tangent'))
    })
    for (const x of sides[0]) for (const y of sides[1]) add('tangent', 'paired', [a, b], [a, b], [x, y], 3 * value('tangent'))
  }
  if (ctx.orbit) for (let focus = 0; focus < points.length; focus++) {
    const layers = tracks.flatMap((tr, t) => tr.kind === 'arc' && members[t].length >= 2 && distance(tr.origin, points[focus]) <= TOL ? [t] : [])
    const sets = layers.map(t => [t]), separation = 2 * RADIUS + TOL
    for (let a = 0; a < layers.length; a++) for (let b = a + 1; b < layers.length; b++) {
      if (Math.abs(tracks[layers[a]].radius - tracks[layers[b]].radius) < separation) continue
      sets.push([layers[a], layers[b]])
      for (let d = b + 1; d < layers.length; d++) if ([a, b].every(k => Math.abs(tracks[layers[k]].radius - tracks[layers[d]].radius) >= separation)) sets.push([layers[a], layers[b], layers[d]])
    }
    for (const ls of sets) {
      const ids = distinct([focus, ...ls.flatMap(t => members[t])])
      add('orbit', 'orbit', ids, ids, ls, [0, 1.2, 4.8, 5.7][ls.length] * value('orbit'))
      if (ls.length < 2) continue
      tracks.forEach((tr, t) => {
        if (tr.kind !== 'segment' || !onTrack(tr, points[focus], RADIUS)) return
        for (const side of [-1, 1]) {
          const aligned = ls.flatMap(layer => members[layer].filter(i => onTrack(tr, points[i]) && side *
            ((points[i].x - points[focus].x) * tr.direction.x + (points[i].y - points[focus].y) * tr.direction.y) > RADIUS).map(i => ({ layer, i })))
          const used = distinct(aligned.map(a => a.layer)), alignedIds = distinct([focus, ...aligned.map(a => a.i)])
          if (used.length >= 2) add('orbit', 'radial', alignedIds, alignedIds, [t, ...used], (used.length === 2 ? 4.2 : 4.8) * value('orbit'))
        }
      })
    }
  }
  if (ctx.junction) for (const proof of crossingEvidence(g, count => (count === 2 ? ctx.crossingValue : 2 * ctx.crossingValue) +
    (count === 2 ? 1.2 : 2.1) * value('junction'))) {
    const base = (proof.tracks.length - 1) * ctx.crossingValue
    relations.push({ ...proof, family: 'junction', craft: { family: 'junction', type: 'junction' },
      parts: { 'ley.cross': base, junction: proof.weight - base } })
  }
  return relations
}

export function spellcraftAnalysis(g: LeyGeometry, evidence: LeyEvidence[], settled: LeySettlement): SpellcraftAnalysis {
  const result = emptySpellcraft()
  evidence.forEach((r, k) => {
    if (!r.craft) return
    result.relations.push({ id: `${r.craft.type}:${k}`, ...r.craft, points: distinct([...r.receivers, ...r.witnesses]).map(i => g.points[i].id),
      tracks: r.tracks, lines: distinct(r.tracks.flatMap(t => g.tracks[t].ids)), weight: r.weight,
      usedBy: r.receivers.filter(i => settled.contributions[k][i] > 0).map(i => g.points[i].id) })
  })
  for (let i = 0; i < g.points.length; i++) {
    const bonus = SPELLCRAFT_FAMILIES.reduce((sum, family) => sum + (settled.familyBonus[family]?.[i] ?? 0), 0)
    if (bonus > 0) result.bonus[g.points[i].id] = bonus
  }
  return result
}

/** Drawing previews use the same proof provider and settlement as the full map. */
export function analyzeSpellcraft(points: LeyPoint[], lines: LeyLine[], ctx?: SpellcraftContext): SpellcraftAnalysis {
  return analyzeLey(points, lines, { tol: TOL, maxLines: lines.length, tune: (_key, base) => base, spellcraft: ctx }, [], []).spellcraft
}
