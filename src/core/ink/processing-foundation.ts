/** Interwoven contours, hole cycles and finite boundary correspondence. */
import { domainGeometry, contains, interweaves } from '../geometry/work-domains'
import { INK_EPS } from '../geometry/contour'
import { closestOnCurve } from '../geometry/intersect'
import { shapePaths,pathPoint,pathParameter } from './paths'
import { edgePaint } from './region-color'
import { colorAffinity,pigmentRGB,pigmentTotals } from './pigment'
import { inkTotal,type InkId } from './types'
import type { SigilDoc,SigilAnalysis } from '../sigil/types'
import type { V2 } from '../math/vec'
const TAU=Math.PI*2,clamp=(x:number)=>Math.max(0,Math.min(1,x))
const mean=(xs:number[])=>xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:0
const balance=(a:number,b:number)=>a+b>0?4*a*b/(a+b)**2:0
const distance=(a:V2,b:V2)=>Math.hypot(a.x-b.x,a.y-b.y)
const ingredients:Partial<Record<InkId,[InkId,InkId]>>={steam:['fire','water'],magma:['fire','earth'],thunder:['water','wind'],dust:['earth','wind']}
export const PROCESSING={reference:.8,formBase:.3,formGain:.7,overlap:.35,
 speed:{base:.25,interweave:.75,affinity:.5,harmony:.7,cycle:2.5,enclosure:.5,hierarchy:1.2,correspondence:3},
 yield:{interweave:1.6,affinity:.5,harmony:1.5,cycle:4,enclosure:2.5,hierarchy:8,correspondence:3},
 methodGeometry:.75,methodColor:.25} as const
/** Processing color power improves the retained coating's saturation. The
 * bounded geometric/color terms then preserve the speed/material tradeoff.
 * q is the shared physical coating at power 1, not a displayed RGB value. */
