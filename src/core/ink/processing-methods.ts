/** Local geometric method proofs. Same-method evidence takes a per-face maximum. */
import { INK_EPS, contour, sameContour } from '../geometry/contour'
import { closestOnCurve } from '../geometry/intersect'
import type { RegionGeometry } from '../geometry/regions'
import { edgePaint } from '../ink/region-color'
import { colorAffinity } from '../ink/pigment'
import type { InkId } from '../ink/types'
import type { SigilDoc, Curve } from '../sigil/types'
import type { V2 } from '../math/vec'
import { evaluateFoundation, processingCoating, PROCESSING } from './processing-foundation'
import type { Outline } from '../geometry/work-domains'
import { analyze } from '../sigil/analyze'
import type { AnalyzeContext } from '../sigil/types'

export const METHODS = [
  { id:'incircle', name:'内切', stage:1, speed:.9, yield:1.6, action:'在工作域内画一个与两段独立边界相切的圆' },
  { id:'circum', name:'外接', stage:1, speed:1.1, yield:1.3, action:'让外缘接触工作轮廓的至少三个极点' },
  { id:'partition', name:'分域', stage:1, speed:1.25, yield:.7, action:'画一笔贯穿边界，把工作域分成面积相近的间室' },
  { id:'closed-tangent', name:'闭切', stage:2, speed:.5, yield:2.6, action:'让相切的轮廓在中央围出一个间室' },
  { id:'annulus', name:'环域', stage:2, speed:.45, yield:2.2, action:'在工作域中留出一个孔域，调整环带的宽度和位置' },
  { id:'smooth', name:'平滑闭合', stage:2, speed:1.05, yield:1.2, action:'让工作边界的接缝平滑' },
  { id:'equiangular', name:'等角共点', stage:3, speed:1.1, yield:1.1, action:'让至少三条独立的支持线在工作点等角相交' },
  { id:'multi-hole', name:'多孔围合', stage:3, speed:.55, yield:3, action:'用同一工作域围住多个孔域，调整孔域的大小和间距' },
  { id:'relay', name:'边界承接', stage:4, speed:1.2, yield:2.4, action:'让同一条边界内切外部工作域，同时外接内部工作轮廓' },
  { id:'coaxial', name:'共轴列阵', stage:4, speed:1.4, yield:1.2, action:'沿同一轴线排列至少三个定向工作轮廓' },
  { id:'scaled', name:'缩比列阵', stage:4, speed:.8, yield:2.2, action:'沿导引笔画排列至少三个依次缩小的相似轮廓' },
  { id:'spiral', name:'旋纹', stage:4, speed:1.2, yield:1.8, action:'让孔域周围的定向轮廓保持相同的旋向和倾角' },
] as const
export type MethodId = typeof METHODS[number]['id']
export interface MethodProof {
  method:MethodId; quality:number; participation:number; color:number; score:number
  faces:number[]; edges:number[]; outlines:number[]; detail:string
}
const TAU=Math.PI*2, clamp=(x:number)=>Math.max(0,Math.min(1,x))
const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0
const unique=<T>(xs:T[])=>[...new Set(xs)]
const dist=(a:V2,b:V2)=>Math.hypot(a.x-b.x,a.y-b.y)
const dot=(a:V2,b:V2)=>a.x*b.x+a.y*b.y
const unit=(a:V2):V2=>{const d=Math.hypot(a.x,a.y);return d?{x:a.x/d,y:a.y/d}:{x:0,y:0}}
const angle=(a:V2,b:V2)=>Math.atan2(b.y-a.y,b.x-a.x)
const angularOrder=(angles:number[])=>{
  const a=angles.map(t=>(t%TAU+TAU)%TAU).sort((a,b)=>a-b),step=TAU/a.length
  return Math.exp(-4*mean(a.map((t,i)=>(((a[(i+1)%a.length]-t+TAU)%TAU)/step-1)**2)))
}
function direction(o:Outline) {
  // Geometry supplies orientation; a circle's numerical sampling never gives
  // it an invented axis. Arc leaves use their actual closed sampled contour.
  if(o.circle)return {anisotropy:0,axis:0}
  let xx=0,xy=0,yy=0
  for(const c of o.curves)if(c.t==='seg'){
    const l=dist(c.a,c.b),ax=c.a.x-o.center.x,ay=c.a.y-o.center.y,bx=c.b.x-o.center.x,by=c.b.y-o.center.y
    xx+=l*(ax*ax+ax*bx+bx*bx)/3;yy+=l*(ay*ay+ay*by+by*by)/3
    xy+=l*(2*ax*ay+ax*by+bx*ay+2*bx*by)/6
  }
  const delta=Math.hypot(xx-yy,2*xy),anisotropy=delta/Math.max(1e-12,xx+yy),axis=.5*Math.atan2(2*xy,xx-yy)
  return {anisotropy,axis}
}
function tangent(e:RegionGeometry['edges'][number],p:V2):V2 {
  if(e.curve.t==='circle')return unit({x:-(p.y-e.curve.c.y),y:p.x-e.curve.c.x})
  return unit({x:e.b.x-e.a.x,y:e.b.y-e.a.y})
}
/** Analytic Green integrals keep circular centroids independent of display
 * tessellation, editing order, rotation and absolute-coordinate anchoring. */
