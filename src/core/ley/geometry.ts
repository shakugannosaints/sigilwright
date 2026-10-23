import { chord, lineCross, type LeyLine, type LeyVec } from './ley'

export const LEY_RADIUS = .052
export const LEY_ARC_LIMIT = 160 * Math.PI / 180
export const LEY_BULGE_LIMIT = Math.tan(LEY_ARC_LIMIT / 4)
export const LEY_GEOMETRY_TOL = .003
export const TAU = Math.PI * 2
const EPS = 1e-8
export const distance = (a: LeyVec, b: LeyVec) => Math.hypot(a.x - b.x, a.y - b.y)
export const polar = (c: LeyVec, r: number, a: number): LeyVec => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) })
export const turn = (a: number) => (a % TAU + TAU) % TAU
export interface ArcGeometry { center: LeyVec; radius: number; start: number; sweep: number }

export function arcGeometry(line: LeyLine): ArcGeometry | null {
  if (line.kind !== 'arc') return null
  const b = line.bulge ?? 0, length = distance(line.a, line.b)
  if (!Number.isFinite(b) || Math.abs(b) < EPS || Math.abs(b) > LEY_BULGE_LIMIT + EPS || length < EPS) return null
  const offset = length * (1 - b * b) / (4 * b)
  const center = { x: (line.a.x + line.b.x) / 2 - (line.b.y - line.a.y) / length * offset,
    y: (line.a.y + line.b.y) / 2 + (line.b.x - line.a.x) / length * offset }
  return { center, radius: length * (1 + b * b) / (4 * Math.abs(b)),
    start: Math.atan2(line.a.y - center.y, line.a.x - center.x), sweep: 4 * Math.atan(b) }
}

export function makeArc(id: string, center: LeyVec, radius: number, start: number, sweep: number): LeyLine {
  return { id, kind: 'arc', a: polar(center, radius, start), b: polar(center, radius, start + sweep), bulge: Math.tan(sweep / 4) }
}

/** Ordinary lines retain their disk-wide extent. New strokes use their visible extent. */
export function strokePoints(line: LeyLine, steps = 32): LeyVec[] {
  if (!line.kind) return chord(line) ?? []
  if (line.kind === 'segment') return [line.a, line.b]
  const arc = arcGeometry(line)
  return arc ? Array.from({ length: steps + 1 }, (_, i) => polar(arc.center, arc.radius, arc.start + arc.sweep * i / steps)) : []
}

export function strokePath(line: LeyLine): string {
  const arc = arcGeometry(line)
  if (arc) return `M${line.a.x} ${line.a.y}A${arc.radius} ${arc.radius} 0 0 ${arc.sweep > 0 ? 1 : 0} ${line.b.x} ${line.b.y}`
  const p = strokePoints(line)
  return p.length === 2 ? `M${p[0].x} ${p[0].y}L${p[1].x} ${p[1].y}` : ''
}

export function validStroke(line: LeyLine, limit = 1.001): boolean {
  const vec = (p: LeyVec) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
  if (!line || !vec(line.a) || !vec(line.b) || distance(line.a, line.b) < EPS) return false
  if (line.kind !== undefined && line.kind !== 'segment' && line.kind !== 'arc') return false
  if (line.kind === 'arc' && !arcGeometry(line)) return false
  if (!line.kind) return !!chord(line)
  const arc = arcGeometry(line), candidates = [line.a, line.b]
  if (arc) for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2
    if (onArc(arc, polar(arc.center, arc.radius, a), EPS)) candidates.push(polar(arc.center, arc.radius, a))
  }
  // The furthest point from the disk origin is in the centre's outward direction.
  if (arc && distance(arc.center, { x: 0, y: 0 }) > EPS) {
    const p = polar(arc.center, arc.radius, Math.atan2(arc.center.y, arc.center.x))
    if (onArc(arc, p, EPS)) candidates.push(p)
  }
  return candidates.every(p => Math.hypot(p.x, p.y) <= limit)
}

