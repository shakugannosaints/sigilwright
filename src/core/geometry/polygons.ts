import { contour, sameContour } from './contour'
import { polygonFacts } from './facts'
import { spanSources, straightSpans } from './straight'
import { distToCurve } from './intersect'
import { TAU, dist, type V2 } from '../math/vec'
import type { Curve, Features } from '../sigil/types'

/** Pure boundary acquisition. Neither research nor core generation belongs here. */
export type BoundaryInput = Pick<Features, 'active' | 'points' | 'tol'> & { precision?: number }
interface Line { id: string; c: Curve }
export type ClosedPolygon = { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }
const intersticeCache = new Map<string, { value: ClosedPolygon[]; weight: number }>()
let intersticeWeight = 0

/** Cache only exact geometric facts. Tuning and output settlement still run every time. */
export function closedRegularPolygons(f: BoundaryInput, sides: number[]): ClosedPolygon[] {
  const straight = f.active.filter(s => !s.geom.arc && !s.geom.curve)
  if (straight.reduce((n, s) => n + s.geom.curves.filter(c => c.t !== 'circle').length, 0) < 3) return []
  const ids = new Set(straight.filter(s => s.geom.curves.some(c => c.t !== 'circle')).map(s => s.id))
  // Read actual features, including hand-edited geometry, rather than source-document identity.
  const key = JSON.stringify([f.tol, f.precision, sides,
    straight.flatMap(s => s.geom.curves.filter(c => c.t !== 'circle').map(c => [s.id, c])),
    f.points.filter(p => p.ids.some(id => ids.has(id))).map(p => p.p),
    straight.filter(s => ids.has(s.id)).map(s => s.geom.vertices),
    f.active.flatMap(s => polygonFacts(s.geom, f.tol) ? [[s.geom.vertices, s.geom.curves]] : [])])
  let entry = intersticeCache.get(key)
  if (!entry) {
    const value = closedRegularPolygonsUncached(f, sides)
    const weight = key.length * 2 + value.reduce((n, p) => n + 80 + p.vertices.length * 16 + p.lines.reduce((n, id) => n + id.length * 2, 0), 0)
    entry = { value, weight }
    if (weight <= 8_000_000) {
      intersticeCache.set(key, entry); intersticeWeight += weight
      while (intersticeCache.size > 512 || intersticeWeight > 8_000_000) {
        const first = intersticeCache.keys().next().value!
        intersticeWeight -= intersticeCache.get(first)!.weight; intersticeCache.delete(first)
      }
    }
  } else { intersticeCache.delete(key); intersticeCache.set(key, entry) }
  // Rules sort the list and expose vectors in highlights; callers must not mutate cached facts.
  return entry.value.map(p => ({ ...p, center: { ...p.center }, vertices: p.vertices.map(v => ({ ...v })), lines: [...p.lines] }))
}

