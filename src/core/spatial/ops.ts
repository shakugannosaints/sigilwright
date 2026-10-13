import type { Params, SigilDoc } from '../sigil/types'
import { basis3, center3, rotate3, spherePlane, sphereSphere, threeSpheres, v3 } from './math'
import { solidGeometry } from './solids'
import { isSpatial, type SpatialObject, type SpatialSigilDoc, type SpatialConstruct } from './types'

export const spatialDependencies=(doc:SigilDoc):number[]=>isSpatial(doc)?[...new Set(doc.spatial.objects.filter(o=>o.kind==='planar'||o.kind==='reference').map(o=>o.p.did))]:[]
export function resolveSpatial(doc:SpatialSigilDoc):{objects:SpatialObject[];invalid:string[]} {
  const objects:SpatialObject[]=[],byId=new Map<string,SpatialObject>(),invalid:string[]=[]
  for(const old of doc.spatial.objects) {
    let object=old
    if(old.bind) {
      const sources=old.bind.sources.map(id=>byId.get(id)),derive=sources.every(Boolean)?deriveSpatial(old.bind.construct,sources as SpatialObject[],old.bind.branch):null
      if(!derive){invalid.push(old.id);continue}
      object={...old,...derive,p:{...old.p,...derive.p}}
    }
    objects.push(object);byId.set(object.id,object)
  }
  return {objects,invalid}
}
function circleParams(c:{c:ReturnType<typeof v3>;r:number;n:ReturnType<typeof v3>}):Params {
  // Rz * Ry maps local +Z onto the plane normal. Circles do not need a roll angle.
  return {x:c.c.x,y:c.c.y,z:c.c.z,r:c.r,rx:0,ry:Math.acos(Math.max(-1,Math.min(1,c.n.z))),rz:Math.atan2(c.n.y,c.n.x)}
}
export function deriveSpatial(construct:SpatialConstruct,ss:SpatialObject[],branch=0):Pick<SpatialObject,'kind'|'p'>|null {
  if(construct==='spherePlane'&&ss[0]?.kind==='sphere'&&ss[1]?.kind==='plane') {
    const c=spherePlane(center3(ss[0].p),ss[0].p.r,center3(ss[1].p),rotate3(v3(0,0,1),ss[1].p))
    return c?{kind:'circle',p:circleParams(c)}:null
  }
  if(construct==='sphereSphere'&&ss.length===2&&ss.every(s=>s.kind==='sphere')) {
    const c=sphereSphere(center3(ss[0].p),ss[0].p.r,center3(ss[1].p),ss[1].p.r)
    return c?{kind:'circle',p:circleParams(c)}:null
  }
  if(construct==='triplePoint'&&ss.length===3&&ss.every(s=>s.kind==='sphere')) {
    const p=threeSpheres(center3(ss[0].p),ss[0].p.r,center3(ss[1].p),ss[1].p.r,center3(ss[2].p),ss[2].p.r)[branch]
    return p?{kind:'point',p:{x:p.x,y:p.y,z:p.z}}:null
  }
  if((construct==='insphere'||construct==='circumsphere')&&ss[0]?.kind==='solid'&&ss[0].solid)
    return {kind:'sphere',p:{...ss[0].p,r:ss[0].p.r*(construct==='insphere'?solidGeometry(ss[0].solid).inradius:1)}}
  return null
}
export function addSpatial(doc:SpatialSigilDoc,kind:SpatialObject['kind'],p:Params,extra:Partial<SpatialObject>={}):SpatialSigilDoc {
  const seq=doc.spatial.nextSeq,object={...extra,id:`v${seq}`,seq,kind,p:{...p}} as SpatialObject
  return {...doc,spatial:{...doc.spatial,nextSeq:seq+1,objects:[...doc.spatial.objects,object]}}
}
export function updateSpatial(doc:SpatialSigilDoc,id:string,p:Params):SpatialSigilDoc {
  return {...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===id?{...o,p:{...o.p,...p},bind:undefined}:o)}}
}
export function deleteSpatial(doc:SpatialSigilDoc,ids:string[]):SpatialSigilDoc {
  const removed=new Set(ids);let changed=true
  while(changed){changed=false;for(const o of doc.spatial.objects)if(!removed.has(o.id)&&o.bind?.sources.some(id=>removed.has(id))){removed.add(o.id);changed=true}}
  return {...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.filter(o=>!removed.has(o.id))}}
}
export function spatialCircleBasis(o:SpatialObject) { return basis3(rotate3(v3(0,0,1),o.p)) }
