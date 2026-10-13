import { CONTACT_EPS, add3, dist3, pointKey, scale3, v3 } from './math'
import { solidGeometry } from './solids'
import type { SolidKind, SpatialCore, V3 } from './types'

export const DUAL_SOLIDS:Record<SolidKind,SolidKind>={tetrahedron:'tetrahedron',cube:'octahedron',octahedron:'cube',icosahedron:'dodecahedron',dodecahedron:'icosahedron'}
export const coreFaceCenters=(core:SpatialCore):V3[]=>core.solid?solidGeometry(core.solid).faces.map(face=>scale3(face.reduce((p,i)=>add3(p,core.vertices[i]),v3()),1/face.length)):[]
export interface SpatialDuality { inner:string; outer:string; ids:string[] }
/** The same complete edge-cage witnesses serve shortcut and hand-drawn cores. */
export function spatialDualities(cores:SpatialCore[],budget:number) {
  const pairs:SpatialDuality[]=[],solids=cores.filter(c=>c.solid),faces=new Map<string,V3[]>(),index=new Map<string,SpatialCore[]>();let work=0
  for(const core of solids){const key=`${core.solid}:${pointKey(core.center)}:${Math.round(core.radius/CONTACT_EPS)}`,xs=index.get(key)??[];xs.push(core);index.set(key,xs)}
  for(const outer of solids){
    const p=[outer.center.x,outer.center.y,outer.center.z].map(x=>Math.round(x/CONTACT_EPS)),radius=Math.round(outer.radius*solidGeometry(outer.solid!).inradius/CONTACT_EPS),candidates:SpatialCore[]=[]
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)for(let r=-1;r<=1;r++){
      if(++work>budget)return {pairs:[] as SpatialDuality[],complete:false,work}
      candidates.push(...index.get(`${DUAL_SOLIDS[outer.solid!]}:${p[0]+x},${p[1]+y},${p[2]+z}:${radius+r}`)??[])
    }
    for(const inner of candidates) {
    if(++work>budget)return {pairs:[] as SpatialDuality[],complete:false,work}
    if(outer===inner||DUAL_SOLIDS[outer.solid!]!==inner.solid||dist3(outer.center,inner.center)>CONTACT_EPS||Math.abs(outer.radius*solidGeometry(outer.solid!).inradius-inner.radius)>CONTACT_EPS)continue
    const centers=faces.get(outer.id)??coreFaceCenters(outer);faces.set(outer.id,centers)
    const used=new Set<number>()
    if(inner.vertices.length!==centers.length||!inner.vertices.every(v=>{const i=centers.findIndex((p,i)=>!used.has(i)&&dist3(p,v)<=CONTACT_EPS);if(i<0)return false;used.add(i);return true}))continue
    pairs.push({inner:inner.id,outer:outer.id,ids:[...new Set([...inner.objectIds,...outer.objectIds])]})
    }
  }
  const key=(id:string)=>cores.find(c=>c.id===id)!.vertices.map(pointKey).sort().join(';')
  pairs.sort((a,b)=>`${key(a.outer)}|${key(a.inner)}`.localeCompare(`${key(b.outer)}|${key(b.inner)}`))
  const used=new Set<string>(),selected=pairs.filter(p=>{if(used.has(p.inner)||used.has(p.outer))return false;used.add(p.inner);used.add(p.outer);return true})
  return {pairs:selected,complete:true,work}
}
