import { boundaryIndex, type BoundaryEntity } from './entities'
import { INK_EPS, contour, sameContour } from './contour'
import { distToCurve, intersect } from './intersect'
import { cross, dist, TAU, type V2 } from '../math/vec'
import { pathParameter, pathPoint, shapePaths, type InkPath } from '../ink/paths'
import type { Curve, Features, SigilDoc } from '../sigil/types'
import { geometryReflectionAxes } from '../sigil/symmetry-geometry'

/** Physical ink is split at real intersections. Half-edge faces, rather than
 * arbitrary closed walks, are the only source of bounded processing area. */
export const REGION_LIMITS = { paths: 1600, edges: 24000, intersections: 18000 } as const
export const RELATION_KINDS = ['enclosure', 'annulus', 'shared', 'tangent', 'rotation', 'opposition'] as const
export type RelationKind = typeof RELATION_KINDS[number]
export interface RegionEdge {
  a: V2; b: V2; curve: Curve; from: number; to: number; length: number
  sources: InkPath[]; shapeIds: string[]; outlines: string[]; left?: number; right?: number
}
export interface Region {
  id: number; area: number; perimeter: number; center: V2; probe: V2
  edges: number[]; outerEdges: number[]; holeEdges: number[][]
  outer: V2[]; holes: V2[][]; holeArea: number; slit: boolean
  /** Directed boundary walks for authored fills. Older cached facts may omit these. */
  outerWalk?: number[]; holeWalks?: number[][]
}
export interface GeometryRelation {
  kind: RelationKind; strength: number; area: number; outlines: string[]
  regions: number[]; edges: number[]; sides: [number[], number[]]
  /** Matching points transform from side 0 to side 1; color never selects it. */
  mapping?: { center: V2; angle: number; scale?: number; target?: V2; mirror?: boolean }
  orbit?: number[][]
  /** Missing members keep only proven local correspondences; native outline
   * orbits still require their original complete rotational group. */
  orbitSteps?: number[]
  orbitPeriod?: number
  contact?: V2
  closed?: boolean
}
export const REGION_GAIN = .5
export const relationMass = (r: GeometryRelation) => r.strength * r.area
export const regionMultiplier = (mass: number) => 1 + REGION_GAIN * Math.log1p(Math.max(0, mass))
export interface RegionGeometry {
  edges: RegionEdge[]; regions: Region[]; relations: GeometryRelation[]
  outlines: BoundaryEntity[]; area: number; warning?: 'limit'
}
const cache = new WeakMap<Features, RegionGeometry>()
// Independent quality/economic analyses create different Features objects but
// often have exactly the same physical arrangement. Retain only those facts;
// paid pigment and context-dependent rule/core rewards are settled separately.
export interface RegionCacheEntry { signature: string; geometry: RegionGeometry; bytes: number; solveMs: number }
const physicalCache = new Map<string, Omit<RegionCacheEntry, 'signature'>>()
let physicalBytes = 0
const PHYSICAL_CACHE_BYTES = 32 * 1024 * 1024
const physicalStats = { hits: 0, misses: 0, solveMs: 0 }
export const regionCacheStats = () => ({ ...physicalStats, entries: physicalCache.size, bytes: physicalBytes })
/** Persistence only consumes already computed physical facts, never paint/rewards. */
export const regionCacheEntries = (minSolveMs = 50): RegionCacheEntry[] => [...physicalCache]
  .filter(([, row]) => row.solveMs >= minSolveMs)
  .map(([signature, row]) => ({ signature, ...row }))
  .sort((a,b) => b.solveMs / b.bytes - a.solveMs / a.bytes)
function keepPhysical(signature: string, row: Omit<RegionCacheEntry, 'signature'>) {
  if (row.bytes > PHYSICAL_CACHE_BYTES) return
  physicalBytes -= physicalCache.get(signature)?.bytes ?? 0
  physicalCache.delete(signature); physicalCache.set(signature, row); physicalBytes += row.bytes
  while (physicalCache.size > 64 || physicalBytes > PHYSICAL_CACHE_BYTES) {
    let discard = physicalCache.keys().next().value!
    for (const [key, value] of physicalCache) if (value.solveMs / value.bytes < physicalCache.get(discard)!.solveMs / physicalCache.get(discard)!.bytes) discard = key
    physicalBytes -= physicalCache.get(discard)!.bytes; physicalCache.delete(discard)
  }
}
/** Call only after persisted envelope/version/integrity validation. Exact input
 * signatures still select entries; changed drawings cannot hit an old fact. */
export function restoreRegionCache(entries: RegionCacheEntry[]) {
  for (const {signature,geometry,solveMs} of entries) {
    if (physicalCache.has(signature)) continue
    const bytes = 2 * (signature.length + JSON.stringify(geometry).length)
    keepPhysical(signature, {geometry,solveMs,bytes})
  }
}
const paintCache = new WeakMap<RegionGeometry, WeakMap<SigilDoc, RegionGeometry>>()
const quant = (v: number) => Math.round(v / INK_EPS)
const key = (p: V2) => `${quant(p.x)},${quant(p.y)}`
const circleKey = (c: Extract<Curve, { t: 'circle' }>) => `${key(c.c)}:${quant(c.r)}`
const curveKey = (p: InkPath) => p.curve.t === 'circle' ? `c:${circleKey(p.curve)}`
  : [key(pathPoint(p, 0)), key(pathPoint(p, 1))].sort().join(':')