function centroid(g:RegionGeometry, ids:number[], owner:number) {
  let x=0,y=0,area=0
  for(const id of ids){const e=g.edges[id];if(e.left===e.right)continue
    const sign=e.left===owner?1:-1,c=e.curve
    if(c.t==='circle'){
      const a=e.from*TAU,b=e.to*TAU
      area+=sign*(c.r*c.c.x*(Math.sin(b)-Math.sin(a))+c.r*c.c.y*(Math.cos(a)-Math.cos(b))+c.r*c.r*(b-a))/2
      const fx=(t:number)=>.5*c.r*(c.c.x**2*Math.sin(t)+2*c.c.x*c.r*(t/2+Math.sin(2*t)/4)+c.r**2*(Math.sin(t)-Math.sin(t)**3/3))
      const fy=(t:number)=>.5*c.r*(-(c.c.y**2)*Math.cos(t)+2*c.c.y*c.r*(t/2-Math.sin(2*t)/4)+c.r**2*(-Math.cos(t)+Math.cos(t)**3/3))
      x+=sign*(fx(b)-fx(a));y+=sign*(fy(b)-fy(a))
    }else{
      const dx=e.b.x-e.a.x,dy=e.b.y-e.a.y
      area+=sign*(e.a.x*e.b.y-e.a.y*e.b.x)/2
      x+=sign*.5*dy*(e.a.x**2+e.a.x*dx+dx**2/3)
      y-=sign*.5*dx*(e.a.y**2+e.a.y*dy+dy**2/3)
    }
  }
  return {center:{x:x/area,y:y/area},area:Math.abs(area)}
}
function boundarySmooth(g:RegionGeometry, ids:number[]) {
  const vertices:{p:V2; rays:V2[]}[]=[]
  for(const id of ids){const e=g.edges[id];if(e.left===e.right)continue
    for(const [p,reverse] of [[e.a,false],[e.b,true]] as const){
      let v=vertices.find(v=>dist(v.p,p)<INK_EPS)
      if(!v){v={p,rays:[]};vertices.push(v)}
      const t=tangent(e,p);v.rays.push(reverse?{x:-t.x,y:-t.y}:t)
    }
  }
  // Maximum actual seam turn cannot be diluted by adding collinear vertices.
  // Analytic circles are exact; sampled arcs retain their native small turns.
  const turns=vertices.filter(v=>v.rays.length===2).map(v=>Math.acos(Math.max(-1,Math.min(1,-dot(v.rays[0],v.rays[1])))))
  return Math.exp(-6*Math.max(0,...turns)**2)
}

/** Exact winding of the physical half-edge boundary, including circle arcs
 * and holes. A face probe is very close to its edge, so display polygons are
 * not a reliable containment test here. */
