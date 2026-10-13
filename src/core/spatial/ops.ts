import type { Params, SigilDoc } from '../sigil/types'
import { basis3, center3, composeRotation, cross3, inverseRotate3, len3, localPose, rotate3, rotationParams, spherePlane, sphereSphere, sub3, threeSpheres, transform3, unit3, v3 } from './math'
import { solidGeometry } from './solids'
import { isSpatial, type SpatialObject, type SpatialSigilDoc, type SpatialConstruct } from './types'

export const spatialDependencies=(doc:SigilDoc):number[]=>isSpatial(doc)?[...new Set(doc.spatial.objects.filter(o=>o.kind==='planar'||o.kind==='reference').map(o=>o.p.did))]:[]
const derivedCache=new WeakMap<SpatialObject,{sources:SpatialObject[];object:SpatialObject}>()
const resolvedCache=new WeakMap<SpatialObject[],{objects:SpatialObject[];invalid:string[]}>()
export function resolveSpatial(doc:SpatialSigilDoc):{objects:SpatialObject[];invalid:string[]} {
  const cached=resolvedCache.get(doc.spatial.objects);if(cached)return cached
  const objects:SpatialObject[]=[],byId=new Map<string,SpatialObject>(),invalid:string[]=[]
  for(const old of doc.spatial.objects) {
    let object=old
    if(old.frame) {
      const plane=byId.get(old.frame.plane)
      if(!plane||plane.kind!=='plane'){invalid.push(old.id);continue}
      const previous=derivedCache.get(old)
      if(previous?.sources[0]===plane){objects.push(previous.object);byId.set(old.id,previous.object);continue}
      const local=old.frame.local,pose={...plane.p,scale:1},p=transform3(center3(local),pose)
      object={...old,p:{...old.p,...local,x:p.x,y:p.y,z:p.z,...composeRotation(plane.p,local)}}
      if(old.kind==='segment')for(const prefix of ['a','b']) {
        const q=transform3(v3(local[`${prefix}x`],local[`${prefix}y`],local[`${prefix}z`]),pose)
        Object.assign(object.p,{[`${prefix}x`]:q.x,[`${prefix}y`]:q.y,[`${prefix}z`]:q.z})
      }
          derivedCache.set(old,{sources:[plane],object})
    }else if(old.bind) {
      const sources=old.bind.sources.map(id=>byId.get(id)),previous=derivedCache.get(old)
      if(previous&&sources.every((s,i)=>s===previous.sources[i])){objects.push(previous.object);byId.set(old.id,previous.object);continue}
      const derive=sources.every(Boolean)?deriveSpatial(old.bind.construct,sources as SpatialObject[],old.bind.branch):null
      if(!derive){invalid.push(old.id);continue}
      object={...old,...derive,p:{...old.p,...derive.p}}
      derivedCache.set(old,{sources:sources as SpatialObject[],object})
    }
    objects.push(object);byId.set(object.id,object)
  }
  const result={objects,invalid};resolvedCache.set(doc.spatial.objects,result);return result
}
export function currentWorkPlane(doc:SpatialSigilDoc):Params {
  return resolveSpatial(doc).objects.find(o=>o.id===doc.spatial.workPlaneId&&o.kind==='plane')?.p??doc.spatial.workPlane
}
function circleParams(c:{c:ReturnType<typeof v3>;r:number;n:ReturnType<typeof v3>}):Params {
  // Rz * Ry maps local +Z onto the plane normal. Circles do not need a roll angle.
  return {x:c.c.x,y:c.c.y,z:c.c.z,r:c.r,rx:0,ry:Math.acos(Math.max(-1,Math.min(1,c.n.z))),rz:Math.atan2(c.n.y,c.n.x)}
}
export function deriveSpatial(construct:SpatialConstruct,ss:SpatialObject[],branch=0):Pick<SpatialObject,'kind'|'p'>|null {
  if(construct==='planePoints'&&ss.length===3&&ss.every(s=>s.kind==='point')) {
    const c=center3(ss[0].p),u=unit3(sub3(center3(ss[1].p),c)),cross=cross3(u,sub3(center3(ss[2].p),c))
    if(len3(cross)<1e-8)return null
    const n=unit3(cross),w=cross3(n,u)
    return {kind:'plane',p:{x:c.x,y:c.y,z:c.z,...rotationParams(u,w,n)}}
  }
  if(construct==='planeCircle'&&ss.length===1&&ss[0].kind==='circle')return {kind:'plane',p:{...ss[0].p}}
  if(construct==='planeCenter'&&ss.length===1&&ss[0].kind==='sphere')return {kind:'plane',p:{...ss[0].p,rx:branch===1?Math.PI/2:0,ry:branch===2?Math.PI/2:0,rz:0}}
  if(construct==='segmentPoints'&&ss.length===2&&ss.every(s=>s.kind==='point'))return {kind:'segment',p:{ax:ss[0].p.x,ay:ss[0].p.y,az:ss[0].p.z,bx:ss[1].p.x,by:ss[1].p.y,bz:ss[1].p.z}}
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
  const seq=doc.spatial.nextSeq;let object={...extra,id:`v${seq}`,seq,kind,p:{...p}} as SpatialObject
  if(doc.spatial.workPlaneId&&!object.frame&&!object.bind)object=attachSpatialFrame(doc,object)
  return {...doc,spatial:{...doc.spatial,nextSeq:seq+1,objects:[...doc.spatial.objects,object]}}
}
export function updateSpatial(doc:SpatialSigilDoc,id:string,p:Params,local=false):SpatialSigilDoc {
  const resolved=resolveSpatial(doc).objects
  return {...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>{
    if(o.id!==id)return o
    if(o.frame) {
      const plane=resolved.find(s=>s.id===o.frame!.plane),world=resolved.find(s=>s.id===id)
      if(!plane||!world)return o
      const params=local?{...o.frame.local,...p}:localPose({...world.p,...p},plane.p)
      if(o.kind==='segment'&&!local)for(const prefix of ['a','b']){const proposed={...world.p,...p},q=inverseRotate3(sub3(v3(proposed[`${prefix}x`],proposed[`${prefix}y`],proposed[`${prefix}z`]),center3(plane.p)),plane.p);Object.assign(params,{[`${prefix}x`]:q.x,[`${prefix}y`]:q.y,[`${prefix}z`]:q.z})}
      const semantic={...o.p};for(const key of ['r','scale','did'])if(params[key]!==undefined)semantic[key]=params[key]
      return {...o,p:semantic,frame:{...o.frame,local:params}}
    }
    return {...o,p:{...o.p,...p},bind:undefined}
  })}}
}
export function attachSpatialFrame(doc:SpatialSigilDoc,o:SpatialObject):SpatialObject {
  const plane=resolveSpatial(doc).objects.find(s=>s.id===doc.spatial.workPlaneId&&s.kind==='plane')
  if(!plane)return o
  const local=localPose(o.p,plane.p)
  if(o.kind==='segment')for(const prefix of ['a','b']) {
    const q=inverseRotate3(sub3(v3(o.p[`${prefix}x`],o.p[`${prefix}y`],o.p[`${prefix}z`]),center3(plane.p)),plane.p)
    Object.assign(local,{[`${prefix}x`]:q.x,[`${prefix}y`]:q.y,[`${prefix}z`]:q.z})
  }
  return {...o,frame:{plane:plane.id,local}}
}
export function deleteSpatial(doc:SpatialSigilDoc,ids:string[]):SpatialSigilDoc {
  const removed=new Set(ids);let changed=true
  while(changed){changed=false;for(const o of doc.spatial.objects)if(!removed.has(o.id)&&(o.bind?.sources.some(id=>removed.has(id))||o.frame&&removed.has(o.frame.plane))){removed.add(o.id);changed=true}}
  return {...doc,spatial:{...doc.spatial,workPlaneId:removed.has(doc.spatial.workPlaneId??'')?undefined:doc.spatial.workPlaneId,objects:doc.spatial.objects.filter(o=>!removed.has(o.id))}}
}
export function spatialCircleBasis(o:SpatialObject) { return basis3(rotate3(v3(0,0,1),o.p)) }