const unique = <T>(xs: T[]) => [...new Set(xs)]
function inside(p: V2, points: V2[]): boolean {
  let yes = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j]
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) yes = !yes
  }
  return yes
}
const regionBounds = new WeakMap<Region, [number,number,number,number]>()
export function inRegion(p: V2, r: Region): boolean {
  let bounds=regionBounds.get(r)
  if(!bounds) {
    bounds=[Infinity,Infinity,-Infinity,-Infinity]
    for(const q of r.outer) {
      bounds[0]=Math.min(bounds[0],q.x);bounds[1]=Math.min(bounds[1],q.y)
      bounds[2]=Math.max(bounds[2],q.x);bounds[3]=Math.max(bounds[3],q.y)
    }
    regionBounds.set(r,bounds)
  }
  // Only exclude provably outside points. Boundary and hole decisions retain
  // the original exact polygon test; no tolerance or quantization is added.
  if(p.x<bounds[0]||p.y<bounds[1]||p.x>bounds[2]||p.y>bounds[3])return false
  return inside(p,r.outer)&&!r.holes.some(h=>inside(p,h))
}
export function outlineContains(e: BoundaryEntity, p: V2): boolean {
  const g = e.geom
  return g.family === 'circle' ? dist(g.center!, p) < g.radius! - INK_EPS
    : !g.star && inside(p, g.vertices) && g.curves.every(c => distToCurve(p, c) > INK_EPS)
}
function edgePoints(e: RegionEdge, reverse = false): V2[] {
  const n = e.curve.t === 'circle' ? Math.max(2, Math.ceil((e.to - e.from) * 96)) : 1
  const path = { ...e.sources[0], curve: e.curve }
  const ps = Array.from({ length: n + 1 }, (_, i) => pathPoint(path, e.from + (e.to - e.from) * i / n))
  return reverse ? ps.reverse() : ps
}
function integral(e: RegionEdge): number {
  const c = e.curve
  if (c.t !== 'circle') return cross(e.a, e.b) / 2
  const a = e.from * TAU, b = e.to * TAU
  return (c.r * c.c.x * (Math.sin(b) - Math.sin(a)) + c.r * c.c.y * (Math.cos(a) - Math.cos(b)) + c.r ** 2 * (b - a)) / 2
}
export function regionGeometry(f: Features, paintDoc?: SigilDoc): RegionGeometry {
  let geometry = cache.get(f)
  if (!geometry) {
    const axes = f.geometry ? geometryReflectionAxes(f.geometry) : []
    // Exact coordinates and provenance, including aliases, remain in the key.
    // A source ID/version or quantized outline alone cannot establish equality.
    const ids = unique(f.active.flatMap(s => f.aliases?.get(s.id) ?? [s.id]))
    const signature = JSON.stringify([boundaryIndex(f).outlines,
      ids.map(id => f.paint?.get(id) ?? f.src.get(id) ?? null), axes])
    const previous = physicalCache.get(signature)
    if (previous) {
      physicalStats.hits++
      physicalCache.delete(signature); physicalCache.set(signature, previous); geometry = previous.geometry
    } else {
      const start = performance.now()
      geometry = buildRegions(f, axes)
      const solveMs = performance.now() - start
      physicalStats.misses++; physicalStats.solveMs += solveMs
      const bytes = 2 * (signature.length + JSON.stringify(geometry).length)
      if (bytes <= PHYSICAL_CACHE_BYTES) {
        // Prefer expensive facts per byte; equal costs retain LRU order.
        keepPhysical(signature, { geometry, bytes, solveMs })
      }
    }
    cache.set(f, geometry)
  }
  if (!paintDoc) return geometry
  // Quality previews intentionally strip pigment. Reattach the real document's
  // paid bands to the same physical paths, without rebuilding or mutating faces.
  let rows = paintCache.get(geometry)
  if (!rows) { rows = new WeakMap(); paintCache.set(geometry, rows) }
  const hit = rows.get(paintDoc); if (hit) return hit
  const shapes = new Map(paintDoc.shapes.map(s => [s.id, s]))
  const painted = { ...geometry, edges: geometry.edges.map(e => ({ ...e,
    sources: e.sources.map(p => ({ ...p, shape: shapes.get(p.shape.id) ?? p.shape })) })) }
  rows.set(paintDoc, painted); return painted
}
/** Processing coordinates the actual bounded faces. This is the same exact
 * contour correspondence as whole outlines, applied to a different object.
 * Original outline rules and their generator/amplifier rewards are unchanged. */
