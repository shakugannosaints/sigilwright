import type { Params } from '../../core/sigil/types'
import { add3, center3, cross3, dot3, rotate3, rotationParams, scale3, sub3, v3 } from '../../core/spatial/math'
import type { SpatialObject, V3 } from '../../core/spatial/types'
export type SpatialTransform='translate'|'rotate'|'scale'
export const objectCenter=(o:SpatialObject)=>o.kind==='segment'?v3((o.p.ax+o.p.bx)/2,(o.p.ay+o.p.by)/2,(o.p.az+o.p.bz)/2):center3(o.p)
const around=(p:V3,n:V3,a:number)=>add3(add3(scale3(p,Math.cos(a)),scale3(cross3(n,p),Math.sin(a))),scale3(n,dot3(n,p)*(1-Math.cos(a))))
/** Immutable world-space proposals. Core permissions decide whether to adopt the whole batch. */
export function spatialTransformChanges(objects:SpatialObject[],mode:SpatialTransform,value:number,axis:V3,pivot:V3,delta?:V3,axisScale=false):{id:string;p:Params}[] {
  const move=(point:V3)=>mode==='translate'?add3(point,delta??scale3(axis,value)):add3(pivot,mode==='scale'?axisScale?add3(sub3(point,pivot),scale3(axis,dot3(sub3(point,pivot),axis)*(value-1))):scale3(sub3(point,pivot),value):around(sub3(point,pivot),axis,value))
  return objects.map(o=>{
    if(o.kind==='segment'){const a=move(v3(o.p.ax,o.p.ay,o.p.az)),b=move(v3(o.p.bx,o.p.by,o.p.bz));return {id:o.id,p:{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z}}}
    const c=move(center3(o.p)),p:Params={x:c.x,y:c.y,z:c.z}
    if(mode==='rotate'&&o.kind!=='point'&&o.kind!=='sphere') {
      const turn=(a:V3)=>around(rotate3(a,o.p),axis,value)
      Object.assign(p,rotationParams(turn(v3(1,0,0)),turn(v3(0,1,0)),turn(v3(0,0,1))))
    }
    if(mode==='scale'){if(o.p.r!==undefined)p.r=o.p.r*value;if(o.p.scale!==undefined)p.scale=o.p.scale*value}
    return {id:o.id,p}
  })
}
