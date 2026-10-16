import Decimal from 'break_eternity.js'
import type { AnalyzeContext, ElementId, Params, SigilAnalysis, SigilDoc } from '../sigil/types'
import type { SigilEconomy } from '../sigil/economy'
import type { ConfluenceGroup } from '../spatial/confluence'
import type { SpatialCore, V3 } from '../spatial/types'
import { dist3, dot3, sub3 } from '../spatial/math'
import { circlePaint, circleParameter, edgeCoverage, type PaintGeometry } from './geometry'
import { paintAt, paintCoverage, wrappedCoverage } from './profile'
import { inheritedPaint, paintLayer, paintScene, type PaintScene } from './scene'
import { paintCaps, paintCoefficient, type PaintLaw, type PaintLine, type PaintResult } from './types'

type Deployment = { owner: string; doc: SigilDoc; pose: Params }
export interface SpatialPaintSession {
  result: PaintResult
  module(owner: string): SigilEconomy | undefined
  localSource(id: string): number
  sourceValue(id:string):{element:ElementId;value:string}|undefined
  sourceGain(id: string): number
  referenceGain(id: string): number
  sourceRateMultiplier(group:ConfluenceGroup,id:string):number
  fusionGain(group: ConfluenceGroup, sources: string[], record?: boolean): number
}
const gm = (xs: number[]) => xs.length ? xs.reduce((n,x)=>n*Math.max(0,x),1)**(1/xs.length) : 0
function coreEdges(core: SpatialCore): [V3,V3][] {
  if(core.element==='wind'&&!core.solid)return core.vertices.map(p=>[core.center,p])
  if(!core.solid)return core.vertices.map((p,i)=>[p,core.vertices[(i+1)%core.vertices.length]])
  const distances: number[]=[]
  for(let i=0;i<core.vertices.length;i++)for(let j=i+1;j<core.vertices.length;j++)distances.push(dist3(core.vertices[i],core.vertices[j]))
  const edge=Math.min(...distances.filter(d=>d>1e-8)),out:[V3,V3][]=[]
  for(let i=0;i<core.vertices.length;i++)for(let j=i+1;j<core.vertices.length;j++)if(Math.abs(dist3(core.vertices[i],core.vertices[j])-edge)<1e-8)out.push([core.vertices[i],core.vertices[j]])
  return out
}
function ringRemainder(bands: ReturnType<typeof circlePaint>, e: ElementId, windows: {center:number;color:ElementId}[]): number {
  const circular=(t:number,c:number)=>Math.abs(((t-c+.5)%1+1)%1-.5)
  const cuts=new Set([0,1,...bands.flatMap(b=>[b.from,b.to])])
  for(const w of windows)for(const t of [w.center-.125,w.center+.125])cuts.add((t%1+1)%1)
  const points=[...cuts].sort((a,b)=>a-b);let length=0,color=0
  for(let i=1;i<points.length;i++){
    const lo=points[i-1],hi=points[i],t=(lo+hi)/2
    if(windows.some(w=>circular(t,w.center)<.125))continue
    length+=hi-lo;color+=(hi-lo)*paintAt(bands,t,e)
  }
  return length>1e-10?color/length:1
}
/** One preparation serves member outputs, local/cross fusion allocation and diagnosis. */
export function spatialPaint(a: SigilAnalysis, context: AnalyzeContext, deployments: Deployment[],
  lookup:(did:number)=>SigilDoc|undefined, planarDepth=10): SpatialPaintSession | undefined {
  const ctx=context.paint?.mode==='planar'?context.spatialCoating:context.paint,spatial=a.spatial
  if(!ctx||!spatial)return
  context={...context,paint:ctx}
  const caps=paintCaps(ctx),allowed=new Set(ctx.colors),scenes=new Map<string,PaintScene>()
  for(const d of deployments)scenes.set(d.owner,paintScene(d.doc,ctx,lookup,planarDepth,context.dimension?.depth??2,d.pose,d.owner))
  const sceneFor=(id:string)=>[...scenes].filter(([owner])=>!owner||id.startsWith(owner+'/')).sort((a,b)=>b[0].length-a[0].length)[0]?.[1]
  const result:PaintResult={version:1,complete:spatial.complete&&[...scenes.values()].every(s=>s.complete),
    used:[...scenes.values()].reduce((n,s)=>n+s.used,0),budget:ctx.budget*deployments.length,
    dilution:Math.min(1,...[...scenes.values()].map(s=>s.dilution)),lines:[],source:{},fusion:{}}
  const modules=new Map<string,SigilEconomy|undefined>(),local=new Map<string,number>(),references=new Map<string,number>()
  for(const module of spatial.planarModules??[]) {
    const scene=sceneFor(module.owner),inherited=scene?inheritedPaint(scene,module.owner+'/'):{}
    const detail=context.planarDetails?.(module.did,scene?{dilution:scene.dilution,used:scene.used,inherited,spatial:true}:undefined)
    modules.set(module.owner,detail)
    result.complete&&=detail?.paint?.complete!==false
    if(detail?.paint?.linesTruncated)result.linesTruncated=true
    for(const line of detail?.paint?.lines??[])result.lines.push({...line,ids:line.ids.map(id=>module.owner+'/'+id)})
  }
  const moduleFor=(id:string)=>[...(spatial.planarModules??[])].filter(m=>id.startsWith(m.owner+'/')).sort((a,b)=>b.owner.length-a.owner.length)[0]
  const sourceValue=(id:string,painted=true)=>{
    const module=moduleFor(id),scene=sceneFor(id)
    return module&&context.planarSource?.(module.did,id.slice(module.owner.length+1),painted&&scene?{dilution:scene.dilution,used:scene.used,inherited:inheritedPaint(scene,module.owner+'/'),spatial:true}:undefined)
  }
  const unpainted=new Map<string,Decimal>()
  const geometries=(c:SpatialCore):{geometry:PaintGeometry;dilution:number;id:string;scene:PaintScene}[]=>{
    const ids=c.planar?[c.id,...c.aliases??[]]:c.objectIds
    return ids.flatMap(id=>{const scene=sceneFor(id),geometry=scene&&paintLayer(scene,id);return scene&&geometry?[{scene,geometry,dilution:scene.dilution,id}]:[]})
  }
  const lines=new Map<string,PaintLine>()
  const record=(law:PaintLaw,score:number,ids:string[],element:ElementId,key:string)=>{
    const active=ctx.laws.includes(law),gain=active?paintCoefficient(ctx,law)*score:0
    const line:PaintLine={law,score,gain,active,ids,element,reason:!active?'research':score<=0?'color':undefined},old=lines.get(key)
    if(!old){lines.set(key,line);result.lines.push(line)}else if(score>old.score)Object.assign(old,line)
  }
  const scores=new Map<string,Partial<Record<PaintLaw,number>>>(),coreById=new Map(spatial.cores.map(c=>[c.id,c]))
  for(const c of spatial.cores) {
    const module=moduleFor(c.id),original=module?modules.get(module.owner)?.paint?.source[c.id.slice(module.owner.length+1)]??1:1
    local.set(c.id,original)
    const fields=geometries(c),edges=coreEdges(c),length=edges.reduce((n,[x,y])=>n+dist3(x,y),0)
    const covered=allowed.has(c.element)&&length>0?edges.reduce((n,[x,y])=>n+dist3(x,y)*Math.max(0,...fields.map(f=>edgeCoverage(f.geometry,x,y,c.element)*f.dilution)),0)/length:0
    const score=covered**2
    const oldScores=module?modules.get(module.owner)?.paint?.scores?.[c.id.slice(module.owner.length+1)]:undefined
    scores.set(c.id,{...oldScores,core:Math.max(score,oldScores?.core??0)})
    const base=sourceValue(c.id,false)
    unpainted.set(c.id,base&&module?new Decimal(base.value).mul(module.scale**2*module.factor):new Decimal(c.value).mul(c.solid?context.tune('space.solid.mul',1):1))
    let reference=0
    for(const field of fields)reference=Math.max(reference,inheritedPaint(field.scene,field.id)[c.element]??0)
    references.set(c.id,reference)
    record('core',score,c.objectIds,c.element,'core:'+c.id)
  }
  for(const pair of spatial.dualities??[]) {
    const cs=[coreById.get(pair.inner),coreById.get(pair.outer)]
    if(cs.some(c=>!c||c.value<=0))continue
    const score=gm(cs.map(c=>scores.get(c!.id)?.core??0))
    for(const c of cs){scores.get(c!.id)!.duality=score;record('duality',score,pair.ids,c!.element,'duality:'+c!.id)}
  }
  const carrierMemo=new Map<string,number>()
  const carrierValue=(id:string,color:ElementId,point?:V3,width=.25)=>{
    if(!allowed.has(color))return 0
    const scene=sceneFor(id),geometry=scene&&paintLayer(scene,id)
    if(!scene||!geometry)return 0
    const sphere=spatial.spheres.find(s=>s.id===id),circle=spatial.circles?.find(c=>c.id===id)
    if(sphere)return Math.min(1,geometry.strokes.filter(s=>s.kind==='sphere'&&s.color===color&&Math.abs(s.radius!-sphere.r)<1e-8&&dist3(s.origin,sphere.c)<1e-8)
      .reduce((n,s)=>n+(s.to-s.from)*s.strength,0))*scene.dilution
    if(circle){const bands=circlePaint(geometry,circle.c,circle.r,circle.n)
      return (point?wrappedCoverage(bands,color,circleParameter(geometry,circle.c,circle.r,circle.n,point),width):paintCoverage(bands,color))*scene.dilution}
    return 0
  }
  const carrierCoverage=(id:string,color:ElementId,point?:V3,width=.25)=>{
    if(point)return carrierValue(id,color,point,width)
    const key=id+':'+color,old=carrierMemo.get(key);if(old!==undefined)return old
    const value=carrierValue(id,color);carrierMemo.set(key,value);return value
  }
  // Equal real spheres form a half-turn orbit; only enclosed, distinct production sources participate.
  const rates=new Map(spatial.cores.map(c=>[c.id,unpainted.get(c.id)!.mul(context.elementIncome?.[c.element]??1)]))
  const candidates=spatial.spheres.flatMap(s=>{
    const members=spatial.cores.filter(c=>c.value>0&&rates.get(c.id)!.gt(0)&&carrierCoverage(s.id,c.element)>0
      &&(c.vertices.length?c.vertices.every(p=>dist3(p,s.c)<=s.r+1e-8):dist3(c.center,s.c)+c.radius<=s.r+1e-8))
    return members.length?[{s,members}]:[]
  })
  let sphereWork=0,work=0
  orbit:for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
    if(++sphereWork>100000){result.complete=false;break orbit}
    const x=candidates[i],y=candidates[j]
    if(Math.abs(x.s.r-y.s.r)>1e-8||dist3(x.s.c,y.s.c)<=1e-8)continue
    for(const first of x.members)for(const second of y.members){
      if(++work>100000){result.complete=false;break orbit}
      if(first.id===second.id)continue
      const rx=rates.get(first.id)!,ry=rates.get(second.id)!
      const balance=Decimal.min(rx,ry).div(Decimal.max(rx,ry)).toNumber()
      const score=Math.min(carrierCoverage(x.s.id,first.element),carrierCoverage(y.s.id,second.element))**2*balance
      for(const c of [first,second]){const existing=scores.get(c.id)!;existing.symmetry=Math.max(existing.symmetry??0,score)
        record('symmetry',score,[x.s.id,y.s.id,...first.objectIds,...second.objectIds],c.element,'symmetry:'+c.id)}
    }
  }
  for(const c of spatial.cores){
    const own=scores.get(c.id)!,coreGain=ctx.laws.includes('core')?paintCoefficient(ctx,'core')*(own.core??0):0
    const extra=(ctx.laws.includes('symmetry')?paintCoefficient(ctx,'symmetry')*(own.symmetry??0):0)+(ctx.laws.includes('duality')?paintCoefficient(ctx,'duality')*(own.duality??0):0)
    result.source[c.id]=1+Math.min(caps[0],coreGain+extra)
  }
  const linkScore=(group:ConfluenceGroup,sources:string[])=>{
    const rings=group.rings??[],requirements=new Map<string,{center:number;color:ElementId}[]>()
    if(rings.length!==sources.length||!group.links?.length)return 0
    for(const link of group.links)for(const [id,other]of [[link.a,link.b],[link.b,link.a]]){
      const ring=spatial.circles?.find(c=>c.id===id),neighbor=spatial.circles?.find(c=>c.id===other),scene=sceneFor(id),geometry=scene&&paintLayer(scene,id)
      const neighborIndex=rings.indexOf(other),neighborCore=coreById.get(sources[neighborIndex])
      if(!ring||!neighbor||!scene||!geometry||!neighborCore)return 0
      const inside=link.points.find(p=>Math.abs(dist3(p,ring.c)-ring.r)<1e-8&&Math.abs(dot3(sub3(p,ring.c),ring.n))<1e-8&&dist3(p,neighbor.c)<neighbor.r-1e-8)
      if(!inside)return 0
      const list=requirements.get(id)??[];list.push({center:circleParameter(geometry,ring.c,ring.r,ring.n,inside),color:neighborCore.element});requirements.set(id,list)
    }
    const coverages:number[]=[]
    for(const [index,id]of rings.entries()){
      const c=spatial.circles!.find(c=>c.id===id)!,scene=sceneFor(id)!,geometry=paintLayer(scene,id)!,windows=requirements.get(id)??[],own=coreById.get(sources[index])!.element
      const bands=circlePaint(geometry,c.c,c.r,c.n)
      coverages.push(ringRemainder(bands,own,windows)*scene.dilution)
      for(const window of windows)coverages.push(allowed.has(window.color)?wrappedCoverage(bands,window.color,window.center,.25)*scene.dilution:0)
    }
    return Math.min(...coverages)**2
  }
  return {result,module:owner=>modules.get(owner),localSource:id=>local.get(id)??1,sourceValue,sourceGain:id=>result.source[id]??1,
    referenceGain:id=>references.get(id)??0,
    sourceRateMultiplier(group,id){
      if(group.route==='planar')return 1
      const carried=references.get(id)??0
      const common=[...scenes.values()].flatMap(scene=>scene.references).filter(ref=>group.spheres.every(domain=>domain.startsWith(ref.prefix)))
      const product=Math.max(0,...common.map(ref=>ref.gains[group.product]??0))
      return (1+Math.max(carried,product))/(1+carried)
    },
    fusionGain(group,sources,keep=false){
      if(group.route==='planar')return gm(sources.map(id=>(result.source[id]??1)/(local.get(id)??1)))
      const cs=sources.map(id=>coreById.get(id)),carrier=group.route==='linked'?group.rings??[]:group.spheres
      if(carrier.length!==sources.length||cs.some(c=>!c))return 1
      const weave=gm(carrier.map((id,i)=>carrierCoverage(id,cs[i]!.element,group.route==='linked'?group.points.find(p=>{
        const c=spatial.circles?.find(c=>c.id===id);return c&&Math.abs(dist3(p,c.c)-c.r)<1e-8&&Math.abs(dot3(sub3(p,c.c),c.n))<1e-8
      }):undefined)))**2
      const domain=gm(carrier.map(id=>carrierCoverage(id,group.product)))**2,link=group.route==='linked'?linkScore(group,sources):0
      const bonus=Math.min(caps[1],Math.max(...([['weave',weave],['domain',domain],['link',link]] as const).map(([law,score])=>ctx.laws.includes(law)?paintCoefficient(ctx,law)*score:0)))
      if(keep){result.fusion[group.key]=1+bonus
        for(const [law,score]of [['weave',weave],['domain',domain],['link',link]] as const)record(law,score,[...group.spheres,...group.rings??[],...cs.flatMap(c=>c!.objectIds)],group.product,law+':'+group.key)}
      return 1+bonus
    },
  }
}
