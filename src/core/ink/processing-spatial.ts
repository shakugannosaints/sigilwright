/** Spatial laws settle only on existing physical work domains. */
import { evaluateProcessingMethods, inPhysicalRegion } from './processing-methods'
import { processingCoating, PROCESSING } from './processing-foundation'
import { edgePaint } from './region-color'
import { colorAffinity, pigmentRGB } from './pigment'
import { closestOnCurve } from '../geometry/intersect'
import { contour, sameContour, INK_EPS } from '../geometry/contour'
import type { Outline } from '../geometry/work-domains'
import type { RegionGeometry } from '../geometry/regions'
import { FUSIONS, type AnalyzeContext, type SigilDoc, type Curve } from '../sigil/types'
import type { InkAmounts, InkId } from './types'
import type { V2 } from '../math/vec'

export const PROCESSING_SPATIAL = { same:1.5, opposite:2.5 } as const
export const PROCESSING_SPATIAL_LAWS = [
  {id:'rooms',stage:1,speed:.9,yield:1.8},
  {id:'weave',stage:2,speed:6,yield:1.6},
  {id:'hole',stage:3,speed:1.2,yield:4.5},
  {id:'compound',stage:4,speed:3.2,yield:4.5},
] as const
export type SpatialLawId=typeof PROCESSING_SPATIAL_LAWS[number]['id']
const TAU=2*Math.PI, clamp=(x:number)=>Math.max(0,Math.min(1,x))
const distance=(a:V2,b:V2)=>Math.hypot(a.x-b.x,a.y-b.y)
const mean=(xs:number[])=>xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:0
const unique=<T>(xs:T[])=>[...new Set(xs)]
const wrap=(x:number)=>(x%1+1)%1
interface Band {from:number;to:number;q:number;amounts:InkAmounts}
interface Appearance {rgb:number[];valid:number;preferences:number[]}
const appearanceCache=new WeakMap<Band,Map<InkId,Appearance>>()
export interface Phase {same:number;opposite:number;contrast:number;length:number}
export interface SpatialProof {
  law:SpatialLawId;quality:number;faces:number[];edges:number[];same:number;opposite:number;
  contrast:number;detail:string
}

/** Ordered physical boundary, measured counterclockwise from a geometric ray.
 * The source shape's parameter and creation order are not a correspondence. */
export function markedCoordinate(o:Outline,axis:number){
  const pieces=o.curves.map(c=>({c,length:c.t==='circle'?TAU*c.r:c.t==='seg'?distance(c.a,c.b):0}))
  const total=pieces.reduce((s,c)=>s+c.length,0)
  if(!total)return {total,at:(_p:V2)=>0}
  const position=(p:V2)=>{
    if(o.circle)return wrap(Math.atan2(p.y-o.center.y,p.x-o.center.x)/TAU)*total
    let offset=0,best={distance:Infinity,at:0}
    for(const {c,length} of pieces){
      const q=closestOnCurve(p,c),d=distance(p,q)
      if(d<best.distance){
        const t=c.t==='seg'?((q.x-c.a.x)*(c.b.x-c.a.x)+(q.y-c.a.y)*(c.b.y-c.a.y))/length**2:0
        best={distance:d,at:offset+clamp(t)*length}
      }
      offset+=length
    }
    return best.at
  }
  let origin=wrap(axis/TAU)*total
  if(!o.circle){
    const u={x:Math.cos(axis),y:Math.sin(axis)},hits:{p:V2;t:number}[]=[]
    for(const {c} of pieces)if(c.t==='seg'){
      const dx=c.b.x-c.a.x,dy=c.b.y-c.a.y,ax=c.a.x-o.center.x,ay=c.a.y-o.center.y,det=u.x*dy-u.y*dx
      if(Math.abs(det)<1e-12)continue
      const t=(ax*dy-ay*dx)/det,v=(ax*u.y-ay*u.x)/det
      if(t>0&&v>=-1e-8&&v<=1+1e-8)hits.push({p:{x:c.a.x+v*dx,y:c.a.y+v*dy},t})
    }
    const hit=hits.sort((a,b)=>b.t-a.t)[0]
    if(!hit)return {total:0,at:(_p:V2)=>0}
    origin=position(hit.p)
  }
  return {total,at:(p:V2)=>wrap((position(p)-origin)/total)}
}
export function markedProfile(g:RegionGeometry,o:Outline,axis:number,power:number):Band[]{
  const coordinate=markedCoordinate(o,axis),total=coordinate.total
  if(!total)return []
  return g.edges.flatMap((e,k)=>e.outlines.includes(o.id)?edgePaint(g,k):[]).flatMap(s=>{
    const mid=coordinate.at(s.p),half=s.length/(2*total),lo=mid-half,hi=mid+half
    const base={q:processingCoating(s.coating,power),amounts:s.amounts}
    return [{...base,from:Math.max(0,lo),to:Math.min(1,hi)},
      ...(lo<0?[{...base,from:1+lo,to:1}]:[]),...(hi>1?[{...base,from:0,to:hi-1}]:[])]
  }).filter(s=>s.to-s.from>1e-12).sort((a,b)=>a.from-b.from)
}

