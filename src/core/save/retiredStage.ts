import { graduationFromWorks } from './graduationTemplate'
import type { GameState } from '../economy/types'
import type { SigilDoc } from '../sigil/types'

type Raw=Record<string,any>
const copy=<T>(raw:T):T=>typeof structuredClone==='function'?structuredClone(raw):JSON.parse(JSON.stringify(raw))
export const retiredStageResearch=(id:string)=>id.startsWith('r.boundary.')||id.startsWith('r.ink.')||id.startsWith('r.infinity.')
export const wasInRetiredStage=(s:Raw)=>!!s.inkWorld||!!s.flags?.['ink.0']||!!s.infinity||(s.flags?.['infinity.rank']??0)>0
export const needsGraduationMigration=(s:Raw)=>wasInRetiredStage(s)||!s.flags?.['fix.dimensionGraduation']&&!!s.flags?.['dimension.migrated']&&!s.research?.includes('r.dimension.entry')
const preserveAppearance=(doc:SigilDoc)=>{if(doc?.purpose==='processing')delete doc.purpose;return doc}
/** One-way, idempotent migration. Storage retains original bytes separately before calling this function. */
export function retirePostInfinity(raw:Raw,now=Date.now()):Raw {
  if(needsGraduationMigration(raw))return graduationFromWorks(raw,now)
  if((raw.schema??1)>=15&&raw.flags?.['fix.dimensionGraduation'])return raw
  const next=copy(raw)
  for(const key of ['research','researchHistory','researchDiscoveries'])next[key]=(Array.isArray(next[key])?next[key]:[]).filter((id:unknown)=>typeof id==='string'&&!retiredStageResearch(id))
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
  for(const draft of Object.values(next.studioDrafts??{}) as any[])if(draft?.doc)preserveAppearance(draft.doc)
  // A retired zero precision record cannot carry an infinite-precision receipt forward.
  if(next.life?.precisionBest===0)next.life.precisionBest=1
  if((raw.schema??1)<15&&raw.research?.includes('r.dimension.entry')){
    const planes=['r.dimension.planeOffset','r.dimension.planeConstruct','r.dimension.planeFree']
    next.research=[...new Set([...next.research,...planes])];next.researchHistory=[...new Set([...next.researchHistory,...planes])]
  }
  next.flags={...next.flags,'fix.dimensionMigration':1,'fix.dimensionGraduation':1}
  return next
}
