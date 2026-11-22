/** Closed physical contours and their native work domains. Research, pigment
 * and device assignments never determine these geometric facts. */
import { contour, covered, sameContour, INK_EPS } from './contour'
import { boundedFaces, regionGeometry, regionPaths, type RegionGeometry } from './regions'
import { shapePaths } from '../ink/paths'
import type { Curve, SigilDoc, Features } from '../sigil/types'
import type { V2 } from '../math/vec'
const TAU=Math.PI*2, distance=(a:V2,b:V2)=>Math.hypot(a.x-b.x,a.y-b.y)
export const DOMAIN_LIMITS={outlines:64,edges:6000,faces:1024} as const
interface Domain {g:RegionGeometry;os:Outline[];inside:number[][];directions:number[][]}
const domainCache=new WeakMap<Features,Domain>()
const outlineCache=new WeakMap<Features,Outline[]>()
function workContours(f:Features):Outline[] {
  const cached=outlineCache.get(f);if(cached)return cached
  const doc:SigilDoc={shapes:[...(f.paint??f.src).values()],nextSeq:1}
  const active=new Set(f.active.flatMap(s=>f.aliases?.get(s.id)??[s.id]))
  const result=outlinesFor(doc,active);outlineCache.set(f,result);return result
}
export interface Outline {
  id:string; curves:Curve[]; points:V2[]; center:V2; radius:number; size:number; area:number; sources:string[]
  circle?:{center:V2;radius:number}
}
function polygonArea(points:V2[]) {return points.reduce((s,p,i)=>{const q=points[(i+1)%points.length];return s+(p.x*q.y-p.y*q.x)/2},0)}
export function contains(o:Outline,p:V2) {
  if(o.circle)return distance(p,o.circle.center)<o.circle.radius-INK_EPS
  let inside=false
  for(let i=0,j=o.points.length-1;i<o.points.length;j=i++) {
    const a=o.points[i],b=o.points[j]
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside
  }
  return inside
}
/** Reconstruct simple closed physical stroke chains. Branching endpoints and
 * self-crossing walks are deliberately rejected, rather than guessing a tag.
 * Intermediate sampled arc vertices and regular segment splits are equivalent. */
