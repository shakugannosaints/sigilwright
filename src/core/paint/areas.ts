import { R } from '../registry'
import { boundedFaces, inRegion, type Region, type RegionGeometry } from '../geometry/regions'
import { intersect } from '../geometry/intersect'
import { shapePaths, type InkPath } from '../ink/paths'
import { dist, TAU, type V2 } from '../math/vec'
import { ELEMENTS, type Curve, type ElementId, type ShapeDef, type SigilDoc, type Xf } from '../sigil/types'
import type { AreaPaint, FillEdge, RegionFill } from './types'

export const PAINT_BOUNDARY = '$boundary'
export const MAX_AREA_FILLS = 512
export const MAX_FILL_EDGES = 24000
const EPS = 1e-8
const mod = (n: number) => ((n % 1) + 1) % 1
export const paintBoundary = (): ShapeDef => ({ id: PAINT_BOUNDARY, seq: 0, prim: 'circle', p: { cx: 0, cy: 0, r: 1 } })
const pathMemo=new WeakMap<ShapeDef,InkPath[]>()

/** References expose their interface only. A parent never paints a referenced document. */
export function paintingPaths(shape: ShapeDef): InkPath[] {
  if (shape.guide) return []
  const cached=pathMemo.get(shape);if(cached)return cached
  const n = R.primitives.get(shape.prim)?.nested?.(shape.p)
  const paths=shapePaths(n ? { ...shape, prim: 'circle', p: { cx: n.c.x, cy: n.c.y, r: n.r } } : shape)
  pathMemo.set(shape,paths);return paths
}
export function closedPaintPath(shape:ShapeDef):boolean {
  const paths=paintingPaths(shape)
  if(paths.some(p=>p.curve.t==='circle'))return true
  const segments=paths.map(p=>p.curve)
  return segments.length>1&&segments.every((c,i)=>{
    const next=segments[(i+1)%segments.length]
    return c.t==='seg'&&next.t==='seg'&&dist(c.b,next.a)<1e-8
  })
}
export function paintFaces(doc: SigilDoc): RegionGeometry {
  if (doc.dimension === 3) throw new Error('paint.editor.planarOnly')
  return boundedFaces([paintBoundary(), ...doc.shapes].flatMap(paintingPaths))
}
export function faceAt(g: RegionGeometry, p: V2): Region | undefined {
  if(g.warning)return
  return g.regions.find(r=>{
    if(!r.outerWalk||!r.holeWalks)return inRegion(p,r)
    let loops=faceLoops.get(r)
    if(!loops){loops=[r.outerWalk,...r.holeWalks].map(walk=>walk.map(h=>{const e=g.edges[h>>1];return {curve:e.curve,from:h%2?e.to:e.from,to:h%2?e.from:e.to}}));faceLoops.set(r,loops)}
    return containsLoops(p,loops)
  })
}
type ColorEdge=Pick<FillEdge,'curve'|'from'|'to'>
const faceLoops=new WeakMap<Region,ColorEdge[][]>()
const point = (c: Curve, t: number): V2 => c.t === 'circle'
  ? { x: c.c.x + c.r * Math.cos(t * TAU), y: c.c.y + c.r * Math.sin(t * TAU) }
  : c.t === 'seg' ? { x: c.a.x + (c.b.x - c.a.x) * t, y: c.a.y + (c.b.y - c.a.y) * t } : c.o
const parameter = (c: Curve, p: V2) => c.t === 'circle' ? mod(Math.atan2(p.y - c.c.y, p.x - c.c.x) / TAU)
  : c.t === 'seg' ? ((p.x-c.a.x)*(c.b.x-c.a.x)+(p.y-c.a.y)*(c.b.y-c.a.y)) / Math.max(EPS*EPS,dist(c.a,c.b)**2) : 0

export interface ResolvedFill { fill: RegionFill; loops: FillEdge[][]; points: V2[][]; d: string }
const resolved = new WeakMap<SigilDoc, WeakMap<RegionFill, ResolvedFill>>()
/** Join moved boundary paths at their actual intersections. Missing dividers use
 * their last snapshot, retaining a color seam without restoring physical ink. */
