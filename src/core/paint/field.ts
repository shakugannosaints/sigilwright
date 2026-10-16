import { boundedFaces, type RegionGeometry } from '../geometry/regions'
import { dist, TAU, type V2 } from '../math/vec'
import type { Curve, ElementId, SigilDoc } from '../sigil/types'
import type { InkPath } from '../ink/paths'
import { areaCoverage } from './area-coverage'
import { insideFill, resolveFill } from './areas'

export type PaintWork = (amount?:number)=>boolean
export interface FieldColor { color:ElementId; strength:number }
/** Final visible fields, including transparent erasure and frozen color seams.
 * These boundaries partition color integration; they never establish geometry. */
export function paintField(doc:SigilDoc,allowed:ReadonlySet<ElementId>) {
  const coverage=areaCoverage(doc),fills=(doc.areaPaint?.fills??[]).map(f=>resolveFill(doc,f))
  const curves:Curve[]=coverage.geometry.edges.map(e=>e.curve.t==='seg'?{t:'seg',a:e.a,b:e.b}:e.curve)
  const at=(p:V2):FieldColor|undefined=>{
    if(Math.hypot(p.x,p.y)>1+1e-9)return
    for(let i=fills.length-1;i>=0;i--)if(insideFill(p,fills[i])){
      const f=fills[i].fill
      return f.color&&allowed.has(f.color)?{color:f.color,strength:f.strength}:undefined
    }
  }
  return {complete:coverage.complete,curves,at}
}
/** Overlay real color boundaries analytically. Fixed raster samples would miss
 * narrow patches and let subdivision change a correspondence score. */
export function colorOverlay(curves:Curve[],spend:PaintWork):RegionGeometry|undefined {
  const unique=new Map<string,Curve>()
  for(const c of curves){
    const p=(q:V2)=>[q.x,q.y].map(n=>Math.round(n/1e-9)).join(',')
    const key=c.t==='circle'?'c:'+p(c.c)+':'+Math.round(c.r/1e-9):c.t==='seg'?'s:'+ [p(c.a),p(c.b)].sort().join(':'):''
    if(key)unique.set(key,c)
  }
  if(unique.size>320||!spend(unique.size**2))return
  const paths:InkPath[]=[...unique.values()].map((curve,i)=>{
    const length=curve.t==='circle'?TAU*curve.r:curve.t==='seg'?dist(curve.a,curve.b):0
    return {curve,length,offset:0,total:length,shape:{id:'$pattern'+i,seq:0,prim:'segment',p:{}}}
  })
  const g=boundedFaces(paths)
  return g.warning?undefined:g
}