export function inPhysicalRegion(g:RegionGeometry,owner:number,p:V2,edges=g.regions[owner].edges) {
  let winding=0
  for(const id of edges){const e=g.edges[id];if(e.left===e.right)continue
    const sign=e.left===owner?1:-1,c=e.curve
    if(c.t==='circle'){
      const dy=(p.y-c.c.y)/c.r;if(Math.abs(dy)>=1)continue
      const a=Math.asin(dy)
      for(const t of [a,Math.PI-a]){
        const theta=(t%TAU+TAU)%TAU,u=theta/TAU
        if(u>=e.from-1e-12&&u<e.to-1e-12&&c.c.x+c.r*Math.cos(theta)>p.x)winding+=sign*Math.sign(Math.cos(theta))
      }
    }else if((e.a.y>p.y)!==(e.b.y>p.y)){
      const x=e.a.x+(p.y-e.a.y)*(e.b.x-e.a.x)/(e.b.y-e.a.y)
      if(x>p.x)winding+=sign*Math.sign(e.b.y-e.a.y)
    }
  }
  return winding!==0
}

export function evaluateProcessingMethods(doc:SigilDoc,ctx:AnalyzeContext,recipe:InkId){
  const stage=ctx.ink?.processingMethods??0, foundationStage=ctx.ink?.processingStage??0
  const raw=evaluateFoundation(doc,analyze(doc,ctx,{namedFilter:()=>false}),foundationStage,recipe),g=raw.geometry,os=raw.outlineData
  const closedSources=new Set(os.flatMap(o=>o.sources)),closed=doc.shapes.filter(s=>closedSources.has(s.id))
  const base=closed.length===doc.shapes.length?raw:evaluateFoundation({...doc,shapes:closed},analyze({...doc,shapes:closed},ctx,{namedFilter:()=>false}),foundationStage,recipe)
  // Open separators refine an existing physical work domain. Allocate its
  // structure and material yield to the resulting rooms once, by exact area.
  // A cut cannot erase its closed-outline ring or mint a second work budget.
  const faces=raw.evidence.faces.map(f=>{
    const parent=base===raw?f:base.evidence.faces.find(p=>inPhysicalRegion(base.geometry,p.id,g.regions[f.id].probe))
    if(!parent)return {...f,weight:0,E:0,Y:1}
    const fraction=f.area/parent.area,eta=raw.eta/Math.max(1e-12,base.eta)
    return {...f,weight:parent.weight*fraction,E:parent.E*fraction*eta,Y:1+(parent.Y-1)*eta}
  })
  const workArea=faces.reduce((s,f)=>s+f.weight,0),working=new Set(faces.filter(f=>f.weight>0).map(f=>f.id)),active=new Set(faces.flatMap(f=>f.members))
  const proofs:MethodProof[]=[],outlineEdges=os.map(o=>g.edges.flatMap((e,i)=>e.outlines.includes(o.id)?[i]:[]))
  const edgeFaces=(es:number[])=>unique(es.flatMap(i=>[g.edges[i].left,g.edges[i].right].filter((n):n is number=>n!==undefined)))
  const regionEdges=(ids:number[])=>unique(ids.flatMap(i=>g.regions[i].edges))
  const color=(es:number[])=>{
    const samples=unique(es).flatMap(e=>edgePaint(g,e)),length=samples.reduce((s,x)=>s+x.length,0)
    return length?samples.reduce((s,x)=>s+x.length*processingCoating(x.coating,ctx.ink?.power??1)*colorAffinity(x.amounts,recipe),0)/length:0
  }
  const add=(method:MethodId,quality:number,ids:number[],edges:number[],outlines:number[],detail:string,participation=1)=>{
    const def=METHODS.find(m=>m.id===method)!,eligible=unique(ids).filter(id=>working.has(id))
    if(def.stage>stage||!eligible.length||quality<1e-8||participation<1e-8)return
    const c=color(edges),score=clamp(quality)*clamp(participation)*(PROCESSING.methodGeometry+PROCESSING.methodColor*c)
    proofs.push({method,quality:clamp(quality),participation:clamp(participation),color:c,score,faces:eligible,edges:unique(edges),outlines:unique(outlines),detail})
  }
  const workOf=(ids:number[])=>unique(ids).reduce((s,id)=>s+faces[id].weight,0)
  const inc=new Map<number,{parents:number[];score:number;faces:number[]}>(),circ=new Map<number,{children:number[];score:number;faces:number[]}>()
  // The first method library proves circle contacts analytically. It does not
  // infer an incircle from a bounding box, an outline ID or a near miss.
  for(let i=0;i<os.length;i++){
    const o=os[i];if(!o.circle)continue
    const parents=os.flatMap((p,j)=>j!==i&&active.has(j)&&p.circle&&Math.abs(dist(o.center,p.center)+o.radius-p.radius)<INK_EPS*2?[j]:[])
    if(parents.length>=2){
      const ids=faces.filter(f=>parents.every(p=>f.members.includes(p))&&g.regions[f.id].edges.some(e=>outlineEdges[i].includes(e))).map(f=>f.id)
      const participation=clamp(Math.sqrt(o.area/Math.max(o.area,workOf(ids))))
      inc.set(i,{parents,score:participation,faces:ids})
      add('incircle',1,ids,[...outlineEdges[i],...parents.flatMap(p=>outlineEdges[p])],[i,...parents],`与 ${parents.length} 段独立的工作边界内切`,participation)
    }
    const children=os.flatMap((p,j)=>j!==i&&active.has(j)&&dist(o.center,p.center)<o.radius-INK_EPS&&Math.abs((p.circle?dist(o.center,p.center)+p.radius:Math.max(...p.points.map(q=>dist(o.center,q))))-o.radius)<INK_EPS*2?[j]:[])
    // Complete containment, not just touching one convenient point.
    const valid=children.filter(j=>os[j].points.every(p=>dist(p,o.center)<=o.radius+INK_EPS*2))
    if(valid.length>=3){
      const ids=faces.filter(f=>f.members.some(j=>valid.includes(j))).map(f=>f.id),q=angularOrder(valid.map(j=>angle(o.center,os[j].center)))
      const participation=clamp(Math.sqrt(workOf(ids)/o.area))
      circ.set(i,{children:valid,score:q*participation,faces:ids})
      add('circum',q,ids,outlineEdges[i],[i,...valid],`外接 ${valid.length} 个极点`,participation)
    }
  }
  for(const [i,a] of inc){const b=circ.get(i);if(!b)continue
    add('relay',Math.sqrt(a.score*b.score),[...a.faces,...b.faces],outlineEdges[i],[i,...a.parents,...b.children],'同一条边界同时满足内切和外接条件')
  }
  // Only half-edge separators with two distinct working sides form rooms.
  // A dangling line, retracing or a decorative guide cannot claim a partition.
  const separators=g.edges.flatMap((e,i)=>!e.outlines.length&&e.left!==undefined&&e.right!==undefined&&e.left!==e.right&&working.has(e.left)&&working.has(e.right)?[i]:[])
  const seen=new Set<number>()
  for(const start of edgeFaces(separators)){
    if(seen.has(start))continue
    const ids:number[]=[],queue=[start]
    while(queue.length){const id=queue.pop()!;if(seen.has(id))continue;seen.add(id);ids.push(id)
      for(const e of separators){const x=g.edges[e];if(x.left===id)queue.push(x.right!);if(x.right===id)queue.push(x.left!)}
    }
    if(ids.length<2)continue
    const cuts=separators.filter(e=>ids.includes(g.edges[e].left!)&&ids.includes(g.edges[e].right!)),areas=ids.map(i=>g.regions[i].area),a=mean(areas)
    const uniform=Math.exp(-mean(areas.map(x=>(x/a-1)**2))),forms=mean(ids.map(i=>Math.sqrt(clamp(4*Math.PI*g.regions[i].area/g.regions[i].perimeter**2))))
    const length=cuts.reduce((s,i)=>s+g.edges[i].length,0),outer=regionEdges(ids).filter(e=>!cuts.includes(e)).reduce((s,i)=>s+g.edges[i].length,0)
    add('partition',uniform*forms*Math.min(1,4*length/Math.max(1e-9,outer)),ids,cuts,[],'笔画已贯穿边界，按间室的面积、形状和共用边界的长度计算加成')
  }
  for(const r of g.regions){
    if(r.holes.length===1&&working.has(r.id)){
      const outer=centroid(g,r.outerEdges,r.id),hole=centroid(g,r.holeEdges[0],r.id),t=Math.sqrt(hole.area/outer.area)
      const off=dist(hole.center,outer.center)/Math.sqrt(outer.area/Math.PI)
      add('annulus',4*t*(1-t)/(1+8*off*off),[r.id],r.edges,[],'围住一个孔域，按宽度比例和偏心程度计算加成')
    }
    if(working.has(r.id)){
      const smooth=Math.min(boundarySmooth(g,r.outerEdges),...r.holeEdges.map(es=>boundarySmooth(g,es)))
      const form=Math.sqrt(clamp(4*Math.PI*(r.area+r.holeArea)/Math.max(1e-12,r.outerEdges.reduce((s,i)=>s+g.edges[i].length,0)**2)))
      add('smooth',smooth*form,[r.id],r.edges,[],'闭合边界的最大接缝转角和紧致度')
    }
    if(r.holes.length>=2&&working.has(r.id)){
      const hs=r.holeEdges.map(es=>centroid(g,es,r.id)),center={x:mean(hs.map(h=>h.center.x)),y:mean(hs.map(h=>h.center.y))},outer=centroid(g,r.outerEdges,r.id)
      const radii=hs.map(h=>dist(h.center,center)),radius=mean(radii),area=mean(hs.map(h=>h.area))
      if(radius<INK_EPS)continue
      const variance=mean(hs.map((h,i)=>(radii[i]/radius-1)**2+(h.area/area-1)**2))
      const order=angularOrder(hs.map(h=>angle(center,h.center))),off=dist(center,outer.center)/Math.sqrt(outer.area/Math.PI),fraction=r.holeArea/outer.area
      const q=order*Math.exp(-3*variance)/(1+8*off*off)*Math.sqrt(clamp(4*fraction*(1-fraction)))
      const insideFaces=edgeFaces(r.holeEdges.flat()).filter(i=>i!==r.id&&working.has(i))
      add('multi-hole',q,[r.id,...insideFaces],r.edges,[],`围住 ${r.holes.length} 个孔域，按大小、间距和围合情况计算加成`)
    }
  }
  for(const r of g.relations.filter(r=>r.kind==='tangent'&&r.closed)){
    const ids=edgeFaces(r.edges),area=workOf(ids),participation=clamp(Math.sqrt((r.area*10)/Math.max(area,r.area)))
    add('closed-tangent',r.strength,ids,r.edges,[],'原生半边面域与闭切接触链',participation)
  }
  const vertices:{p:V2;edges:number[]}[]=[]
  for(let i=0;i<g.edges.length;i++){
    const e=g.edges[i];if(e.left===e.right)continue
    for(const p of [e.a,e.b]){let v=vertices.find(v=>dist(v.p,p)<INK_EPS);if(!v){v={p,edges:[]};vertices.push(v)}v.edges.push(i)}
  }
  for(const v of vertices){
    // A sampled seam can expose two directions from a single contour. It is
    // not an additional independent boundary at a common working point.
    if(unique(v.edges.flatMap(i=>g.edges[i].outlines)).length<3)continue
    const axes:number[]=[]
    for(const i of v.edges){const t=tangent(g.edges[i],v.p),a=(Math.atan2(t.y,t.x)%Math.PI+Math.PI)%Math.PI
      if(!axes.some(b=>Math.abs(Math.sin(a-b))<1e-5))axes.push(a)
    }
    if(axes.length<3)continue
    const ids=edgeFaces(v.edges),q=angularOrder(axes.flatMap(a=>[a,a+Math.PI]))
    add('equiangular',q,ids,v.edges,[],`共 ${axes.length} 条不同的支持线，方向相同或相反的射线只算一次`)
  }
  const directed=os.map(direction),long=os.flatMap((_,i)=>active.has(i)&&directed[i].anisotropy>.2?[i]:[])
  for(let i=0;i<long.length;i++)for(let j=i+1;j<long.length;j++){
    const a=os[long[i]],b=os[long[j]],d=dist(a.center,b.center);if(d<INK_EPS)continue
    const axis=angle(a.center,b.center),u={x:Math.cos(axis),y:Math.sin(axis)}
    const reflect=(p:V2)=>{const x=p.x-a.center.x,y=p.y-a.center.y,t=x*u.x+y*u.y;return {x:a.center.x+2*t*u.x-x,y:a.center.y+2*t*u.y-y}}
    const ids=long.filter(k=>{
      if(Math.abs((os[k].center.x-a.center.x)*u.y-(os[k].center.y-a.center.y)*u.x)>=INK_EPS*2||Math.cos(2*(directed[k].axis-axis))**2<=.5)return false
      const reflected=os[k].curves.map((c):Curve=>c.t==='seg'?{t:'seg',a:reflect(c.a),b:reflect(c.b)}:c.t==='circle'?{...c,c:reflect(c.c)}:c)
      return sameContour(contour(os[k].curves),contour(reflected),INK_EPS*2)
    })
    if(ids.length<3)continue
    const positions=ids.map(k=>({id:k,t:dot({x:os[k].center.x-a.center.x,y:os[k].center.y-a.center.y},u)})).sort((a,b)=>a.t-b.t)
    const steps=positions.slice(1).map((p,i)=>p.t-positions[i].t);if(Math.min(...steps)<INK_EPS)continue
    const spacing=mean(steps),size=mean(ids.map(k=>os[k].size))
    const aligned=mean(ids.map(k=>Math.cos(2*(directed[k].axis-axis))**2)),regular=Math.exp(-2*(mean(steps.map(s=>(s/spacing-1)**2))+mean(ids.map(k=>(os[k].size/size-1)**2))))
    add('coaxial',aligned*regular,faces.filter(f=>f.members.some(k=>ids.includes(k))).map(f=>f.id),ids.flatMap(k=>outlineEdges[k]),ids,'至少三个定向工作轮廓共用一条对称轴')
  }
  // This first version proves a straight physical guide and analytic circles.
  // General curved guide correspondence and arbitrary-shape similarity remain
  // proposals; do not imply that an ID, shared aspect ratio or bbox proves it.
  const guides:Extract<Curve,{t:'seg'}>[]=[]
  for(const e of g.edges)if(!e.outlines.length&&e.curve.t==='seg'){
    let candidate:Extract<Curve,{t:'seg'}>=e.curve,merged=true
    while(merged){merged=false
      for(let i=0;i<guides.length;i++){
        const x=guides[i],u=unit({x:candidate.b.x-candidate.a.x,y:candidate.b.y-candidate.a.y}),n={x:-u.y,y:u.x}
        const offsets=[x.a,x.b].map(p=>dot({x:p.x-candidate.a.x,y:p.y-candidate.a.y},n))
        const along=[x.a,x.b].map(p=>dot({x:p.x-candidate.a.x,y:p.y-candidate.a.y},u)),lo=Math.min(...along),hi=Math.max(...along),end=dist(candidate.a,candidate.b)
        if(Math.max(...offsets.map(Math.abs))>INK_EPS||hi< -INK_EPS||lo>end+INK_EPS)continue
        const from=Math.min(0,lo),to=Math.max(end,hi),origin=candidate.a
        candidate={t:'seg',a:{x:origin.x+from*u.x,y:origin.y+from*u.y},b:{x:origin.x+to*u.x,y:origin.y+to*u.y}}
        guides.splice(i,1);merged=true;break
      }
    }
    guides.push(candidate)
  }
  for(const guide of guides){
    const u=unit({x:guide.b.x-guide.a.x,y:guide.b.y-guide.a.y}),length=dist(guide.a,guide.b)
    const ids=os.flatMap((o,i)=>active.has(i)&&o.circle&&dist(o.center,closestOnCurve(o.center,guide))<INK_EPS*2?[i]:[])
    if(ids.length<3||length<INK_EPS)continue
    ids.sort((a,b)=>dot(os[a].center,u)-dot(os[b].center,u))
    if(os[ids[0]].size<os[ids.at(-1)!].size)ids.reverse()
    const steps=ids.slice(1).map((id,i)=>os[id].size/os[ids[i]].size)
    if(steps.some(t=>t>=1-1e-5||t<.2))continue
    const ratio=mean(steps),regular=Math.exp(-5*mean(steps.map(t=>(t/ratio-1)**2))),spread=clamp(2*(1-os[ids.at(-1)!].size/os[ids[0]].size))
    add('scaled',regular*spread,faces.filter(f=>f.members.some(k=>ids.includes(k))).map(f=>f.id),g.edges.flatMap((e,k)=>!e.outlines.length&&dist(e.a,closestOnCurve(e.a,guide))<INK_EPS&&dist(e.b,closestOnCurve(e.b,guide))<INK_EPS?[k]:[]),ids,'沿同一直线笔画按比例缩小的相似圆域')
  }
  for(const c of base.evidence.cycles){
    const ids=c.ids.filter(i=>directed[i].anisotropy>.2);if(ids.length<3)continue
    const tilts=ids.map(i=>2*(directed[i].axis-angle(c.center,os[i].center))),x=mean(tilts.map(Math.cos)),y=mean(tilts.map(Math.sin))
    const radii=ids.map(i=>dist(c.center,os[i].center)),d=mean(radii),regular=Math.exp(-4*mean(radii.map(r=>(r/d-1)**2)))
    const q=clamp(Math.abs(y)*Math.hypot(x,y))*regular*c.strength
    add('spiral',q,faces.filter(f=>f.members.some(k=>ids.includes(k))).map(f=>f.id),ids.flatMap(i=>outlineEdges[i]),ids,'孔域周围各轮廓的长轴倾角和旋向')
  }
  const local=faces.map(f=>{
    const methods=METHODS.map(m=>({id:m.id,score:Math.max(0,...proofs.filter(p=>p.method===m.id&&p.faces.includes(f.id)).map(p=>p.score)),speed:m.speed,yield:m.yield}))
    const speed=methods.reduce((s,m)=>s+m.score*m.speed,0),yieldGain=methods.reduce((s,m)=>s+m.score*m.yield,0)
    return {id:f.id,area:f.area,weight:f.weight,E:f.E*(1+speed),Y:f.Y+yieldGain*raw.eta,baseE:f.E,baseY:f.Y,methods:methods.filter(m=>m.score>1e-8)}
  })
  const E=base.kind==='processing'?local.reduce((s,f)=>s+f.E,0):0,input=local.reduce((s,f)=>s+f.E/f.Y,0),Y=E?E/input:1
  const ledger=METHODS.map(m=>{
    const ps=proofs.filter(p=>p.method===m.id),mass=local.reduce((s,f)=>s+f.weight*(f.methods.find(x=>x.id===m.id)?.score??0),0),total=workArea
    const deltaE=local.reduce((s,f)=>s+f.baseE*(f.methods.find(x=>x.id===m.id)?.score??0)*m.speed,0)
    const withoutInput=local.reduce((s,f)=>s+(f.E-f.baseE*(f.methods.find(x=>x.id===m.id)?.score??0)*m.speed)/(f.Y-(f.methods.find(x=>x.id===m.id)?.score??0)*m.yield*raw.eta),0)
    const withoutE=E-deltaE,withoutY=withoutE?withoutE/withoutInput:1
    return {...m,proofs:ps.length,mass,score:total?mass/total:0,deltaE:raw.kind==='processing'?deltaE:0,withoutE:raw.kind==='processing'?withoutE:0,withoutY:raw.kind==='processing'?withoutY:1}
  })
  return {kind:raw.kind,E:raw.kind==='processing'?E:0,Y:raw.kind==='processing'?Y:1,baseE:base.E,baseY:base.Y,load:raw.load,eta:raw.eta,ink:raw.ink,length:raw.length,workArea,stage,recipe,ledger,proofs,faces:local,geometry:g,outlineData:os,base}
}
