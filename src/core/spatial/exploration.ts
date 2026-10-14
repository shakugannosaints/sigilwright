import type { SigilAnalysis } from '../sigil/types'
import type { Game } from '../economy/game'
import { CONTACT_EPS, cross3, dot3, len3, sub3, unit3 } from './math'
import type { V3 } from './types'
export const SPATIAL_EXPLORATIONS = [
  {id:'orthogonal',chapter:1,research:'planeOffset'}, {id:'skew',chapter:1},
  {id:'section',chapter:2,research:'intersections'}, {id:'intersection',chapter:2,research:'intersections'}, {id:'orthospheres',chapter:2,research:'binaryGeometry'},
  {id:'linkedPair',chapter:3,research:'link'}, {id:'linkedChain',chapter:3,research:'link'},
  ...['tetrahedron','cube','octahedron','icosahedron','dodecahedron'].map(id=>({id,chapter:4,research:id==='tetrahedron'||id==='cube'?'solids':id})),
  {id:'insphere',chapter:4}, {id:'circumsphere',chapter:4}, {id:'dualTetra',chapter:4,research:'duality'}, {id:'dualCube',chapter:4,research:'duality'}, {id:'dualIco',chapter:4,research:'duality'},
  {id:'triple',chapter:5,research:'ternary'}, {id:'linkedTriple',chapter:5,research:'link'}, {id:'support',chapter:6,research:'support'}, {id:'symmetry',chapter:6,research:'symmetry'},
] as const
const normal=(ps:V3[])=>{const o=ps[0],a=o&&ps.find(p=>len3(sub3(p,o))>CONTACT_EPS),b=a&&ps.find(p=>len3(cross3(sub3(a,o),sub3(p,o)))>CONTACT_EPS);return b?unit3(cross3(sub3(a!,o),sub3(b,o))):undefined}
export function spatialDiscoveries(a:SigilAnalysis):string[] {
  const s=a.spatial;if(!s?.complete)return []
  const found=new Set<string>(),normals=s.cores.filter(c=>c.planar).map(c=>normal(c.vertices)).filter(n=>n!==undefined)
  if(normals.some((n,i)=>normals.slice(i+1).some(m=>Math.abs(dot3(n,m))<CONTACT_EPS)))found.add('orthogonal')
  const lines=s.paths.filter(p=>!p.guide&&!p.closed&&p.points.length===2)
  for(const [i,l]of lines.entries())for(const r of lines.slice(i+1)){const n=cross3(sub3(l.points[1],l.points[0]),sub3(r.points[1],r.points[0]));if(len3(n)>CONTACT_EPS&&Math.abs(dot3(unit3(n),sub3(r.points[0],l.points[0])))>CONTACT_EPS)found.add('skew')}
  for(const c of s.contacts)if(c.kind==='circle')found.add(c.ids.filter(id=>s.spheres.some(sp=>sp.id===id)).length>=2?'intersection':'section')
  for(const c of s.contacts)if(c.kind==='circle'){
    const spheres=s.spheres.filter(sp=>c.ids.includes(sp.id));if(spheres.length===2){const [a,b]=spheres,d=sub3(a.c,b.c);if(Math.abs(dot3(d,d)-a.r*a.r-b.r*b.r)<=CONTACT_EPS*Math.max(a.r,b.r))found.add('orthospheres')}
  }
  const links=(s.curveRelations??[]).filter(r=>r.kind==='linked');if(links.length)found.add('linkedPair')
  const adj=new Map<string,Set<string>>();for(const l of links){if(!adj.has(l.a))adj.set(l.a,new Set());if(!adj.has(l.b))adj.set(l.b,new Set());adj.get(l.a)!.add(l.b);adj.get(l.b)!.add(l.a)}
  if([...adj.values()].some(a=>a.size>=2))found.add('linkedChain')
  for(const f of s.fusions){if(f.route==='linked'){found.add(f.sources.length===3?'linkedTriple':'linkedPair');if(f.sources.length===3&&f.links?.length===2)found.add('linkedChain')}else{if(f.sources.length===3)found.add('triple');if(f.sources.length===2&&f.angle>=1-CONTACT_EPS)found.add('orthospheres')}}
  for(const c of s.cores)if(c.solid)found.add(c.solid)
  for(const o of a.observations??[])if(o.rule.startsWith('core.space.'))found.add(o.rule.slice('core.space.'.length))
  for(const l of a.lines)if(l.count&&l.rule==='st.space.insphere')found.add('insphere');else if(l.count&&l.rule==='st.space.circumsphere')found.add('circumsphere')
  for(const d of s.dualities??[]){const kind=s.cores.find(c=>c.id===d.inner)?.solid;found.add(kind==='tetrahedron'?'dualTetra':['cube','octahedron'].includes(kind??'')?'dualCube':'dualIco')}
  if(s.symmetry>1&&s.cores.some(c=>c.solid||c.center.z!==0))found.add('symmetry')
  return [...found]
}
/** Discovery is geometry evidence; production achievements remain tick-only. */
export function noticeSpatial(g:Game,a:SigilAnalysis,extra:string[]=[]):void {
  if(!g.hasResearch('r.dimension.entry'))return
  const p=g.state.dimensionProgress
  let changed=false
  for(const id of [...spatialDiscoveries(a),...extra])if(SPATIAL_EXPLORATIONS.some(e=>e.id===id)&&p.discoveries[id]===undefined){p.discoveries[id]=g.state.life.playTime;changed=true
    const e=SPATIAL_EXPLORATIONS.find(e=>e.id===id)!,research='research' in e?'r.dimension.'+e.research:undefined
    if(research&&!g.hasResearched(research)&&!g.state.researchDiscoveries.includes(research))g.state.researchDiscoveries.push(research)
  }
  if(changed)g.bus.emit('change',undefined)
}
