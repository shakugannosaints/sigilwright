import { parseCommand, splitCommands } from '../commands/parse'
import { commandPaint } from '../commands/paint'
import { tryEvaluate } from '../math/expr'
import { addSpatial, deriveSpatial } from './ops'
import { hasSpatialAbility, spatialAbilityResearch, spatialEditPermission, type SpatialCapabilities } from './permissions'
import { SOLID_ELEMENTS } from './solids'
import type { SpatialConstruct, SpatialKind, SpatialSigilDoc, SolidKind } from './types'
import type { Params, SigilDoc } from '../sigil/types'
import type { PaintContext } from '../paint/types'

export interface SpatialCommandOptions { cap:SpatialCapabilities; solid?:SolidKind; paint?:PaintContext; lookup?:(did:number)=>SigilDoc|undefined }
/** A paste is one atomic edit. The studio also checks object locks and reference cycles before committing. */
export function runSpatialCommands(source:string,base:SpatialSigilDoc,options:SpatialCommandOptions):{doc:SpatialSigilDoc;selection:string[]} {
  const commands=splitCommands(source);if(!commands.length||commands.length>256)throw new Error('spatial.command.invalid')
  let doc=base,selection:string[]=[]
  for(const text of commands){
    const cmd=parseCommand(text)!;let next=doc
    if(cmd.verb==='paint')next=commandPaint(cmd,{doc,selection,paint:options.paint,num:tryEvaluate,unlocked:()=>false}) as SpatialSigilDoc
    else if(cmd.verb==='derive'){
      const construct=cmd.positional[0] as SpatialConstruct
      if(!hasSpatialAbility(options.cap,'construct.'+construct))throw new Error(spatialAbilityResearch('construct.'+construct))
      const sources=cmd.refs.map(seq=>doc.spatial.objects.find(o=>o.seq===seq))
      if(!sources.length||sources.some(s=>!s))throw new Error('spatial.command.invalid')
      const branch=cmd.named.branch===undefined?0:tryEvaluate(cmd.named.branch)
      if(branch===undefined||!Number.isInteger(branch)||branch<0||branch>2)throw new Error('spatial.command.invalid')
      const derived=deriveSpatial(construct,sources as NonNullable<typeof sources[number]>[],branch)
      if(!derived)throw new Error('spatial.command.invalid')
      next=addSpatial(doc,derived.kind,derived.p,{bind:{construct,sources:sources.map(s=>s!.id),branch}})
    }else{
      const kind=cmd.verb as SpatialKind,solid=(cmd.named.kind??options.solid??'tetrahedron') as SolidKind
      if(!['point','plane','segment','circle','sphere','solid','planar','reference'].includes(kind))throw new Error('spatial.command.invalid')
      if(kind==='solid'&&!Object.hasOwn(SOLID_ELEMENTS,solid))throw new Error('spatial.command.invalid')
      const ability=kind==='solid'?'solid.'+solid:kind
      if(!hasSpatialAbility(options.cap,ability))throw new Error(spatialAbilityResearch(ability))
      const p:Params={x:0,y:0,z:0,rx:0,ry:0,rz:0,r:.15}
      for(const [key,raw]of Object.entries(cmd.named))if(key!=='kind'){
        const n=tryEvaluate(raw);if(n===undefined||!Number.isFinite(n))throw new Error('spatial.command.invalid')
        p[key]=['rx','ry','rz'].includes(key)?n*Math.PI/180:n
      }
      if(kind==='planar'||kind==='reference'){
        if(!Number.isSafeInteger(p.did)||p.did<1||!options.lookup?.(p.did))throw new Error('spatial.issue.reference')
        p.scale??=.25;if(!(p.scale>0))throw new Error('spatial.command.invalid')
      }
      if(kind==='segment'&&['ax','ay','az','bx','by','bz'].some(k=>!Number.isFinite(p[k])))throw new Error('spatial.command.invalid')
      if(['circle','sphere','solid'].includes(kind)&&!(p.r>0))throw new Error('spatial.command.invalid')
      next=addSpatial(doc,kind,p,kind==='solid'?{solid}:{})
    }
    const missing=spatialEditPermission(doc,next,options.cap);if(missing)throw new Error(missing)
    doc=next;selection=[doc.spatial.objects.at(-1)?.id??''].filter(Boolean)
    if(doc.spatial.objects.length>4096)throw new Error('spatial.command.invalid')
  }
  return {doc,selection}
}
