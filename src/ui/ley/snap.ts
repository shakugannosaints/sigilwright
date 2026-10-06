import { lineCross, type LeyLine, type LeyVec } from '../../core/ley/ley'

export const LEY_SNAP_DISTANCE = 0.04
export const LEY_DISK_LIMIT = 0.97
export interface LeySnap { p: LeyVec; kind: 'node' | 'cross' | 'line' | 'free' }
interface Crossing { p: LeyVec; a: string; b: string; order: number }

/** One committed line revision supplies both visible marks and pointer queries.
 * Repeated crossings stay separate: their original drawing and tie order matter. */
export class LeySnapIndex {
  readonly points: LeyVec[] = []
  private cells = new Map<string, Crossing[]>()

  constructor(readonly lines: readonly LeyLine[]) {
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const p = lineCross(lines[i], lines[j])
      if (!p || !(Math.hypot(p.x, p.y) <= LEY_DISK_LIMIT)) continue
      const crossing = { p, a: lines[i].id, b: lines[j].id, order: this.points.length }
      this.points.push(p)
      const key = `${Math.floor(p.x / LEY_SNAP_DISTANCE)},${Math.floor(p.y / LEY_SNAP_DISTANCE)}`
      const cell = this.cells.get(key)
      if (cell) cell.push(crossing)
      else this.cells.set(key, [crossing])
    }
  }

  nearest(p: LeyVec, excludeLineId?: string): LeyVec | undefined {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return undefined
    if (Math.abs(p.x) > LEY_DISK_LIMIT + LEY_SNAP_DISTANCE || Math.abs(p.y) > LEY_DISK_LIMIT + LEY_SNAP_DISTANCE) return undefined
    let best: Crossing | undefined, distance = LEY_SNAP_DISTANCE
    const x0 = Math.floor((p.x - LEY_SNAP_DISTANCE) / LEY_SNAP_DISTANCE)
    const x1 = Math.floor((p.x + LEY_SNAP_DISTANCE) / LEY_SNAP_DISTANCE)
    const y0 = Math.floor((p.y - LEY_SNAP_DISTANCE) / LEY_SNAP_DISTANCE)
    const y1 = Math.floor((p.y + LEY_SNAP_DISTANCE) / LEY_SNAP_DISTANCE)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      for (const crossing of this.cells.get(`${x},${y}`) ?? []) {
        if (excludeLineId !== undefined && (crossing.a === excludeLineId || crossing.b === excludeLineId)) continue
        const d = Math.hypot(p.x - crossing.p.x, p.y - crossing.p.y)
        // Cell traversal differs from pair traversal; exact distance ties must
        // still select the first original pair, never the first visited cell.
        if (d < distance || (best && d === distance && crossing.order < best.order)) {
          best = crossing; distance = d
        }
      }
    }
    return best?.p
  }
}

export const buildLeySnapIndex = (lines: readonly LeyLine[]) => new LeySnapIndex(lines)

/** Node centres, then crossings, then infinite-line projections. The optional
 * index belongs to the same immutable committed line array; drafts use exclusion. */
export function snap(p: LeyVec, lines: readonly LeyLine[], nodes: readonly LeyVec[], skipLines = false,
  index?: LeySnapIndex, excludeLineId?: string): LeySnap {
  let best: LeySnap & { d: number } = { p, kind: 'free', d: LEY_SNAP_DISTANCE }
  for (const n of nodes) {
    const d = Math.hypot(p.x - n.x, p.y - n.y)
    if (d < best.d) best = { p: n, kind: 'node', d }
  }
  if (best.kind === 'node') return best
  const crossings = index?.lines === lines ? index : buildLeySnapIndex(lines)
  const cross = crossings.nearest(p, excludeLineId)
  if (cross) {
    best = { p: cross, kind: 'cross', d: Math.hypot(p.x - cross.x, p.y - cross.y) }
    return best
  }
  if (skipLines) return best
  for (const l of lines) {
    if (excludeLineId !== undefined && l.id === excludeLineId) continue
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, L2 = dx * dx + dy * dy
    if (L2 < 1e-12) continue
    const s = ((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / L2
    const q = { x: l.a.x + s * dx, y: l.a.y + s * dy }
    const d = Math.hypot(p.x - q.x, p.y - q.y)
    if (d < best.d) best = { p: q, kind: 'line', d }
  }
  return best
}
