/** Continuation of the topology proposal. No game runtime imports this file.
 * Closed arc chains use the game's sampled strokes and native half-edge faces;
 * the proposed domain roles never depend on a primitive, preset or device ID. */
import { addShape } from '../../src/core/sigil/ops'
import { analyze, defaultContext } from '../../src/core/sigil/analyze'
import { emptyDoc, type Curve, type SigilDoc } from '../../src/core/sigil/types'
import { R } from '../../src/core/registry'
import { contour, covered, sameContour, INK_EPS } from '../../src/core/geometry/contour'
import { closestOnCurve } from '../../src/core/geometry/intersect'
import { regionGeometry, type RegionGeometry } from '../../src/core/geometry/regions'
import { shapePaths, pathPoint, pathParameter } from '../../src/core/ink/paths'
import { edgePaint } from '../../src/core/ink/region-color'
import { colorAffinity, paintInterval, pigmentRGB, pigmentTotals } from '../../src/core/ink/pigment'
import { inkTotal, type InkId } from '../../src/core/ink/types'
import type { V2 } from '../../src/core/math/vec'

const TAU = Math.PI * 2, clamp = (x: number) => Math.max(0, Math.min(1, x))
const mean = (xs: number[]) => xs.length ? xs.reduce((s,x)=>s+x,0)/xs.length : 0
const balance = (a:number,b:number) => a+b>0 ? 4*a*b/(a+b)**2 : 0
const distance = (a:V2,b:V2) => Math.hypot(a.x-b.x,a.y-b.y)
const ingredients: Partial<Record<InkId,[InkId,InkId]>> = {steam:['fire','water'],magma:['fire','earth'],thunder:['water','wind'],dust:['earth','wind']}
const context = defaultContext({capacity:355,precision:0,symCap:20,junctionCap:20,ink:{coverage:.1,power:1,similar:true,opposite:true,geometry:true,processingStage:3}})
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
  outlines.forEach((o,i)=>o.id=`proposal-outline:${i}`)
  return outlines
}
export function domainGeometry(doc:SigilDoc){
  const a=analyze(doc,context,{namedFilter:()=>false}),native=regionGeometry(a.features)
  if(native.warning)throw Error('Native face geometry limit')
  const active=new Set(a.features.active.flatMap(s=>a.features.aliases?.get(s.id)??[s.id])),os=outlinesFor(doc,active)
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
  return {a,g,os,inside,directions}
}

