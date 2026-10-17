import { distToCurve } from '../geometry/intersect'
import { inConvexPolygon, dist, type V2 } from '../math/vec'
import { v3 } from './vector'
import type { CircleF, Core, ElementId, SigilAnalysis, SigilDoc } from '../sigil/types'
import type { RegionEdge } from '../geometry/regions'
import { areaCoverage, type ColorCell } from './area-coverage'
import { circlePaint, circleParameter, edgeCoverage, type PaintGeometry } from './geometry'
import type { PaintBand } from './types'

export interface RegionScores { core: number; boundary: number; separation?:number; outline?:number }
export interface RegionSession {
  complete: boolean
  source: Map<string, RegionScores>
  circleBands(circle:CircleF):PaintBand[]
  fusion(sources: string[], domains: string[], element: ElementId): { region: number; band: number; boundary: number }
}
const zeroFusion=()=>({region:0,band:0,boundary:0})
const contains=(c:CircleF,p:V2)=>dist(c.c,p)<c.r
/** Exact overlap of already canonicalized physical paint intervals. */
function strokeCoverage(g:PaintGeometry,e:RegionEdge,color:ElementId):number {
  if(e.curve.t==='seg')return edgeCoverage(g,v3(e.a.x,e.a.y),v3(e.b.x,e.b.y),color)
  if(e.curve.t!=='circle')return 0
  const c=v3(e.curve.c.x,e.curve.c.y),r=e.curve.r,span=e.to-e.from
  if(span<=0)return 0
  const start=circleParameter(g,c,r,v3(0,0,1),v3(e.a.x,e.a.y)),bands=circlePaint(g,c,r)
  let mass=0
  for(const b of bands)if(b.color===color)for(const turn of [0,1])mass+=Math.max(0,Math.min(start+span,b.to+turn)-Math.max(start,b.from+turn))*b.strength
  return Math.min(1,mass/span)
}
const onCore=(e:RegionEdge,c:Core)=>e.curve.t==='seg'&&(c.kind==='spokes'?c.vertices.map(p=>[c.center,p] as const):c.edges)
  .some(([a,b])=>distToCurve(e.a,{t:'seg',a,b})<1e-8&&distToCurve(e.b,{t:'seg',a,b})<1e-8)

/** Frozen color seams partition integration cells, but cannot prove a real
 * boundary. Every source and every fusion still comes from the normal solver. */