const rotationCache = new WeakMap<RegionGeometry, { relations: GeometryRelation[]; limited: boolean }>()
export function regionRotations(g: RegionGeometry): { relations: GeometryRelation[]; limited: boolean } {
  const hit = rotationCache.get(g); if (hit) return hit
  const empty = { relations: [] as GeometryRelation[], limited: false }
  if (g.warning || !g.regions.length) return empty
  const centers = [...new Map([{ x: 0, y: 0 }, ...g.outlines.map(o => o.geom.center!).filter(Boolean)].map(p => [key(p), p])).values()]
  const transform = (p: V2, center: V2, angle: number) => {
    const x = p.x - center.x, y = p.y - center.y
    return { x: center.x + x * Math.cos(angle) - y * Math.sin(angle), y: center.y + x * Math.sin(angle) + y * Math.cos(angle) }
  }
  const normalized = (ranges: [number, number][], tol: number) => {
    const pieces: [number, number][] = []
    for (const [from, to] of ranges) {
      if (to - from >= 1 - tol) return [[0, 1]] as [number, number][]
      const a = ((from % 1) + 1) % 1, b = a + to - from
      if (b <= 1) pieces.push([a,b]); else pieces.push([a,1],[0,b-1])
    }
    const merged: [number, number][] = []
    for (let [a,b] of pieces.sort((a,b) => a[0]-b[0])) {
      if (a < tol) a=0; if (1-b < tol) b=1
      if (b-a <= tol) continue
      const last = merged.at(-1)
      if (last && a <= last[1] + tol) last[1] = Math.max(last[1], b); else merged.push([a,b])
    }
    return merged
  }
  const traces = g.regions.map(r => {
    const curves: Curve[] = [], circles = new Map<string, { c: Extract<Curve,{t:'circle'}>; ranges: [number,number][] }>()
    for (const id of r.edges) {
      const e = g.edges[id]
      if (e.left === e.right) continue // a slit does not change the region contour
      if (e.curve.t === 'circle') {
        const k = circleKey(e.curve), x = circles.get(k) ?? { c:e.curve, ranges:[] }
        x.ranges.push([e.from,e.to]); circles.set(k,x)
      } else curves.push({t:'seg',a:e.a,b:e.b})
    }
    return { lines: contour(curves), curves, circles:[...circles.values()].map(x => ({...x,ranges:normalized(x.ranges,INK_EPS/x.c.r)})) }
  })
  // Green's theorem gives an analytic centroid, including holes and arcs.
  // It is only a candidate filter; exact contours still prove correspondence.
  const centroids = g.regions.map(r => {
    let x=0,y=0
    for (const id of r.edges) {
      const e=g.edges[id]; if (e.left===e.right) continue
      const sign=e.left===r.id?1:-1, c=e.curve
      if (c.t==='circle') {
        const fx=(t:number)=>.5*c.r*(c.c.x**2*Math.sin(t)+2*c.c.x*c.r*(t/2+Math.sin(2*t)/4)+c.r**2*(Math.sin(t)-Math.sin(t)**3/3))
        const fy=(t:number)=>.5*c.r*(-(c.c.y**2)*Math.cos(t)+2*c.c.y*c.r*(t/2-Math.sin(2*t)/4)+c.r**2*(-Math.cos(t)+Math.cos(t)**3/3))
        x+=sign*(fx(e.to*TAU)-fx(e.from*TAU)); y+=sign*(fy(e.to*TAU)-fy(e.from*TAU))
      } else {
        const dx=e.b.x-e.a.x,dy=e.b.y-e.a.y
        x+=sign*.5*dy*(e.a.x**2+e.a.x*dx+dx**2/3)
        y-=sign*.5*dx*(e.a.y**2+e.a.y*dy+dy**2/3)
      }
    }
    return {x:x/Math.max(r.area,1e-20),y:y/Math.max(r.area,1e-20)}
  })
  let work = 0
  const buckets = new Map<number, number[]>()
  for (const r of g.regions) { const k=Math.floor(r.area/(INK_EPS*4)); buckets.set(k,[...(buckets.get(k)??[]),r.id]) }
  const candidates = (r: Region) => {
    const k=Math.floor(r.area/(INK_EPS*4))
    return [k-1,k,k+1].flatMap(k=>buckets.get(k)??[])
  }
  const corresponds = (a: number, b: number, center: V2, angle: number) => {
    const aa=g.regions[a], bb=g.regions[b]
    if (Math.abs(aa.area-bb.area)>INK_EPS*4 || Math.abs(aa.perimeter-bb.perimeter)>INK_EPS*8) return false
    if (dist(transform(centroids[a],center,angle),centroids[b])>INK_EPS*2+1e-12/Math.max(1e-20,Math.min(aa.area,bb.area))) return false
    work += traces[a].curves.length + traces[a].circles.length + 1
    if (work > REGION_LIMITS.intersections * 8) return false
    const x=traces[a], y=traces[b]
    if (x.circles.length!==y.circles.length) return false
    if ((x.curves.length || y.curves.length) && !sameContour(contour(x.curves.map(c => c.t==='seg' ? {...c,a:transform(c.a,center,angle),b:transform(c.b,center,angle)} : c)),y.lines,INK_EPS*2)) return false
    return x.circles.every(c => {
      const p=transform(c.c.c,center,angle), other=y.circles.find(z=>dist(z.c.c,p)+Math.abs(z.c.r-c.c.r)<=INK_EPS*2)
      if (!other) return false
      const tol=INK_EPS*2/c.c.r, ranges=normalized(c.ranges.map(([a,b])=>[a+angle/TAU,b+angle/TAU]),tol)
      return ranges.length===other.ranges.length && ranges.every((r,i)=>Math.abs(r[0]-other.ranges[i][0])<=tol && Math.abs(r[1]-other.ranges[i][1])<=tol)
    })
  }
  const groups = new Map<string, GeometryRelation>()
  for (const center of centers) for (const a of g.regions) for (let n=12;n>=3;n--) {
    const orbit=[a.id], steps=[0]
    for (let step=1;step<n;step++) {
      const b=candidates(a).find(id=>!orbit.includes(id)&&corresponds(a.id,id,center,TAU*step/n))
      if (b!==undefined) { orbit.push(b); steps.push(step) }
    }
    if (work > REGION_LIMITS.intersections * 8) { const limited={relations:[],limited:true}; rotationCache.set(g,limited); return limited }
    if (orbit.length<3) continue
    const k=orbit.slice().sort((a,b)=>a-b).join(':')
    const strength=(1-1/n)*orbit.length/n
    if ((groups.get(k)?.strength ?? 0) < strength) {
      const edges=[...new Set(orbit.flatMap(id=>g.regions[id].edges))]
      groups.set(k,{kind:'rotation',strength,area:orbit.reduce((s,id)=>s+g.regions[id].area,0),outlines:[],regions:orbit,edges,
        sides:[g.regions[orbit[0]].edges,g.regions[orbit[1]].edges],orbit:orbit.map(id=>g.regions[id].edges),mapping:{center,angle:TAU/n},
        ...(orbit.length<n?{orbitSteps:steps,orbitPeriod:n}:{})})
    }
  }
  empty.relations=[...groups.values()].filter(r=>![...groups.values()].some(other=>other!==r&&other.strength>=r.strength
    && other.regions.length>r.regions.length&&r.regions.every(id=>other.regions.includes(id))))
  rotationCache.set(g,empty); return empty
}
export function regionPaths(f: Features): InkPath[] {
  return unique(f.active.flatMap(s => f.aliases?.get(s.id) ?? [s.id])).flatMap(id => {
    const shape = f.paint?.get(id) ?? f.src.get(id); return shape ? shapePaths(shape) : []
  })
}
function buildRegions(f: Features, axes: number[]): RegionGeometry {
  const outlineKey = (o: BoundaryEntity) => `${o.geom.family}:${key(o.geom.center ?? { x: 0, y: 0 })}:${quant(o.geom.size)}:` +
    o.contactCurves.map(c => c.t === 'circle' ? `c:${circleKey(c)}` : c.t === 'seg' ? [key(c.a), key(c.b)].sort().join(':') : '').sort().join('|')
  return buildFaces(regionPaths(f), [...boundaryIndex(f).outlines].sort((a,b) => outlineKey(a).localeCompare(outlineKey(b))), axes, true)
}
/** The editor needs physical faces, without progression, quality, symmetry proofs or rewards. */
export function boundedFaces(paths: InkPath[]): RegionGeometry { return buildFaces(paths, [], [], false) }
function buildFaces(paths: InkPath[], outlines: BoundaryEntity[], axes: number[], relations: boolean): RegionGeometry {
  const base: RegionGeometry = { edges: [], regions: [], relations: [], outlines, area: 0 }
  if (paths.length > REGION_LIMITS.paths) return { ...base, warning: 'limit' }
  const groups = new Map<string, { path: InkPath; sources: InkPath[]; cuts: number[] }>()
  for (const path of paths) {
    const k = curveKey(path), old = groups.get(k)
    if (old) old.sources.push(path)
    else groups.set(k, { path, sources: [path], cuts: path.curve.t === 'circle' ? [0, .5, 1] : [0, 1] })
  }
  // Face IDs and symmetric ties follow physical coordinates, never source order.
  const ps = [...groups.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([,value]) => value); let intersections = 0
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j]
    for (const p of intersect(a.path.curve, b.path.curve, INK_EPS)) {
      if (++intersections > REGION_LIMITS.intersections) return { ...base, warning: 'limit' }
      a.cuts.push(pathParameter(a.path, p)); b.cuts.push(pathParameter(b.path, p))
    }
  }
  const vertices: V2[] = [], buckets = new Map<string, number[]>(), vertex = (p: V2) => {
    const x = quant(p.x), y = quant(p.y)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const id of buckets.get(`${x + dx},${y + dy}`) ?? []) if (dist(p, vertices[id]) <= INK_EPS) return id
    const id = vertices.length; vertices.push(p); buckets.set(`${x},${y}`, [...(buckets.get(`${x},${y}`) ?? []), id]); return id
  }
  const edges = base.edges, ends: [number, number][] = [], edgeMap = new Map<string, number>()
  for (const g of ps) {
    const cuts = unique(g.cuts.map(t => Math.round(t * 1e10) / 1e10)).sort((a, b) => a - b)
    for (let i = 1; i < cuts.length; i++) {
      const from = cuts[i - 1], to = cuts[i], length = (to - from) * g.path.length
      if (length <= INK_EPS) continue
      const a = pathPoint(g.path, from), b = pathPoint(g.path, to), va = vertex(a), vb = vertex(b)
      const c = g.path.curve, k = c.t === 'circle' ? `c:${circleKey(c)}:${quant(from)}:${quant(to)}` : `${Math.min(va, vb)}:${Math.max(va, vb)}`
      const old = edgeMap.get(k)
      if (old !== undefined) { edges[old].sources.push(...g.sources); edges[old].shapeIds = unique(edges[old].sources.map(s => s.shape.id)); continue }
      if (edges.length >= REGION_LIMITS.edges) return { ...base, edges: [], warning: 'limit' }
      edgeMap.set(k, edges.length); ends.push([va, vb])
      edges.push({ a, b, curve: c, from, to, length, sources: [...g.sources], shapeIds: unique(g.sources.map(s => s.shape.id)), outlines: [] })
    }
  }
  // Curvature breaks equal tangent directions: an exact contact must not swap
  // crossing and tangent topology merely because shapes were drawn in reverse.
  const angle = (h: number) => {
    const e = edges[h >> 1], reverse = h % 2 === 1
    if (e.curve.t === 'circle') return { angle: ((reverse ? e.to : e.from) * TAU + (reverse ? -1 : 1) * Math.PI / 2 + TAU * 2) % TAU,
      bend: (reverse ? -1 : 1) / e.curve.r }
    return { angle: (Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x) + (reverse ? Math.PI : 0) + TAU) % TAU, bend: 0 }
  }
  const outgoing = vertices.map(() => [] as number[])
  ends.forEach(([a, b], i) => { outgoing[a].push(i * 2); outgoing[b].push(i * 2 + 1) })
  const directions = edges.flatMap((_, i) => [angle(i * 2), angle(i * 2 + 1)])
  outgoing.forEach(hs => hs.sort((a, b) => Math.abs(directions[a].angle - directions[b].angle) > 1e-9
    ? directions[a].angle - directions[b].angle : directions[a].bend - directions[b].bend))
  const positions = new Map<number, number>(); outgoing.forEach(hs => hs.forEach((h, i) => positions.set(h, i)))
  const next = (h: number) => { const v = ends[h >> 1][h % 2 ? 0 : 1], hs = outgoing[v], at = positions.get(h ^ 1)!; return hs[(at + hs.length - 1) % hs.length] }
  interface Loop { half: number[]; points: V2[]; area: number; probe: V2; slit: boolean; owner?: number }
  const visited = new Set<number>(), loops: Loop[] = []
  for (let start = 0; start < edges.length * 2; start++) {
    if (visited.has(start)) continue
    const half: number[] = []; let h = start
    do { visited.add(h); half.push(h); h = next(h) } while (h !== start && !visited.has(h))
    let area = 0; const points: V2[] = []
    for (const v of half) { area += integral(edges[v >> 1]) * (v % 2 ? -1 : 1); points.push(...edgePoints(edges[v >> 1], !!(v % 2)).slice(0, -1)) }
    if (Math.abs(area) < 1e-10) continue
    const e = edges[half[0] >> 1], path = { ...e.sources[0], curve: e.curve }, t = (e.from + e.to) / 2, p = pathPoint(path, t)
    let d = e.curve.t === 'circle' ? { x: -Math.sin(t * TAU), y: Math.cos(t * TAU) } : { x: e.b.x - e.a.x, y: e.b.y - e.a.y }
    if (half[0] % 2) d = { x: -d.x, y: -d.y }
    const epsilon = Math.min(1e-5, e.length * .0001), norm = Math.hypot(d.x, d.y)
    const probe = { x: p.x - d.y / norm * epsilon, y: p.y + d.x / norm * epsilon }
    loops.push({ half, points, area, probe, slit: unique(half.map(h => h >> 1)).length < half.length })
  }
  const positive = loops.filter(l => l.area > 0).sort((a, b) => a.area - b.area)
  const containsLoop = (p: V2, l: Loop) => {
    let crossings = 0
    for (const h of l.half) {
      const e = edges[h >> 1], c = e.curve
      if (c.t === 'circle') {
        const y = p.y - c.c.y
        if (Math.abs(y) >= c.r) continue
        const dx = Math.sqrt(c.r ** 2 - y ** 2)
        for (const x of [c.c.x - dx, c.c.x + dx]) {
          const t = ((Math.atan2(y, x - c.c.x) / TAU) % 1 + 1) % 1
          if (x > p.x && t >= e.from && t < e.to) crossings++
        }
      } else if ((e.a.y > p.y) !== (e.b.y > p.y) && p.x < (e.b.x - e.a.x) * (p.y - e.a.y) / (e.b.y - e.a.y) + e.a.x) crossings++
    }
    return crossings % 2 === 1
  }
  for (const l of positive) {
    l.owner = base.regions.length
    const perimeter = l.half.reduce((n, h) => n + edges[h >> 1].length, 0)
    const center = { x: l.points.reduce((n, p) => n + p.x, 0) / l.points.length, y: l.points.reduce((n, p) => n + p.y, 0) / l.points.length }
    const outerEdges = unique(l.half.map(h => h >> 1))
    base.regions.push({ id: l.owner, area: l.area, perimeter, center, probe: l.probe, edges: [...outerEdges], outerEdges, holeEdges: [], outer: l.points, holes: [], holeArea: 0, slit: l.slit, outerWalk: l.half, holeWalks: [] })
  }
  for (const l of loops.filter(l => l.area < 0)) {
    const parent = positive.find(p => containsLoop(l.probe, p))
    if (!parent) continue
    l.owner = parent.owner
    const r = base.regions[l.owner!]; r.holes.push(l.points); r.holeEdges.push(unique(l.half.map(h => h >> 1))); r.holeArea -= l.area; r.area += l.area
    r.holeWalks!.push(l.half)
    r.edges = unique([...r.edges, ...l.half.map(h => h >> 1)]); r.perimeter += l.half.reduce((n, h) => n + edges[h >> 1].length, 0); r.slit ||= l.slit
  }
  for (const l of loops) if (l.owner !== undefined) for (const h of l.half) {
    if (h % 2) edges[h >> 1].right = l.owner; else edges[h >> 1].left = l.owner
  }
  base.area = base.regions.reduce((n, r) => n + Math.max(0, r.area), 0)
  for (const e of edges) {
    const mid = pathPoint({ ...e.sources[0], curve: e.curve }, (e.from + e.to) / 2)
    e.outlines = base.outlines.filter(o => o.sourceIds.some(id => e.shapeIds.includes(id)) && o.contactCurves.some(c => distToCurve(mid, c) <= INK_EPS)).map(o => o.id)
  }
  if (relations) buildRelations(base, axes)
  return base
}
function buildRelations(g: RegionGeometry, axes: number[]): void {
  const outlineEdges = new Map(g.outlines.map(o => [o.id, g.edges.flatMap((e, i) => e.outlines.includes(o.id) ? [i] : [])]))
  const outlineArea = (o: BoundaryEntity) => o.geom.family === 'circle' ? Math.PI * o.geom.radius! ** 2
    : Math.abs(o.geom.vertices.reduce((n, p, i, vs) => n + cross(p, vs[(i + 1) % vs.length]), 0)) / 2
  const outlines = g.outlines.filter(o => !o.geom.star)
  const parents = new Map<string, BoundaryEntity>()
  for (const inner of outlines) {
    const ps = (outlineEdges.get(inner.id) ?? []).flatMap(i => edgePoints(g.edges[i]))
    const candidates = outlines.filter(outer => outer !== inner && ps.length && ps.every(p => outlineContains(outer, p))
      && !outer.contactCurves.some(a => inner.contactCurves.some(b => intersect(a, b, INK_EPS).length)))
    const parent = candidates.sort((a, b) => outlineArea(a) - outlineArea(b))[0]
    if (!parent) continue
    parents.set(inner.id, parent)
    const es = unique([...(outlineEdges.get(inner.id) ?? []), ...(outlineEdges.get(parent.id) ?? [])])
    const rs = g.regions.filter(r => r.edges.some(e => es.includes(e))).map(r => r.id)
    g.relations.push({ kind: 'enclosure', strength: Math.min(1, 2 * Math.sqrt(outlineArea(inner) / outlineArea(parent))), area: outlineArea(inner),
      outlines: [parent.id, inner.id], regions: rs, edges: es, sides: [outlineEdges.get(parent.id) ?? [], outlineEdges.get(inner.id) ?? []],
      mapping: { center: parent.geom.center!, target: inner.geom.center!, angle: 0, scale: (inner.geom.radius ?? inner.geom.size) / (parent.geom.radius ?? parent.geom.size) } })
  }
  for (const r of g.regions) if (r.holes.length === 1 && r.area > 1e-10) {
    const completeBoundary = (ids: number[], o: BoundaryEntity) => {
      const boundary = ids.filter(i => g.edges[i].left !== g.edges[i].right), expected = outlineEdges.get(o.id) ?? []
      return boundary.length === expected.length && boundary.every(i => expected.includes(i))
    }
    const outer = outlines.find(o => completeBoundary(r.outerEdges, o)), inner = outlines.find(o => completeBoundary(r.holeEdges[0], o))
    if (!outer || !inner || parents.get(inner.id)?.id !== outer.id) continue
    const centered = 1 / (1 + 8 * (dist(inner.geom.center!, outer.geom.center!) / Math.max(outer.geom.size, INK_EPS)) ** 2)
    g.relations.push({ kind: 'annulus', strength: 2 * Math.min(r.holeArea, r.area) / (r.holeArea + r.area) * centered, area: r.area,
      outlines: [outer.id, inner.id], regions: [r.id], edges: r.edges, sides: [outlineEdges.get(outer.id) ?? [], outlineEdges.get(inner.id) ?? []],
      mapping: { center: outer.geom.center!, target: inner.geom.center!, angle: 0, scale: (inner.geom.radius ?? inner.geom.size) / (outer.geom.radius ?? outer.geom.size) } })
  }
  const shared = new Map<string, number[]>()
  g.edges.forEach((e, i) => { if (e.left !== undefined && e.right !== undefined && e.left !== e.right) {
    const k = [e.left, e.right].sort((a, b) => a - b).join(':'); shared.set(k, [...(shared.get(k) ?? []), i])
  } })
  for (const [k, es] of shared) {
    const [a, b] = k.split(':').map(Number), ra = g.regions[a], rb = g.regions[b], length = es.reduce((n, i) => n + g.edges[i].length, 0)
    g.relations.push({ kind: 'shared', strength: 2 * length / Math.max(ra.perimeter, rb.perimeter), area: Math.min(ra.area, rb.area) * 2,
      outlines: unique([...ra.edges, ...rb.edges].flatMap(i => g.edges[i].outlines)), regions: [a, b], edges: es,
      sides: [ra.edges.filter(i => !es.includes(i)), rb.edges.filter(i => !es.includes(i))] })
  }
  const tangencies = new Set<string>()
  for (let i = 0; i < outlines.length; i++) for (let j = i + 1; j < outlines.length; j++) {
    const a = outlines[i], b = outlines[j]
    // The first release accepts analytic circle contacts. Polygon corners and
    // shared straight edges remain incidence/shared-boundary facts, not tangency.
    if (a.geom.family !== 'circle' || b.geom.family !== 'circle') continue
    const analyticCircle = (o: BoundaryEntity) => o.contactCurves.some(c => c.t === 'circle'
      && dist(c.c, o.geom.center!) + Math.abs(c.r - o.geom.radius!) <= INK_EPS)
    if (!analyticCircle(a) || !analyticCircle(b)) continue
    const d = dist(a.geom.center!, b.geom.center!), ra = a.geom.radius!, rb = b.geom.radius!
    if (Math.abs(d - ra - rb) > INK_EPS && (d <= INK_EPS || Math.abs(d - Math.abs(ra - rb)) > INK_EPS)) continue
    const sign = Math.abs(d - ra - rb) <= INK_EPS || ra >= rb ? 1 : -1
    tangencies.add([a.id, b.id].sort().join(':'))
    const ea = outlineEdges.get(a.id) ?? [], eb = outlineEdges.get(b.id) ?? []
    g.relations.push({ kind: 'tangent', strength: .2, area: Math.min(outlineArea(a), outlineArea(b)), outlines: [a.id, b.id],
      regions: unique([...ea, ...eb].flatMap(i => [g.edges[i].left, g.edges[i].right].filter(x => x !== undefined) as number[])), edges: unique([...ea, ...eb]), sides: [ea, eb],
      contact: { x: a.geom.center!.x + (b.geom.center!.x - a.geom.center!.x) * sign * ra / d, y: a.geom.center!.y + (b.geom.center!.y - a.geom.center!.y) * sign * ra / d } })
  }
  for (const r of g.regions) {
    const ids = unique(r.edges.flatMap(i => g.edges[i].outlines))
    if (ids.length < 3 || !ids.every(id => ids.filter(other => tangencies.has([id, other].sort().join(':'))).length >= 2)) continue
    const sum = ids.reduce((n, id) => n + outlineArea(g.outlines.find(o => o.id === id)!), 0)
    g.relations.push({ kind: 'tangent', closed: true, strength: Math.min(1, r.area / (.1 * sum)), area: r.area, outlines: ids, regions: [r.id], edges: r.edges,
      sides: [r.edges.filter((_, i) => i % 2 === 0), r.edges.filter((_, i) => i % 2 === 1)] })
  }
  const centers = [...new Map([{ x: 0, y: 0 }, ...outlines.map(o => o.geom.center!).filter(Boolean)].map(p => [key(p), p])).values()]
  const transformPoint = (p: V2, center: V2, angle: number, mirror = false) => {
    const x = p.x - center.x, y = p.y - center.y, a = mirror ? angle * 2 : angle
    return { x: center.x + x * Math.cos(a) + y * Math.sin(a) * (mirror ? 1 : -1),
      y: center.y + x * Math.sin(a) + y * Math.cos(a) * (mirror ? -1 : 1) }
  }
  const transformCurve = (c: Curve, center: V2, angle: number, mirror = false): Curve =>
    c.t === 'circle' ? { ...c, c: transformPoint(c.c, center, angle, mirror) }
      : c.t === 'seg' ? { ...c, a: transformPoint(c.a, center, angle, mirror), b: transformPoint(c.b, center, angle, mirror) } : c
  const normalized = (ranges: [number, number][], tol: number) => {
    const pieces: [number, number][] = []
    for (const [a, b] of ranges) {
      const size = b - a, start = ((a % TAU) + TAU) % TAU
      if (size >= TAU - tol) return [[0, TAU]] as [number, number][]
      if (start + size <= TAU) pieces.push([start, start + size])
      else pieces.push([start, TAU], [0, start + size - TAU])
    }
    const out: [number, number][] = []
    for (const [a, b] of pieces.sort((a, b) => a[0] - b[0])) {
      const previous = out.at(-1)
      if (previous && a <= previous[1] + tol) previous[1] = Math.max(previous[1], b)
      else out.push([a, b])
    }
    return out
  }
  interface LocalInk { lines: Curve[]; circles: { curve: Extract<Curve, { t: 'circle' }>; ranges: [number, number][] }[] }
  const localCache = new Map<string, LocalInk>()
  const local = (o: BoundaryEntity): LocalInk => {
    const hit = localCache.get(o.id); if (hit) return hit
    const lines: Curve[] = [], cs = new Map<string, LocalInk['circles'][number]>()
    for (const e of g.edges) {
      if (!outlineContains(o, pathPoint({ ...e.sources[0], curve: e.curve }, (e.from + e.to) / 2))) continue
      const c = e.curve
      if (c.t === 'circle') { const id = circleKey(c), item = cs.get(id) ?? { curve: c, ranges: [] }; item.ranges.push([e.from * TAU, e.to * TAU]); cs.set(id, item) }
      else lines.push({ t: 'seg', a: e.a, b: e.b })
    }
    const result = { lines, circles: [...cs.values()] }; localCache.set(o.id, result); return result
  }
  const corresponding = (a: BoundaryEntity, b: BoundaryEntity, center: V2, angle: number, mirror = false) => {
    if (!b.geom.center || dist(b.geom.center, transformPoint(a.geom.center!, center, angle, mirror)) > INK_EPS * 2) return false
    if (!sameContour(contour(a.contactCurves.map(c => transformCurve(c, center, angle, mirror))), contour(b.contactCurves), INK_EPS * 2)) return false
    const la = local(a), lb = local(b), transformed = la.lines.map(c => transformCurve(c, center, angle, mirror))
    if (la.lines.length || lb.lines.length) if (!sameContour(contour(transformed), contour(lb.lines), INK_EPS * 2)) return false
    if (la.circles.length !== lb.circles.length) return false
    return la.circles.every(c => {
      const target = transformPoint(c.curve.c, center, angle, mirror), other = lb.circles.find(x => dist(x.curve.c, target) + Math.abs(x.curve.r - c.curve.r) <= INK_EPS * 2)
      if (!other) return false
      const tol = INK_EPS * 2 / c.curve.r, a = normalized(c.ranges.map(([a,b]) => mirror ? [2 * angle - b, 2 * angle - a] : [a + angle, b + angle]), tol), b = normalized(other.ranges, tol)
      return a.length === b.length && a.every((r, i) => Math.abs(r[0] - b[i][0]) <= tol && Math.abs(r[1] - b[i][1]) <= tol)
    })
  }
  // A correspondence must first land on the other outline's center. Index this
  // necessary condition; exact contours and local ink still decide the match.
  const cellSize = INK_EPS * 4, centerIndex = new Map<number, Map<number, number[]>>()
  outlines.forEach((outline, i) => {
    const p = outline.geom.center
    if (!p) return
    const x = Math.floor(p.x / cellSize), y = Math.floor(p.y / cellSize)
    let column = centerIndex.get(x)
    if (!column) { column = new Map(); centerIndex.set(x, column) }
    const bucket = column.get(y)
    if (bucket) bucket.push(i)
    else column.set(y, [i])
  })
  const findCorresponding = (a: BoundaryEntity, center: V2, angle: number, mirror = false) => {
    const target = transformPoint(a.geom.center!, center, angle, mirror)
    const x = Math.floor(target.x / cellSize), y = Math.floor(target.y / cellSize)
    // Preserve the original first-match policy, including tolerant ties.
    let first = outlines.length, match: BoundaryEntity | undefined
    for (let dx = -1; dx <= 1; dx++) {
      const column = centerIndex.get(x + dx)
      if (!column) continue
      for (let dy = -1; dy <= 1; dy++) for (const i of column.get(y + dy) ?? []) {
        if (i >= first) break
        const b = outlines[i]
        if (b !== a && corresponding(a, b, center, angle, mirror)) { first = i; match = b; break }
      }
    }
    return match
  }
  const used = new Set<string>()
  for (const center of centers) for (const a of outlines) {
    if (!a.geom.center || dist(a.geom.center, center) <= INK_EPS) continue
    const opposite = findCorresponding(a, center, Math.PI)
    if (opposite) {
      const ids = [a.id, opposite.id].sort(), k = `o:${ids.join(':')}`
      if (!used.has(k)) { used.add(k); const ea = outlineEdges.get(a.id) ?? [], eb = outlineEdges.get(opposite.id) ?? []
        g.relations.push({ kind: 'opposition', strength: 1, area: 2 * Math.min(outlineArea(a), outlineArea(opposite)), outlines: ids,
          regions: unique([...ea, ...eb].flatMap(i => [g.edges[i].left, g.edges[i].right].filter(x => x !== undefined) as number[])), edges: unique([...ea, ...eb]), sides: [ea, eb], mapping: { center, angle: Math.PI } }) }
    }
    for (let n = Math.min(12, outlines.length); n >= 3; n--) {
      const orbit = [a]
      for (let i = 1; i < n; i++) { const b = findCorresponding(a, center, TAU * i / n); if (!b) break; orbit.push(b) }
      if (orbit.length !== n) continue
      const ids = orbit.map(o => o.id).sort(), k = `r:${ids.join(':')}`
      if (!used.has(k)) { used.add(k); const es = unique(ids.flatMap(id => outlineEdges.get(id) ?? []))
        g.relations.push({ kind: 'rotation', strength: 1 - 1 / n, area: orbit.reduce((s, o) => s + outlineArea(o), 0), outlines: ids,
          regions: unique(es.flatMap(i => [g.edges[i].left, g.edges[i].right].filter(x => x !== undefined) as number[])), edges: es,
          sides: [outlineEdges.get(a.id) ?? [], outlineEdges.get(orbit[1].id) ?? []], orbit: orbit.map(o => outlineEdges.get(o.id) ?? []), mapping: { center, angle: TAU / n } }) }
      break
    }
  }
  // Axis opposition uses a proved geometric symmetry axis, rather than an
  // arbitrary reflection chosen to make any pair match. Prefer a half-turn
  // when the same pair admits both, so the physical relation is counted once.
  for (const axis of axes) for (const a of outlines) {
    const center = { x: 0, y: 0 }, b = findCorresponding(a, center, axis, true)
    if (!b) continue
    const ids = [a.id, b.id].sort(), id = `o:${ids.join(':')}`
    if (used.has(id)) continue
    used.add(id)
    const ea = outlineEdges.get(a.id) ?? [], eb = outlineEdges.get(b.id) ?? []
    g.relations.push({ kind: 'opposition', strength: 1, area: 2 * Math.min(outlineArea(a), outlineArea(b)), outlines: ids,
      regions: unique([...ea, ...eb].flatMap(i => [g.edges[i].left, g.edges[i].right].filter(x => x !== undefined) as number[])),
      edges: unique([...ea, ...eb]), sides: [ea, eb], mapping: { center, angle: axis, mirror: true } })
  }

}