export function resolveFill(doc: SigilDoc, fill: RegionFill): ResolvedFill {
  let rows = resolved.get(doc)
  if (!rows) { rows = new WeakMap(); resolved.set(doc, rows) }
  const hit = rows.get(fill); if (hit) return hit
  const shapes = new Map([paintBoundary(), ...doc.shapes].map(s => [s.id, s]))
  const pathCache=new Map<string,InkPath[]>()
  const sourcePaths=(id:string)=>{let p=pathCache.get(id);if(!p){p=shapes.has(id)?paintingPaths(shapes.get(id)!):[];pathCache.set(id,p)}return p}
  const loops = fill.loops.map(loop => {
    const live = loop.map(e => ({ ...e, curve: sourcePaths(e.shape)[e.path]?.curve ?? e.curve }))
    const joins = live.map((e, i) => {
      const prev = live[(i + live.length - 1) % live.length], a = point(prev.curve, prev.to), b = point(e.curve, e.from)
      if (dist(a,b) <= EPS) return b
      const candidates = intersect(prev.curve,e.curve,EPS)
      return candidates.sort((x,y) => dist(x,a)+dist(x,b)-dist(y,a)-dist(y,b))[0] ?? { x:(a.x+b.x)/2,y:(a.y+b.y)/2 }
    })
    return live.map((e,i) => {
      let from=parameter(e.curve,joins[i]),to=parameter(e.curve,joins[(i+1)%joins.length])
      if(e.curve.t==='circle') {
        const sign=e.to>=e.from?1:-1,span=Math.abs(e.to-e.from)
        to=from+sign*(span>1-EPS?1:mod(sign*(to-from)))
      } else {from=Math.max(0,Math.min(1,from));to=Math.max(0,Math.min(1,to))}
      return {...e,from,to}
    })
  })
  const points:V2[][]=[],paths:string[]=[]
  for(const loop of loops) {
    const ps:V2[]=[],parts:string[]=[]
    for(const e of loop) {
      const a=point(e.curve,e.from),b=point(e.curve,e.to)
      parts.push(`${parts.length?'L':'M'}${a.x},${a.y}`)
      if(e.curve.t==='circle') {
        const n=Math.max(1,Math.ceil(Math.abs(e.to-e.from)*2)),r=e.curve.r
        for(let i=1;i<=n;i++){const q=point(e.curve,e.from+(e.to-e.from)*i/n);parts.push(`A${r},${r} 0 0,${e.to>e.from?1:0} ${q.x},${q.y}`)}
        const samples=Math.max(2,Math.ceil(Math.abs(e.to-e.from)*192))
        for(let i=0;i<samples;i++)ps.push(point(e.curve,e.from+(e.to-e.from)*i/samples))
      } else { parts.push(`L${b.x},${b.y}`);ps.push(a) }
    }
    if(parts.length){paths.push(parts.join(' ')+' Z');points.push(ps)}
  }
  const out={fill,loops,points,d:paths.join(' ')};rows.set(fill,out);return out
}
const insideLoop=(p:V2,loop:V2[])=>{
  let yes=false
  for(let i=0,j=loop.length-1;i<loop.length;j=i++){
    const a=loop[i],b=loop[j]
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes
  }
  return yes
}
/** Analytic arc crossings keep picking and color sampling aligned with the SVG
 * arcs even at high zoom. This does not change geometric scoring tolerances. */
function containsLoops(p:V2,loops:ColorEdge[][]):boolean {
  const py=p.y+1e-12*Math.max(1,Math.abs(p.y))
  let inside=false
  const segment=(a:V2,b:V2)=>{if((a.y>py)!==(b.y>py)&&p.x<(b.x-a.x)*(py-a.y)/(b.y-a.y)+a.x)inside=!inside}
  for(const loop of loops){
    for(let i=0;i<loop.length;i++){
      const e=loop[i],c=e.curve,a=point(c,e.from),b=point(c,e.to),prev=loop[(i+loop.length-1)%loop.length]
      segment(point(prev.curve,prev.to),a)
      if(c.t!=='circle'){segment(a,b);continue}
      const dy=py-c.c.y
      if(Math.abs(dy)>=c.r)continue
      const dx=Math.sqrt(c.r*c.r-dy*dy),lo=Math.min(e.from,e.to),hi=Math.max(e.from,e.to)
      for(const x of [c.c.x-dx,c.c.x+dx]){
        if(x<=p.x)continue
        const t=mod(Math.atan2(dy,x-c.c.x)/TAU),q=t+Math.ceil(lo-t)
        if(q>=lo&&q<hi)inside=!inside
      }
    }
  }
  return inside
}
export const insideFill=(p:V2,fill:ResolvedFill)=>containsLoops(p,fill.loops)
export function areaColorAt(doc:SigilDoc,p:V2):Pick<RegionFill,'color'|'strength'>|undefined {
  for(const fill of [...doc.areaPaint?.fills??[]].reverse())if(insideFill(p,resolveFill(doc,fill)))return fill.color?{color:fill.color,strength:fill.strength}:undefined
}
export function regionFill(g:RegionGeometry,r:Region):FillEdge[][] {
  if(!r.outerWalk||!r.holeWalks)throw new Error('paint.editor.pending')
  return [r.outerWalk,...r.holeWalks].map(walk=>walk.map(h=>{
    const e=g.edges[h>>1],source=e.sources[0],path=paintingPaths(source.shape).findIndex(p=>p.curve===source.curve||JSON.stringify(p.curve)===JSON.stringify(source.curve))
    return {shape:source.shape.id,path:Math.max(0,path),curve:e.curve,from:h%2?e.to:e.from,to:h%2?e.from:e.to}
  }))
}
/** One bucket edit replaces colors, including after a previously colored area
 * has split. Erasure is a transparent mask; it cannot resurrect older colors. */