export function regionPaint(a:SigilAnalysis,doc:SigilDoc,paint:PaintGeometry,colors:readonly ElementId[]):RegionSession {
  const rawCircle=(c:CircleF)=>circlePaint(paint,v3(c.c.x,c.c.y),c.r)
  const source=new Map<string,RegionScores>(),empty:RegionSession={complete:true,source,fusion:zeroFusion,circleBands:rawCircle}
  if(!doc.areaPaint?.fills.some(f=>f.color))return empty
  const coverage=areaCoverage(doc)
  if(!coverage.complete)return {...empty,complete:false}
  const {geometry:g,cells}=coverage,allowed=new Set(colors)
  const cores=a.cores.filter(c=>c.core.kind!=='sub'&&c.value>0).map(c=>c.core)
  if(cores.length*(cells.length+g.edges.length)>500_000)return {...empty,complete:false}
  const physical=new Set(a.features.active.map(s=>s.id));physical.add('$boundary')
  const edges=g.edges.filter(e=>e.sources.some(p=>physical.has(p.shape.id)))
  const color=(cell:ColorCell|undefined,e:ElementId)=>cell?.color===e&&allowed.has(e)?cell.strength:0
  const sides=(e:RegionEdge)=>[e.left===undefined?undefined:cells[e.left],e.right===undefined?undefined:cells[e.right]] as const
  for(const core of cores){
    const boundary=edges.filter(e=>e.shapeIds.some(id=>core.shapeIds.includes(id))&&onCore(e,core))
    const segments=core.kind==='spokes'?core.vertices.map(p=>[core.center,p] as const):core.edges
    const length=segments.reduce((n,[a,b])=>n+dist(a,b),0)
    let covered=0,total=0
    if(core.kind==='spokes'){total=length;for(const e of boundary){const [x,y]=sides(e);covered+=e.length*(color(x,core.element)+color(y,core.element))/2}}
    else for(const cell of cells)if(inConvexPolygon(cell.region.probe,core.vertices,0)){total+=cell.region.area;covered+=cell.region.area*color(cell,core.element)}
    let linked=0,flooded=0,outlined=0
    for(const e of boundary){const [x,y]=sides(e)
      const both=Math.min(color(x,core.element),color(y,core.element)),line=strokeCoverage(paint,e,core.element)
      linked+=e.length*both*line
      flooded+=e.length*both;outlined+=e.length*line*(1-both)
    }
    source.set(core.id,{core:total>0?Math.min(1,covered/total):0,boundary:length>0?Math.min(1,linked/length):0,
      ...(core.kind!=='spokes'&&length>0?{separation:Math.max(0,1-flooded/length),outline:Math.min(1,outlined/length)}:{})})
  }
  const byCore=new Map(cores.map(c=>[c.id,c])),byCircle=new Map(a.features.circles.map(c=>[c.id,c]))
  const memo=new Map<string,ReturnType<RegionSession['fusion']>>()
  const circleMemo=new Map<string,PaintBand[]>()
  return {complete:true,source,circleBands(circle){
    const old=circleMemo.get(circle.id);if(old)return old
    const bands=rawCircle(circle),out:PaintBand[]=[]
    for(const e of edges)if(e.curve.t==='circle'&&dist(e.curve.c,circle.c)<1e-8&&Math.abs(e.curve.r-circle.r)<1e-8){
      const [x,y]=sides(e),start=circleParameter(paint,v3(circle.c.x,circle.c.y),circle.r,v3(0,0,1),v3(e.a.x,e.a.y)),span=e.to-e.from
      for(const b of bands)for(const turn of [-1,0,1]){
        const from=Math.max(b.from,start+turn),to=Math.min(b.to,start+span+turn)
        if(to<=from)continue
        const strength=b.strength*(1-Math.min(color(x,b.color),color(y,b.color)))
        if(strength>0)out.push({...b,from,to,strength})
      }
    }
    circleMemo.set(circle.id,out);return out
  },fusion(ids,domains,element){
    const key=JSON.stringify([ids,domains,element]),old=memo.get(key);if(old)return old
    const cs=ids.map(id=>byCore.get(id)),ds=domains.map(id=>byCircle.get(id))
    if(![2,3].includes(ids.length)||domains.length!==ids.length||cs.some(c=>!c)||ds.some(d=>!d)||!allowed.has(element))return zeroFusion()
    const discs=ds as CircleF[],[x,y]=discs
    const boundaryIds=domains.map(id=>id===a.features.ward.id?'$boundary':id)
    const lens=new Set(cells.filter(c=>discs.every(d=>contains(d,c.region.probe))).map(c=>c.region.id))
    let total=0,filled=0,perimeter=0,length=0,band=0,matched=0
    for(const id of lens){const cell=cells[id];total+=cell.region.area;filled+=cell.region.area*color(cell,element)}
    for(const e of edges){
      const [left,right]=sides(e),li=left&&lens.has(left.region.id),ri=right&&lens.has(right.region.id)
      if(!!li===!!ri||!e.shapeIds.some(id=>boundaryIds.includes(id)))continue
      perimeter+=e.length
      const inner=li?left:right,outer=li?right:left
      // Final visible area immediately INSIDE the real lens perimeter. Width,
      // extra loops and frozen dividers cannot add boundary length or rewards.
      band+=e.length*color(inner,element)
      if(!outer)continue
      length+=e.length
      const p=outer.region.probe
      const index=discs.length===2?(contains(x,p)&&!contains(y,p)?0:contains(y,p)&&!contains(x,p)?1:-1)
        :discs.findIndex(d=>!contains(d,p))
      if(index<0)continue
      const input=cs[index]!.element
      matched+=e.length*Math.min(color(inner,element),color(outer,input))*strokeCoverage(paint,e,input)
    }
    const result={region:total>0?Math.min(1,filled/total):0,band:perimeter>0?Math.min(1,band/perimeter):0,boundary:length>0?Math.min(1,matched/length):0}
    memo.set(key,result);return result
  }}
}
