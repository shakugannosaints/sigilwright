/** Construction experiments under the frozen curved proposal; no runtime laws. */
import { R } from '../../src/core/registry'
import { shapePaths } from '../../src/core/ink/paths'
import type { SigilDoc } from '../../src/core/sigil/types'
import { circle, leafRing, rawCurved, domainGeometry, evaluateCurved, type CurveSpec } from './processing-curved'

const TAU = 2 * Math.PI
export type Form = 'circle' | 'leaf'
export function orbit(n:number,d:number,r:number,phase=0):CurveSpec[] {
  return Array.from({length:n},(_,i)=>circle(r,d*Math.cos(phase+TAU*i/n),d*Math.sin(phase+TAU*i/n)))
}
export function move(shapes:CurveSpec[],scale=1,angle=0,x=0,y=0):CurveSpec[] {
  return shapes.map(s=>({prim:s.prim,p:R.primitives.get(s.prim)!.transform(s.p,{
    point:p=>({x:x+scale*(p.x*Math.cos(angle)-p.y*Math.sin(angle)),y:y+scale*(p.x*Math.sin(angle)+p.y*Math.cos(angle))}),angle:a=>a+angle,scale
  })}))
}
export function extent(shapes:CurveSpec[]) {
  return Math.max(0,...rawCurved({shapes}).shapes.flatMap(s=>shapePaths(s).map(p=>p.curve.t==='circle'
    ?Math.hypot(p.curve.c.x,p.curve.c.y)+p.curve.r:p.curve.t==='seg'?Math.max(Math.hypot(p.curve.a.x,p.curve.a.y),Math.hypot(p.curve.b.x,p.curve.b.y)):0)))
}
export function fit(shapes:CurveSpec[],radius:number) {return move(shapes,radius/extent(shapes))}
export function petals(n:number,form:Form='circle',ratio=.8,phase=0):CurveSpec[] {
  return form==='circle'?orbit(n,1,ratio,phase):leafRing(n,.52,.95,.32,Math.PI/4,phase)
}
export function nested(outerN=6,innerN=6,innerForm:Form='circle',size=.7,phase=0,ratio=.8,outerRatio=outerN===6?.67:.76):CurveSpec[] {
  const outer=fit(petals(outerN,'circle',outerRatio),.95)
  const d=outer[0].p.cx,clearance=d-outer[0].p.r
  const inside=fit(petals(innerN,innerForm,ratio,phase),clearance*size)
  return [...outer,...inside,circle(.98)]
}
export interface Layer {n:number;ratio:number;size?:number;phase?:number;form?:Form}
export function layered(layers:Layer[]):CurveSpec[] {
  const shapes:CurveSpec[]=[]
  let available=.95
  for(let i=0;i<layers.length;i++){
    const p=layers[i],form=p.form??'circle',local=fit(petals(p.n,form,p.ratio,p.phase??0),available*(i?p.size??.65:1))
    shapes.push(...local)
    if(form==='circle')available=Math.hypot(local[0].p.cx,local[0].p.cy)-local[0].p.r
    else {
      const native=evaluateCurved(rawCurved({shapes:local}))
      available=native.evidence.cycles[0]?.clearance??0
    }
  }
  return [...shapes,circle(.98)]
}
export function tripled(midRatio=.65,thirdN=6,size=.7):CurveSpec[] {
  const parent=fit(petals(6,'circle',.67),.95),hole=parent[0].p.cx-parent[0].p.r
  const middle=fit(petals(6,'circle',midRatio,Math.PI/6),hole*.7)
  const middleHole=Math.hypot(middle[0].p.cx,middle[0].p.cy)-middle[0].p.r
  return [...parent,...middle,...fit(petals(thirdN,'leaf'),middleHole*size),circle(.98)]
}
export function satellites(count=3,scale=.44,offset=.5,phase=0,innerN=0,parentN=6):CurveSpec[] {
  return [...Array.from({length:count},(_,i)=>{
    const angle=TAU*i/count,local=innerN?nested(parentN,innerN,'circle',.7,phase):[...fit(petals(parentN,'circle',parentN===6?.67:.76),.95)]
    return move(local,scale,angle,offset*Math.cos(angle),offset*Math.sin(angle))
  }).flat(),circle(.98)]
}
export function alternated(r=.38,length=.95,bulge=.32,twist=Math.PI/4):CurveSpec[] {
  return [...Array.from({length:8},(_,i)=>{
    const a=TAU*i/8
    return i%2===0?[circle(r,.52*Math.cos(a),.52*Math.sin(a))]:move(leafRing(1,.52,length,bulge,twist),1,a)
  }).flat(),circle(.98)]
}
export function woven(length=.7,bulge=.24,phase=Math.PI/6):CurveSpec[] {
  return [...orbit(6,.55,.3),...leafRing(6,.53,length,bulge,Math.PI/4,phase),circle(.98)]
}
export function addInterior(shapes:CurveSpec[],n=8,form:Form='circle',size=.7,phase=0):CurveSpec[] {
  const r=evaluateCurved(rawCurved({shapes}))
  const parent=r.evidence.cycles.filter(c=>Math.hypot(c.center.x,c.center.y)<1e-5).sort((a,b)=>b.strength-a.strength)[0]
  if(!parent)throw Error('No proven central hole for the authored interior')
  return [...shapes.slice(0,-1),...fit(petals(n,form,.8,phase),parent.clearance*size),shapes.at(-1)!]
}
/** Reassign actual ingredient bands; product bands and all paid doses survive.
 * The palette is an author's painting choice, never a scoring role/tag. */
export function rolePalette(doc:SigilDoc,bits:string):SigilDoc {
  const {os}=domainGeometry(doc)
  const working=os.filter(o=>Math.hypot(o.center.x,o.center.y)>1e-5).sort((a,b)=>{
    const angle=(o:typeof a)=>(Math.atan2(o.center.y,o.center.x)+TAU)%TAU
    return angle(a)-angle(b)
  })
  return {...doc,shapes:doc.shapes.map(s=>{
    const owner=working.findIndex(o=>o.sources.includes(s.id))
    if(owner<0)return s
    return {...s,ink:s.ink?.map(b=>{
      const keys=Object.keys(b.amounts).filter(k=>(b.amounts[k as 'fire'|'water']??0)>1e-10)
      if(keys.length!==1||!['fire','water'].includes(keys[0]))return b
      return {...b,amounts:{[bits[owner%bits.length]==='1'?'fire':'water']:b.amounts[keys[0] as 'fire'|'water']}}
    })}
  })}
}