export function evaluateCurved(doc:SigilDoc,stage=6,recipe:InkId='fire',correspondence:'boundary'|'average'='boundary',legacyPairOrder=false){
  const {a,g,os,inside}=domainGeometry(doc),area=(fn:(ms:number[])=>boolean)=>g.regions.reduce((s,r)=>s+(fn(inside[r.id])?r.area:0),0)
  const outlineEdges=os.map(o=>g.edges.flatMap((e,k)=>e.outlines.includes(o.id)?[k]:[]))
  const bounds=(ids:number[])=>[...new Set(ids.flatMap(i=>g.regions[i].edges))]
  const color=(ids:number[],element:InkId,other?:InkId)=>{
    const samples=[...new Set(ids)].flatMap(i=>edgePaint(g,i)),length=samples.reduce((s,x)=>s+x.length,0),normal=other?1-colorAffinity({[element]:1},other):1
    return length?samples.reduce((s,x)=>s+x.length*x.coating*(other?clamp((colorAffinity(x.amounts,element)-colorAffinity(x.amounts,other))/Math.max(1e-8,normal)):colorAffinity(x.amounts,element)),0)/length:0
  }
  const totals=os.map((_,i)=>area(ms=>ms.includes(i)))
  const crossings=(i:number,j:number)=>{
    if(os[i].circle&&os[j].circle){const aa=os[i].circle!,bb=os[j].circle!,d=distance(aa.center,bb.center),cos=(aa.radius**2+bb.radius**2-d*d)/(2*aa.radius*bb.radius);return Math.sqrt(Math.max(0,1-cos*cos))}
    const vertices=new Map<string,{p:V2;dirs:Map<number,V2[]>}>()
    for(const k of [...new Set([...outlineEdges[i],...outlineEdges[j]])]){
      const e=g.edges[k]
      for(const p of [e.a,e.b]){
        const key=`${Math.round(p.x/INK_EPS)},${Math.round(p.y/INK_EPS)}`,v=vertices.get(key)??{p,dirs:new Map()}
        const dir=e.curve.t==='circle'?{x:-(p.y-e.curve.c.y)/e.curve.r,y:(p.x-e.curve.c.x)/e.curve.r}:{x:(e.b.x-e.a.x)/e.length,y:(e.b.y-e.a.y)/e.length}
        for(const id of [i,j])if(e.outlines.includes(os[id].id))v.dirs.set(id,[...(v.dirs.get(id)??[]),dir])
        vertices.set(key,v)
      }
    }
    const values=[...vertices.values()].filter(v=>v.dirs.has(i)&&v.dirs.has(j)).map(v=>mean(v.dirs.get(i)!.flatMap(u=>v.dirs.get(j)!.map(w=>Math.abs(u.x*w.y-u.y*w.x)))))
    return mean(values)
  }
  const pairs:{i:number;j:number;speed:number;yield:number;mix:number}[]=[]
  for(let i=0;i<os.length;i++)for(let j=i+1;j<os.length;j++){
    const common=area(ms=>ms.includes(i)&&ms.includes(j)),aa=totals[i]-common,bb=totals[j]-common
    if(Math.min(common,aa,bb)<1e-7)continue
    const angle=crossings(i,j)
    if(angle<1e-7)continue
    const u=common/Math.min(totals[i],totals[j]),v=Math.sqrt(angle*balance(aa,bb))
    let mix=0
    if(stage>=2&&ingredients[recipe]){
      const [one,two]=ingredients[recipe]!,outside=(id:number,other:number)=>outlineEdges[id].filter(k=>{const e=g.edges[k];return !contains(os[other],pathPoint({...e.sources[0],curve:e.curve},(e.from+e.to)/2))})
      const ae=outside(i,j),be=outside(j,i),shared=bounds(g.regions.filter(r=>inside[r.id].includes(i)&&inside[r.id].includes(j)).map(r=>r.id))
      mix=Math.max(Math.sqrt(color(ae,one,two)*color(be,two,one)),Math.sqrt(color(ae,two,one)*color(be,one,two)))*color(shared,recipe)
    }
    pairs.push({i,j,speed:4*u*(1-u)*v,yield:(1-u)**2*v,mix})
  }
  const kind=a.cores.length||a.features.subCores.length?'generator':pairs.length?'processing':'amplifier'
  const active=new Set(pairs.flatMap(p=>[p.i,p.j])),pairFor=(i:number,j:number)=>pairs.find(p=>p.i===Math.min(i,j)&&p.j===Math.max(i,j))
  const faces=g.regions.map(r=>{
    const ms=inside[r.id].filter(i=>active.has(i)),local=pairs.filter(p=>ms.includes(p.i)||ms.includes(p.j))
    const maximum=Math.max(0,...local.map(p=>p.speed))
    // Equivalent geometric evidence must not inherit ordering from absolute
    // coordinates or roundoff. Resolve ties using actual harmony and yield.
    // No evidence is added together; the physical face still works once.
    const candidates=legacyPairOrder?local:local.filter(p=>maximum-p.speed<=1e-8)
    const best=candidates.reduce((b,p)=>legacyPairOrder?p.speed>b.speed?p:b:
      p.mix>b.mix+1e-10||Math.abs(p.mix-b.mix)<=1e-10&&p.yield>b.yield?p:b,{speed:0,yield:0,mix:0})
    const form=Math.sqrt(clamp(4*Math.PI*r.area/Math.max(1e-10,r.perimeter**2))),weight=ms.length?r.area*(.3+.7*form)/(1+.35*Math.max(0,ms.length-2)**2):0,affinity=color(r.edges,recipe)
    return {id:r.id,ms,weight,e:weight/.8*(.25+.75*best.speed)*(1+.5*affinity+.7*best.mix)*a.eta,y:1+1.6*best.yield*(1+.5*affinity+1.5*best.mix)*a.eta}
  })
  interface Cycle {ids:number[];hole:number;center:V2;extent:number;area:number;strength:number;enclosure:number;clearance:number}
  const cycles:Cycle[]=[]
  if(stage>=3)for(const face of g.regions){
    if(inside[face.id].some(i=>active.has(i)))continue
    const ids=[...new Set(face.outerEdges.flatMap(k=>g.edges[k].outlines.map(id=>os.findIndex(o=>o.id===id))))].filter(i=>i>=0&&active.has(i))
    if(ids.length<3)continue
    const center={x:mean(ids.map(i=>os[i].center.x)),y:mean(ids.map(i=>os[i].center.y))}
    ids.sort((i,j)=>Math.atan2(os[i].center.y-center.y,os[i].center.x-center.x)-Math.atan2(os[j].center.y-center.y,os[j].center.x-center.x))
    const ds=ids.map(i=>distance(os[i].center,center)),md=mean(ds),sizes=ids.map(i=>os[i].size),size=mean(sizes),angles=ids.map(i=>Math.atan2(os[i].center.y-center.y,os[i].center.x-center.x)),step=TAU/ids.length
    const variance=mean(angles.map((t,i)=>(((angles[(i+1)%ids.length]-t+TAU)%TAU)/step-1)**2+(ds[i]/md-1)**2+(sizes[i]/size-1)**2))
    const links=ids.map((id,i)=>pairFor(id,ids[(i+1)%ids.length]))
    if(links.some(p=>!p))continue
    const perimeter=face.outerEdges.reduce((s,k)=>s+g.edges[k].length,0),compact=Math.sqrt(clamp(4*Math.PI*(face.area+face.holeArea)/perimeter**2)),strength=compact*Math.exp(-4*variance)*Math.sqrt(Math.min(...links.map(p=>p!.speed)))
    const extent=Math.max(...ids.flatMap(i=>os[i].circle?[distance(center,os[i].center)+os[i].radius]:os[i].points.map(p=>distance(center,p)))),work=area(ms=>ms.some(i=>ids.includes(i)))
    const clearance=Math.min(...face.outerEdges.map(k=>distance(center,closestOnCurve(center,g.edges[k].curve))))
    let enclosure=0
    if(stage>=4)for(let i=0;i<os.length;i++){
      if(active.has(i)||!ids.every(j=>os[i].circle
        ?(os[j].circle?distance(os[i].center,os[j].center)+os[j].radius:Math.max(...os[j].points.map(p=>distance(os[i].center,p))))<os[i].radius-INK_EPS
        :os[j].points.every(p=>contains(os[i],p))))continue
      const off=distance(os[i].center,center)
      enclosure=Math.max(enclosure,Math.sqrt(clamp(work/os[i].area))/(1+8*(off/os[i].radius)**2)*color(outlineEdges[i],recipe))
    }
    cycles.push({ids,hole:face.id,center,extent,area:work,strength,enclosure,clearance})
  }
  const appearance=(id:number)=>{
    const ss=outlineEdges[id].flatMap(i=>edgePaint(g,i)),length=ss.reduce((s,x)=>s+x.length,0),painted=ss.reduce((s,x)=>s+x.length*x.coating,0)
    return {density:length?painted/length:0,rgb:[0,1,2].map(k=>painted?ss.reduce((s,x)=>s+x.length*x.coating*pigmentRGB(x.amounts)[k],0)/painted:0)}
  }
  /** Finite marked-boundary correspondence. The radial-facing point sets the
   * origin of oriented physical arclength; colored samples retain their actual
   * positions. Equal average RGB is not proof of aligned pigment. */
  const profile=(id:number,axis:number)=>{
    const o=os[id],segments=o.curves.map(c=>({curve:c,length:c.t==='circle'?TAU*c.r:c.t==='seg'?distance(c.a,c.b):0})),total=segments.reduce((s,c)=>s+c.length,0)
    const position=(p:V2)=>{
      if(o.circle)return (((Math.atan2(p.y-o.center.y,p.x-o.center.x)/TAU)%1+1)%1)*total
      let offset=0,best={distance:Infinity,value:0}
      for(const c of segments){const q=closestOnCurve(p,c.curve),d=distance(p,q);if(d<best.distance){const path={curve:c.curve,length:c.length,offset:0,shape:doc.shapes[0],total:c.length};best={distance:d,value:offset+pathParameter(path,q)*c.length}}offset+=c.length}
      return best.value
    }
    let origin=0
    if(o.circle)origin=(((axis/TAU)%1+1)%1)*total
    else {
      // Physical ray/contour intersection, not a source parameter or mark ID.
      const u={x:Math.cos(axis),y:Math.sin(axis)},hits:{p:V2;along:number}[]=[]
      for(const c of segments)if(c.curve.t==='seg'){
        const a=c.curve.a,b=c.curve.b,dx=b.x-a.x,dy=b.y-a.y,ax=a.x-o.center.x,ay=a.y-o.center.y,det=u.x*dy-u.y*dx
        if(Math.abs(det)<1e-12)continue
        const along=(ax*dy-ay*dx)/det,t=(ax*u.y-ay*u.x)/det
        if(along>0&&t>=-1e-8&&t<=1+1e-8)hits.push({p:{x:a.x+t*dx,y:a.y+t*dy},along})
      }
      const hit=hits.sort((a,b)=>b.along-a.along)[0]
      if(hit)origin=position(hit.p)
    }
    return outlineEdges[id].flatMap(k=>edgePaint(g,k)).flatMap(s=>{
      const t=((position(s.p)-origin)/total%1+1)%1,half=s.length/(2*total),base={density:s.coating,rgb:pigmentRGB(s.amounts)},lo=t-half,hi=t+half
      return [{...base,from:Math.max(0,lo),to:Math.min(1,hi)},...(lo<0?[{...base,from:1+lo,to:1}]:[]),...(hi>1?[{...base,from:0,to:hi-1}]:[])]
    }).filter(s=>s.to>s.from+1e-12).sort((a,b)=>a.from-b.from)
  }
  const boundaryMatch=(left:number,leftAxis:number,right:number,rightAxis:number)=>{
    const aa=profile(left,leftAxis),bb=profile(right,rightAxis)
    if(!aa.length||!bb.length)return 0
    // Integrate the physical pigment intervals. Extra subdivisions of the
    // same stroke cannot alter the score or average away misplaced colors.
    const cuts=[...new Set([0,1,...aa.flatMap(s=>[s.from,s.to]),...bb.flatMap(s=>[s.from,s.to])])].sort((a,b)=>a-b)
    let score=0
    for(let i=1;i<cuts.length;i++){
      const lo=cuts[i-1],hi=cuts[i],mid=(lo+hi)/2,x=aa.find(s=>mid>=s.from&&mid<s.to),y=bb.find(s=>mid>=s.from&&mid<s.to)
      if(!x||!y)continue
      const similar=Math.exp(-14*x.rgb.reduce((s,v,i)=>s+((v-y.rgb[i])/255)**2,0))
      score+=(hi-lo)*Math.min(x.density,y.density)*similar
    }
    return score
  }
  const links:{parent:number;child:number;strength:number;alignment:number;color:number;averageColor:number}[]=[]
  if(stage>=5)for(let p=0;p<cycles.length;p++)for(let c=0;c<cycles.length;c++){
    if(p===c)continue
    const parent=cycles[p],child=cycles[c],off=distance(parent.center,child.center)
    if(child.extent+off>=parent.clearance-INK_EPS)continue
    const k=child.extent/parent.clearance,hole=g.regions[parent.hole],strength=4*k*(1-k)/(1+8*(off/parent.clearance)**2)*Math.sqrt(balance(hole.area+hole.holeArea,child.area))*Math.sqrt(parent.strength*child.strength)
    let alignment=0,matching=0,averageColor=0
    for(const id of child.ids){
      const angle=Math.atan2(os[id].center.y-child.center.y,os[id].center.x-child.center.x),step=TAU/parent.ids.length
      const targets=parent.ids.map(j=>{const theta=Math.atan2(os[j].center.y-parent.center.y,os[j].center.x-parent.center.x);return {id:j,delta:Math.abs(Math.atan2(Math.sin(angle-theta),Math.cos(angle-theta)))}}).sort((a,b)=>a.delta-b.delta)
      alignment+=Math.cos(Math.PI*clamp(targets[0].delta/step))**2/child.ids.length
      const aa=appearance(id),weights=targets.map(t=>Math.exp(-8*(t.delta/step)**2)),sum=weights.reduce((s,x)=>s+x,0)
      averageColor+=targets.reduce((s,t,i)=>{const bb=appearance(t.id),likeness=Math.exp(-14*aa.rgb.reduce((s,v,k)=>s+((v-bb.rgb[k])/255)**2,0));return s+weights[i]/sum*Math.min(aa.density,bb.density)*likeness},0)/child.ids.length
      matching+=targets.reduce((s,t,i)=>{
        const axis=Math.atan2(os[t.id].center.y-parent.center.y,os[t.id].center.x-parent.center.x)
        return s+weights[i]/sum*boundaryMatch(id,angle,t.id,axis)
      },0)/child.ids.length
    }
    links.push({parent:p,child:c,strength,alignment,color:correspondence==='average'?averageColor:matching,averageColor})
  }
  const rows=faces.map(f=>{
    const related=cycles.flatMap((c,i)=>f.ms.some(id=>c.ids.includes(id))?[i]:[]),cycle=Math.max(0,...related.map(i=>cycles[i].strength)),enclosure=Math.max(0,...related.map(i=>cycles[i].strength*cycles[i].enclosure)),attached=links.filter(l=>related.includes(l.parent)||related.includes(l.child))
    const hierarchy=Math.max(0,...attached.map(l=>l.strength)),aligned=stage>=6?Math.max(0,...attached.map(l=>l.strength*l.alignment*l.color)):0,staggered=stage>=6?Math.max(0,...attached.map(l=>l.strength*(1-l.alignment)*l.color)):0
    return {...f,e:f.e*(1+2.5*cycle+.5*enclosure+1.2*hierarchy+3*aligned),y:f.y+4*cycle+2.5*enclosure+8*hierarchy+3*staggered}
  })
  const E=kind==='processing'?rows.reduce((s,f)=>s+f.e,0):0,input=rows.reduce((s,f)=>s+f.e/f.y,0),Y=E?E/input:1
  return {kind,E,Y,load:a.load,eta:a.eta,ink:inkTotal(pigmentTotals(doc)),length:doc.shapes.reduce((s,x)=>s+(shapePaths(x)[0]?.total??0),0),pairs:pairs.length,cycles:cycles.length,couplings:links.length,workArea:faces.reduce((s,f)=>s+f.weight,0),outlines:os.length,
    roles:{interweave:mean(pairs.map(p=>p.speed)),harmony:mean(pairs.map(p=>p.mix)),cycle:Math.max(0,...cycles.map(c=>c.strength)),enclosure:Math.max(0,...cycles.map(c=>c.enclosure*c.strength)),hierarchy:Math.max(0,...links.map(l=>l.strength))},
    evidence:{contours:os.map(o=>({center:o.center,area:o.area,radius:o.radius,sources:o.sources})),cycles,links,faces:rows.map(f=>({id:f.id,area:g.regions[f.id].area,members:f.ms,weight:f.weight,E:f.e,Y:f.y}))},geometry:g,outlineData:os}
}

