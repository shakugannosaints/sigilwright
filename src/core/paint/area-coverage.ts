import { boundedFaces, type Region, type RegionGeometry } from '../geometry/regions'
import { dist, TAU, type V2 } from '../math/vec'
import type { Curve, ElementId, ShapeDef, SigilDoc } from '../sigil/types'
import type { InkPath } from '../ink/paths'
import { insideFill, paintBoundary, paintingPaths, resolveFill } from './areas'

export const AREA_PAINT_WEIGHT = 8 / Math.PI
const AREA_WORK_LIMIT = 1_000_000
export interface ColorCell { region: Region; color?: ElementId; strength: number }
export interface AreaCoverage { geometry: RegionGeometry; cells: ColorCell[]; used: number; complete: boolean }
const cache = new WeakMap<SigilDoc, AreaCoverage>()
const point = (c: Curve, t: number): V2 => c.t === 'circle'
  ? {x:c.c.x+c.r*Math.cos(t*TAU),y:c.c.y+c.r*Math.sin(t*TAU)}
  : c.t === 'seg' ? {x:c.a.x+(c.b.x-c.a.x)*t,y:c.a.y+(c.b.y-c.a.y)*t} : c.o

/** Integration cells include frozen color seams, which are NEVER physical
 * boundaries. Source IDs distinguish them from actual licensed geometry. */
export function areaCoverage(doc: SigilDoc): AreaCoverage {
  const old=cache.get(doc);if(old)return old
  const empty:AreaCoverage={geometry:{edges:[],regions:[],relations:[],outlines:[],area:0},cells:[],used:0,complete:true}
  if(doc.dimension===3||!doc.areaPaint?.fills.some(f=>f.color))return empty
  const paths=[paintBoundary(),...doc.shapes].flatMap(paintingPaths),keys=new Set(paths.map(p=>JSON.stringify(p.curve)))
  const fills=doc.areaPaint.fills.map(fill=>resolveFill(doc,fill))
  let count=0
  const add=(curve:Curve)=>{
    const key=JSON.stringify(curve);if(keys.has(key))return;keys.add(key)
    const shape:ShapeDef={id:'$color'+count++,seq:0,prim:'segment',p:{}}
    const length=curve.t==='circle'?TAU*curve.r:curve.t==='seg'?dist(curve.a,curve.b):0
    if(length>1e-10)paths.push({curve,length,offset:0,total:length,shape} satisfies InkPath)
  }
  for(const fill of fills)for(const loop of fill.loops)for(let i=0;i<loop.length;i++){
    const e=loop[i],prev=loop[(i+loop.length-1)%loop.length]
    add(e.curve)
    const a=point(prev.curve,prev.to),b=point(e.curve,e.from)
    if(dist(a,b)>1e-8)add({t:'seg',a,b})
  }
  const geometry=boundedFaces(paths),cells:ColorCell[]=[],edges=fills.reduce((n,f)=>n+f.loops.reduce((n,l)=>n+l.length,0),0)
  if(geometry.warning||geometry.regions.length*Math.max(1,edges)>AREA_WORK_LIMIT){
    const result={...empty,complete:false};cache.set(doc,result);return result
  }
  let used=0
  for(const region of geometry.regions){
    let color:ElementId|undefined,strength=0
    if(Math.hypot(region.probe.x,region.probe.y)<1+1e-9)for(let i=fills.length-1;i>=0;i--)if(insideFill(region.probe,fills[i])){
      color=fills[i].fill.color;strength=color?fills[i].fill.strength:0;break
    }
    cells[region.id]={region,color,strength}
    used+=region.area*strength*AREA_PAINT_WEIGHT
  }
  const result={geometry,cells,used,complete:true};cache.set(doc,result);return result
}
