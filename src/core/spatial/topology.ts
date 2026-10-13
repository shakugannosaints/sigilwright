import { CONTACT_EPS, add3, cross3, dist3, dot3, len3, scale3, sub3, unit3, pointKey, type Circle3 } from './math'
import type { V3 } from './types'

/** Providers certify closed curves from their analytic truth, never display samples. */
export interface ClosedCurve<G = unknown> { id:string; key?:string; provider:string; geometry:G }
export interface ClosedCurveRelation {
  a:string; b:string; key?:string; kind:'linked'|'unlinked'|'touching'|'degenerate'|'unsupported'
  points:V3[]; angle:number; clearance:number; stability:number
}
export interface ClosedCurveProvider<G> {
  id:string
  relate(a:G,b:G):Omit<ClosedCurveRelation,'a'|'b'>
}
const providers=new Map<string,ClosedCurveProvider<unknown>>()
export function registerClosedCurveProvider<G>(provider:ClosedCurveProvider<G>):void {
  if(providers.has(provider.id))throw new Error(`Duplicate closed curve provider: ${provider.id}`)
  providers.set(provider.id,provider as ClosedCurveProvider<unknown>)
}
export function relateClosedCurves(a:ClosedCurve,b:ClosedCurve):ClosedCurveRelation {
  const provider=a.provider===b.provider?providers.get(a.provider):undefined
  return {a:a.id,b:b.id,key:[a.key??a.id,b.key??b.id].sort().join('|'),...(provider?.relate(a.geometry,b.geometry)??{kind:'unsupported',points:[],angle:0,clearance:0,stability:0})}
}
export const closedCircle=(id:string,geometry:Circle3):ClosedCurve<Circle3>=>({id,key:circleGeometryKey(geometry),provider:'analytic-circle',geometry})

export function circleGeometryKey(circle:Circle3):string {
  let n=unit3(circle.n);const first=[n.x,n.y,n.z].find(x=>Math.abs(x)>CONTACT_EPS)??1;if(first<0)n=scale3(n,-1)
  return `${pointKey(circle.c)}:${Math.round(circle.r/CONTACT_EPS)}:${pointKey(n)}`
}

/** Circle A intersects the plane of B in two analytic points. A link requires
 * precisely one of those points inside B's disk, and neither on its boundary. */
function diskCrossings(a:Circle3,b:Circle3) {
  const n=unit3(a.n),m=unit3(b.n),projected=sub3(m,scale3(n,dot3(n,m))),sin=len3(projected)
  if(!(a.r>CONTACT_EPS&&b.r>CONTACT_EPS)||sin<=CONTACT_EPS)return {points:[] as V3[],touch:false,linked:false,margin:0,depth:0}
  const height=dot3(sub3(a.c,b.c),m),distance=Math.abs(height)/sin
  if(distance>a.r+CONTACT_EPS)return {points:[] as V3[],touch:false,linked:false,margin:0,depth:0}
  const base=sub3(a.c,scale3(projected,height/(sin*sin))),half=Math.sqrt(Math.max(0,a.r*a.r-distance*distance)),axis=unit3(cross3(n,m))
  const points=half<=CONTACT_EPS?[base]:[add3(base,scale3(axis,half)),sub3(base,scale3(axis,half))]
  const residuals=points.map(p=>dist3(p,b.c)-b.r),touch=residuals.some(x=>Math.abs(x)<=CONTACT_EPS)
  return {points,touch,linked:points.length===2&&!touch&&residuals[0]*residuals[1]<0,
    margin:Math.min(...residuals.map(Math.abs)),depth:half/a.r}
}
registerClosedCurveProvider<Circle3>({id:'analytic-circle',relate(a,b){
  const angle=len3(cross3(unit3(a.n),unit3(b.n)))
  if(angle<=CONTACT_EPS){
    const coplanar=Math.abs(dot3(sub3(a.c,b.c),unit3(a.n)))<=CONTACT_EPS,d=dist3(a.c,b.c)
    const touching=coplanar&&d>CONTACT_EPS&&d<=a.r+b.r+CONTACT_EPS&&d>=Math.abs(a.r-b.r)-CONTACT_EPS
    return {kind:touching?'touching':'degenerate',points:[],angle,clearance:0,stability:0}
  }
  const ab=diskCrossings(a,b),ba=diskCrossings(b,a),clearance=Math.min(ab.margin,ba.margin)
  if(ab.touch||ba.touch)return {kind:'touching',points:[...ab.points,...ba.points],angle,clearance:0,stability:0}
  if(!ab.linked||!ba.linked)return {kind:'unlinked',points:[],angle,clearance,stability:0}
  // Saturate a radial margin of 10% of the smaller radius; both disk witnesses
  // must remain transverse. Each factor goes continuously to zero at degeneration.
  const stability=Math.min(1,clearance/(.1*Math.min(a.r,b.r)))*angle*Math.min(1,Math.min(ab.depth,ba.depth)/.1)
  return {kind:'linked',points:[...ab.points,...ba.points],angle,clearance,stability}
}})

/** A connected graph's most stable spanning tree; cycles never add yield. */
export function stableCurveTree(ids:string[],relations:ClosedCurveRelation[]):ClosedCurveRelation[]|undefined {
  if(ids.length<2)return
  const selected=relations.filter(r=>ids.includes(r.a)&&ids.includes(r.b))
  if(selected.some(r=>r.kind==='touching'))return
  const edges=selected.filter(r=>r.kind==='linked'&&r.stability>0).sort((a,b)=>b.stability-a.stability||(a.key??[a.a,a.b].sort().join('|')).localeCompare(b.key??[b.a,b.b].sort().join('|')))
  const groups=new Map(ids.map(id=>[id,id])),tree:ClosedCurveRelation[]=[]
  for(const edge of edges){const a=groups.get(edge.a)!,b=groups.get(edge.b)!;if(a===b)continue;tree.push(edge);for(const [id,group]of groups)if(group===b)groups.set(id,a)}
  return tree.length===ids.length-1?tree:undefined
}
