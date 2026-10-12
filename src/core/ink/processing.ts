import { analyze, defaultContext } from '../sigil/analyze'
import { R } from '../registry'
import type { AnalyzeContext, SigilDoc, SigilAnalysis } from '../sigil/types'
import type { InkId } from './types'
import { evaluateProcessingMethods } from './processing-methods'
import { evaluateProcessingSpatial, spatialMethods } from './processing-spatial'
export { PROCESSING } from './processing-foundation'
export { METHODS as PROCESSING_METHODS } from './processing-methods'
export type { MethodId, MethodProof } from './processing-methods'
export { PROCESSING_SPATIAL, PROCESSING_SPATIAL_LAWS } from './processing-spatial'

/** The foundation and every local method settle against actual working faces.
 * E sums speed; Y divides output by the corresponding physical material bill. */
export interface ProcessingAnalysis {
  kind:SigilAnalysis['kind']; recipe:InkId; factor:number; yield:number; stage:number; methodStage:number
  area:number; eta:number; load:number; capacity:number; spatialStage:number
  geometry:ReturnType<typeof evaluateProcessingMethods>['geometry']
  regions:{id:number;factor:number;yield:number;area:number;weight:number}[]
  methods:ReturnType<typeof evaluateProcessingMethods>['ledger']
  laws:{id:string;score:number;edges:number[]}[]
  proofs:ReturnType<typeof evaluateProcessingMethods>['proofs']
  foundation:ReturnType<typeof evaluateProcessingMethods>['base']
  spatial:ReturnType<typeof evaluateProcessingSpatial>['ledger']
  spatialProofs:ReturnType<typeof evaluateProcessingSpatial>['proofs']
  phase:{same:{enabled:boolean;score:number;deltaE:number};opposite:{enabled:boolean;score:number;deltaY:number}}
  warning?:'limit'|'empty'|'kind'|'locked'
  ignoredReferences:number
}
/** Settlement and device status retain only these values, not the geometry ledger. */
export type ProcessingSummary = Pick<ProcessingAnalysis, 'factor' | 'yield' | 'warning'>
export const PROCESSING_CACHE_LIMIT = 64
const fallback=defaultContext({capacity:128,precision:.001,ink:{coverage:.1,power:1,similar:true,opposite:true,geometry:true,processingStage:6,processingMethods:4}})
const cache=new WeakMap<SigilDoc,WeakMap<AnalyzeContext,Map<InkId,ProcessingAnalysis>>>()
export function analyzeProcessing(doc:SigilDoc,recipe:InkId,ctx:AnalyzeContext=fallback):ProcessingAnalysis {
  let contexts=cache.get(doc);if(!contexts){contexts=new WeakMap();cache.set(doc,contexts)}
  let recipes=contexts.get(ctx);if(!recipes){recipes=new Map();contexts.set(ctx,recipes)}
  const saved=recipes.get(recipe);if(saved)return saved
  const stage=ctx.ink?.processingStage??0,methodStage=ctx.ink?.processingMethods??0
  const ordinary=analyze(doc,ctx,{namedFilter:()=>false})
  const local={...doc,shapes:doc.shapes.filter(s=>s.prim!=='sub'&&!R.primitives.get(s.prim)?.nested)}
  const ignoredReferences=doc.shapes.length-local.shapes.length
  const spatial=evaluateProcessingSpatial(ignoredReferences?local:doc,ctx,recipe),value=spatial.raw
  const warning=value.geometry.warning?'limit':ordinary.kind!=='processing'?'kind':stage===0?'locked':value.workArea===0?'empty':undefined
  const foundation=value.base
  const supporting=(ids:number[])=>{
    const sources=new Set(ids.flatMap(i=>foundation.outlineData[i].sources))
    return value.geometry.edges.flatMap((e,i)=>e.shapeIds.some(id=>sources.has(id))?[i]:[])
  }
  const pairs=foundation.evidence.pairs
  const rings=foundation.evidence.cycles
  const linked=foundation.evidence.links
  const members=[pairs.flatMap(p=>[p.i,p.j]),pairs.filter(p=>p.mix>0).flatMap(p=>[p.i,p.j]),rings.flatMap(c=>c.ids),
    rings.filter(c=>c.enclosure>0).flatMap(c=>c.ids),linked.flatMap(l=>[...rings[l.parent].ids,...rings[l.child].ids]),
    linked.filter(l=>l.color>0).flatMap(l=>[...rings[l.parent].ids,...rings[l.child].ids])]
  const lawScores=[foundation.roles.interweave,foundation.roles.harmony,foundation.roles.cycle,foundation.roles.enclosure,foundation.roles.hierarchy,
    Math.max(0,...foundation.evidence.links.map(l=>l.strength*l.color))]
  const laws=['interweave','harmony','cycle','enclosure','hierarchy','correspondence'].slice(0,stage).filter(id=>id!=='correspondence'||spatial.stage<3).map((id,i)=>({id,score:lawScores[i],edges:supporting(members[i])}))
  const methods=spatialMethods(spatial)
  const result:ProcessingAnalysis={kind:ordinary.kind,recipe,factor:warning?0:spatial.E,yield:warning?1:spatial.Y,
    stage,methodStage,spatialStage:spatial.stage,area:value.workArea,eta:value.eta,load:value.load,capacity:ctx.capacity,
    geometry:value.geometry,regions:value.faces.map((f,i)=>({id:f.id,factor:warning?0:spatial.rows[i].E,yield:warning?1:spatial.rows[i].Y,area:f.area,weight:f.weight})),
    methods:warning?methods.map(m=>({...m,deltaE:0,withoutE:0,withoutY:1})):methods,
    spatial:warning?spatial.ledger.map(l=>({...l,score:0,without:{...l.without,E:0,Y:1}})):spatial.ledger,
    spatialProofs:spatial.proofs,
    phase:{same:{...spatial.same,deltaE:warning?0:spatial.E-spatial.sameOff.E},
      opposite:{...spatial.opposite,deltaY:warning?0:spatial.Y-spatial.oppositeOff.Y}},
    laws,proofs:value.proofs,foundation,ignoredReferences,warning}
  recipes.set(recipe,result);return result
}
