import type { AnalyzeContext, Params } from '../sigil/types'
import { center3, CONTACT_EPS, dot3, rotate3, v3 } from './math'
import { currentWorkPlane, resolveSpatial } from './ops'
import type { SpatialObject, SpatialSigilDoc } from './types'
import { hasSpatialAbility, spatialAbilityResearch, type SpatialCapabilities } from './capabilities'
export { hasSpatialAbility, spatialAbilityResearch, availableSolidKinds } from './capabilities'
export type { SpatialCapabilities } from './capabilities'

export const spatialCapabilities=(ctx:AnalyzeContext):SpatialCapabilities=>({level:ctx.dimension?.level??0,planeLevel:ctx.dimension?.planeLevel??3,abilities:ctx.dimension?.abilities})
export const spatialToolStage=(kind:string)=>kind==='reference'?6:kind==='solid'?4:kind==='circle'||kind==='sphere'?2:1
export const PLANE_RESEARCH=['r.dimension.entry','r.dimension.planeOffset','r.dimension.planeConstruct','r.dimension.planeFree']
const quarter=(pose:Params)=>[v3(1,0,0),v3(0,1,0),v3(0,0,1)].every(a=>{
  const p=rotate3(a,pose);return [p.x,p.y,p.z].every(x=>Math.abs(x-Math.round(x))<=CONTACT_EPS)
})
export function workPlanePermission(p:Params,cap:SpatialCapabilities):string|undefined {
  if(!cap.level)return PLANE_RESEARCH[0]
  if(cap.planeLevel<3&&!quarter(p))return PLANE_RESEARCH[3]
  if(!cap.planeLevel&&Math.abs(dot3(center3(p),rotate3(v3(0,0,1),p)))>CONTACT_EPS)return PLANE_RESEARCH[1]
}
/** Gates derive from real geometry and verified earlier dependencies. */
export function spatialPermissionIssues(doc:SpatialSigilDoc,cap:SpatialCapabilities):Map<string,string> {
  const issues=new Map<string,string>(),resolved=resolveSpatial(doc),raw=new Map(doc.spatial.objects.map(o=>[o.id,o])),valid=new Set<string>()
  for(const o of resolved.objects) {
    const source=raw.get(o.id)!,ability=o.kind==='solid'?`solid.${o.solid??'tetrahedron'}`:o.kind
    let missing:string|undefined=!hasSpatialAbility(cap,ability)?spatialAbilityResearch(ability):undefined
    if(!missing&&source.bind) {
      if(source.bind.sources.some(id=>!valid.has(id)))missing=issues.get(source.bind.sources.find(id=>!valid.has(id))!)??PLANE_RESEARCH[2]
      const kind=source.bind.construct
      if(!missing&&!hasSpatialAbility(cap,`construct.${kind}`))missing=spatialAbilityResearch(`construct.${kind}`)
      if(!missing&&(kind==='planePoints'||kind==='planeCircle')&&cap.planeLevel<2)missing=PLANE_RESEARCH[2]
      if(!missing&&kind==='planeCenter'&&cap.planeLevel<1)missing=PLANE_RESEARCH[1]
      if(!missing&&['spherePlane','sphereSphere','triplePoint'].includes(kind)&&cap.level<2)missing='r.dimension.spheres'
      if(!missing&&['insphere','circumsphere'].includes(kind)&&cap.level<4)missing='r.dimension.solids'
    }else if(!missing&&source.frame) {
      if(!valid.has(source.frame.plane))missing=issues.get(source.frame.plane)??PLANE_RESEARCH[2]
      const local=source.frame.local
      if(!missing&&cap.planeLevel<3&&!quarter(local)&&!['point','sphere','segment'].includes(o.kind))missing=PLANE_RESEARCH[3]
      if(!missing&&!cap.planeLevel&&(o.kind==='segment'?Math.abs(local.az??0)>CONTACT_EPS||Math.abs(local.bz??0)>CONTACT_EPS:Math.abs(local.z??0)>CONTACT_EPS))missing=PLANE_RESEARCH[1]
    }else if(!missing)missing=unboundPermission(o,cap)
    if(missing)issues.set(o.id,missing);else valid.add(o.id)
  }
  return issues
}
function unboundPermission(o:SpatialObject,cap:SpatialCapabilities):string|undefined {
  const oriented=['plane','circle','solid','planar','reference'].includes(o.kind)
  if(oriented&&cap.planeLevel<3&&!quarter(o.p))return PLANE_RESEARCH[3]
  if(cap.planeLevel>0)return
  if(o.kind==='segment') {
    if(!['x','y','z'].some(k=>Math.abs(o.p[`a${k}`])<=CONTACT_EPS&&Math.abs(o.p[`b${k}`])<=CONTACT_EPS))return PLANE_RESEARCH[1]
  }else if(['plane','circle','planar','reference'].includes(o.kind)) {
    if(Math.abs(dot3(center3(o.p),rotate3(v3(0,0,1),o.p)))>CONTACT_EPS)return PLANE_RESEARCH[1]
  }else if(!Object.values(center3(o.p)).some(x=>Math.abs(x)<=CONTACT_EPS))return PLANE_RESEARCH[1]
}
const geometry=(o:SpatialObject)=>JSON.stringify([o.kind,o.p,o.bind,o.frame,o.solid,o.guide])
export function spatialEditPermission(before:SpatialSigilDoc,after:SpatialSigilDoc,cap:SpatialCapabilities):string|undefined {
  if(!cap.level)return PLANE_RESEARCH[0]
  const previous=new Map(before.spatial.objects.map(o=>[o.id,o])),issues=spatialPermissionIssues(after,cap)
  for(const o of after.spatial.objects)if(issues.has(o.id)&&(!previous.has(o.id)||geometry(previous.get(o.id)!)!==geometry(o)))return issues.get(o.id)
  if(before.spatial.workPlane!==after.spatial.workPlane||before.spatial.workPlaneId!==after.spatial.workPlaneId) {
    if(after.spatial.workPlaneId)return issues.get(after.spatial.workPlaneId)
    return workPlanePermission(currentWorkPlane(after),cap)
  }
}