/** Every requested regular polygon whose vertices are junctions or shape vertices and whose edges lie on straight curves. */
export function closedRegularPolygonsUncached(f: BoundaryInput, sides: number[]): ClosedPolygon[] {
  // Tessellation segments describe a smooth curve, not straight edges that can enclose a core.
  const straight = f.active.filter(s => !s.geom.arc && !s.geom.curve)
  const lines: Line[] = straight.flatMap(s => s.geom.curves.flatMap(c => c.t === 'circle' ? [] : [{ id: s.id, c }]))
  if (lines.length < 3) return []
  const straightIds = new Set(lines.map(l => l.id))
  const tol = Math.max(f.tol * 2, 2e-3)
  const pts: V2[] = []
  // Reuse the spatial index for deduplication and polygon lookup. A dense drawing
  // must not lose all derived cores merely because it crosses a point-count limit.
  const buckets = new Map<number, Map<number, number[]>>()
  let neighborhoods: Map<number, Map<number, number[]>> | undefined
  let grid: Int32Array | undefined
  const gridPoints: number[] = []
  let minX = 0, minY = 0, width = 0, height = 0
  const cell = (p: V2) => [Math.floor(p.x / tol), Math.floor(p.y / tol)]
  let indexed = Number.isFinite(tol)
  const within = (px: number, py: number, i: number) => {
    const dx = px - pts[i].x, dy = py - pts[i].y
    // An axis outside the radius cannot match. Keep hypot at the boundary so
    // point ownership remains identical to the original tolerance predicate.
    return Math.abs(dx) <= tol && Math.abs(dy) <= tol && Math.hypot(dx, dy) <= tol
  }
  const findXY = (px: number, py: number) => {
    const x = Math.floor(px / tol), y = Math.floor(py / tol)
    if (indexed && Number.isSafeInteger(x) && Number.isSafeInteger(y)) {
      if (grid) {
        const gx = x - minX, gy = y - minY
        if (gx < 0 || gy < 0 || gx >= width || gy >= height) return -1
        const start = grid[gx * height + gy]
        if (start >= 0) for (let at = start + 1, end = at + gridPoints[start]; at < end; at++)
          if (within(px, py, gridPoints[at])) return gridPoints[at]
        return -1
      }
      if(neighborhoods){
        for(const i of neighborhoods.get(x)?.get(y)??[])if(within(px,py,i))return i
        return -1
      }
      let first = -1
      for (let dx = -1; dx <= 1; dx++) {
        const column=buckets.get(x+dx)
        if(!column)continue
        for (let dy = -1; dy <= 1; dy++) for (const i of column.get(y+dy) ?? [])
          if ((first < 0 || i < first) && within(px,py,i)) {
            if(i===0)return 0
            first = i
          }
      }
      return first
    }
    for (let i = 0; i < pts.length; i++) if (within(px,py,i)) return i
    return -1
  }
  const addPt = (p: V2) => {
    if (!cell(p).every(Number.isSafeInteger)) indexed = false
    if (findXY(p.x,p.y) >= 0) return
    const i = pts.length
    pts.push(p)
    if (indexed) {
      const [x,y]=cell(p)
      let column=buckets.get(x)
      if(!column){column=new Map();buckets.set(x,column)}
      const bucket = column.get(y)
      if (bucket) bucket.push(i)
      else column.set(y, [i])
    }
  }
  for (const j of f.points) if (j.ids.some(id => straightIds.has(id))) addPt(j.p)
  for (const s of straight) if (straightIds.has(s.id)) for (const v of s.geom.vertices) addPt(v)
  if (pts.length < 3) return []
  // Enumeration does not add more points. Reuse each cell's ordered neighbours
  // rather than rebuilding nine bucket lookups for every candidate vertex.
  if(indexed){
    neighborhoods=new Map()
    for(const [x,column] of buckets)for(const [y,indices] of column)
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const nx=x+dx,ny=y+dy
        let target=neighborhoods.get(nx)
        if(!target){target=new Map();neighborhoods.set(nx,target)}
        const existing=target.get(ny)
        if(existing)existing.push(...indices)
        else target.set(ny,[...indices])
      }
    for(const column of neighborhoods.values())for(const indices of column.values())indices.sort((a,b)=>a-b)
    // The ward normally occupies a small bounded grid. Direct cell lookup avoids
    // two hash lookups for each rejected vertex while keeping the same ordered
    // tolerance candidates. Large / non-finite domains retain the sparse index.
    minX = minY = Infinity
    let maxX = -Infinity, maxY = -Infinity
    for (const [x, column] of neighborhoods) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x)
      for (const y of column.keys()) { minY = Math.min(minY, y); maxY = Math.max(maxY, y) }
    }
    width = maxX - minX + 1; height = maxY - minY + 1
    if (Number.isSafeInteger(width * height) && width * height <= 1_100_000) {
      // Store ordered neighbours once in a compact arena. Empty cells occupy
      // one integer rather than a sparse JS array slot, and queries allocate no iterators.
      grid = new Int32Array(width * height).fill(-1)
      for (const [x, column] of neighborhoods) for (const [y, indices] of column) {
        grid[(x - minX) * height + y - minY] = gridPoints.length
        gridPoints.push(indices.length, ...indices)
      }
      neighborhoods = undefined
    }
  }
  // Points on each straight curve → which point pairs share a line.
  const share = new Map<number, string[]>()
  const N = pts.length
  for (const l of lines) {
    const on: number[] = []
    const c = l.c
    const bounds = c.t === 'seg' ? [Math.min(c.a.x, c.b.x) - tol - 1e-9, Math.min(c.a.y, c.b.y) - tol - 1e-9,
      Math.max(c.a.x, c.b.x) + tol + 1e-9, Math.max(c.a.y, c.b.y) + tol + 1e-9] : undefined
    for (let i = 0; i < N; i++) {
      const p = pts[i]
      if (bounds && (p.x < bounds[0] || p.y < bounds[1] || p.x > bounds[2] || p.y > bounds[3])) continue
      if (distToCurve(p, c) <= tol) on.push(i)
    }
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) {
      const k = on[a] * N + on[b]
      if (!share.has(k)) share.set(k, [l.id])
    }
  }
  // Keep the original matching order; only supply pairs that require multiple
  // contiguous pieces. Gaps remain gaps under the strict ink identity tolerance.
  for (const span of straightSpans(straight)) if (span.fragments.length > 1) {
    const on: number[] = [], c: Curve = { t: 'seg', a: span.a, b: span.b }
    for (let i = 0; i < N; i++) if (distToCurve(pts[i], c) <= tol) on.push(i)
    for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) {
      const key = on[a] * N + on[b]
      if (!share.has(key)) share.set(key, spanSources(span, pts[on[a]], pts[on[b]]))
    }
  }
  const lineOf = (i: number, j: number) => share.get(Math.min(i, j) * N + Math.max(i, j))
  const prims = f.active.flatMap(s => {
    const polygon = polygonFacts(s.geom, f.tol)
    return polygon ? [{ n: polygon.vertices.length, ink: contour(s.geom.curves) }] : []
  })
  const out: { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }[] = []
  const seen = new Set<string>()
  // The same turns are used for every edge. Evaluate trig once without
  // changing the arithmetic order of add(b, rotate(sub(b, a), angle)).
  const turns = sides.map(k => ({ k, rotations: [1,-1].map(sign => {
    const angle = (sign * TAU) / k
    const c = Math.cos(angle), s = Math.sin(angle)
    // Bound accumulated vertex acquisition error, so only edges that cannot
    // reach the existing minimum radius are skipped. Accepted arithmetic stays
    // untouched, including the first matching tolerance point.
    let prev = 0, before = 0, sum = 0
    for (let n = 2; n < k; n++) {
      const error = Math.hypot(1 + c, s) * prev + before + tol
      sum += error; before = prev; prev = error
    }
    return { c, s, radiusPad: sum / k + 1e-9, edgeToRadius: 1 / (2 * Math.sin(Math.PI / k)) }
  }) }))
  // Candidate indices are scratch storage. Accepted vertices are copied below;
  // retaining the array avoids allocating it for every rejected edge/turn.
  const idx: number[] = []
  for (const key of share.keys()) {
    const i = Math.floor(key / N), j = key % N
    const edgeLength = dist(pts[i], pts[j])
    for (const { k, rotations } of turns) {
      for (const { c, s, radiusPad, edgeToRadius } of rotations) {
        if (edgeLength * edgeToRadius + radiusPad < (f.precision ?? 0) - 1e-9) continue
        idx.length = 2; idx[0] = i; idx[1] = j
        let ok = true
        for (let n = 2; n < k && ok; n++) {
          const a = pts[idx[n - 2]], b = pts[idx[n - 1]]
          const dx = b.x - a.x, dy = b.y - a.y
          const next = findXY(b.x + (0 + dx * c - dy * s), b.y + (0 + dx * s + dy * c))
          if (next < 0 || idx.includes(next) || !lineOf(idx[n-1],next)) ok = false
          else idx.push(next)
        }
        if (!ok) continue
        const used: string[] = []
        for (let n = 0; n < k && ok; n++) {
          const l = lineOf(idx[n], idx[(n + 1) % k])
          if (!l) ok = false
          else used.push(...l)
        }
        if (!ok) continue
        const vertices = idx.map(q => pts[q])
        const center = { x: vertices.reduce((a, v) => a + v.x, 0) / k, y: vertices.reduce((a, v) => a + v.y, 0) / k }
        const r = dist(center, vertices[0])
        if (r < (f.precision ?? 0) - 1e-9) continue
        // Junction identity determines the complete boundary. Equal centers and
        // radii do not make differently oriented polygons the same interstice.
        const sig = `${k}:${[...idx].sort((a, b) => a - b).join(',')}`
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