export function fillArea(doc:SigilDoc,loops:FillEdge[][],color?:ElementId,strength=1):SigilDoc {
  if(doc.dimension===3)throw new Error('paint.editor.planarOnly')
  if(color&&!ELEMENTS.includes(color)||!Number.isFinite(strength)||strength<=0||strength>1)throw new Error('paint.invalid')
  const before=doc.areaPaint??{version:1 as const,nextId:1,fills:[]},key=JSON.stringify(loops)
  const last=before.fills.at(-1)
  if(last&&last.color===color&&last.strength===strength&&JSON.stringify(last.loops)===key)return doc
  if(!color&&!before.fills.some(f=>f.color))return doc
  const fills=before.fills.filter(f=>JSON.stringify(f.loops)!==key)
  fills.push({id:before.nextId,color,strength,loops})
  if(fills.length>MAX_AREA_FILLS||fills.reduce((n,f)=>n+f.loops.reduce((n,l)=>n+l.length,0),0)>MAX_FILL_EDGES)throw new Error('paint.editor.limit')
  return {...doc,areaPaint:{version:1,nextId:before.nextId+1,fills}}
}
/** Rebase at geometry edits so subsequently deleted dividers freeze in their
 * latest position. Entirely removed supporting shapes leave no orphan color. */
export function carryAreaPaint(before:SigilDoc,after:SigilDoc):SigilDoc {
  if(!after.areaPaint?.fills.length||after.dimension===3)return after
  const remaining=new Set(after.shapes.filter(s=>!s.guide).map(s=>s.id))
  const fills=after.areaPaint.fills.flatMap(fill=>{
    const ids=fill.loops.flat().map(e=>e.shape).filter(id=>!id.startsWith('$'))
    if(ids.length&&!ids.some(id=>remaining.has(id)))return []
    const frozen={...fill,loops:resolveFill(before,fill).loops}
    return [{...fill,loops:resolveFill(after,frozen).loops}]
  })
  return {...after,areaPaint:{...after.areaPaint,fills}}
}
const transformCurve=(c:Curve,xf:Xf):Curve=>c.t==='circle'?{...c,c:xf.point(c.c),r:Math.abs(c.r*xf.scale)}
  :c.t==='seg'?{...c,a:xf.point(c.a),b:xf.point(c.b)}:{...c,o:xf.point(c.o),d:{x:xf.point(c.d).x-xf.point({x:0,y:0}).x,y:xf.point(c.d).y-xf.point({x:0,y:0}).y}}
