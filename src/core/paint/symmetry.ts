import Decimal from 'break_eternity.js'
import type { Core, ElementId, SigilAnalysis, SigilDoc } from '../sigil/types'
import { dist, type V2 } from '../math/vec'
import type { PaintGeometry } from './geometry'
import { circlePaint } from './geometry'
import { v3 } from '../spatial/math'
import type { PaintBand } from './types'
import { planarPattern, type PatternTransform } from './pattern'
import { planarRing } from './ring'

const TAU=2*Math.PI,WORK_LIMIT=2_000_000
interface Match { score:number; units:number; ring:number; ids:string[] }
export type CorePaintAnchor=ReadonlyMap<string,{outline:number;fill:number}>
/** Complete local units and their enclosing ring share one bounded law.
 * Every rewarded source belongs to the proven group; unrelated production
 * cannot inherit a bonus from a small decorative arrangement. */
export function planarColorSymmetry(a:SigilAnalysis,doc:SigilDoc,geometry:PaintGeometry,cores:Core[],rates:Map<string,Decimal>,allowed:Set<ElementId>,anchors:CorePaintAnchor,circleBands?:(c:SigilAnalysis['features']['circles'][number])=>PaintBand[]) {
  const sources=new Map<string,Match>(),tol=a.features.tol
  let work=0,complete=true
  const spend=(n=1)=>{work+=n;if(work>WORK_LIMIT){complete=false;return false}return true}
  const strength=(c:Core)=>Math.max(anchors.get(c.id)?.outline??0,anchors.get(c.id)?.fill??0)
  const bands=circleBands??(c=>circlePaint(geometry,v3(c.c.x,c.c.y),c.r))
  const pattern=planarPattern(doc,geometry,allowed,spend),ring=planarRing(doc,geometry,a.features.circles,allowed,spend,bands)
  if(!pattern.complete||!ring.complete)return {sources,complete:false}
  const circles=a.features.circles.flatMap(circle=>{
    const members=cores.filter(c=>allowed.has(c.element)&&rates.get(c.id)!.gt(0)&&c.vertices.length>1
      &&c.vertices.every(p=>dist(p,circle.c)<=circle.r+tol))
    return members.length?[{circle,members}]:[]
  })
  if(circles.length<2||!cores.some(c=>strength(c)>0))return {sources,complete}
  const centers:V2[]=[{x:0,y:0}]
  const addCenter=(p:V2)=>{if(!centers.some(q=>dist(p,q)<=tol))centers.push(p)}
  for(const c of a.features.circles)addCenter(c.c)
  const radii:typeof circles[]=[]
  for(const c of circles){const group=radii.find(g=>Math.abs(g[0].circle.r-c.circle.r)<=tol);if(group)group.push(c);else radii.push([c])}
  for(const group of radii)if(group.length>1)addCenter({x:group.reduce((n,c)=>n+c.circle.c.x,0)/group.length,y:group.reduce((n,c)=>n+c.circle.c.y,0)/group.length})
  const turn=(p:V2,center:V2,angle:number)=>({x:center.x+(p.x-center.x)*Math.cos(angle)-(p.y-center.y)*Math.sin(angle),y:center.y+(p.x-center.x)*Math.sin(angle)+(p.y-center.y)*Math.cos(angle)})
  const transform=(center:V2,angle:number,mirror:boolean,axis:number):PatternTransform=>{
    const reflect=(p:V2)=>mirror?{x:center.x+(p.x-center.x)*Math.cos(2*axis)+(p.y-center.y)*Math.sin(2*axis),y:center.y+(p.x-center.x)*Math.sin(2*axis)-(p.y-center.y)*Math.cos(2*axis)}:p
    return {point:p=>turn(reflect(p),center,angle),inverse:p=>reflect(turn(p,center,-angle)),mirror}
  }
  const corresponds=(x:Core,y:Core,xf:PatternTransform)=>{
    if(!spend()||dist(xf.point(x.center),y.center)>tol||Math.abs(x.circumR-y.circumR)>tol)return false
    if(x.kind!==y.kind||x.element!==y.element)return true
    if(x.vertices.length!==y.vertices.length)return false
    const used=new Set<number>()
    for(const p of x.vertices){const q=xf.point(p),index=y.vertices.findIndex((v,i)=>!used.has(i)&&dist(q,v)<=tol);if(index<0)return false;used.add(index)}
    return true
  }
  const cyclic=(elements:ElementId[])=>{
    for(let p=1;p<=elements.length;p++)if(elements.length%p===0&&elements.every((e,i)=>e===elements[i%p]))return new Set(elements.slice(0,p)).size===p
    return false
  }
  const seen=new Set<string>()
  outer:for(const center of centers)for(const radiusGroup of radii){
    const rings:{distance:number;members:typeof circles}[]=[]
    for(const c of radiusGroup){
      if(!spend())break outer
      const distance=dist(c.circle.c,center)
      if(distance<=tol)continue
      const r=rings.find(r=>Math.abs(r.distance-distance)<=tol);if(r)r.members.push(c);else rings.push({distance,members:[c]})
    }
    for(const {members}of rings){
      const n=members.length
      if(n<2||n>64)continue
      const orbit=members.slice().sort((x,y)=>Math.atan2(x.circle.c.y-center.y,x.circle.c.x-center.x)-Math.atan2(y.circle.c.y-center.y,y.circle.c.x-center.x))
      const first=orbit[0],step=TAU/n,axis=Math.atan2(first.circle.c.y-center.y,first.circle.c.x-center.x)
      if(orbit.some((c,i)=>dist(turn(first.circle.c,center,step*i),c.circle.c)>tol))continue
      const key=orbit.map(c=>c.circle.id).sort().join('|')
      if(seen.has(key))continue
      seen.add(key)
      for(const source of first.members){
        const matched=[source];let agreement=1
        for(let i=1;i<n;i++){
          let best:{core:Core;score:number;quality:number}|undefined
          for(const candidate of orbit[i].members){
            if(matched.some(c=>c.id===candidate.id))continue
            for(const mirror of [false,true]){
              const xf=transform(center,step*i,mirror,axis)
              if(!corresponds(source,candidate,xf))continue
              const score=pattern.compare(first.circle,orbit[i].circle,source,candidate,xf)
              if(score===undefined){complete=false;break outer}
              const x=anchors.get(source.id)!,y=anchors.get(candidate.id)!
              const style=source.element!==candidate.element||source.kind!==candidate.kind?1-Math.max(Math.abs(x.outline-y.outline),Math.abs(x.fill-y.fill)):1
              const pair=Math.min(score,style),balance=Decimal.min(rates.get(source.id)!,rates.get(candidate.id)!).div(Decimal.max(rates.get(source.id)!,rates.get(candidate.id)!)).toNumber()
              const quality=pair*Math.min(strength(source),strength(candidate))*balance
              if(!best||quality>best.quality)best={core:candidate,score:pair,quality}
            }
          }
          if(!best)break
          matched.push(best.core);agreement=Math.min(agreement,best.score)
        }
        if(matched.length!==n||!cyclic(matched.map(c=>c.element)))continue
        const values=matched.map(c=>rates.get(c.id)!),balance=values.reduce((x,y)=>Decimal.min(x,y)).div(values.reduce((x,y)=>Decimal.max(x,y))).toNumber()
        const anchor=Math.min(...matched.map(strength)),units=(agreement*anchor)**2*balance
        const ringMatch=ring.compare(center,matched)
        if(!ringMatch){complete=false;break outer}
        const ringScore=(ringMatch.score*anchor)**2*balance,score=(units+ringScore)/2
        const ids=[...new Set([...orbit.map(c=>c.circle.id),...matched.flatMap(c=>c.shapeIds),...ringMatch.ids])]
        for(const c of matched)if(score>(sources.get(c.id)?.score??-1))sources.set(c.id,{score,units,ring:ringScore,ids})
      }
    }
  }
  return {sources,complete}
}