/** Valid recipe opposition, rather than an arbitrary RGB difference. At one
 * physical correspondence, choose one phase; never pay both phase bonuses. */
export function compareProfiles(a:Band[],b:Band[],recipe:InkId):Phase{
  const cuts=unique([0,1,...a.flatMap(x=>[x.from,x.to]),...b.flatMap(x=>[x.from,x.to])]).sort((x,y)=>x-y)
  const pair=FUSIONS[recipe as keyof typeof FUSIONS]
  const preference=(amounts:InkAmounts,target:InkId,other:InkId)=>clamp(
    (colorAffinity(amounts,target)-colorAffinity(amounts,other))/Math.max(1e-8,1-colorAffinity({[target]:1},other)))
  const appearance=(band:Band)=>{
    let cache=appearanceCache.get(band);if(!cache){cache=new Map();appearanceCache.set(band,cache)}
    const hit=cache.get(recipe);if(hit)return hit
    const targets=pair?[recipe,...pair]:[recipe]
    const value={rgb:pigmentRGB(band.amounts),valid:Math.max(...targets.map(id=>colorAffinity(band.amounts,id))),
      preferences:pair?[preference(band.amounts,pair[0],pair[1]),preference(band.amounts,pair[1],pair[0])]:[0,0]}
    cache.set(recipe,value);return value
  }
  let same=0,opposite=0,contrast=0,length=0
  let ia=0,ib=0
  for(let k=1;k<cuts.length;k++){
    const t=(cuts[k-1]+cuts[k])/2,span=cuts[k]-cuts[k-1]
    while(ia<a.length&&a[ia].to<=t)ia++
    while(ib<b.length&&b[ib].to<=t)ib++
    const x=a[ia]?.from<=t+1e-12?a[ia]:undefined,y=b[ib]?.from<=t+1e-12?b[ib]:undefined
    if(!x||!y)continue
    const xx=appearance(x),yy=appearance(y),likeness=Math.exp(-14*xx.rgb.reduce((s,v,i)=>s+((v-yy.rgb[i])/255)**2,0))
    const aligned=likeness*Math.sqrt(xx.valid*yy.valid)
    const alternating=pair?Math.max(Math.sqrt(xx.preferences[0]*yy.preferences[1]),Math.sqrt(xx.preferences[1]*yy.preferences[0])):0
    const mass=span*Math.min(x.q,y.q)
    if(alternating>aligned)opposite+=mass*alternating;else same+=mass*aligned
    contrast+=mass*(1-likeness);length+=span
  }
  return {same,opposite,contrast,length}
}

/** Translate/rotate/scale whole native contours before admitting adjacent
 * correspondences. Similar area or a common tag is not a geometric proof. */