function onArc(arc: ArcGeometry, p: LeyVec, tol: number, margin = 0): boolean {
  if (Math.abs(distance(p, arc.center) - arc.radius) > tol) return false
  const d = turn(Math.sign(arc.sweep) * (Math.atan2(p.y - arc.center.y, p.x - arc.center.x) - arc.start))
  const nearStart = d > TAU - tol / arc.radius ? 0 : d
  return nearStart * arc.radius >= margin - tol && (Math.abs(arc.sweep) - nearStart) * arc.radius >= margin - tol
}

export function onStroke(line: LeyLine, p: LeyVec, tol: number, margin = 0): boolean {
  const arc = arcGeometry(line)
  if (line.kind === 'arc') return !!arc && onArc(arc, p, tol, margin)
  const dx = line.b.x - line.a.x, dy = line.b.y - line.a.y, length = Math.hypot(dx, dy)
  if (length < EPS) return false
  const t = ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / length
  return Math.abs((p.x - line.a.x) * dy - (p.y - line.a.y) * dx) / length <= tol &&
    (!line.kind || (t >= margin - tol && t <= length - margin + tol))
}

export function projectStroke(line: LeyLine, p: LeyVec): LeyVec | null {
  const arc = arcGeometry(line)
  if (arc) {
    const q = polar(arc.center, arc.radius, Math.atan2(p.y - arc.center.y, p.x - arc.center.x))
    return onArc(arc, q, EPS) ? q : distance(p, line.a) < distance(p, line.b) ? line.a : line.b
  }
  if (line.kind === 'arc') return null
  const dx = line.b.x - line.a.x, dy = line.b.y - line.a.y, l2 = dx * dx + dy * dy
  if (l2 < EPS * EPS) return null
  let t = ((p.x - line.a.x) * dx + (p.y - line.a.y) * dy) / l2
  if (line.kind) t = Math.max(0, Math.min(1, t))
  return { x: line.a.x + t * dx, y: line.a.y + t * dy }
}

export function strokeIntersections(a: LeyLine, b: LeyLine): LeyVec[] {
  const ca = arcGeometry(a), cb = arcGeometry(b)
  let result: LeyVec[] = []
  if (!ca && !cb) { const p = lineCross(a, b); if (p) result = [p] }
  else if (ca && cb) {
    const d = distance(ca.center, cb.center)
    if (d < EPS || d > ca.radius + cb.radius + EPS || d < Math.abs(ca.radius - cb.radius) - EPS) return []
    const x = (ca.radius ** 2 - cb.radius ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, ca.radius ** 2 - x * x))
    const u = { x: (cb.center.x - ca.center.x) / d, y: (cb.center.y - ca.center.y) / d }
    const p = { x: ca.center.x + x * u.x, y: ca.center.y + x * u.y }
    result = [{ x: p.x - h * u.y, y: p.y + h * u.x }]
    if (h > EPS) result.push({ x: p.x + h * u.y, y: p.y - h * u.x })
  } else {
    const c = ca ?? cb!, line = ca ? b : a
    const dx = line.b.x - line.a.x, dy = line.b.y - line.a.y, length = Math.hypot(dx, dy)
    if (length < EPS) return []
    const u = { x: dx / length, y: dy / length }, t = (c.center.x - line.a.x) * u.x + (c.center.y - line.a.y) * u.y
    const q = { x: line.a.x + t * u.x, y: line.a.y + t * u.y }, h2 = c.radius ** 2 - distance(c.center, q) ** 2
    if (h2 < -EPS) return []
    const h = Math.sqrt(Math.max(0, h2))
    result = [{ x: q.x + h * u.x, y: q.y + h * u.y }]
    if (h > EPS) result.push({ x: q.x - h * u.x, y: q.y - h * u.y })
  }
  return result.filter(p => onStroke(a, p, EPS) && onStroke(b, p, EPS))
}

export function tangentStroke(id: string, from: LeyVec, to: LeyVec, side: number): LeyLine | null {
  const d = distance(from, to)
  // A tangent exists when the source centre lies outside the target circle.
  // Occupancy affects settlement, independently of drawing this geometry.
  if (d <= LEY_RADIUS) return null
  const angle = Math.atan2(to.y - from.y, to.x - from.x) + Math.sign(side || 1) * Math.asin(LEY_RADIUS / d)
  const length = Math.sqrt(d * d - LEY_RADIUS ** 2)
  const line: LeyLine = { id, kind: 'segment', a: polar(from, LEY_RADIUS * 1.4, angle + Math.PI), b: polar(from, length + LEY_RADIUS, angle) }
  return validStroke(line) ? line : null
}

