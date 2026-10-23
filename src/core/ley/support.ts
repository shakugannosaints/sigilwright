import { chord, type LeyLine, type LeyPoint } from './ley'
import { distance, onTrack, physicalTracks, trackDirection, type LeyTrack } from './geometry'

/** Occupancy and geometric recognition have independent distance scales. */
export const LEY_SETTLEMENT = { radius: .115, overlap: .35, scale: 3 } as const
export interface LeyGeometry { points: LeyPoint[]; tracks: LeyTrack[]; members: number[][] }
export interface LeyEvidence {
  family: string
  receivers: number[]; witnesses: number[]; tracks: number[]; weight: number
  /** Components share the same proof and its accepted contribution. */
  parts?: Record<string, number>
  craft?: { family: 'tangent' | 'orbit' | 'junction'; type: 'tangent' | 'paired' | 'orbit' | 'radial' | 'junction' }
}
export interface LeySettlement {
  scores: number[]; mul: number[]; freedom: number[]
  familyBonus: Record<string, number[]>
  /** Accepted proof contribution, indexed by proof then receiving array. */
  contributions: number[][]
}
export const distinct = <T,>(xs: T[]): T[] => [...new Set(xs)]
export const leyMultiplier = (score: number) => 1 + LEY_SETTLEMENT.scale * (Math.sqrt(1 + Math.max(0, score)) - 1)

export function leyGeometry(points: LeyPoint[], lines: LeyLine[]): LeyGeometry {
  const normalized = lines.flatMap(l => {
    if (l.kind) return [l]
    const ends = chord(l)
    return ends ? [{ id: l.id, kind: 'segment' as const, a: ends[0], b: ends[1] }] : []
  })
  const tracks = physicalTracks(normalized)
  return { points, tracks, members: tracks.map(t => points.flatMap((p, i) => onTrack(t, p) ? [i] : [])) }
}

/** Two or three supported tracks meet transversely at a whole array. */
export function crossingEvidence(g: LeyGeometry, weight: (count: 2 | 3) => number): LeyEvidence[] {
  const result: LeyEvidence[] = [], { points, tracks, members } = g
  for (let p = 0; p < points.length; p++) {
    const through = tracks.flatMap((tr, t) => members[t].length >= 2 && onTrack(tr, points[p], .052) ? [t] : [])
    const separated = (a: number, b: number) => {
      const u = trackDirection(tracks[a], points[p]), v = trackDirection(tracks[b], points[p])
      return Math.abs(u.x * v.y - u.y * v.x) >= Math.sin(Math.PI / 12)
    }
    const add = (ts: number[], count: 2 | 3) => result.push({ family: 'ley.cross', receivers: [p],
      witnesses: distinct(ts.flatMap(t => members[t])), tracks: ts, weight: weight(count) })
    for (let a = 0; a < through.length; a++) for (let b = a + 1; b < through.length; b++) if (separated(through[a], through[b])) {
      const pair = [through[a], through[b]]
      add(pair, 2)
      for (let d = b + 1; d < through.length; d++) if (pair.every(t => separated(t, through[d]))) add([...pair, through[d]], 3)
    }
  }
  return result
}

/** Every proof competes for the same receiver / partner / physical-track atoms. */
export function settleLey(points: LeyPoint[], evidence: LeyEvidence[], occupants = points): LeySettlement {
  interface Atom { weight: number; owners: number[] }
  const atoms = points.map(() => new Map<number, Map<number, Atom>>())
  evidence.forEach((r, k) => {
    if (!(r.weight > 0) || !r.tracks.length) return
    for (const i of distinct(r.receivers)) {
      const partners = distinct(r.witnesses).filter(j => j !== i), ts = distinct(r.tracks)
      const amount = r.weight / Math.max(1, partners.length * ts.length)
      for (const j of partners) {
        const row = atoms[i].get(j) ?? new Map<number, Atom>(); atoms[i].set(j, row)
        for (const t of ts) {
          const old = row.get(t)
          if (!old || amount > old.weight) row.set(t, { weight: amount, owners: [k] })
          else if (amount === old.weight) old.owners.push(k)
        }
      }
    }
  })
  const freedom = points.map(p => (1 + occupants.reduce((s, q) => p.id === q.id ? s : s +
    Math.max(0, 1 - (distance(p, q) / LEY_SETTLEMENT.radius) ** 2) ** 2, 0)) ** -LEY_SETTLEMENT.overlap)
  const scores = points.map(() => 0), contributions = evidence.map(() => points.map(() => 0))
  for (let i = 0; i < points.length; i++) for (let j = 0; j < points.length; j++) {
    const row = atoms[i].get(j)
    if (!row) continue
    const total = [...row.values()].reduce((sum, atom) => sum + atom.weight, 0)
    const score = 2 * (Math.sqrt(1 + total) - 1) * freedom[i] * freedom[j]
    scores[i] += score
    for (const atom of row.values()) for (const k of atom.owners) contributions[k][i] += score * atom.weight / total / atom.owners.length
  }
  const mul = scores.map(leyMultiplier), familyBonus: Record<string, number[]> = {}
  evidence.forEach((r, k) => {
    for (const [family, value] of Object.entries(r.parts ?? { [r.family]: r.weight })) {
      if (!(value > 0)) continue
      const bonus = familyBonus[family] ??= points.map(() => 0)
      for (let i = 0; i < points.length; i++) if (scores[i] > 0) bonus[i] += (mul[i] - 1) * contributions[k][i] / scores[i] * value / r.weight
    }
  })
  return { scores, mul, freedom, familyBonus, contributions }
}
