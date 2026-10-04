// Frozen e90054e search, without rule registration or caching. Keep as the semantic oracle.
import { TAU, dist, type V2 } from '../../src/core/math/vec'
import { distToCurve } from '../../src/core/geometry/intersect'
import type { Curve, Features } from '../../src/core/sigil/types'
interface Line { id: string; c: Curve }
type Interstice = { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }
export function referenceInterstices(f: Features, sides: number[]): Interstice[] {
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
  }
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
  const prims = f.active.filter(s => s.family === 'polygon' && s.geom.center)
  const out: { sides: number; vertices: V2[]; center: V2; r: number; lines: string[] }[] = []
  const seen = new Set<string>()
  // The same turns are used for every edge. Evaluate trig once without
  // changing the arithmetic order of add(b, rotate(sub(b, a), angle)).
  const turns = sides.map(k => ({ k, rotations: [1,-1].map(sign => {
    const angle = (sign * TAU) / k
    return { c: Math.cos(angle), s: Math.sin(angle) }
  }) }))
  // Candidate indices are scratch storage. Accepted vertices are copied below;
  // retaining the array avoids allocating it for every rejected edge/turn.
  const idx: number[] = []
  for (const key of share.keys()) {
    const i = Math.floor(key / N), j = key % N
    for (const { k, rotations } of turns) {
      for (const { c, s } of rotations) {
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
          else used.push(l)
        }
        if (!ok) continue
        const vertices = idx.map(q => pts[q])
        const center = { x: vertices.reduce((a, v) => a + v.x, 0) / k, y: vertices.reduce((a, v) => a + v.y, 0) / k }
        const r = dist(center, vertices[0])
        if (r < (f.ctx?.precision ?? 0) - 1e-9) continue
        const sig = `${k}:${Math.round(center.x / tol)}:${Math.round(center.y / tol)}:${Math.round(r / tol)}`
        if (seen.has(sig)) continue
        seen.add(sig)
        if (prims.some(p => p.geom.sides === k && dist(p.geom.center!, center) <= tol && Math.abs((p.geom.radius ?? 0) - r) <= tol)) continue
        out.push({ sides: k, vertices, center, r, lines: [...new Set(used)] })
      }
    }
  }
  return out
}
