import type { LeyLine, LeyVec } from '../../core/ley/ley'
import { arcGeometry, distance, LEY_ARC_LIMIT, LEY_GEOMETRY_TOL, LEY_RADIUS, makeArc, polar, turn, validStroke } from '../../core/ley/geometry'

/** Extend a snapped centre by its footprint, so a through-stroke visibly crosses the whole array. */
export function drawSegment(id: string, a: LeyVec, b: LeyVec, nodes: readonly LeyVec[]): LeyLine | null {
  const d = distance(a, b)
  if (d < .03) return null
  const angle = Math.atan2(b.y - a.y, b.x - a.x), padding = LEY_RADIUS * 1.4
  const line: LeyLine = { id, kind: 'segment',
    a: nodes.some(p => distance(p, a) < 1e-6) ? polar(a, padding, angle + Math.PI) : a,
    b: nodes.some(p => distance(p, b) < 1e-6) ? polar(b, padding, angle) : b }
  return validStroke(line) ? line : null
}

export function drawArc(id: string, center: LeyVec, start: LeyVec, cursor: LeyVec, nodes: readonly LeyVec[]): LeyLine | null {
  const radius = distance(center, start)
  if (radius <= LEY_GEOMETRY_TOL) return null
  const angle = Math.atan2(start.y - center.y, start.x - center.x)
  let end = Math.atan2(cursor.y - center.y, cursor.x - center.x)
  // Nodes on this radius are exact angular targets. The drawn radius remains fixed.
  const candidate = nodes.filter(p => Math.abs(distance(center, p) - radius) < .003)
    .map(p => ({ p, d: distance(p, polar(center, radius, end)) })).sort((a, b) => a.d - b.d)[0]
  if (candidate && candidate.d < .04) end = Math.atan2(candidate.p.y - center.y, candidate.p.x - center.x)
  let sweep = Math.atan2(Math.sin(end - angle), Math.cos(end - angle))
  if (Math.abs(sweep) < .025) return null
  const sign = Math.sign(sweep), pad = LEY_RADIUS * 1.15 / radius
  const startPad = nodes.some(p => distance(p, start) < .003) ? pad : 0
  const endPad = candidate && candidate.d < .04 ? pad : 0
  sweep = sign * Math.min(LEY_ARC_LIMIT, Math.abs(sweep) + startPad + endPad)
  const line = makeArc(id, center, radius, angle - sign * startPad, sweep)
  return validStroke(line) ? line : null
}

export function moveEndpoint(line: LeyLine, end: 'a' | 'b', p: LeyVec): LeyLine {
  const arc = arcGeometry(line)
  if (!arc) return { ...line, [end]: p }
  const angle = Math.atan2(p.y - arc.center.y, p.x - arc.center.x), sign = Math.sign(arc.sweep)
  const start = end === 'a' ? angle : arc.start, finish = end === 'b' ? angle : arc.start + arc.sweep
  const sweep = sign * Math.min(LEY_ARC_LIMIT, Math.max(.03, turn(sign * (finish - start))))
  return makeArc(line.id, arc.center, arc.radius, end === 'a' ? finish - sweep : start, sweep)
}
