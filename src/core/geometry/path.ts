import { dist, type V2 } from '../math/vec'

export interface PathProjection {
  point: V2
  /** Distance along the sampled path from its first point. */
  offset: number
  distance: number
}

/** Prepare one ordered polyline for repeated bounded nearest-point queries.
 * Arc length preserves traversal order across turns, reflections and angle wrap. */
export function polylineProjector(path: readonly V2[]): (p: V2, maxDistance?: number) => PathProjection | undefined {
  let offset = 0
  const pieces = path.slice(1).map((b, i) => {
    const a = path[i], length = dist(a, b), start = offset
    offset += length
    return { a, b, length, start, dx: b.x - a.x, dy: b.y - a.y,
      minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) }
  })
  return (p, maxDistance = Infinity) => {
    let best: PathProjection | undefined, distance2 = maxDistance * maxDistance
    for (const s of pieces) {
      if (p.x < s.minX - maxDistance || p.x > s.maxX + maxDistance ||
          p.y < s.minY - maxDistance || p.y > s.maxY + maxDistance) continue
      const t = s.length > 0 ? Math.max(0, Math.min(1,
        ((p.x - s.a.x) * s.dx + (p.y - s.a.y) * s.dy) / (s.length * s.length))) : 0
      const point = { x: s.a.x + t * s.dx, y: s.a.y + t * s.dy }
      const d2 = (p.x - point.x) ** 2 + (p.y - point.y) ** 2
      if (d2 <= distance2 && (!best || d2 < distance2)) {
        distance2 = d2
        best = { point, offset: s.start + t * s.length, distance: Math.sqrt(d2) }
      }
    }
    return best
  }
}
