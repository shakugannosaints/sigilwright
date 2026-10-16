import { dist, TAU, type V2 } from '../math/vec'
import type { CircleF, SigilDoc } from '../sigil/types'
import { shapePaths } from '../ink/paths'
import { paintBoundary } from './areas'
import type { FillEdge } from './types'

const EPS=1e-8
export interface ConfluenceBand { loops:FillEdge[][];ids:string[] }
/** The intersection of two discs, bounded by their actual inward-facing arcs.
 * This is drawing geometry only: eligibility and source pairing stay with the
 * ordinary confluence solver. No color seam can create a confluence. */
function lensLoop(a:CircleF,b:CircleF):FillEdge[]|undefined {
  const d=dist(a.c,b.c)
  if(d<=Math.abs(a.r-b.r)+EPS||d>=a.r+b.r-EPS)return
  const angle=Math.atan2(b.c.y-a.c.y,b.c.x-a.c.x)/TAU
  const x=Math.acos(Math.max(-1,Math.min(1,(a.r*a.r+d*d-b.r*b.r)/(2*a.r*d))))/TAU
  const y=Math.acos(Math.max(-1,Math.min(1,(b.r*b.r+d*d-a.r*a.r)/(2*b.r*d))))/TAU
  const edge=(c:CircleF,from:number,to:number):FillEdge=>({shape:c.id,path:0,curve:{t:'circle',c:c.c,r:c.r},from,to})
  return [edge(a,angle-x,angle+x),edge(b,angle+.5-y,angle+.5+y)]
}
/** Offset both true arcs inward by the same distance. Their intersection is
 * the unpainted hole; its boundary is frozen color, never additional ink. */
export function confluenceBand(a:CircleF,b:CircleF,width=.2):ConfluenceBand|undefined {
  if(!Number.isFinite(width)||width<=0||width>=1)return
  const outer=lensLoop(a,b)
  if(!outer)return
  const inset=(a.r+b.r-dist(a.c,b.c))/2*width
  const inner=lensLoop({...a,id:'$frozen',r:a.r-inset},{...b,id:'$frozen',r:b.r-inset})
  if(!inner)return
  return {ids:[a.id,b.id],loops:[outer,inner.reverse().map(e=>({...e,from:e.to,to:e.from}))]}
}
/** Pick the smallest real overlap under the bucket, independently of color,
 * fill history and whether its sources are already unlocked. */
export function confluenceBandAt(doc:SigilDoc,p:V2,width=.2):ConfluenceBand|undefined {
  if(doc.dimension===3)return
  const circles:(CircleF&{path:number})[]=[]
  for(const shape of [paintBoundary(),...doc.shapes])shapePaths(shape).forEach(({curve},path)=>{
    if(curve.t!=='circle'||dist(curve.c,p)>=curve.r||circles.some(c=>dist(c.c,curve.c)<EPS&&Math.abs(c.r-curve.r)<EPS))return
    circles.push({id:shape.id,c:curve.c,r:curve.r,path})
  })
  let best:ConfluenceBand|undefined,area=Infinity,work=0
  for(let i=0;i<circles.length;i++)for(let j=i+1;j<circles.length;j++){
    if(++work>100_000)return
    const x=circles[i],y=circles[j],band=confluenceBand(x,y,width)
    if(!band)continue
    const d=dist(x.c,y.c),u=(x.r*x.r+d*d-y.r*y.r)/(2*d),h=Math.sqrt(Math.max(0,x.r*x.r-u*u))
    const size=x.r*x.r*Math.acos(Math.max(-1,Math.min(1,u/x.r)))+y.r*y.r*Math.acos(Math.max(-1,Math.min(1,(d-u)/y.r)))-d*h
    if(size>=area)continue
    area=size;best={...band,loops:band.loops.map(loop=>loop.map(e=>({...e,path:e.shape===x.id?x.path:e.shape===y.id?y.path:e.path})))}
  }
  return best
}