export function outlinesFor(doc:SigilDoc,active:Set<string>):Outline[] {
  const outlines:Outline[]=[], segments:{curve:Extract<Curve,{t:'seg'}>;source:string}[]=[]
  const register=(o:Outline)=>{
    const old=outlines.find(x=>sameContour(contour(x.curves),contour(o.curves),INK_EPS))
    if(old)old.sources=[...new Set([...old.sources,...o.sources])];else outlines.push(o)
  }
  for(const s of doc.shapes)if(active.has(s.id))for(const path of shapePaths(s)){
    const c=path.curve
    if(c.t==='circle') {
      const points=Array.from({length:192},(_,i)=>({x:c.c.x+c.r*Math.cos(TAU*i/192),y:c.c.y+c.r*Math.sin(TAU*i/192)}))
      register({id:'',curves:[c],points,center:c.c,radius:c.r,size:c.r,area:Math.PI*c.r*c.r,sources:[s.id],circle:{center:c.c,radius:c.r}})
    }else if(c.t==='seg'&&!segments.some(x=>sameContour(contour([x.curve]),contour([c]),INK_EPS)))segments.push({curve:c,source:s.id})
  }
  // Only original segment endpoints are joined; interior crossings are left
  // to the native face arrangement and cannot fabricate extra outlines.
  const nodes:V2[]=[],incident:number[][]=[],node=(p:V2)=>{
    let n=nodes.findIndex(q=>distance(p,q)<=INK_EPS)
    if(n<0){n=nodes.length;nodes.push(p);incident.push([])}return n
  }
  const ends=segments.map((s,i)=>{const a=node(s.curve.a),b=node(s.curve.b);incident[a].push(i);incident[b].push(i);return [a,b]})
  const visited=new Set<number>()
  for(let start=0;start<segments.length;start++){
    if(visited.has(start))continue
    const component:number[]=[],queue=[start],seen=new Set<number>()
    while(queue.length){const e=queue.pop()!;if(seen.has(e))continue;seen.add(e);component.push(e);for(const n of ends[e])queue.push(...incident[n])}
    for(const e of component)visited.add(e)
    if(component.some(e=>ends[e].some(n=>incident[n].length!==2)))continue
    const curves:Extract<Curve,{t:'seg'}>[]=[],sources:string[]=[],points:V2[]=[]
    let e=start,n=ends[e][0]
    const first=n
    do{
      const next=ends[e][0]===n?ends[e][1]:ends[e][0]
      points.push(nodes[n]);curves.push({t:'seg',a:nodes[n],b:nodes[next]});sources.push(segments[e].source)
      n=next;e=incident[n].find(i=>i!==e)!
    }while(n!==first&&curves.length<=component.length)
    if(n!==first||curves.length!==component.length)continue
    const signed=polygonArea(points)
    if(Math.abs(signed)<1e-9)continue
    // A simple chain is required. Ignore adjacent shared endpoints only.
    let simple=true
    for(let i=0;i<curves.length;i++)for(let j=i+2;j<curves.length;j++){
      if(i===0&&j===curves.length-1)continue
      const a=curves[i],b=curves[j],dx=a.b.x-a.a.x,dy=a.b.y-a.a.y,ex=b.b.x-b.a.x,ey=b.b.y-b.a.y,det=dx*ey-dy*ex
      if(Math.abs(det)<1e-12)continue
      const x=b.a.x-a.a.x,y=b.a.y-a.a.y,t=(x*ey-y*ex)/det,u=(x*dy-y*dx)/det
      if(t>1e-7&&t<1-1e-7&&u>1e-7&&u<1-1e-7)simple=false
    }
    if(!simple)continue
    const normalized=signed>0?curves:curves.reverse().map(c=>({t:'seg' as const,a:c.b,b:c.a}))
    const ps=normalized.map(c=>c.a),area=Math.abs(signed)
    let x=0,y=0
    for(const c of normalized){const cross=c.a.x*c.b.y-c.a.y*c.b.x;x+=(c.a.x+c.b.x)*cross;y+=(c.a.y+c.b.y)*cross}
    const center={x:x/(6*area),y:y/(6*area)},radius=Math.max(...ps.map(p=>distance(p,center)))
    register({id:'',curves:normalized,points:ps,center,radius,size:Math.sqrt(area/Math.PI),area,sources:[...new Set(sources)]})
  }
  // IDs and parity ties follow physical geometry, never editing order.
  outlines.sort((a,b)=>a.center.x-b.center.x||a.center.y-b.center.y||a.area-b.area||a.radius-b.radius)
  outlines.forEach((o,i)=>o.id=`work-outline:${i}`)
  return outlines
}
export function domainGeometry(f:Features, facesOnly = false){
  const hit=domainCache.get(f); if(hit)return hit
  // Interweaves use face areas and crossing angles. Only processing methods
  // need full outline relations, including rotational contour correspondence.
  const native=facesOnly ? boundedFaces(regionPaths(f)) : regionGeometry(f)
  const empty={g:{...native,edges:[],regions:[],relations:[],area:0,warning:'limit' as const},os:[] as Outline[],inside:[] as number[][],directions:[] as number[][]}
  if(native.warning||native.edges.length>DOMAIN_LIMITS.edges||native.regions.length>DOMAIN_LIMITS.faces)return empty
  const os=workContours(f)
  if(os.length>DOMAIN_LIMITS.outlines)return empty
  const directions:number[][]=native.edges.map(e=>os.map(o=>{
    if(!covered(e.curve.t==='circle'?e.curve:{t:'seg',a:e.a,b:e.b},o.curves,INK_EPS))return 0
    if(o.circle)return 1
    const piece=o.curves.find(c=>covered({t:'seg',a:e.a,b:e.b},[c],INK_EPS))
    return piece?.t==='seg'?Math.sign((piece.b.x-piece.a.x)*(e.b.x-e.a.x)+(piece.b.y-piece.a.y)*(e.b.y-e.a.y)):0
  }))
  const g:RegionGeometry={...native,edges:native.edges.map((e,i)=>({...e,outlines:os.flatMap((o,k)=>directions[i][k]?[o.id]:[])}))}
  const inside=g.regions.map(r=>os.flatMap((o,i)=>{
    const boundary=r.edges.filter(e=>directions[e][i]&&g.edges[e].left!==g.edges[e].right)
    const yes=boundary.length?boundary.some(e=>(directions[e][i]>0?g.edges[e].left:g.edges[e].right)===r.id):contains(o,r.probe)
    return yes?[i]:[]
  }))
  const result={g,os,inside,directions}
  if (!facesOnly) domainCache.set(f,result)
  return result
}

