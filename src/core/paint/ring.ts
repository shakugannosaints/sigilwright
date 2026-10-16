import { dist, TAU, type V2 } from '../math/vec'
import { v3 } from '../spatial/math'
import type { CircleF, Core, Curve, ElementId, SigilAnalysis, SigilDoc } from '../sigil/types'
import { circleParameter, type PaintGeometry } from './geometry'
import type { FillEdge, PaintBand } from './types'
import { colorOverlay, paintField, type PaintWork } from './field'

const EPS=1e-8,mod=(n:number)=>((n%1)+1)%1
export interface SourceWindow { core:Core; from:number; to:number }
/** Angular silhouette of an actual core, independent of its tool IDs or color
 * partitions. A core surrounding the center has no peripheral projection. */
export function sourceWindow(core:Core,center:V2):SourceWindow|undefined {
  if(core.vertices.length<2||dist(core.center,center)<=core.circumR+EPS)return
  const angle=Math.atan2(core.center.y-center.y,core.center.x-center.x)/TAU
  const phases=core.vertices.map(p=>angle+mod(Math.atan2(p.y-center.y,p.x-center.x)/TAU-angle+.5)-.5)
  const from=Math.min(...phases),to=Math.max(...phases)
  return to-from>EPS&&to-from<.5?{core,from,to}:undefined
}
export function windowRanges(window:Pick<SourceWindow,'from'|'to'>):[number,number][] {
  const lo=mod(window.from),hi=lo+window.to-window.from
  return hi>1?[[lo,1],[0,hi-1]]:[[lo,hi]]
}
const expectedAt=(windows:SourceWindow[],t:number)=>windows.find(w=>windowRanges(w).some(([lo,hi])=>t>=lo-EPS&&t<=hi+EPS))?.core.element
const separate=(windows:SourceWindow[])=>{
  const parts=windows.flatMap(w=>windowRanges(w).map(([from,to])=>({from,to}))).sort((a,b)=>a.from-b.from)
  return parts.every((p,i)=>!i||p.from>=parts[i-1].to-EPS)
}
/** Convert canonical physical-circle phase to the editor's world +x phase. */
export function worldCircleBands(g:PaintGeometry,circle:CircleF,bands:PaintBand[]):PaintBand[]{
  const phase=circleParameter(g,v3(circle.c.x,circle.c.y),circle.r,v3(0,0,1),v3(circle.c.x+circle.r,circle.c.y))
  return bands.flatMap(b=>windowRanges({from:b.from-phase,to:b.to-phase}).map(([from,to])=>({...b,from,to})))
}
function intervalScore(windows:SourceWindow[],bands:PaintBand[]):number {
  const elements=new Set(windows.map(w=>w.core.element)),expected=windows.reduce((n,w)=>n+w.to-w.from,0)
  let match=0,extra=0
  const cuts=[...new Set([0,1,...windows.flatMap(w=>windowRanges(w).flat()),...bands.flatMap(b=>[b.from,b.to])])].sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i++){
    const lo=cuts[i-1],hi=cuts[i],mid=(lo+hi)/2,e=expectedAt(windows,mid),band=bands.find(b=>b.from<=mid&&b.to>mid)
    if(!band)continue
    if(e===band.color)match+=(hi-lo)*band.strength
    else if(!e&&elements.has(band.color))extra+=(hi-lo)*band.strength
  }
  return expected>0?Math.min(1,match/(expected+extra)):0
}
/** One best circle or adjacent annulus. Only the actual participating cores
 * receive the result; additional rings, thickness and patch counts never add. */
