import { defineNamedSigil } from '../../core/registry'
import { INK_EPS } from '../../core/geometry/contour'
import { EPS, TAU, add, angleNear, angleOf, cross, dist, dot, len, nearV, polar, scale, sub, type V2 } from '../../core/math/vec'
import { addShape } from '../../core/sigil/ops'
import { emptyDoc, type Features } from '../../core/sigil/types'

type Edge = { id: string; a: V2; d: V2; end: number; corners: V2[] }
const N = 17
const TURN = TAU / N

/** Work on straight geometry, regardless of which primitive owns it. Sampled curves
 * are excluded: their tessellation must not turn a circle/rose into a polygon. */
function edgesOf(f: Features): Edge[] {
  return f.active.flatMap(s => s.geom.arc || s.geom.curve ? [] : s.geom.curves.flatMap(c => {
    if (c.t === 'circle') return []
    const a = c.t === 'seg' ? c.a : c.o
    const v = c.t === 'seg' ? sub(c.b, c.a) : c.d
    const size = len(v)
    return size < 1e-10 ? [] : [{ id: s.id, a, d: scale(v, 1 / size), end: c.t === 'seg' ? size : Infinity, corners: [] }]
  }))
}

function contains(e: Edge, p: V2, tol: number): boolean {
  const v = sub(p, e.a), t = dot(v, e.d)
  return Math.abs(cross(v, e.d)) <= tol && t >= -tol && t <= e.end + tol
}

/** Each side can be covered by any union of collinear segments/rays. This also
 * accepts sides cut out by intersections in the middle of longer primitive edges. */
function cover(a: V2, b: V2, edges: Edge[], tol: number): string[] | null {
  const size = dist(a, b), d = scale(sub(b, a), 1 / size)
  const intervals: { lo: number; hi: number; id: string }[] = []
  for (const e of edges) {
    const start = dot(sub(e.a, a), d)
    const alignment = dot(e.d, d)
    if (Math.abs(alignment) < 0.99) continue
    const finish = Number.isFinite(e.end) ? start + dot(e.d, d) * e.end : dot(e.d, d) > 0 ? Infinity : -Infinity
    const lo = Math.max(0, Math.min(start, finish)), hi = Math.min(size, Math.max(start, finish))
    if (hi <= lo) continue
    // Cheap conservative rejection before constructing endpoint vectors. The
    // original endpoint check below remains the authority at tolerance boundaries.
    const offset = cross(sub(e.a, a), d), slope = cross(e.d, d) / alignment
    if (Math.abs(offset + slope * (lo - start)) > tol + 1e-10 || Math.abs(offset + slope * (hi - start)) > tol + 1e-10) continue
    // Endpoint distances bound the covered portion, even on a longer edge.
    if ([lo, hi].some(t => Math.abs(cross(sub(add(e.a, scale(e.d, (t - start) / alignment)), a), d)) > tol)) continue
    intervals.push({ lo, hi, id: e.id })
  }
  intervals.sort((x, y) => x.lo - y.lo || y.hi - x.hi)
  let reach = 0
  const ids: string[] = []
  for (const interval of intervals) {
    if (interval.lo > reach + INK_EPS) return null
    if (interval.hi <= reach) continue
    reach = interval.hi
    ids.push(interval.id)
    if (reach >= size - INK_EPS) return ids
  }
  return null
}

const recognition = new Map<string, string[] | null>()
let recognitionWeight = 0

/** Cache geometric recognition only; mutable feature edits produce a new key. */
export function gaussOf(f: Features): string[] | null {
  const edges = edgesOf(f)
  if (edges.length < N) return null
  const key = JSON.stringify([f.tol, edges.map(e => [e.id, e.a, e.d, e.end])])
  if (recognition.has(key)) return recognition.get(key)?.slice() ?? null
  const found = recognize(edges, f.tol)
  recognition.set(key, found); recognitionWeight += key.length
  while (recognition.size > 1 && (recognition.size > 512 || recognitionWeight > 4_000_000)) {
    const first = recognition.keys().next().value!
    recognitionWeight -= first.length; recognition.delete(first)
  }
  return found?.slice() ?? null
}

export function gaussOfUncached(f: Features): string[] | null { return recognize(edgesOf(f), f.tol) }