/** Both exclusive interiors, a shared interior and a transverse crossing are
 * required. Containment, tangency, duplicate outlines and decorative cuts do
 * not turn an amplifier into a processing array. */
export interface Interweave { i:number; j:number; speed:number; yield:number }
const interweaveCache=new WeakMap<Features,Interweave[]>()
export function interweaves(f:Features):Interweave[] {
  const cached=interweaveCache.get(f); if(cached)return cached
  const contours=workContours(f)
  // Most early amplifiers contain only concentric/disjoint circles or open
  // strokes. Reject these before constructing a full face arrangement.
  if(contours.length<2||contours.length>DOMAIN_LIMITS.outlines||contours.every(o=>o.circle)&&!contours.some((a,i)=>contours.slice(i+1).some(b=>{
    const d=distance(a.center,b.center);return d>Math.abs(a.radius-b.radius)+INK_EPS&&d<a.radius+b.radius-INK_EPS
  }))) {const none:Interweave[]=[];interweaveCache.set(f,none);return none}
  const {g,os,inside}=domainGeometry(f,true),pairs:Interweave[]=[]
  const area=(test:(ids:number[])=>boolean)=>g.regions.reduce((sum,r)=>sum+(test(inside[r.id])?r.area:0),0)
  const totals=os.map((_,i)=>area(ids=>ids.includes(i)))
  const outlineEdges=os.map(o=>g.edges.filter(e=>e.outlines.includes(o.id)))
  const crossings=(i:number,j:number)=>{
    const aa=os[i],bb=os[j]
    if(aa.circle&&bb.circle){const d=distance(aa.center,bb.center),cos=(aa.radius**2+bb.radius**2-d*d)/(2*aa.radius*bb.radius);return Math.sqrt(Math.max(0,1-cos*cos))}
    const vertices=new Map<string,Map<number,V2[]>>()
    for(const e of new Set([...outlineEdges[i],...outlineEdges[j]]))for(const p of [e.a,e.b]){
      const key=`${Math.round(p.x/INK_EPS)},${Math.round(p.y/INK_EPS)}`,v=vertices.get(key)??new Map<number,V2[]>()
      const dir=e.curve.t==='circle'?{x:-(p.y-e.curve.c.y)/e.curve.r,y:(p.x-e.curve.c.x)/e.curve.r}:{x:(e.b.x-e.a.x)/e.length,y:(e.b.y-e.a.y)/e.length}
      for(const id of [i,j])if(e.outlines.includes(os[id].id))v.set(id,[...(v.get(id)??[]),dir])
      vertices.set(key,v)
    }
    const values=[...vertices.values()].filter(v=>v.has(i)&&v.has(j)).map(v=>{
      const xs=v.get(i)!.flatMap(a=>v.get(j)!.map(b=>Math.abs(a.x*b.y-a.y*b.x)))
      return xs.reduce((sum,x)=>sum+x,0)/xs.length
    })
    return values.length?values.reduce((sum,x)=>sum+x,0)/values.length:0
  }
  if(!g.warning)for(let i=0;i<os.length;i++)for(let j=i+1;j<os.length;j++){
    const common=area(ids=>ids.includes(i)&&ids.includes(j)),a=totals[i]-common,b=totals[j]-common
    if(Math.min(common,a,b)<1e-7)continue
    const angle=crossings(i,j); if(angle<1e-7)continue
    const u=common/Math.min(totals[i],totals[j]),v=Math.sqrt(angle*4*a*b/(a+b)**2)
    pairs.push({i,j,speed:4*u*(1-u)*v,yield:(1-u)**2*v})
  }
  interweaveCache.set(f,pairs); return pairs
}
