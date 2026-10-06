// Independent, unoptimized enumeration with complete-boundary identity.
// The historical references remain frozen in interstices.ts and fixtures/.
import { TAU, add, dist, rotate, sub, type V2 } from '../../src/core/math/vec'
import { distToCurve } from '../../src/core/geometry/intersect'
import { polygonFacts } from '../../src/core/geometry/facts'
import { contour, sameContour } from '../../src/core/geometry/contour'
import type { Curve, Features } from '../../src/core/sigil/types'
interface Line { id: string; c: Curve }

export function referenceInterstices(f: Features, sides: number[]): { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }[] {
  // Tessellation segments describe a smooth curve, not straight edges that can enclose a core.
  const straight = f.active.filter(s => !s.geom.arc && !s.geom.curve)
  const lines: Line[] = straight.flatMap(s => s.geom.curves.flatMap(c => c.t === 'circle' ? [] : [{ id: s.id, c }]))
  if (lines.length < 3) return []
  const straightIds = new Set(lines.map(l => l.id))
  const tol = Math.max(f.tol * 2, 2e-3)
  const pts: V2[] = []
  // Reuse the spatial index for deduplication and polygon lookup. A dense drawing
  // must not lose all derived cores merely because it crosses a point-count limit.
  const buckets = new Map<string, number[]>()
  const cell = (p: V2) => [Math.floor(p.x / tol), Math.floor(p.y / tol)]
  let indexed = Number.isFinite(tol)
  const find = (p: V2) => {
    const [x, y] = cell(p)
    if (indexed && Number.isSafeInteger(x) && Number.isSafeInteger(y)) {
      let first = -1
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
        for (const i of buckets.get(`${x + dx},${y + dy}`) ?? [])
          if ((first < 0 || i < first) && dist(p, pts[i]) <= tol) first = i
      return first
    }
    for (let i = 0; i < pts.length; i++) if (dist(p, pts[i]) <= tol) return i
    return -1
  }
  const addPt = (p: V2) => {
    if (!cell(p).every(Number.isSafeInteger)) indexed = false
    if (find(p) >= 0) return
    const i = pts.length
    pts.push(p)
    if (indexed) {
      const key = cell(p).join(',')
      const bucket = buckets.get(key)
      if (bucket) bucket.push(i)
      else buckets.set(key, [i])
    }
  }
  for (const j of f.points) if (j.ids.some(id => straightIds.has(id))) addPt(j.p)
  for (const s of straight) if (straightIds.has(s.id)) for (const v of s.geom.vertices) addPt(v)
  if (pts.length < 3) return []
  // Points on each straight curve → which point pairs share a line.
  const share = new Map<number, string>()
  const N = pts.length
  for (const l of lines) {
    const on: number[] = []
    for (let i = 0; i < N; i++) if (distToCurve(pts[i], l.c) <= tol) on.push(i)
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) {
      const k = on[a] * N + on[b]
      if (!share.has(k)) share.set(k, l.id)
    }
  }
  const lineOf = (i: number, j: number) => share.get(Math.min(i, j) * N + Math.max(i, j))
  const prims = f.active.flatMap(s => {
    const polygon = polygonFacts(s.geom, f.tol)
    return polygon ? [{ n: polygon.vertices.length, ink: contour(s.geom.curves) }] : []
  })
  const out: { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }[] = []
  const seen = new Set<string>()
  for (const [key] of share) {
    const i = Math.floor(key / N), j = key % N
    for (const k of sides) {
      for (const sign of [1, -1]) {
        const idx = [i, j]
        let ok = true
        for (let n = 2; n < k && ok; n++) {
          const a = pts[idx[n - 2]], b = pts[idx[n - 1]]
          const next = find(add(b, rotate(sub(b, a), (sign * TAU) / k)))
          if (next < 0 || idx.includes(next)) ok = false
          else idx.push(next)
        }
        if (!ok) continue
        const used: string[] = []
        for (let n = 0; n < k && ok; n++) {
          const l = lineOf(idx[n], idx[(n + 1) % k])
          if (!l) ok = false
          else used.push(l)
        }
        if (!ok) continue
        const vertices = idx.map(q => pts[q])
        const center = { x: vertices.reduce((a, v) => a + v.x, 0) / k, y: vertices.reduce((a, v) => a + v.y, 0) / k }
        const r = dist(center, vertices[0])
        if (r < (f.ctx?.precision ?? 0) - 1e-9) continue
        const sig = vertices.map(v => `${v.x}:${v.y}`).sort().join('|')
        if (seen.has(sig)) continue
        seen.add(sig)
        const boundary = contour(vertices.map((a, i) => ({ t: 'seg', a, b: vertices[(i + 1) % k] })))
        if (prims.some(p => p.n === k && sameContour(p.ink, boundary, tol))) continue
        out.push({ sides: k, vertices, center, r, lines: [...new Set(used)] })
      }
    }
  }
  return out
}
