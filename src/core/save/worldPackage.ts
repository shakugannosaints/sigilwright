import type { Game } from '../economy/game'
import type { Blueprint } from '../graph/types'
import type { WorldPlacement,WorldEndingSnapshot } from '../spatial/worldTypes'
import { buildDesignPackage,validateDesignPackage,type DesignPackage } from './designPackage'
import { pack,unpack } from './save'
import { R } from '../registry'
import { topoOrder } from '../graph/solve'
import { cleanWorldLayout,emptyWorldLayout } from '../spatial/worldTypes'
export interface WorldPlan { name:string; blueprint:Blueprint; placements:WorldPlacement[]; hub?:string; core?:string }
export interface WorldPackage extends WorldPlan { version:1; works:DesignPackage }
export function buildWorldPackage(g:Game,snapshot?:WorldEndingSnapshot):WorldPackage {
  const blueprint=snapshot?.blueprint??g.state.blueprint,layout=snapshot?.layout??g.state.spatialWorld,designs=snapshot?.designs??g.state.designs
  const roots=[...new Set(blueprint.nodes.flatMap(n=>n.design?[n.design]:[]))],works=buildDesignPackage({designs},roots,'空间布局','folder')
  const mapping=new Map(roots.map((id,i)=>[id,'d'+works.roots[i]]))
  return {version:1,name:'空间布局',works,blueprint:{...structuredClone(blueprint),nodes:blueprint.nodes.map(n=>({...structuredClone(n),design:n.design&&mapping.get(n.design)}))},placements:structuredClone(layout.placements),hub:layout.hub,core:layout.core}
}
export const exportWorldPlan=(g:Game,index:number)=>{const plan=g.state.worldPlans?.[index];if(!plan)throw new Error('world.package.invalid');return exportWorldPackage(g,{at:0,blueprint:plan.blueprint,layout:{...emptyWorldLayout(),placements:plan.placements,hub:plan.hub,core:plan.core},designs:g.state.designs})}
export const exportWorldPackage=(g:Game,snapshot?:WorldEndingSnapshot)=>pack('SWWP1.',JSON.stringify(buildWorldPackage(g,snapshot)))
export function validateWorldPackage(raw:unknown):WorldPackage {
  const p=raw as WorldPackage
  const fail=():never=>{throw new Error('world.package.invalid')}
  if(!p||p.version!==1||typeof p.name!=='string'||p.name.length>128||!p.blueprint||!Array.isArray(p.blueprint.nodes)||!Array.isArray(p.blueprint.links)||!Array.isArray(p.placements)||p.blueprint.nodes.length>1024||p.blueprint.links.length>16384||p.placements.length>32)return fail()
  const works=validateDesignPackage(p.works),designs=new Set(works.designs.map(d=>'d'+d.id)),nodes=new Set<string>(),ports=new Set<string>()
  for(const n of p.blueprint.nodes){if(!n||typeof n.id!=='string'||n.id.length>64||nodes.has(n.id)||!R.nodes.has(n.type)||!Number.isFinite(n.x)||!Number.isFinite(n.y)||n.design&&!designs.has(n.design)||n.cfg&&Object.values(n.cfg).some(v=>typeof v!=='number'||!Number.isFinite(v)))return fail();nodes.add(n.id)}
  const links=new Set<string>()
  for(const l of p.blueprint.links){if(!l||typeof l.id!=='string'||links.has(l.id)||!nodes.has(l.from)||!nodes.has(l.to)||l.from===l.to||typeof l.fromPort!=='string'||typeof l.toPort!=='string'||ports.has(l.from+':'+l.fromPort))return fail();ports.add(l.from+':'+l.fromPort);links.add(l.id)}
  if(topoOrder(p.blueprint).length!==p.blueprint.nodes.length)return fail()
  const cleaned=cleanWorldLayout({placements:p.placements})
  if(cleaned.placements.length!==p.placements.length||p.placements.some(x=>!nodes.has(x.node)))return fail()
  if(p.hub&&!p.blueprint.nodes.some(n=>n.id===p.hub&&n.type==='world-source')||p.core&&!p.blueprint.nodes.some(n=>n.id===p.core&&n.type==='world-core'))return fail()
  return {version:1,name:p.name,works,blueprint:structuredClone(p.blueprint),placements:cleaned.placements,hub:p.hub,core:p.core}
}
export function readWorldPackage(code:string):WorldPackage {if(!code.startsWith('SWWP1.'))throw new Error('world.package.invalid');return validateWorldPackage(JSON.parse(unpack('SWWP1.',code.trim())))}
/** Import is a stored construction proposal. It never imports licences or completion receipts. */
export function importWorldPackage(g:Game,raw:WorldPackage):string[] {
  const bundle=validateWorldPackage(raw),rows=bundle.works.designs
  const imported=g.importDesignBundle({...bundle.works,roots:rows.map(d=>d.id)})
  const ids=new Map(rows.map((d,i)=>['d'+d.id,imported.roots[i]]))
  const plan:WorldPlan={name:bundle.name,blueprint:{...bundle.blueprint,nodes:bundle.blueprint.nodes.map(n=>({...n,design:n.design&&ids.get(n.design)}))},placements:bundle.placements,hub:bundle.hub,core:bundle.core}
  g.state.worldPlans=[...(g.state.worldPlans??[]),plan];g.bus.emit('change',undefined);return imported.roots
}
