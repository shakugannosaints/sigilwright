import { shapePaths } from '../ink/paths'
import { cloneDoc, resolveDoc } from '../sigil/ops'
import { resolveSpatial } from '../spatial/ops'
import { solidGeometry } from '../spatial/solids'
import { isSpatial, type V3 } from '../spatial/types'
import { add3, basis3, center3, cross3, dist3, dot3, len3, pointKey, rotate3, scale3, sub3, transform3, unit3, v3 } from '../spatial/math'
import { ELEMENTS, type ElementId, type ShapeDef, type SigilDoc } from '../sigil/types'
import type { PaintBand } from './types'
import { areaCoverage } from './area-coverage'

const TAU = 2 * Math.PI, EPS = 1e-8, WORK_LIMIT = 100000
export interface PaintStroke {
  key: string; ids: string[]; from: number; to: number; color: ElementId; strength: number
  kind: 'line' | 'circle' | 'sphere'; length: number; origin: V3; u: V3; n?: V3; radius?: number
}
export interface PaintGeometry { strokes: PaintStroke[]; line: number; surface: number; complete: boolean }
const cache = new WeakMap<SigilDoc, PaintGeometry>()
const colorOrder = (e: ElementId) => ELEMENTS.indexOf(e)
const canonicalDirection = (n: V3) => {
  n = unit3(n)
  return ([n.x, n.y, n.z].find(x => Math.abs(x) > EPS) ?? 1) < 0 ? scale3(n, -1) : n
}
function segment(a: V3, b: V3, bands: readonly PaintBand[], offset: number, total: number, ids: string[]): PaintStroke[] {
  const length = dist3(a, b)
  if (!(length > EPS && total > EPS)) return []
  const u = canonicalDirection(sub3(b, a)), lo = dot3(a, u), hi = dot3(b, u), origin = sub3(a, scale3(u, lo))
  return bands.flatMap(band => {
    const x = Math.max(0, band.from * total - offset), y = Math.min(length, band.to * total - offset)
    if (!(y > x)) return []
    const p = lo + (hi - lo) * x / length, q = lo + (hi - lo) * y / length
    return [{ key: 'l:' + pointKey(origin) + ':' + pointKey(u), ids, kind: 'line' as const, length: 1,
      from: Math.min(p, q), to: Math.max(p, q), color: band.color, strength: band.strength, origin, u }]
  })
}
function circle(c: V3, r: number, normal: V3, nativeU: V3, bands: readonly PaintBand[], ids: string[]): PaintStroke[] {
  if (!(r > EPS)) return []
  const n = canonicalDirection(normal), [u, w] = basis3(n), sign = dot3(n, normal) < 0 ? -1 : 1
  const phase = Math.atan2(dot3(nativeU, w), dot3(nativeU, u)) / TAU
  return bands.flatMap(b => {
    let lo = sign > 0 ? b.from + phase : phase - b.to, hi = lo + b.to - b.from
    const turn = Math.floor(lo); lo -= turn; hi -= turn
    const base = { key: 'c:' + pointKey(c) + ':' + Math.round(r / EPS) + ':' + pointKey(n), ids,
      kind: 'circle' as const, length: TAU * r, color: b.color, strength: b.strength, origin: c, u, n, radius: r }
    return hi > 1 ? [{ ...base, from: lo, to: 1 }, { ...base, from: 0, to: hi - 1 }] : [{ ...base, from: lo, to: hi }]
  })
}
/** A physical interval has one color. Coincident tools and stroke subdivisions do not add density. */
function merge(strokes: PaintStroke[]): PaintGeometry {
  if (strokes.length > WORK_LIMIT) return { strokes: [], line: 0, surface: 0, complete: false }
  const groups = new Map<string, PaintStroke[]>(), out: PaintStroke[] = []
  let work = 0, line = 0, surface = 0
  for (const s of strokes) { const xs = groups.get(s.key) ?? []; xs.push(s); groups.set(s.key, xs) }
  for (const xs of groups.values()) {
    const cuts = [...new Set(xs.flatMap(s => [s.from, s.to]))].sort((a, b) => a - b)
    const starts = xs.map((s, index) => ({ at: s.from, index })).sort((a, b) => a.at - b.at)
    const ends = xs.map((s, index) => ({ at: s.to, index })).sort((a, b) => a.at - b.at)
    const active = new Set<number>()
    let first = 0, last = 0
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1], hi = cuts[i], mid = (lo + hi) / 2
      while (first < starts.length && starts[first].at <= mid) active.add(starts[first++].index)
      while (last < ends.length && ends[last].at <= mid) active.delete(ends[last++].index)
      // Charge actual overlapping evidence, rather than every inactive stroke
      // for each interval. Original indices preserve equal-strength tie order.
      work += active.size
      if (work > WORK_LIMIT) return { strokes: [], line: 0, surface: 0, complete: false }
      const candidates = [...active].sort((a, b) => xs[b].strength - xs[a].strength || colorOrder(xs[a].color) - colorOrder(xs[b].color) || a - b).map(index => xs[index])
      if (!candidates.length) continue
      const s = { ...candidates[0], from: lo, to: hi, ids: [...new Set(candidates.flatMap(s => s.ids))] }
      out.push(s)
      if (s.kind === 'sphere') surface += (hi - lo) * s.length * s.strength
      else line += (hi - lo) * s.length * s.strength
    }
  }
  return { strokes: out, line, surface, complete: true }
}
export function localPaintGeometry(doc: SigilDoc): PaintGeometry {
  const old = cache.get(doc)
  if (old) return old
  const strokes: PaintStroke[] = []
  const root = doc.paint?.bands ?? []
  if (root.length) {
    if (isSpatial(doc)) for (const b of root) strokes.push({ key: 'boundary', ids: ['$boundary'], from: b.from, to: b.to,
      color: b.color, strength: b.strength, kind: 'sphere', length: TAU, origin: v3(), u: v3(1), radius: 1 })
    else strokes.push(...circle(v3(), 1, v3(0, 0, 1), v3(1), root, ['$boundary']).map(s=>({...s,key:'boundary:'+s.key})))
  }
  if (isSpatial(doc)) for (const o of resolveSpatial(doc).objects) {
    const bands = o.paint ?? [], p = o.p, c = center3(p), r = p.r ?? p.scale ?? 0, ids = [o.id]
    if (!bands.length) continue
    if (o.kind === 'sphere' || o.kind === 'reference') for (const b of bands) strokes.push({
      key: 's:' + pointKey(c) + ':' + Math.round(r / EPS) + ':' + (o.kind === 'reference' ? o.id : ''), ids,
      from: b.from, to: b.to, color: b.color, strength: b.strength, kind: 'sphere', length: TAU * r * r, origin: c, u: v3(1), radius: r,
    })
    else if (o.kind === 'circle' || o.kind === 'planar') strokes.push(...circle(c, r, rotate3(v3(0, 0, 1), p), rotate3(v3(1), p), bands, ids))
    else if (o.kind === 'segment') strokes.push(...segment(v3(p.ax, p.ay, p.az), v3(p.bx, p.by, p.bz), bands, 0,
      dist3(v3(p.ax, p.ay, p.az), v3(p.bx, p.by, p.bz)), ids))
    else if (o.kind === 'solid' && o.solid) {
      const geometry = solidGeometry(o.solid), vs = geometry.vertices.map(q => add3(c, rotate3(scale3(q, r), p)))
      const total = geometry.edges.reduce((n, [a, b]) => n + dist3(vs[a], vs[b]), 0)
      let offset = 0
      for (const [a, b] of geometry.edges) { strokes.push(...segment(vs[a], vs[b], bands, offset, total, ids)); offset += dist3(vs[a], vs[b]) }
    }
  }
  else for (const s of resolveDoc(cloneDoc(doc)).shapes) {
    const bands = s.paint ?? []
    if (!bands.length) continue
    if (s.prim === 'sub') { strokes.push(...circle(v3(s.p.cx, s.p.cy), s.p.r, v3(0, 0, 1), v3(1), bands, [s.id])); continue }
    for (const p of shapePaths({ ...s, guide: false })) {
      const c = p.curve
      if (c.t === 'circle') strokes.push(...circle(v3(c.c.x, c.c.y), c.r, v3(0, 0, 1), v3(1),
        bands.flatMap(b => { const from = Math.max(0, (b.from * p.total - p.offset) / p.length), to = Math.min(1, (b.to * p.total - p.offset) / p.length); return to > from ? [{ ...b, from, to }] : [] }), [s.id]))
      else if (c.t === 'seg') strokes.push(...segment(v3(c.a.x, c.a.y), v3(c.b.x, c.b.y), bands, p.offset, p.total, [s.id]))
    }
  }
  const result = merge(strokes); cache.set(doc, result); return result
}
/** Query actual physical edges, not the source tool or object count. */
const lineIndexes=new WeakMap<PaintGeometry,Map<string,PaintStroke[]>>()
function nearbyLines(g:PaintGeometry,u:V3,e:ElementId):PaintStroke[]{
  let index=lineIndexes.get(g)
  const key=(e:ElementId,x:number,y:number,z:number)=>e+':'+x+','+y+','+z
  if(!index){index=new Map();for(const s of g.strokes)if(s.kind==='line'){const k=key(s.color,Math.round(s.u.x*1e4),Math.round(s.u.y*1e4),Math.round(s.u.z*1e4)),xs=index.get(k)??[];xs.push(s);index.set(k,xs)}lineIndexes.set(g,index)}
  const out:PaintStroke[]=[]
  // Neighbor cells preserve the original exact tolerance, including reflected directions.
  for(const sign of [1,-1]){const x=Math.round(sign*u.x*1e4),y=Math.round(sign*u.y*1e4),z=Math.round(sign*u.z*1e4)
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++)out.push(...index.get(key(e,x+dx,y+dy,z+dz))??[])
  }
  return out
}
export function edgeCoverage(g: PaintGeometry, a: V3, b: V3, e: ElementId): number {
  const length = dist3(a, b)
  if (!(length > EPS)) return 0
  const u = canonicalDirection(sub3(b, a)), lo = Math.min(dot3(a, u), dot3(b, u)), hi = lo + length
  const origin = sub3(a, scale3(u, dot3(a, u)))
  return Math.min(1, nearbyLines(g,u,e).filter(s => len3(cross3(s.u, u)) < EPS
    && dist3(s.origin, origin) < EPS).reduce((n, s) => {const reverse=dot3(s.u,u)<0,from=reverse?-s.to:s.from,to=reverse?-s.from:s.to;return n+Math.max(0,Math.min(hi,to)-Math.max(lo,from))*s.strength},0)/length)
}
export function circlePaint(g: PaintGeometry, c: V3, r: number, normal = v3(0, 0, 1)): PaintBand[] {
  return g.strokes.filter(s => s.kind === 'circle' && dist3(s.origin, c) <= EPS && Math.abs(s.radius! - r) <= EPS
    && len3(cross3(s.n!, normal)) <= EPS).map(s => ({ from: s.from, to: s.to, color: s.color, strength: s.strength }))
}
export function circleParameter(g: PaintGeometry, c: V3, r: number, normal: V3, p: V3): number {
  const s = g.strokes.find(s => s.kind === 'circle' && dist3(s.origin, c) <= EPS && Math.abs(s.radius! - r) <= EPS
    && len3(cross3(s.n!, normal)) <= EPS)
  const n = canonicalDirection(normal), [u, w] = s ? [s.u, cross3(s.n!, s.u)] : basis3(n), d = sub3(p, c)
  return ((Math.atan2(dot3(d, w), dot3(d, u)) / TAU) % 1 + 1) % 1
}
export function transformPaintGeometry(g: PaintGeometry, poses: readonly Record<string,number>[], prefix = ''): PaintGeometry {
  const map = (p: V3) => poses.reduceRight((q, pose) => transform3(pose.w===-1?{...q,y:-q.y}:q, pose), p)
  const origin = map(v3()), direction = (p: V3) => unit3(sub3(map(p), origin)), scale = poses.reduce((n, p) => n * (p.scale ?? 1), 1)
  const strokes: PaintStroke[] = []
  for (const s of g.strokes) {
    const ids = s.ids.map(id => prefix + id), bands = [{ from: 0, to: 1, color: s.color, strength: s.strength }]
    if (s.kind === 'line') strokes.push(...segment(map(add3(s.origin, scale3(s.u, s.from))), map(add3(s.origin, scale3(s.u, s.to))), bands, 0, (s.to - s.from) * scale, ids))
    else if (s.kind === 'circle') strokes.push(...circle(map(s.origin), s.radius! * scale, cross3(direction(s.u),direction(cross3(s.n!,s.u))), direction(s.u),
      [{ ...bands[0], from: s.from, to: s.to }], ids))
    else strokes.push({ ...s, ids, origin: map(s.origin), radius: s.radius! * scale, length: s.length * scale * scale })
  }
  const result = merge(strokes); result.complete &&= g.complete; return result
}
export function shapePaintLength(s: ShapeDef): number {
  return s.prim === 'sub' ? TAU * s.p.r : shapePaths({ ...s, guide: false })[0]?.total ?? 0
}
export interface PaintMeasure { line: number; surface: number; used: number; complete: boolean; area?: number; regionsComplete?: boolean }
/** Memoize finite DAG bodies. Parallel references pay their own transformed share, without expanding copies. */
export function measurePaint(doc: SigilDoc, lookup: (did: number) => SigilDoc | undefined = () => undefined,
  planarDepth = 10, spatialDepth = 3, includeAreas = false): PaintMeasure {
  const memo = new WeakMap<SigilDoc, Map<string, PaintMeasure>>()
  let work = 0
  const visit = (body: SigilDoc, planar: number, spatial: number): PaintMeasure => {
    const key = planar + ':' + spatial, old = memo.get(body)?.get(key)
    if (old) return old
    const local = localPaintGeometry(body)
    const regions=includeAreas?areaCoverage(body):undefined
    let line = local.line, surface = local.surface, complete = local.complete, area=regions?.used??0, regionsComplete=regions?.complete!==false
    const refs = isSpatial(body) ? body.spatial.objects.filter(o => o.kind === 'planar' || o.kind === 'reference').map(o => ({
      did: o.p.did, scale: o.p.scale ?? .25, space: o.kind === 'reference', disabled: false,
    })) : body.shapes.filter(s => s.prim === 'sub').map(s => ({ did: s.p.did, scale: s.p.r, space: false, disabled: false }))
    for (const ref of refs) {
      if (ref.disabled || (ref.space ? spatial : planar) <= 0) continue
      if (++work > WORK_LIMIT) { complete = false; break }
      const child = lookup(ref.did)
      if (!child) { complete = false; continue }
      const next = visit(child, planar - (ref.space ? 0 : 1), spatial - (ref.space ? 1 : 0))
      line += next.line * ref.scale; surface += next.surface * ref.scale ** 2; complete &&= next.complete
      area += (next.area??0)*ref.scale**2;regionsComplete &&= next.regionsComplete!==false
    }
    const value = { line, surface, used: line + surface + area, complete, ...(includeAreas?{area,regionsComplete}:{}) }
    const values = memo.get(body) ?? new Map<string, PaintMeasure>(); values.set(key, value); memo.set(body, values)
    return value
  }
  return visit(doc, planarDepth, spatialDepth)
}