export interface CurveSpec {prim:'circle'|'arc'|'segment';p:Record<string,number>}
export interface CurvedCase {id:string;name:string;route:string;stage:number;budget:number;shapes:CurveSpec[];recipe?:InkId;paint?:'flat'|'roles'|'inverted'|'boundary'|'boundary-flipped';note:string}
export const circle=(r:number,x=0,y=0):CurveSpec=>({prim:'circle',p:{cx:x,cy:y,r}})
export function leaf(x:number,y:number,length:number,bulge:number,angle:number):CurveSpec[]{
  const dx=length/2*Math.cos(angle),dy=length/2*Math.sin(angle),p={x1:x-dx,y1:y-dy,x2:x+dx,y2:y+dy}
  return [{prim:'arc',p:{...p,h:bulge}},{prim:'arc',p:{...p,h:-bulge}}]
}
/** Finite-width circular ribbon closed by radial edges, made of existing tools. */
export function ribbon(radius:number,width:number,sweep:number,angle:number):CurveSpec[]{
  const ends=(r:number)=>({x1:r*Math.cos(angle-sweep/2),y1:r*Math.sin(angle-sweep/2),x2:r*Math.cos(angle+sweep/2),y2:r*Math.sin(angle+sweep/2)})
  const outer=ends(radius+width/2),inner=ends(radius-width/2),sag=(r:number)=>-r*(1-Math.cos(sweep/2))
  return [{prim:'arc',p:{...outer,h:sag(radius+width/2)}},{prim:'arc',p:{...inner,h:sag(radius-width/2)}},
    {prim:'segment',p:{x1:outer.x1,y1:outer.y1,x2:inner.x1,y2:inner.y1}}, {prim:'segment',p:{x1:outer.x2,y1:outer.y2,x2:inner.x2,y2:inner.y2}}]
}
export const leafRing=(n:number,d:number,length:number,bulge:number,twist=0,phase=0)=>Array.from({length:n},(_,i)=>{const a=phase+TAU*i/n;return leaf(d*Math.cos(a),d*Math.sin(a),length,bulge,a+twist)}).flat()
export const ribbonRing=(n:number,r:number,width:number,sweep:number,phase=0)=>Array.from({length:n},(_,i)=>ribbon(r,width,sweep,phase+TAU*i/n)).flat()
export function crescentRing(n:number,r:number,width:number,sweep:number,offset:number,phase=0){
  return Array.from({length:n},(_,i)=>{
    const a=phase+TAU*i/n,dx=offset*Math.cos(a),dy=offset*Math.sin(a)
    return ribbon(r,width,sweep,a).map(s=>({...s,p:{...s.p,x1:s.p.x1+dx,y1:s.p.y1+dy,x2:s.p.x2+dx,y2:s.p.y2+dy}}))
  }).flat()
}
// Authored processing candidates choose their purpose explicitly; geometry alone
// no longer converts an existing amplifier into a processing sigil.
export function rawCurved(s:Pick<CurvedCase,'shapes'>):SigilDoc{return {...s.shapes.reduce((d,x)=>addShape(d,x.prim,x.p).doc,emptyDoc()),purpose:'processing'}}
export function paintCurved(doc:SigilDoc,budget:number,recipe:InkId='fire',mode:CurvedCase['paint']='flat'){
  if(!budget)return doc
  const {g,os}=domainGeometry(doc),length=doc.shapes.reduce((s,x)=>s+(shapePaths(x)[0]?.total??0),0),coverage=clamp(budget*.1/length),pair=ingredients[recipe]
  if(mode==='boundary'||mode==='boundary-flipped')return {...doc,shapes:doc.shapes.map(shape=>{
    const total=shapePaths(shape)[0]?.total??0,amount=budget*total/length
    if(shape.prim!=='circle'||Math.hypot(shape.p.cx,shape.p.cy)<INK_EPS)return paintInterval(shape,0,coverage,{[recipe]:amount})
    const flipped=mode==='boundary-flipped'&&shape.p.r<.1,colors:InkId[]=flipped?['water','fire']:['fire','water']
    return paintInterval(paintInterval(shape,0,.5*coverage,{[colors[0]]:amount/2}),.5,.5+.5*coverage,{[colors[1]]:amount/2})
  })}
  // Painting is an authored choice: alternate the user's contour creation
  // order. The evaluator reads only the resulting physical RGB, never this
  // order. Rotation/reordering checks preserve the actual paid layers.
  const order=os.map((o,i)=>({i,first:Math.min(...o.sources.map(id=>doc.shapes.findIndex(s=>s.id===id)))})).sort((a,b)=>a.first-b.first).map(x=>x.i)
  const proper=os.map((o,i)=>os.flatMap((p,j)=>j!==i&&o.points.some(q=>contains(p,q))&&o.points.some(q=>!contains(p,q))?[j]:[]))
  return {...doc,shapes:doc.shapes.map(shape=>{
    const paths=shapePaths(shape);let result=shape
    for(const path of paths){
      const native=g.edges.filter(e=>e.shapeIds.includes(shape.id)),cuts=[0,1]
      // Ink parameters span a whole shape, including all its sampled arcs.
      for(const e of native)for(const p of [e.a,e.b]){
        if(path.curve.t==='seg') {const c=path.curve,dx=c.b.x-c.a.x,dy=c.b.y-c.a.y,t=((p.x-c.a.x)*dx+(p.y-c.a.y)*dy)/(dx*dx+dy*dy);if(t>0&&t<1&&distance(pathPoint(path,t),p)<INK_EPS*2)cuts.push(t)}
        else if(path.curve.t==='circle')cuts.push(((Math.atan2(p.y-path.curve.c.y,p.x-path.curve.c.x)/TAU)%1+1)%1)
      }
      const sorted=[...new Set(cuts)].sort((a,b)=>a-b),owner=os.findIndex(o=>o.sources.includes(shape.id))
      for(let i=1;i<sorted.length;i++){
        const lo=sorted[i-1],hi=sorted[i],p=pathPoint(path,(lo+hi)/2),shared=owner>=0&&proper[owner].some(j=>contains(os[j],p))
        let ink:InkId=recipe
        if(pair&&mode!=='flat'&&owner>=0&&proper[owner].length)ink=shared?recipe:pair[order.indexOf(owner)%2]
        if(pair&&mode==='inverted')ink=shared?pair[order.indexOf(owner)%2]:recipe
        const from=(path.offset+lo*path.length)/path.total,to=from+(hi-lo)*path.length/path.total*coverage,amount=budget*(hi-lo)*path.length/length
        result=paintInterval(result,from,to,{[ink]:amount})
      }
    }
    return result
  })}
}
export function documentCurved(s:CurvedCase){return paintCurved(rawCurved(s),s.budget,s.recipe??'fire',s.paint??'flat')}
/** Native geometry used in the displayed SVG; no artist-only ideal outline. */
export function strokesFor(doc:SigilDoc){return doc.shapes.flatMap(shape=>shapePaths(shape).map(path=>({
  curve:path.curve,ink:(shape.ink??[]).flatMap(b=>{const lo=Math.max(0,(b.from*path.total-path.offset)/path.length),hi=Math.min(1,(b.to*path.total-path.offset)/path.length);return hi>lo?[{from:lo,to:hi,rgb:pigmentRGB(b.amounts)}]:[]})
}))) }
export function transformCurved(doc:SigilDoc,angle:number,scale=1,dx=0,dy=0):SigilDoc{
  const point=(p:V2)=>({x:dx+scale*(p.x*Math.cos(angle)-p.y*Math.sin(angle)),y:dy+scale*(p.x*Math.sin(angle)+p.y*Math.cos(angle))})
  return {...doc,shapes:doc.shapes.map(s=>{
    const next={...s,p:R.primitives.get(s.prim)!.transform(s.p,{point,angle:a=>a+angle,scale})}
    if(s.prim!=='circle'||!s.ink||angle===0)return next
    // A circle has no native orientation parameter. Rotate its pigment too;
    // moving only its center would not test a physical whole-art rotation.
    let painted:typeof next={...next,ink:undefined}
    for(const b of s.ink){const span=b.to-b.from,lo=((b.from+angle/TAU)%1+1)%1,hi=lo+span
      if(hi<=1)painted=paintInterval(painted,lo,hi,b.amounts)
      else {const first=(1-lo)/span;painted=paintInterval(painted,lo,1,Object.fromEntries(Object.entries(b.amounts).map(([k,n])=>[k,n!*first])));painted=paintInterval(painted,0,hi-1,Object.fromEntries(Object.entries(b.amounts).map(([k,n])=>[k,n!*(1-first)])))}
    }
    return painted
  })}
}