export function planarRing(doc:SigilDoc,g:PaintGeometry,circles:CircleF[],allowed:ReadonlySet<ElementId>,spend:PaintWork,bands:(c:CircleF)=>PaintBand[]){
  const field=paintField(doc,allowed)
  return {complete:field.complete,compare(center:V2,cores:Core[]):{score:number;ids:string[]}|undefined{
    const windows=cores.map(c=>sourceWindow(c,center))
    if(windows.some(w=>!w)||!separate(windows as SourceWindow[]))return {score:0,ids:[]}
    const expected=windows as SourceWindow[],radius=Math.max(...cores.flatMap(c=>c.vertices.map(p=>dist(p,center))))
    const rings=circles.filter(c=>dist(c.c,center)<EPS&&c.r>radius+EPS).sort((a,b)=>a.r-b.r)
      .filter((c,i,xs)=>!i||c.r-xs[i-1].r>EPS)
    let best={score:0,ids:[] as string[]}
    for(const circle of rings){
      if(!spend())return
      const score=intervalScore(expected,worldCircleBands(g,circle,bands(circle)))
      if(score>best.score)best={score,ids:[circle.id]}
    }
    if(!field.curves.length)return best
    if(!field.complete)return
    const elements=new Set(cores.map(c=>c.element)),mass=expected.reduce((n,w)=>n+w.to-w.from,0)
    for(let i=1;i<rings.length;i++){
      const inner=rings[i-1],outer=rings[i],area=Math.PI*(outer.r**2-inner.r**2)
      const curves:Curve[]=[...field.curves,{t:'circle',c:center,r:inner.r},{t:'circle',c:center,r:outer.r}]
      for(const w of expected)for(const t of [w.from,w.to])curves.push({t:'seg',a:center,b:{x:center.x+outer.r*Math.cos(t*TAU),y:center.y+outer.r*Math.sin(t*TAU)}})
      const overlay=colorOverlay(curves,spend)
      if(!overlay||!spend(overlay.regions.length*Math.max(1,doc.areaPaint?.fills.length??0)))return
      let match=0,extra=0
      for(const cell of overlay.regions){
        const p=cell.probe,r=dist(p,center)
        if(r<=inner.r||r>=outer.r)continue
        const e=expectedAt(expected,mod(Math.atan2(p.y-center.y,p.x-center.x)/TAU)),color=field.at(p)
        if(!color)continue
        if(e===color.color)match+=cell.area*color.strength
        else if(!e&&elements.has(color.color))extra+=cell.area*color.strength
      }
      const score=Math.min(1,match/(area*mass+extra))
      if(score>best.score)best={score,ids:[inner.id,outer.id]}
    }
    return best
  }}
}

export interface RingSection { loops:FillEdge[][]; ids:string[]; window:SourceWindow }
/** A bucket can paint a projected annular section without adding fake rays to
 * the sigil. Its two radial sides remain color seams in the saved document. */
export function ringSectionAt(a:SigilAnalysis,doc:SigilDoc,p:V2):RingSection|undefined {
  const real=new Set(doc.shapes.filter(s=>!s.guide).map(s=>s.id)),circles=a.features.circles.filter(c=>real.has(c.id))
  const cores=a.cores.filter(c=>c.value>0&&c.core.kind!=='sub').map(c=>c.core)
  const pairs:{inner:CircleF;outer:CircleF}[]=[],groups=new Map<string,CircleF[]>()
  for(const circle of circles){const key=[circle.c.x,circle.c.y].map(n=>Math.round(n/EPS)).join(','),group=groups.get(key)??[];group.push(circle);groups.set(key,group)}
  for(const group of groups.values()){
    const ordered=group.sort((a,b)=>a.r-b.r).filter((c,i,xs)=>!i||c.r-xs[i-1].r>EPS),r=dist(p,ordered[0].c)
    for(let i=1;i<ordered.length;i++)if(r>ordered[i-1].r&&r<ordered[i].r&&dist(ordered[i-1].c,ordered[i].c)<EPS)pairs.push({inner:ordered[i-1],outer:ordered[i]})
  }
  pairs.sort((a,b)=>(a.outer.r-a.inner.r)-(b.outer.r-b.inner.r))
  for(const {inner,outer}of pairs){
    // Different source layers are independent. Central derived cores must not
    // obstruct a legitimate outer group; prefer the layer nearest this band.
    const layers:{distance:number;radius:number;windows:SourceWindow[]}[]=[]
    for(const core of cores){
      if(!core.vertices.every(q=>dist(q,inner.c)<inner.r-EPS))continue
      const window=sourceWindow(core,inner.c);if(!window)continue
      const distance=dist(core.center,inner.c),layer=layers.find(l=>Math.abs(l.distance-distance)<EPS&&Math.abs(l.radius-core.circumR)<EPS)
      if(layer)layer.windows.push(window);else layers.push({distance,radius:core.circumR,windows:[window]})
    }
    const angle=mod(Math.atan2(p.y-inner.c.y,p.x-inner.c.x)/TAU)
    const layer=layers.sort((a,b)=>b.distance-a.distance).find(l=>l.windows.length>=2&&separate(l.windows))
    const window=layer?.windows.find(w=>windowRanges(w).some(([lo,hi])=>angle>=lo&&angle<=hi))
    if(!window)continue
    const at=(r:number,t:number)=>({x:inner.c.x+r*Math.cos(t*TAU),y:inner.c.y+r*Math.sin(t*TAU)})
    const from=window.from,to=window.to,segment=(x:V2,y:V2):FillEdge=>({shape:'$frozen',path:0,curve:{t:'seg',a:x,b:y},from:0,to:1})
    return {window,ids:[inner.id,outer.id,...window.core.shapeIds],loops:[[
      {shape:outer.id,path:0,curve:{t:'circle',c:outer.c,r:outer.r},from,to},
      segment(at(outer.r,to),at(inner.r,to)),
      {shape:inner.id,path:0,curve:{t:'circle',c:inner.c,r:inner.r},from:to,to:from},
      segment(at(inner.r,from),at(outer.r,from)),
    ]]}
  }
}