export function processingCoating(q:number,power:number){
  if(power<=0||q<=0)return 0
  if(q>=1)return 1
  return power===1?q:-Math.expm1(power*Math.log1p(-q))
}
export function evaluateFoundation(doc:SigilDoc,a:SigilAnalysis,stage:number,recipe:InkId){
  const {g,os,inside}=domainGeometry(a.features),power=a.features.ctx?.ink?.power??1,area=(fn:(ms:number[])=>boolean)=>g.regions.reduce((s,r)=>s+(fn(inside[r.id])?r.area:0),0)
  const outlineEdges=os.map(o=>g.edges.flatMap((e,k)=>e.outlines.includes(o.id)?[k]:[]))
  const bounds=(ids:number[])=>[...new Set(ids.flatMap(i=>g.regions[i].edges))]
  const color=(ids:number[],element:InkId,other?:InkId)=>{
    const samples=[...new Set(ids)].flatMap(i=>edgePaint(g,i)),length=samples.reduce((s,x)=>s+x.length,0),normal=other?1-colorAffinity({[element]:1},other):1
    return length?samples.reduce((s,x)=>s+x.length*processingCoating(x.coating,power)*(other?clamp((colorAffinity(x.amounts,element)-colorAffinity(x.amounts,other))/Math.max(1e-8,normal)):colorAffinity(x.amounts,element)),0)/length:0
  }
  const pairs=interweaves(a.features).map(pair=>{
    const {i,j}=pair
    let mix=0
    if(stage>=2&&ingredients[recipe]){
      const [one,two]=ingredients[recipe]!,outside=(id:number,other:number)=>outlineEdges[id].filter(k=>{const e=g.edges[k];return !contains(os[other],pathPoint({...e.sources[0],curve:e.curve},(e.from+e.to)/2))})
      const ae=outside(i,j),be=outside(j,i),shared=bounds(g.regions.filter(r=>inside[r.id].includes(i)&&inside[r.id].includes(j)).map(r=>r.id))
      mix=Math.max(Math.sqrt(color(ae,one,two)*color(be,two,one)),Math.sqrt(color(ae,two,one)*color(be,one,two)))*color(shared,recipe)
    }
    return {...pair,mix}
  })
  const kind=a.cores.length||a.features.subCores.length?'generator':pairs.length?'processing':'amplifier'
  const active=new Set(pairs.flatMap(p=>[p.i,p.j])),pairFor=(i:number,j:number)=>pairs.find(p=>p.i===Math.min(i,j)&&p.j===Math.max(i,j))
  const faces=g.regions.map(r=>{
    const ms=inside[r.id].filter(i=>active.has(i)),local=pairs.filter(p=>ms.includes(p.i)||ms.includes(p.j))
    const maximum=Math.max(0,...local.map(p=>p.speed))
    // Equivalent geometric evidence must not inherit ordering from absolute
    // coordinates or roundoff. Resolve ties using actual harmony and yield.
    // No evidence is added together; the physical face still works once.
    const candidates=local.filter(p=>maximum-p.speed<=1e-8)
    const best=candidates.reduce((b,p)=>p.mix>b.mix+1e-10||Math.abs(p.mix-b.mix)<=1e-10&&p.yield>b.yield?p:b,{speed:0,yield:0,mix:0})
    const form=Math.sqrt(clamp(4*Math.PI*r.area/Math.max(1e-10,r.perimeter**2))),weight=ms.length?r.area*(PROCESSING.formBase+PROCESSING.formGain*form)/(1+PROCESSING.overlap*Math.max(0,ms.length-2)**2):0,affinity=color(r.edges,recipe)
    return {id:r.id,ms,weight,e:weight/PROCESSING.reference*(PROCESSING.speed.base+PROCESSING.speed.interweave*best.speed)*(1+PROCESSING.speed.affinity*affinity+PROCESSING.speed.harmony*best.mix)*a.eta,y:1+PROCESSING.yield.interweave*best.yield*(1+PROCESSING.yield.affinity*affinity+PROCESSING.yield.harmony*best.mix)*a.eta}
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
    const ss=outlineEdges[id].flatMap(i=>edgePaint(g,i)),length=ss.reduce((s,x)=>s+x.length,0),painted=ss.reduce((s,x)=>s+x.length*processingCoating(x.coating,power),0)
    return {density:length?painted/length:0,rgb:[0,1,2].map(k=>painted?ss.reduce((s,x)=>s+x.length*processingCoating(x.coating,power)*pigmentRGB(x.amounts)[k],0)/painted:0)}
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
      const t=((position(s.p)-origin)/total%1+1)%1,half=s.length/(2*total),base={density:processingCoating(s.coating,power),rgb:pigmentRGB(s.amounts)},lo=t-half,hi=t+half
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
    links.push({parent:p,child:c,strength,alignment,color:matching,averageColor})
  }
  const rows=faces.map(f=>{
    const related=cycles.flatMap((c,i)=>f.ms.some(id=>c.ids.includes(id))?[i]:[]),cycle=Math.max(0,...related.map(i=>cycles[i].strength)),enclosure=Math.max(0,...related.map(i=>cycles[i].strength*cycles[i].enclosure)),attached=links.filter(l=>related.includes(l.parent)||related.includes(l.child))
    const hierarchy=Math.max(0,...attached.map(l=>l.strength)),aligned=stage>=6?Math.max(0,...attached.map(l=>l.strength*l.alignment*l.color)):0,staggered=stage>=6?Math.max(0,...attached.map(l=>l.strength*(1-l.alignment)*l.color)):0
    return {...f,e:f.e*(1+PROCESSING.speed.cycle*cycle+PROCESSING.speed.enclosure*enclosure+PROCESSING.speed.hierarchy*hierarchy+PROCESSING.speed.correspondence*aligned),y:f.y+(PROCESSING.yield.cycle*cycle+PROCESSING.yield.enclosure*enclosure+PROCESSING.yield.hierarchy*hierarchy+PROCESSING.yield.correspondence*staggered)*a.eta}
  })
  const E=kind==='processing'?rows.reduce((s,f)=>s+f.e,0):0,input=rows.reduce((s,f)=>s+f.e/f.y,0),Y=E?E/input:1
  return {kind,E,Y,load:a.load,eta:a.eta,ink:inkTotal(pigmentTotals(doc)),length:doc.shapes.reduce((s,x)=>s+(shapePaths(x)[0]?.total??0),0),pairs:pairs.length,cycles:cycles.length,couplings:links.length,workArea:faces.reduce((s,f)=>s+f.weight,0),outlines:os.length,
    roles:{interweave:mean(pairs.map(p=>p.speed)),harmony:mean(pairs.map(p=>p.mix)),cycle:Math.max(0,...cycles.map(c=>c.strength)),enclosure:Math.max(0,...cycles.map(c=>c.enclosure*c.strength)),hierarchy:Math.max(0,...links.map(l=>l.strength))},
    evidence:{contours:os.map(o=>({center:o.center,area:o.area,radius:o.radius,sources:o.sources})),pairs,cycles,links,faces:rows.map(f=>({id:f.id,area:g.regions[f.id].area,members:f.ms,weight:f.weight,E:f.e,Y:f.y}))},geometry:g,outlineData:os}
}
