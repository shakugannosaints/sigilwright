import { newState } from '../economy/state'
import type { GameState } from '../economy/types'
import type { SigilDoc } from '../sigil/types'

type Raw=Record<string,any>
const copy=<T>(raw:T):T=>typeof structuredClone==='function'?structuredClone(raw):JSON.parse(JSON.stringify(raw))
export const retiredStageResearch=(id:string)=>id.startsWith('r.boundary.')||id.startsWith('r.ink.')||id.startsWith('r.infinity.')
export const wasInRetiredStage=(s:Raw)=>!!s.inkWorld||!!s.flags?.['ink.0']||!!s.infinity||(s.flags?.['infinity.rank']??0)>0
const preserveAppearance=(doc:SigilDoc)=>{if(doc?.purpose==='processing')delete doc.purpose;return doc}
/** One-way, idempotent migration. Storage retains original bytes separately before calling this function. */
export function retirePostInfinity(raw:Raw,now=Date.now()):Raw {
  if((raw.schema??1)>=14&&raw.flags?.['fix.dimensionMigration']&&!wasInRetiredStage(raw))return raw
  if(wasInRetiredStage(raw)) {
    const fresh=newState(now,raw.speedrun?'speedrun':'normal')
    fresh.designs=copy(raw.designs??{})
    fresh.designOrder=[...new Set([...(raw.designOrder??[]),...Object.keys(fresh.designs)])] as string[]
    fresh.designFolders=copy(raw.designFolders??[])
    fresh.nextId=Math.max(raw.nextId??2,...[...Object.keys(fresh.designs),...fresh.designFolders.map(f=>f.id)].map(id=>Number(id.slice(1))+1).filter(Number.isSafeInteger))
    for(const d of Object.values(fresh.designs)){preserveAppearance(d.doc);d.unresolved=true;for(const h of d.history??[])preserveAppearance(h.doc)}
    const recover=(name:string,doc:SigilDoc,source?:string)=>{
      if(!doc||!Array.isArray(doc.shapes))return
      const id=`d${fresh.nextId++}`,drawing=preserveAppearance(copy(doc))
      if(source)for(const s of drawing.shapes)if(s.prim==='sub'&&s.p.did===Number(source.slice(1)))s.p.did=Number(id.slice(1))
      fresh.designs[id]={id,name:name.slice(0,64),doc:drawing,rev:1,history:[],unresolved:true,created:now,updated:now}
      fresh.designOrder.push(id)
    }
    for(const e of raw.album??[])recover(`${e.name??'作品'} · 原稿`,e.doc,e.did)
    if(raw.studioDraft)recover(`${raw.studioDraft.name??'作品'} · 草稿`,raw.studioDraft.doc,raw.studioDraft.designId)
    fresh.flags['fix.dimensionMigration']=1;fresh.flags['dimension.migrated']=1
    return fresh as unknown as Raw
  }
  const next=copy(raw)
  for(const key of ['research','researchHistory','researchDiscoveries'])next[key]=(next[key]??[]).filter((id:string)=>!retiredStageResearch(id))
  for(const id of Object.keys(next.researchLv??{}))if(retiredStageResearch(id))delete next.researchLv[id]
  for(const id of Object.keys(next.res??{}))if(id.startsWith('ink.'))delete next.res[id]
  for(const id of Object.keys(next.rules??{}))if(id.startsWith('st.region.')||id.startsWith('ink.'))delete next.rules[id]
  for(const key of Object.keys(next.flags??{}))if(key.startsWith('ink.')||key.includes('pigment')||key.startsWith('tool.family.'))delete next.flags[key]
  if(retiredStageResearch(next.pin??''))delete next.pin
  if(next.automation){if(retiredStageResearch(next.automation.target??''))next.automation.target='';next.automation.queue=(next.automation.queue??[]).filter((q:any)=>q.kind!=='research'||!retiredStageResearch(q.id))}
  next.seen=(next.seen??[]).filter((id:string)=>!id.startsWith('r:r.ink.')&&!id.startsWith('r:r.boundary.'))
  delete next.inkWorld
  if(next.blueprint){const removed=new Set(next.blueprint.nodes.filter((n:any)=>n.type.startsWith('ink-')).map((n:any)=>n.id));next.blueprint.nodes=next.blueprint.nodes.filter((n:any)=>!removed.has(n.id));next.blueprint.links=next.blueprint.links.filter((l:any)=>!removed.has(l.from)&&!removed.has(l.to))}
  for(const d of Object.values(next.designs??{}) as GameState['designs'][string][]){preserveAppearance(d.doc);for(const h of d.history??[])preserveAppearance(h.doc)}
  for(const e of next.album??[])preserveAppearance(e.doc)
  if(next.studioDraft)preserveAppearance(next.studioDraft.doc)
  // A retired zero precision record cannot carry an infinite-precision receipt forward.
  if(next.life?.precisionBest===0)next.life.precisionBest=1
  next.flags={...next.flags,'fix.dimensionMigration':1}
  return next
}
