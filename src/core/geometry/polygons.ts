import { contour, ContourIndex, covered, INK_EPS } from './contour'
import { polygonFacts } from './facts'
import { spanSources, straightSpans } from './straight'
import { distToCurve, intersect } from './intersect'
import { TAU, dist, type V2 } from '../math/vec'
import type { Curve, Features } from '../sigil/types'
import { finishSteps } from '../steps'

/** Pure boundary acquisition. Neither research nor core generation belongs here. */
export type BoundaryInput = Pick<Features, 'active' | 'tol'> & { precision?: number }
interface Line { id: string; c: Exclude<Curve, { t: 'circle' }> }
export type ClosedPolygon = { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }
const intersticeCache = new Map<string, { value: ClosedPolygon[]; weight: number }>()
let intersticeWeight = 0
const RAY_SECTORS = 1024
const raySector = (p: V2) => Math.floor((Math.atan2(p.y, p.x) + Math.PI) * RAY_SECTORS / TAU) % RAY_SECTORS

/** Cache only exact geometric facts. Tuning and output settlement still run every time. */
export function closedRegularPolygons(f: BoundaryInput, sides: number[]): ClosedPolygon[] {
  return finishSteps(closedRegularPolygonSteps(f, sides))
}

export function* closedRegularPolygonSteps(f: BoundaryInput, sides: number[]): Generator<void, ClosedPolygon[]> {
  const lines = f.active.flatMap(s => s.geom.arc || s.geom.curve ? []
    : s.geom.curves.flatMap(c => c.t === 'circle' ? [] : [[s.id, c]]))
  if (lines.length < 3) return []
  // Read actual features, including hand-edited geometry, rather than source-document identity.
  const key = JSON.stringify([f.tol, f.precision, sides,
    lines,
    f.active.flatMap(s => polygonFacts(s.geom, f.tol) ? [s.geom.curves] : [])])
  let entry = intersticeCache.get(key)
  if (!entry) {
    const value = yield* closedRegularPolygonSearch(f, sides)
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

/** Acquire real straight-ink corners separately from approximate regularity and global contact clustering. */
export function closedRegularPolygonsUncached(f: BoundaryInput, sides: number[]): ClosedPolygon[] {
  return finishSteps(closedRegularPolygonSearch(f, sides))
}

export function* closedRegularPolygonSearch(f: BoundaryInput, sides: number[]): Generator<void, ClosedPolygon[]> {
  let work = 0
  // Tessellation segments describe a smooth curve, not straight edges that can enclose a core.
  const straight = f.active.filter(s => !s.geom.arc && !s.geom.curve)
  const lines: Line[] = straight.flatMap(s => s.geom.curves.flatMap(c => c.t === 'circle' ? [] : [{ id: s.id,
    c: c.t === 'seg' && (c.a.x > c.b.x || c.a.x === c.b.x && c.a.y > c.b.y) ? { ...c, a: c.b, b: c.a } : c }]))
    .sort((a, b) => JSON.stringify(a.c).localeCompare(JSON.stringify(b.c)))
  if (lines.length < 3) return []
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
  const within = (px: number, py: number, i: number, radius: number) => {
    const dx = px - pts[i].x, dy = py - pts[i].y
    // An axis outside the radius cannot match. Keep hypot at the boundary so
    // point ownership remains identical to the original tolerance predicate.
    return Math.abs(dx) <= radius && Math.abs(dy) <= radius && Math.hypot(dx, dy) <= radius
  }
  const findXY = (px: number, py: number, radius = tol) => {
    const x = Math.floor(px / tol), y = Math.floor(py / tol)
    if (indexed && Number.isSafeInteger(x) && Number.isSafeInteger(y)) {
      if (grid) {
        const gx = x - minX, gy = y - minY
        if (gx < 0 || gy < 0 || gx >= width || gy >= height) return -1
        const start = grid[gx * height + gy]
        if (start < 0) return -1
        let at = start + 1
        const end = at + gridPoints[start]
        // Point indices follow ascending x, then y. Dense neighbourhoods
        // (especially resonance searches) may span thousands of corners.
        // Use the same subtraction as within, including both endpoints.
        if (gridPoints[start] >= 32) {
          let hi = end
          while (at < hi) {
            const mid = at + ((hi - at) >>> 1)
            if (px - pts[gridPoints[mid]].x > radius) at = mid + 1
            else hi = mid
          }
        }
        for (; at < end; at++) {
          const i = gridPoints[at]
          if (px - pts[i].x < -radius) break
          if (within(px, py, i, radius)) return i
        }
        return -1
      }
      if(neighborhoods){
        for(const i of neighborhoods.get(x)?.get(y)??[])if(within(px,py,i,radius))return i
        return -1
      }
      let first = -1
      for (let dx = -1; dx <= 1; dx++) {
        const column=buckets.get(x+dx)
        if(!column)continue
        for (let dy = -1; dy <= 1; dy++) for (const i of column.get(y+dy) ?? [])
          if ((first < 0 || i < first) && within(px,py,i,radius)) {
            if(i===0)return 0
            first = i
          }
      }
      return first
    }
    for (let i = 0; i < pts.length; i++) if (within(px,py,i,radius)) return i
    return -1
  }
  const addPt = (p: V2) => {
    if (!cell(p).every(Number.isSafeInteger)) indexed = false
    if (findXY(p.x,p.y,INK_EPS) >= 0) return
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
  // Other curves cannot move a corner or invent a straight boundary. Include
  // intersections within one source too (a self-crossing star is real ink).
  const corners: V2[] = lines.flatMap(({ c }) => c.t === 'seg' ? [c.a, c.b] : [c.o])
  const boxes = lines.map(({ c }) => c.t === 'seg' ? contour([c]).bounds : [-Infinity, -Infinity, Infinity, Infinity])
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    if (++work % 1024 === 0) yield
    const a = boxes[i], b = boxes[j]
    if (a[0] > b[2] + INK_EPS || b[0] > a[2] + INK_EPS || a[1] > b[3] + INK_EPS || b[1] > a[3] + INK_EPS) continue
    corners.push(...intersect(lines[i].c, lines[j].c, INK_EPS))
  }
  for (const p of corners.sort((a, b) => a.x - b.x || a.y - b.y)) { addPt(p); if (++work % 1024 === 0) yield }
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
  // Store point/line incidence, not every pair on each line. Dense drawings
  // can have tens of millions of pairs but only a few incidences per corner.
  // First-common-line order preserves the original pair owner and enumeration.
  const N = pts.length
  const domain = pts.reduce((m, p) => Math.max(m, Math.abs(p.x) + Math.abs(p.y)), 0)
  // Amortize the angle index only on dense fans. At r >= 512 * INK_EPS,
  // asin(INK_EPS / r) is smaller than one sector. Keep all nearer points
  // and wrap the two adjacent sectors across the −π / π seam.
  let sectors: number[][] | undefined
  const central: number[] = []
  if (indexed && N >= 512 && lines.filter(({ c }) => c.t === 'ray' && c.o.x === 0 && c.o.y === 0).length >= 16) {
    sectors = Array.from({ length: RAY_SECTORS }, () => [])
    for (let i = 0; i < N; i++) {
      if (++work % 1024 === 0) yield
      const p = pts[i]
      if (Math.hypot(p.x, p.y) < 512 * INK_EPS) central.push(i)
      else sectors[raySector(p)].push(i)
    }
  }
  const pointLines: number[][] = Array.from({ length: N }, () => [])
  const sharedLines: { on: number[]; owners: (a: V2, b: V2) => string[]; origin: V2; nx: number; ny: number }[] = []
  const addLine = function* (c: Exclude<Curve, { t: 'circle' }>, owners: (a: V2, b: V2) => string[], bounds?: number[]): Generator<void> {
    const on: number[] = []
    const origin = c.t === 'seg' ? c.a : c.o
    const dx = c.t === 'seg' ? c.b.x - c.a.x : c.d.x, dy = c.t === 'seg' ? c.b.y - c.a.y : c.d.y
    const length = Math.hypot(dx, dy)
    const nx = length ? -dy / length : 0, ny = length ? dx / length : 0
    let candidates: number[] | undefined
    if (sectors && c.t === 'ray' && origin.x === 0 && origin.y === 0 && Number.isFinite(length)) {
      const k = raySector(c.d)
      candidates = central.concat(sectors[(k + RAY_SECTORS - 1) % RAY_SECTORS], sectors[k], sectors[(k + 1) % RAY_SECTORS])
      candidates.sort((a, b) => a - b)
    } else if (grid && c.t === 'seg') {
      // A point within INK_EPS has a witness on the finite segment. Traverse
      // only grid slabs intersecting its conservatively padded capsule, then
      // retain the original exact distance predicate and global point order.
      candidates = []
      const pad = INK_EPS + 1e-9 * (1 + Math.abs(c.a.x) + Math.abs(c.a.y) + Math.abs(c.b.x) + Math.abs(c.b.y))
      const x0 = Math.floor((Math.min(c.a.x, c.b.x) - pad) / tol), x1 = Math.floor((Math.max(c.a.x, c.b.x) + pad) / tol)
      for (let x = x0; x <= x1; x++) {
        const column = buckets.get(x)
        if (!column) continue
        let low = 0, high = 1
        if (Math.abs(dx) > pad) {
          const a = (x * tol - pad - c.a.x) / dx, b = ((x + 1) * tol + pad - c.a.x) / dx
          low = Math.max(0, Math.min(a, b)); high = Math.min(1, Math.max(a, b))
          if (low > high) continue
        }
        const a = c.a.y + low * dy, b = c.a.y + high * dy
        const y0 = Math.floor((Math.min(a, b) - pad) / tol), y1 = Math.floor((Math.max(a, b) + pad) / tol)
        for (let y = y0; y <= y1; y++) {
          if (++work % 1024 === 0) yield
          const bucket = column.get(y)
          if (bucket) candidates.push(...bucket)
        }
      }
      candidates.sort((a, b) => a - b)
    }
    // Perpendicular distance to the supporting line is a lower bound on
    // ray distance. Pad for roundoff, then use the exact bounded predicate.
    const slack = indexed ? INK_EPS + 1e-9 * (1 + domain + Math.abs(origin.x) + Math.abs(origin.y)) : Infinity
    for (let at = 0, count = candidates?.length ?? N; at < count; at++) {
      if (++work % 2048 === 0) yield
      const i = candidates ? candidates[at] : at
      const p = pts[i]
      if (c.t === 'ray') {
        if (!candidates && Math.abs(nx * (p.x - origin.x) + ny * (p.y - origin.y)) > slack) continue
      } else if (bounds && (p.x < bounds[0] - INK_EPS || p.y < bounds[1] - INK_EPS || p.x > bounds[2] + INK_EPS || p.y > bounds[3] + INK_EPS)) continue
      if (distToCurve(p, c) <= INK_EPS) on.push(i)
    }
    const index = sharedLines.length
    sharedLines.push({ on, owners, origin, nx, ny })
    for (const i of on) pointLines[i].push(index)
  }
  for (let i = 0; i < lines.length; i++) yield* addLine(lines[i].c, () => [lines[i].id], boxes[i])
  // Keep the original matching order; only supply pairs that require multiple
  // contiguous pieces. Gaps remain gaps under the strict ink identity tolerance.
  for (const span of straightSpans(straight)) if (span.fragments.length > 1)
    yield* addLine({ t: 'seg', a: span.a, b: span.b }, (a, b) => spanSources(span, a, b))
  const firstLine = (i: number, j: number): number => {
    const a = pointLines[i], b = pointLines[j]
    let x = 0, y = 0
    while (x < a.length && y < b.length) {
      if (a[x] === b[y]) return a[x]
      if (a[x] < b[y]) x++; else y++
    }
    return -1
  }
  const lineOf = (i: number, j: number) => {
    const line = firstLine(i, j)
    return line < 0 ? undefined : sharedLines[line].owners(pts[Math.min(i, j)], pts[Math.max(i, j)])
  }
  const nearIncidentLine = (i: number, x: number, y: number): boolean => {
    for (const index of pointLines[i]) {
      const line = sharedLines[index]
      // Any acquired next corner is within tol of this prediction and INK_EPS
      // of one of the current corner's straight curves. Test its infinite line
      // conservatively before the grid lookup; finite coverage is still proved
      // below. Generous roundoff padding also preserves widely spaced inputs.
      const slack = tol + INK_EPS + 1e-9 * (1 + Math.abs(x) + Math.abs(y) + Math.abs(line.origin.x) + Math.abs(line.origin.y))
      if (Math.abs(line.nx * (x - line.origin.x) + line.ny * (y - line.origin.y)) <= slack) return true
    }
    return false
  }
  function* pairs() {
    for (let line = 0; line < sharedLines.length; line++) {
      const on = sharedLines[line].on
      for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) {
        if (++work % 2048 === 0) yield undefined
        if (edgeBounds) {
          const limit = edgeBounds[line][b], p = pts[on[a]], q = pts[on[b]]
          if (Math.abs(p.x - q.x) > limit || Math.abs(p.y - q.y) > limit) continue
        }
        if (firstLine(on[a], on[b]) === line) yield on[a] * N + on[b]
      }
    }
  }
  const inkIndex = new ContourIndex()
  for (const s of f.active) if (polygonFacts(s.geom, f.tol)) inkIndex.add(contour(s.geom.curves))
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
    // For k >= 3 the error bounds increase; the last covers any chosen corner.
    return { c, s, radiusPad: sum / k + prev + 1e-9, edgeToRadius: 1 / (2 * Math.sin(Math.PI / k)) }
  }) }))
  let edgeBounds: Float64Array[] | undefined
  if (sharedLines.length >= 32 && N >= 512) {
    // A surviving third-corner prediction must be close to an incident line at
    // the second corner. For unit edge direction u and a candidate normal n,
    // its along-line projection q obeys |q| * |n·rotate(u)| <= slack.
    // Both acquired endpoints are within INK_EPS of the first line, so rotation
    // adds at most 2*INK_EPS error. Include their offsets, the original lookup
    // radius and generous domain-scaled roundoff; never reject near-parallel or
    // non-finite cases. Component bounds only discard edges longer than every
    // possible next-line/turn bound; final acquisition/coverage stays unchanged.
    const origin = sharedLines.reduce((m, l) => Math.max(m, Math.abs(l.origin.x) + Math.abs(l.origin.y)), 0)
    const slack = tol + 8 * INK_EPS + 1e-8 * (1 + 8 * domain + origin)
    edgeBounds = []
    for (const line of sharedLines) {
      const bounds = new Float64Array(line.on.length)
      for (let at = 0; at < line.on.length; at++) {
        let bound = 0
        for (const incident of pointLines[line.on[at]]) for (const { rotations } of turns) for (const { c, s } of rotations) {
          const n = sharedLines[incident]
          const sine = Math.abs(n.nx * (line.ny * c + line.nx * s) + n.ny * (line.ny * s - line.nx * c))
          bound = Math.max(bound, sine > 1e-12 ? slack / sine + 2 * INK_EPS : Infinity)
        }
        bounds[at] = Number.isFinite(bound) ? bound : Infinity
        if (++work % 1024 === 0) yield
      }
      edgeBounds.push(bounds)
    }
  }
  // Candidate indices are scratch storage. Accepted vertices are copied below;
  // retaining the array avoids allocating it for every rejected edge/turn.
  const idx: number[] = []
  for (const key of pairs()) {
    if (key === undefined) { yield; continue }
    if (++work % 256 === 0) yield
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
          const x = b.x + (0 + dx * c - dy * s), y = b.y + (0 + dx * s + dy * c)
          if (!nearIncidentLine(idx[n - 1], x, y)) { ok = false; continue }
          const next = findXY(x, y)
          if (next < 0 || idx.includes(next) || firstLine(idx[n-1],next) < 0) ok = false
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
        const center = { x: 0, y: 0 }
        for (const v of vertices) { center.x += v.x; center.y += v.y }
        center.x /= k; center.y /= k
        // Point indices follow geometric order, so approximate radius / precision
        // cannot depend on the source stroke that first enumerated the contour.
        const r = dist(center, pts[Math.min(...idx)])
        if (r < (f.precision ?? 0) - 1e-9) continue
        // Junction identity determines the complete boundary. Equal centers and
        // radii do not make differently oriented polygons the same interstice.
        const sig = `${k}:${[...idx].sort((a, b) => a - b).join(',')}`
        if (seen.has(sig)) continue
        seen.add(sig)
        const edges: Curve[] = vertices.map((a, i) => ({ t: 'seg', a, b: vertices[(i + 1) % k] }))
        if (!polygonFacts({ vertices, curves: edges }, f.tol)) continue
        const boundary = contour(edges)
        const evidence = straight.filter(s => used.includes(s.id)).flatMap(s => s.geom.curves)
        if (!boundary.curves.every(edge => covered(edge, evidence, INK_EPS))) continue
        if (inkIndex.find(boundary) >= 0) continue
        inkIndex.add(boundary)
        out.push({ sides: k, vertices, center, r, lines: [...new Set(used)] })
      }
    }
  }
  return out
}