function corresponds(a:Outline,b:Outline,angle:number){
  const scale=Math.sqrt(b.area/a.area)
  if(scale<.5||scale>2)return false
  const point=(p:V2)=>({x:b.center.x+scale*((p.x-a.center.x)*Math.cos(angle)-(p.y-a.center.y)*Math.sin(angle)),y:b.center.y+scale*((p.x-a.center.x)*Math.sin(angle)+(p.y-a.center.y)*Math.cos(angle))})
  const curves=a.curves.map((c):Curve=>c.t==='circle'?{...c,c:point(c.c),r:c.r*scale}:c.t==='seg'?{t:'seg',a:point(c.a),b:point(c.b)}:c)
  return sameContour(contour(curves),contour(b.curves),INK_EPS*3)
}

export function evaluateProcessingSpatial(doc:SigilDoc,ctx:AnalyzeContext,recipe:InkId){
  const raw=evaluateProcessingMethods(doc,ctx,recipe),base=raw.base,g=base.geometry,os=base.outlineData
  const stage=ctx.ink?.processingSpatial??0,power=ctx.ink?.power??1
  const sameEnabled=!!ctx.ink?.similar&&(ctx.ink.processingStage??0)>=6
  const oppositeEnabled=!!ctx.ink?.opposite&&(ctx.ink.processingStage??0)>=6
  const parents=new Map(stage?raw.faces.map(f=>[f.id,raw.geometry===g?base.evidence.faces[f.id]:base.evidence.faces.find(p=>inPhysicalRegion(g,p.id,raw.geometry.regions[f.id].probe))]):[])
  const proofs:SpatialProof[]=[],profiles=new Map<string,Band[]>()
  const profile=(id:number,axis:number)=>{
    const key=id+':'+axis,hit=profiles.get(key)
    if(hit)return hit
    const value=markedProfile(g,os[id],axis,power);profiles.set(key,value);return value
  }
  const edges=(ids:number[])=>{
    const sources=new Set(ids.flatMap(i=>os[i].sources))
    return raw.geometry.edges.flatMap((e,k)=>e.shapeIds.some(id=>sources.has(id))?[k]:[])
  }
  // Work ownership is read from closed native faces, then allocated to actual
  // refined rooms. Separators cannot mint another parent working area.
  const supported=(ids:number[],all=false)=>raw.faces.filter(f=>f.weight>0).filter(f=>{
    const parent=parents.get(f.id)
    return !!parent&&(all?ids.every(i=>parent.members.includes(i)):parent.members.some(i=>ids.includes(i)))
  }).map(f=>f.id)
  const add=(law:SpatialLawId,quality:number,ids:number[],phase:Phase,detail:string,support=supported(ids))=>{
    if(quality>1e-7&&support.length)proofs.push({law,quality:clamp(quality),faces:support,edges:edges(ids),...phase,detail})
  }
  const axis=(id:number,center:V2={x:0,y:0})=>Math.atan2(os[id].center.y-center.y,os[id].center.x-center.x)
  const phase=(i:number,j:number,center:V2={x:0,y:0})=>compareProfiles(profile(i,axis(i,center)),profile(j,axis(j,center)),recipe)
  if(stage>=1)for(const p of base.evidence.pairs){
    const delta=axis(p.j)-axis(p.i)
    if(!corresponds(os[p.i],os[p.j],delta))continue
    add('rooms',p.speed,[p.i,p.j],phase(p.i,p.j),'真实交织的相似工作轮廓及标记弧长对应')
  }
  if(stage>=3)for(const link of base.evidence.links){
    const parent=base.evidence.cycles[link.parent],child=base.evidence.cycles[link.child]
    const acc:Phase={same:0,opposite:0,contrast:0,length:0}
    for(const id of child.ids){
      const theta=axis(id,child.center),step=TAU/parent.ids.length
      const targets=parent.ids.map(j=>({j,weight:Math.exp(-8*(Math.abs(Math.atan2(Math.sin(theta-axis(j,parent.center)),Math.cos(theta-axis(j,parent.center))))/step)**2)}))
      const total=targets.reduce((s,t)=>s+t.weight,0)
      for(const {j,weight} of targets){const p=compareProfiles(profile(id,theta),profile(j,axis(j,parent.center)),recipe)
        for(const key of ['same','opposite','contrast','length'] as const)acc[key]+=p[key]*weight/total/child.ids.length
      }
    }
    add('hole',link.strength,[...parent.ids,...child.ids],acc,'真实孔域承载内层；按几何方位分配对应，色带位置参与结算')
  }
  // A woven circuit has a real empty centre, actual transverse neighbour
  // links, and two geometrically distinguishable repeated contour families.
  if(stage>=2)for(const cycle of base.evidence.cycles){
    const ring=cycle.ids,groups=[ring.filter(i=>!!os[i].circle),ring.filter(i=>!os[i].circle)]
    const neighbours=ring.map((i,k)=>({i,j:ring[(k+1)%ring.length]}))
    const cross=neighbours.filter(p=>!!os[p.i].circle!==!!os[p.j].circle)
    if(groups.some(xs=>xs.length<3)||cross.length<ring.length*.5)continue
    const matches=cross.map(p=>phase(p.i,p.j,cycle.center)),p={same:mean(matches.map(p=>p.same)),opposite:mean(matches.map(p=>p.opposite)),contrast:mean(matches.map(p=>p.contrast)),length:1}
    add('weave',cycle.strength*cross.length/ring.length,ring,p,'同一真实孔域周围，两族轮廓有闭合交替横交')
  }
  const roots=base.evidence.cycles.filter((_,i)=>!base.evidence.links.some(l=>l.child===i))
  if(stage>=4&&roots.length>=2){
    for(const frame of g.regions.filter(r=>r.holeEdges.length>=roots.length)){
      const occupied=new Set<number>()
      const supportedRoots=roots.filter(c=>{
        const hole=frame.holeEdges.findIndex(loop=>inPhysicalRegion(g,frame.id,c.center,loop)&&c.ids.every(id=>os[id].points.every(p=>inPhysicalRegion(g,frame.id,p,loop))))
        if(hole<0||occupied.has(hole))return false
        occupied.add(hole);return true
      })
      if(supportedRoots.length<2)continue
      const ids=unique(supportedRoots.flatMap(c=>c.ids)),area=supportedRoots.reduce((s,c)=>s+c.area,0)
      const balance=Math.exp(-4*mean(supportedRoots.map(c=>(c.area/(area/supportedRoots.length)-1)**2)))
      const participation=clamp(area/(frame.area+frame.holeArea)),quality=balance*Math.sqrt(participation)*Math.min(...supportedRoots.map(c=>c.strength))
      const comparisons=supportedRoots.flatMap((c,i)=>c.ids.map(id=>{
        const next=supportedRoots[(i+1)%supportedRoots.length],theta=axis(id,c.center)
        const other=[...next.ids].sort((a,b)=>Math.abs(Math.atan2(Math.sin(axis(a,next.center)-theta),Math.cos(axis(a,next.center)-theta)))-Math.abs(Math.atan2(Math.sin(axis(b,next.center)-theta),Math.cos(axis(b,next.center)-theta))))[0]
        return compareProfiles(profile(id,theta),profile(other,axis(other,next.center)),recipe)
      }))
      add('compound',quality,ids,{same:mean(comparisons.map(p=>p.same)),opposite:mean(comparisons.map(p=>p.opposite)),contrast:mean(comparisons.map(p=>p.contrast)),length:1},'共同边界围出的实际多孔区域组织多个完整工作单元')
    }
  }
  const local=raw.faces.map(f=>{
    const parent=parents.get(f.id)
    const related=base.evidence.cycles.flatMap((c,i)=>parent?.members.some(id=>c.ids.includes(id))?[i]:[])
    const links=base.evidence.links.filter(l=>related.includes(l.parent)||related.includes(l.child))
    const ring=Math.max(0,...related.map(i=>base.evidence.cycles[i].strength))
    const enclosure=Math.max(0,...related.map(i=>base.evidence.cycles[i].strength*base.evidence.cycles[i].enclosure))
    const replace=stage>=3&&(ctx.ink?.processingStage??0)>=6
    const hierarchy=Math.max(0,...links.map(l=>l.strength)),aligned=replace?Math.max(0,...links.map(l=>l.strength*l.alignment*l.color)):0
    const staggered=replace?Math.max(0,...links.map(l=>l.strength*(1-l.alignment)*l.color)):0
    const geometric=1+PROCESSING.speed.cycle*ring+PROCESSING.speed.enclosure*enclosure+PROCESSING.speed.hierarchy*hierarchy
    // Replace the old same-colour alignment term. Keeping it as well would
    // pay twice for the same physical boundary correspondence.
    const correction=geometric/(geometric+PROCESSING.speed.correspondence*aligned)
    return {id:f.id,weight:f.weight,correction,baseE:f.E*correction,baseY:f.Y-PROCESSING.yield.correspondence*staggered*raw.eta,
    laws:PROCESSING_SPATIAL_LAWS.filter(l=>l.stage<=stage).map(law=>{
      const candidates=proofs.filter(p=>p.law===law.id&&p.faces.includes(f.id))
      return {id:law.id,g:Math.max(0,...candidates.map(p=>p.quality)),
        same:Math.max(0,...candidates.map(p=>p.quality*p.same)),
        opposite:Math.max(0,...candidates.map(p=>p.quality*p.opposite))}
    })}
  })
  const compute=(disabled:SpatialLawId|undefined=undefined,mode:'both'|'same'|'opposite'|'none'='both')=>{
    const rows=local.map(f=>{
      const s=f.laws.filter(l=>l.id!==disabled).reduce((v,l)=>{
        const law=PROCESSING_SPATIAL_LAWS.find(x=>x.id===l.id)!
        return {E:v.E+law.speed*l.g+(sameEnabled&&(mode==='both'||mode==='same')?law.speed*PROCESSING_SPATIAL.same*l.same:0),
          Y:v.Y+law.yield*l.g+(oppositeEnabled&&(mode==='both'||mode==='opposite')?law.yield*PROCESSING_SPATIAL.opposite*l.opposite:0)}
      },{E:0,Y:0})
      return {E:f.baseE*(1+s.E),Y:f.baseY+s.Y*raw.eta}
    }),E=raw.kind==='processing'?rows.reduce((s,f)=>s+f.E,0):0,input=rows.reduce((s,f)=>s+f.E/f.Y,0)
    return {E,Y:E?E/input:1,rows}
  }
  const result=compute()
  const phaseScore=(kind:'same'|'opposite')=>raw.workArea?local.reduce((s,f)=>s+f.weight*Math.max(0,...f.laws.map(l=>l[kind])),0)/raw.workArea:0
  return {...result,kind:raw.kind,load:raw.load,eta:raw.eta,length:raw.length,stage,
    runtime:{E:raw.E,Y:raw.Y},phaseOff:compute(undefined,'none'),sameOff:compute(undefined,'opposite'),oppositeOff:compute(undefined,'same'),
    same:{enabled:sameEnabled,score:sameEnabled?phaseScore('same'):0},opposite:{enabled:oppositeEnabled,score:oppositeEnabled?phaseScore('opposite'):0},
    ledger:PROCESSING_SPATIAL_LAWS.filter(l=>l.stage<=stage).map(l=>({...l,score:raw.workArea?local.reduce((s,f)=>s+f.weight*(f.laws.find(x=>x.id===l.id)?.g??0),0)/raw.workArea:0,
      without:compute(l.id)})),proofs,local,raw}
}

/** Preserve method counterfactuals after spatial multipliers change E and Y. */
export function spatialMethods(value:ReturnType<typeof evaluateProcessingSpatial>){
  return value.raw.ledger.map(m=>{
    const rows=value.local.map((f,i)=>{
      const method=value.raw.faces[i].methods.find(x=>x.id===m.id)
      const multiplier=f.baseE?value.rows[i].E/f.baseE:1
      return {E:value.rows[i].E-(method?value.raw.faces[i].baseE*method.score*method.speed*f.correction*multiplier:0),
        Y:value.rows[i].Y-(method?method.score*method.yield*value.raw.eta:0)}
    })
    const E=value.kind==='processing'?rows.reduce((s,f)=>s+f.E,0):0,input=rows.reduce((s,f)=>s+f.E/f.Y,0)
    return {...m,deltaE:value.E-E,withoutE:E,withoutY:E?E/input:1}
  })
}