function transformFill(fill:RegionFill,xf:Xf,map:Map<string,string>,after:SigilDoc):RegionFill {
  const o=xf.point({x:0,y:0}),x=xf.point({x:1,y:0}),y=xf.point({x:0,y:1}),sign=(x.x-o.x)*(y.y-o.y)-(x.y-o.y)*(y.x-o.x)<0?-1:1
  return {...fill,loops:fill.loops.map(loop=>loop.map(e=>{
    const curve=transformCurve(e.curve,xf),shape=map.get(e.shape)??'$frozen',candidate=after.shapes.find(s=>s.id===shape)
    const paths=candidate?paintingPaths(candidate):[]
    let path=paths.findIndex(p=>p.curve.t===curve.t&&(curve.t==='circle'&&p.curve.t==='circle'?dist(curve.c,p.curve.c)+Math.abs(curve.r-p.curve.r)<EPS
      :curve.t==='seg'&&p.curve.t==='seg'&&Math.min(dist(curve.a,p.curve.a)+dist(curve.b,p.curve.b),dist(curve.a,p.curve.b)+dist(curve.b,p.curve.a))<EPS))
    const live=paths[path]?.curve??curve
    const from=parameter(live,xf.point(point(e.curve,e.from)))
    const to=curve.t==='circle'?from+(e.to-e.from)*sign:parameter(live,xf.point(point(e.curve,e.to)))
    if(path<0)path=e.path
    return {...e,shape,path,curve:live,from,to}
  }))}
}
export function transformAreaPaint(before:SigilDoc,after:SigilDoc,ids:ReadonlySet<string>,xf:Xf):SigilDoc {
  if(!before.areaPaint)return after
  const map=new Map(before.shapes.map(s=>[s.id,s.id]))
  const fills=before.areaPaint.fills.map(f=>{
    const refs=f.loops.flat().map(e=>e.shape).filter(id=>!id.startsWith('$'))
    return refs.length&&refs.every(id=>ids.has(id))?transformFill({...f,loops:resolveFill(before,f).loops},xf,map,after):f
  })
  return {...after,areaPaint:{...before.areaPaint,fills}}
}
export function copyAreaPaint(before:SigilDoc,after:SigilDoc,map:Map<string,string>,xf:Xf):SigilDoc {
  if(!before.areaPaint)return after
  let next=after
  for(const f of before.areaPaint.fills){
    const refs=f.loops.flat().map(e=>e.shape).filter(id=>!id.startsWith('$'))
    const resolved=resolveFill(before,f)
    const all=map.size===before.shapes.length
    let selected=refs.length>0&&refs.every(id=>map.has(id))
    if(!selected&&!all&&refs.some(id=>map.has(id))){
      // A selected closed object carries its visible color patch. Unselected
      // neighboring dividers become frozen color seams in the copy.
      const vertices=resolved.points[0]??[]
      const probe=vertices.flatMap((p,i)=>{
        const q=vertices[(i+1)%vertices.length],dx=q.x-p.x,dy=q.y-p.y,n=Math.hypot(dx,dy)||1,m={x:(p.x+q.x)/2,y:(p.y+q.y)/2}
        return [-1,1].map(sign=>({x:m.x-sign*dy/n*1e-5,y:m.y+sign*dx/n*1e-5}))
      }).find(p=>insideFill(p,resolved))
      selected=!!probe&&before.shapes.some(s=>map.has(s.id)&&closedPaintPath(s)&&insideShape(s,probe))
    }
    if(!all&&!selected)continue
    const copy=transformFill({...f,loops:resolved.loops},xf,map,after)
    next=fillArea(next,copy.loops,copy.color,copy.strength)
  }
  return next
}
function insideShape(shape:ShapeDef,p:V2):boolean {
  const paths=paintingPaths(shape)
  if(paths.length===1&&paths[0].curve.t==='circle')return dist(p,paths[0].curve.c)<paths[0].curve.r
  const points=paths.flatMap(path=>path.curve.t==='circle'
    ?Array.from({length:192},(_,i)=>point(path.curve,i/192)):path.curve.t==='seg'?[path.curve.a]:[])
  return insideLoop(p,points)
}
export function validAreaPaint(value:unknown):value is AreaPaint {
  const p=value as AreaPaint
  if(!p||p.version!==1||!Number.isSafeInteger(p.nextId)||p.nextId<1||!Array.isArray(p.fills)||p.fills.length>MAX_AREA_FILLS)return false
  let edges=0;const ids=new Set<number>()
  const validPoint=(v:V2)=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)
  return p.fills.every(f=>{
    if(!f||!Number.isSafeInteger(f.id)||f.id<1||f.id>=p.nextId||ids.has(f.id)||f.color!==undefined&&!ELEMENTS.includes(f.color)||!Number.isFinite(f.strength)||f.strength<=0||f.strength>1||!Array.isArray(f.loops)||!f.loops.length)return false
    ids.add(f.id)
    return f.loops.every(l=>Array.isArray(l)&&l.length>0&&l.every(e=>{
      if(++edges>MAX_FILL_EDGES||!e||typeof e.shape!=='string'||!e.shape||!Number.isSafeInteger(e.path)||e.path<0||!Number.isFinite(e.from)||!Number.isFinite(e.to)||Math.abs(e.to-e.from)>1+EPS||!e.curve)return false
      return e.curve.t==='circle'?validPoint(e.curve.c)&&Number.isFinite(e.curve.r)&&e.curve.r>0: e.curve.t==='seg'&&validPoint(e.curve.a)&&validPoint(e.curve.b)
    }))
  })
}