/** Canonical physical tracks, with overlapping or adjacent intervals joined. */
export interface LeyTrack {
  kind: 'segment' | 'arc'; ids: string[]
  origin: LeyVec; direction: LeyVec; radius: number; lo: number; hi: number
}
export function physicalTracks(lines: readonly LeyLine[]): LeyTrack[] {
  const groups: LeyTrack[][] = []
  for (const l of lines) {
    if (!l.kind || !validStroke(l)) continue
    const arc = arcGeometry(l)
    let tr: LeyTrack
    if (arc) {
      const lo = turn(arc.sweep > 0 ? arc.start : arc.start + arc.sweep)
      tr = { kind: 'arc', ids: [l.id], origin: arc.center, direction: { x: 0, y: 0 }, radius: arc.radius, lo, hi: lo + Math.abs(arc.sweep) }
    } else {
      const len = distance(l.a, l.b), sign = l.b.x > l.a.x || (Math.abs(l.b.x - l.a.x) < EPS && l.b.y > l.a.y) ? 1 : -1
      const direction = { x: sign * (l.b.x - l.a.x) / len, y: sign * (l.b.y - l.a.y) / len }
      const ta = l.a.x * direction.x + l.a.y * direction.y, tb = l.b.x * direction.x + l.b.y * direction.y
      tr = { kind: 'segment', ids: [l.id], origin: { x: l.a.x - ta * direction.x, y: l.a.y - ta * direction.y }, direction, radius: 0, lo: Math.min(ta, tb), hi: Math.max(ta, tb) }
    }
    const group = groups.find(g => g[0].kind === tr.kind && distance(g[0].origin, tr.origin) < 1e-7 &&
      (tr.kind === 'arc' ? Math.abs(g[0].radius - tr.radius) < 1e-7 : distance(g[0].direction, tr.direction) < 1e-7))
    if (group) group.push(tr); else groups.push([tr])
  }
  return groups.flatMap(group => {
    const intervals = group.flatMap(t => t.kind === 'arc' && t.hi > TAU ? [{ ...t, hi: TAU }, { ...t, lo: 0, hi: t.hi - TAU }] : [t]).sort((a, b) => a.lo - b.lo)
    const joined: LeyTrack[] = []
    for (const t of intervals) {
      const last = joined.at(-1)
      if (last && t.lo <= last.hi + 1e-7) { last.hi = Math.max(last.hi, t.hi); last.ids = [...new Set([...last.ids, ...t.ids])] }
      else joined.push({ ...t, ids: [...t.ids] })
    }
    const first = joined[0], last = joined.at(-1)!
    if (joined.length > 1 && first.kind === 'arc' && first.lo < EPS && last.hi >= TAU - EPS) {
      last.hi = TAU + first.hi; last.ids = [...new Set([...last.ids, ...first.ids])]; joined.shift()
    }
    return joined
  })
}

export function onTrack(t: LeyTrack, p: LeyVec, margin = 0): boolean {
  const tol = LEY_GEOMETRY_TOL
  if (t.kind === 'segment') {
    const v = { x: p.x - t.origin.x, y: p.y - t.origin.y }, d = v.x * t.direction.x + v.y * t.direction.y
    return Math.abs(v.x * t.direction.y - v.y * t.direction.x) <= tol && d >= t.lo + margin - tol && d <= t.hi - margin + tol
  }
  if (Math.abs(distance(t.origin, p) - t.radius) > tol) return false
  if (t.hi - t.lo >= TAU - EPS) return true
  let angle = turn(Math.atan2(p.y - t.origin.y, p.x - t.origin.x))
  if (angle < t.lo - tol / t.radius) angle += TAU
  return (angle - t.lo) * t.radius >= margin - tol && (t.hi - angle) * t.radius >= margin - tol
}

export const trackDirection = (t: LeyTrack, p: LeyVec) => t.kind === 'segment' ? t.direction :
  { x: -(p.y - t.origin.y) / t.radius, y: (p.x - t.origin.x) / t.radius }
