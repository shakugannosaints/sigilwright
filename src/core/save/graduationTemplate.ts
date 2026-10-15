import template from '../../content/migrations/graduation-v1.json'
import type { SigilDoc } from '../sigil/types'

type Raw=Record<string,any>
const copy=<T>(raw:T):T=>JSON.parse(JSON.stringify(raw))
const appearance=(doc:SigilDoc)=>{if(doc.purpose==='processing')delete doc.purpose;return doc}
const documents=(raw:Raw):SigilDoc[]=>[
  ...Object.values(raw.designs??{}).flatMap((d:any)=>[d.doc,...(d.history??[]).map((h:any)=>h.doc)]),
  ...(raw.album??[]).map((e:any)=>e.doc),raw.studioDraft?.doc,...Object.values(raw.studioDrafts??{}).map((d:any)=>d?.doc),
].filter(Boolean)
function references(doc:SigilDoc,remap:(did:number)=>number):void {
  for(const s of doc.shapes??[])if(s.prim==='sub')s.p.did=remap(s.p.did)
  for(const o of doc.spatial?.objects??[])if(o.kind==='planar'||o.kind==='reference'){o.p.did=remap(o.p.did);if(o.frame?.local.did!==undefined)o.frame.local.did=remap(o.frame.local.did)}
}
/** Frozen, reviewed ordinary graduation state. It cannot grow with registry or cheat changes. */
export function graduationFromWorks(raw:Raw,now:number):Raw {
  const state:Raw=copy(template.state),originals=copy(raw.designs??{}),folders=copy(raw.designFolders??[])
  const used=new Set<number>()
  for(const id of [...Object.keys(originals),...folders.map((f:any)=>f.id)]){const match=/^[df](\d+)$/.exec(id);if(match)used.add(Number(match[1]))}
  for(const doc of documents(raw))references(copy(doc),did=>{if(Number.isSafeInteger(did)&&did>0)used.add(did);return did})
  let cursor=Number.isSafeInteger(raw.nextId)&&raw.nextId>1?raw.nextId:2
  const allocate=()=>{while(used.has(cursor)){cursor++;if(!Number.isSafeInteger(cursor))cursor=2}const id=cursor;used.add(id);cursor++;return id}
  const ids=new Map<string,string>(),folderIds=new Map<string,string>()
  for(const id of state.designOrder)ids.set(id,`d${allocate()}`)
  for(const f of state.designFolders)folderIds.set(f.id,`f${allocate()}`)
  const rewriteDoc=(doc:SigilDoc)=>{references(doc,did=>Number((ids.get(`d${did}`)??`d${did}`).slice(1)));return doc}
  const examples:Raw={}
  for(const d of Object.values(state.designs) as any[]){d.id=ids.get(d.id);d.folderId=folderIds.get(d.folderId);d.doc=rewriteDoc(d.doc);d.created=d.updated=now;examples[d.id]=d}
  // Template blueprints and supply plans are independent of the user's retired layout.
  const rewrite=(value:any,key=''):any=>{
    if(typeof value==='string'&&['design','designId','did'].includes(key))return ids.get(value)??value
    if(Array.isArray(value))return value.map(v=>rewrite(v))
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,rewrite(v,k)]))
    return value
  }
  state.blueprint=rewrite(state.blueprint);state.supplyPlans=rewrite(state.supplyPlans)
  // Update only the built-in label; frozen fixture and player-authored names stay intact.
  state.supplyPlans.aether.name='毕业·玄供给'
  state.album=state.album.map((e:any)=>({...e,id:`a${allocate()}`,did:ids.get(e.did),doc:rewriteDoc(e.doc),at:now}))
  state.designFolders=[...folders,...state.designFolders.map((f:any)=>({...f,id:folderIds.get(f.id)}))]
  state.designs={...originals,...examples}
  state.designOrder=[...new Set([...(raw.designOrder??[]),...Object.keys(originals)])].filter(id=>originals[id]).concat(state.designOrder.map((id:string)=>ids.get(id)))
  for(const d of Object.values(originals) as any[]){appearance(d.doc);d.unresolved=true;for(const h of d.history??[])appearance(h.doc)}
  const recovered=new Set<string>()
  const recover=(name:string,doc:SigilDoc,source?:string)=>{
    if(!doc||!Array.isArray(doc.shapes))return
    const signature=JSON.stringify([name,source,doc]);if(recovered.has(signature))return;recovered.add(signature)
    const id=`d${allocate()}`,drawing=appearance(copy(doc))
    // Originals retain their IDs. A recovered draft or portfolio original
    // keeps those references, even when its old work identity is one source.
    state.designs[id]={id,name:name.slice(0,64),doc:drawing,rev:1,history:[],unresolved:true,created:now,updated:now}
    state.designOrder.push(id)
  }
  for(const e of raw.album??[])recover(`${e.name??'作品'} · 原稿`,e.doc,e.did)
  for(const draft of [raw.studioDraft,...Object.values(raw.studioDrafts??{})] as any[]){
    if(!draft?.doc)continue
    const saved=originals[draft.designId]
    if(saved&&JSON.stringify(saved.doc)===JSON.stringify(draft.doc)&&saved.name===draft.name)continue
    recover(`${draft.name??'作品'} · 草稿`,draft.doc,draft.designId)
  }
  state.studioDrafts={};delete state.studioDraft
  state.nextId=cursor;state.created=state.lastSeen=state.run.start=now
  state.flags={...state.flags,'fix.dimensionMigration':1,'fix.dimensionGraduation':1,'dimension.migrated':1,'dimension.template':template.version,'dimension.exampleFolder':Number([...folderIds.values()][0].slice(1))}
  return state
}
