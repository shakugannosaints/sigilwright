import type { SpatialBody, SpatialObject } from './types'
import { isSpatial } from './types'
import type { SigilDoc } from '../sigil/types'
import { validPaintBands } from '../paint/profile'
const record=(x:unknown):x is Record<string,any>=>!!x&&typeof x==='object'&&!Array.isArray(x)
const params=(x:unknown)=>record(x)&&Object.values(x).every(v=>typeof v==='number'&&Number.isFinite(v))
const kinds=new Set(['point','plane','segment','circle','sphere','solid','planar','reference'])
const solids=new Set(['tetrahedron','cube','octahedron','icosahedron','dodecahedron'])
const constructs=new Set(['spherePlane','sphereSphere','triplePoint','circumsphere','insphere','planePoints','planeCircle','planeCenter','segmentPoints'])
/** Bounds allocation and dependency traversal without changing saved coordinates. */
export function validSpatialBody(raw:unknown):raw is SpatialBody {
  if(!record(raw)||!Array.isArray(raw.objects)||raw.objects.length>2048||!Number.isSafeInteger(raw.nextSeq)||raw.nextSeq<1||!params(raw.workPlane))return false
  const ids=new Set<string>(),seqs=new Set<number>()
  for(const o of raw.objects as SpatialObject[]) {
    if(!record(o)||typeof o.id!=='string'||!o.id||ids.has(o.id)||!Number.isSafeInteger(o.seq)||o.seq<1||seqs.has(o.seq)||o.seq>=raw.nextSeq||!kinds.has(o.kind)||!params(o.p))return false
    if(o.guide!==undefined&&typeof o.guide!=='boolean'||o.name!==undefined&&typeof o.name!=='string')return false
    if(o.paint!==undefined&&(!validPaintBands(o.paint)||['sphere','reference'].includes(o.kind)&&o.paint.some(b=>b.from!==0||b.to!==1)))return false
    const keys=o.kind==='segment'?['ax','ay','az','bx','by','bz']:['x','y','z']
    if(keys.some(k=>typeof o.p[k]!=='number'))return false
    if(['sphere','circle','solid'].includes(o.kind)&&(!(o.p.r>0)))return false
    if(o.kind==='solid'&&!solids.has(o.solid!))return false
    if((o.kind==='planar'||o.kind==='reference')&&(!Number.isSafeInteger(o.p.did)||o.p.did<1||!(o.p.scale>0)))return false
    if(o.bind&&(!record(o.bind)||!constructs.has(o.bind.construct)||!Array.isArray(o.bind.sources)||!o.bind.sources.length||o.bind.sources.some(id=>!ids.has(id))||o.bind.branch!==undefined&&!(o.bind.construct==='planeCenter'?[0,1,2]:[0,1]).includes(o.bind.branch)))return false
    if(o.frame&&(!record(o.frame)||o.bind||typeof o.frame.plane!=='string'||!ids.has(o.frame.plane)||raw.objects.find((s:SpatialObject)=>s.id===o.frame!.plane)?.kind!=='plane'||!params(o.frame.local)))return false
    if(o.frame&&(o.frame.local.r!==undefined&&!(o.frame.local.r>0)||o.frame.local.scale!==undefined&&!(o.frame.local.scale>0)||(o.kind==='planar'||o.kind==='reference')&&o.frame.local.did!==undefined&&o.frame.local.did!==o.p.did))return false
    ids.add(o.id);seqs.add(o.seq)
  }
  if(raw.workPlaneId!==undefined&&(typeof raw.workPlaneId!=='string'||!raw.objects.some((o:SpatialObject)=>o.id===raw.workPlaneId&&o.kind==='plane')))return false
  return true
}

/** Planar feedback keeps its legacy policy. Spatial references must be finite and acyclic. */
export function validDimensionReferences(doc:SigilDoc,lookup:(did:number)=>SigilDoc|undefined,selfId?:number,allowMissing=false):boolean {
  if(doc.dimension!==undefined&&doc.dimension!==2&&doc.dimension!==3)return false
  if(doc.dimension===3&&(!isSpatial(doc)||!validSpatialBody(doc.spatial)||doc.shapes.length))return false
  const planarCompatible=(body:SigilDoc)=>!body.shapes.some(s=>['sub','sequence','limit'].includes(s.prim)&&isSpatial(lookup(s.p.did)))
  if(!isSpatial(doc))return planarCompatible(doc)
  const visiting=new Set<number>(selfId===undefined?[]:[selfId]),done=new Set<number>()
  const visit=(body:SigilDoc):boolean=>{
    if(!isSpatial(body))return planarCompatible(body)
    for(const o of body.spatial.objects)if(o.kind==='planar'||o.kind==='reference') {
      const child=lookup(o.p.did)
      if(!child){if(allowMissing)continue;return false}
      if((o.kind==='reference')!==isSpatial(child))return false
      if(o.kind==='planar'){if(!visit(child))return false;continue}
      if(visiting.has(o.p.did))return false
      if(done.has(o.p.did))continue
      visiting.add(o.p.did);if(!visit(child))return false;visiting.delete(o.p.did);done.add(o.p.did)
    }
    return true
  }
  return visit(doc)
}