function recognize(edges: Edge[], tolerance: number): string[] | null {
  if (edges.length < N) return null
  const angles = edges.map(e => angleOf(e.d))
  // Coverage accepts only |dot| >= .99. Index unoriented directions, keeping
  // the original edge order so equal intervals retain their previous owners.
  const bins = 128, width = Math.PI / bins, radius = Math.ceil(Math.acos(0.99) / width) + 1
  const direction = (angle: number) => Math.floor((((angle % Math.PI) + Math.PI) % Math.PI) / width) % bins
  const buckets: number[][] = Array.from({ length: bins }, () => [])
  angles.forEach((angle, i) => { if (Number.isFinite(angle)) buckets[direction(angle)].push(i) })
  const candidates = buckets.map((_bucket, i) => {
    const ids: number[] = []
    for (let delta = -radius; delta <= radius; delta++) ids.push(...buckets[(i + delta + bins) % bins])
    return ids.sort((a,b) => a-b).map(i => edges[i])
  })
  // Adjacent supporting lines must meet at the seventeen-gon's exterior angle.
  // This avoids enumerating arbitrary cycles in a heavily intersecting drawing.
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const a = edges[i], b = edges[j]
    if (!angleNear(angles[i] - angles[j], TURN, Math.PI, tolerance * 2) &&
        !angleNear(angles[i] - angles[j], -TURN, Math.PI, tolerance * 2)) continue
    const t = cross(sub(b.a, a.a), b.d) / cross(a.d, b.d)
    const p = add(a.a, scale(a.d, t))
    if (len(p) > 1 + EPS * 2 || !contains(a, p, tolerance) || !contains(b, p, tolerance)) continue
    for (const e of [a, b]) if (!e.corners.some(q => nearV(p, q, 1e-8))) e.corners.push(p)
  }
  for (const e of edges) {
    if (!e.corners.length) continue
    // Split sides can have their two corners on different collinear pieces.
    const corners: V2[] = []
    for (const other of edges) {
      if (Math.abs(cross(e.d, other.d)) > 1e-7 || Math.abs(cross(sub(other.a, e.a), e.d)) > 1e-8) continue
      for (const p of other.corners) if (!corners.some(q => nearV(p, q, 1e-8))) corners.push(p)
    }
    for (let i = 0; i < corners.length; i++) for (let j = i + 1; j < corners.length; j++) {
      const a = corners[i], b = corners[j], side = dist(a, b)
      if (side < 1e-8) continue
      const mid = scale(add(a, b), 0.5), d = scale(sub(b, a), 1 / side)
      const apothem = side / (2 * Math.tan(Math.PI / N))
      const radius = side / (2 * Math.sin(Math.PI / N))
      for (const sign of [-1, 1]) {
        const center = add(mid, { x: -d.y * apothem * sign, y: d.x * apothem * sign })
        const rot = angleOf(sub(a, center))
        const vs = Array.from({ length: N }, (_, k) => add(center, polar(radius, rot + sign * TURN * k)))
        if (vs.some(v => len(v) > 1 + EPS * 2)) continue
        const ids = new Set<string>()
        // Relation tolerance admits near-collinear sides; coverage must still
        // join actual ink using INK_EPS, not bridge a physical gap with this tol.
        const tol = Math.min(tolerance, side * 0.01)
        let complete = true
        for (let k = 0; k < N; k++) {
          const v = sub(vs[(k + 1) % N], vs[k])
          const covered = cover(vs[k], vs[(k + 1) % N], candidates[direction(angleOf(v))] ?? edges, tol)
          if (!covered) { complete = false; break }
          for (const id of covered) ids.add(id)
        }
        if (complete) return [...ids]
      }
    }
  }
  return null
}

defineNamedSigil({
  id: 'named.gauss', nameKey: 'named.gauss', descKey: 'named.gauss.desc',
  progress: { primitives: ['segment'] },
  hidden: true,
  flavorKey: 'flavor.named.gauss', difficulty: 3,
  bonusKey: 'named.gauss.bonus', bonus: [], detect: gaussOf,
  sample: () => {
    let doc = emptyDoc()
    const vs = Array.from({ length: N }, (_, i) => polar(0.7, Math.PI / 2 + TURN * i))
    for (let i = 0; i < N; i++) {
      const a = vs[i], b = vs[(i + 1) % N]
      doc = addShape(doc, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
    }
    return doc
  },
})
