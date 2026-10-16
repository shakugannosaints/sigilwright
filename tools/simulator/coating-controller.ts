import { Game } from '../../src/core/economy/game'
import { deserialize, serialize } from '../../src/core/save/save'
import { R } from '../../src/core/registry'
import { elementBases } from '../../src/core/elements'
import { paintContext } from '../../src/core/paint/progression'
import { measurePaint } from '../../src/core/paint/geometry'
import { editPaint } from '../../src/core/paint/edit'
import { paintInterval } from '../../src/core/paint/profile'
import { center3,dist3,dot3,inverseRotate3,rotate3,sub3,v3 } from '../../src/core/spatial/math'
import { closedCircle,relateClosedCurves } from '../../src/core/spatial/topology'
import type { SigilDoc,ElementId } from '../../src/core/sigil/types'
import type { SpatialSigilDoc } from '../../src/core/spatial/types'
import { emptySpatialDoc } from '../../src/core/spatial/types'
import { addSpatial } from '../../src/core/spatial/ops'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'

export function coatingController(g:Game,optimized:boolean,buy:(id:string)=>void,onCheckpoint?:(chapter:number,g:Game)=>void) {
 const snapshots:{chapter:number;research:string[];rates:Record<string,string>;quota:number}[]=[],optional:{research:string;chapter:number;level:number;seconds:number;cost:Record<string,string>}[]=[],seen=new Set<string>()
 const purchase=(id:string)=>{if(g.researchReady(id)&&!g.researchMaxed(id))buy(id)}
 const upgrade=(law:string,n:number)=>{const id='r.coating.refine.'+law;while(g.researchLevel(id)<n&&g.researchReady(id))buy(id)}
 const paint=(doc:SigilDoc,e:ElementId):SigilDoc=>{
   const ctx=paintContext(g.state);if(!ctx?.colors.includes(e))return doc
   const all=editPaint(doc,doc.shapes.map(s=>s.id),ctx,{color:e})
   if(!optimized)return editPaint(all,['$boundary'],ctx,{color:e})
   const coreOnly=editPaint({...doc,shapes:doc.shapes.map(s=>({...s,paint:undefined}))},doc.shapes.filter(s=>s.prim!=='circle').map(s=>s.id),ctx,{color:e})
   // Compare legally authored alternatives using the same full-instance budget, rather than granting a free palette.
   const candidates=[coreOnly,all,editPaint(all,['$boundary'],ctx,{color:e})]
   return candidates.reduce((best,d)=>g.economicForDoc(d)?.output[e].gt(g.economicForDoc(best)?.output[e]??0)?d:best,candidates[0])
 }
 const stage=(chapter:number)=>{
   if(chapter===1){purchase('r.coating.entry');for(const e of ['earth','water','wind','aether'])purchase('r.coating.color.'+e);purchase('r.coating.law.reference')}
   purchase('r.coating.law.ampCapacity');if(chapter>=2)purchase('r.coating.law.ampFollow')
   if(optimized&&chapter>=2){purchase('r.coating.law.weave');purchase('r.coating.law.domain')}
   if(optimized&&chapter>=3)purchase('r.coating.law.symmetry')
   if(g.hasResearch('r.dimension.link'))purchase('r.coating.law.link')
   if(g.hasResearch('r.dimension.duality'))purchase('r.coating.law.duality')
   if(optimized){upgrade('core',Math.min(8,chapter*2));if(chapter>=3)upgrade('symmetry',Math.min(8,chapter*2));if(g.hasResearch('r.coating.law.link'))upgrade('link',Math.min(8,chapter*2));while(g.researchReady('r.coating.capacity'))purchase('r.coating.capacity')}
   if(optimized){upgrade('ampCapacity',chapter*2);if(chapter>=2)upgrade('ampFollow',chapter*2)}
   for(const did of new Set(g.state.blueprint.nodes.filter(n=>n.type==='sigil'&&n.id.startsWith('gp-amp-')).map(n=>n.design!))){
     const design=g.state.designs[did],ctx=paintContext(g.state),a=g.analysisFor(did)
     if(!design||!ctx||a?.kind!=='amplifier')continue
     const rings=[...a.features.circles].sort((x,y)=>x.r-y.r).slice(0,3)
     let doc=design.doc
     for(const [i,c] of rings.entries())doc=editPaint(doc,[c.id],ctx,{color:i===2&&ctx.laws.includes('ampFollow')?'water':'fire'})
     if(!g.saveDesign(did,doc))throw new Error('Amplifier coloring save')
   }
   snapshots.push({chapter,research:g.state.research.filter(id=>id.startsWith('r.coating.')),rates:Object.fromEntries(R.resources.all().map(e=>[e.id,g.rate(e.id).toString()])),quota:paintContext(g.state)?.budget??0})
   onCheckpoint?.(chapter,g)
 }
 const inspectOptional=(chapter:number,practice?:string)=>{
   // Every optional bill is tested at its first legal stage, on a separate paid fork of this checkpoint.
   const main=new Set(['entry','spheres','binary','solids','ternary','compound','worldCore'].map(s=>'r.dimension.'+s))
   for(const r of R.research.all().filter(r=>(r.id.startsWith('r.coating.')||r.campaign==='dimension'&&!main.has(r.id))&&(r.chapter??1)<=chapter)){
     if((r.levels??1)===1&&seen.has(r.id+':1'))continue
     const q=new Game(deserialize(serialize(g.state)))
     q.reuseAnalysisCaches(g)
     const retainBinary=()=>{
       const leaves=['tri','square','hex','wind'].map(p=>q.state.designOrder.find(id=>q.state.designs[id].name==='Planar '+p+' circle')!)
       let d=emptySpatialDoc()
       for(const [a,b,x]of [[0,3,-.45],[1,2,.35]])for(const [j,e]of [a,b].entries()){
         const c={x:x+(j===0?.25:0),y:j===1?.25:0,z:0};d=addSpatial(d,'sphere',{...c,r:.25});d=addSpatial(d,'planar',{...c,scale:.25,did:Number(leaves[e].slice(1))})
       }
       const did=q.createDesign('Optional retained binary supply',d),node=q.state.blueprint.nodes.find(n=>n.type==='sigil'&&n.cfg?.combined===1&&!q.state.spatialWorld.placements.some(p=>p.node===n.id))!
       q.setBlueprint({...q.state.blueprint,nodes:q.state.blueprint.nodes.map(n=>n.id===node.id?{...n,design:did}:n)})
     }
     const missingBinary=(bill:ReturnType<Game['researchCost']>)=>Object.entries(bill).some(([e,n])=>['fireWind','earthWater'].includes(e)&&q.state.res[e].lt(n)&&!q.rate(e).gt(0))
     const pending:string[]=[]
     const prepare=(id:string):boolean=>{if(q.hasResearch(id)||pending.includes(id))return true;const d=R.research.must(id);if(main.has(id)||d.requiresPractice&&q.state.dimensionProgress.practices[d.requiresPractice]===undefined||(d.chapter??1)>chapter)return false;if(!d.requires.every(prepare))return false;pending.push(id);return true}
     if(!r.requires.every(prepare))continue
     if(optimized)q.setNodeCfg('gp-split',{n:6,w1:0,w2:32,w3:1,w4:1,w5:1,w6:1})
     for(const id of pending){const bill=q.researchCost(id);if(missingBinary(bill))retainBinary();const seconds=q.timeToAfford(bill);if(!Number.isFinite(seconds))throw new Error('Branch material '+id);if(seconds>0)q.tick(Math.ceil(seconds)+1,0);if(!q.research(id))throw new Error('Branch payment '+id)}
     while(q.researchReady(r.id)){
       const level=q.researchLevel(r.id)+1,key=r.id+':'+level
       const bill=q.researchCost(r.id);let seconds=q.timeToAfford(bill)
       if(!Number.isFinite(seconds)&&Object.keys(bill).some(e=>['fireWind','earthWater'].includes(e))){
         // Keep earlier materials producible after moving the main layout to ternary supply.
         // This is a real temporary deployment using an existing external producer's slot.
         retainBinary()
         seconds=q.timeToAfford(bill)
       }
       if(!Number.isFinite(seconds)&&practice&&Object.keys(bill).includes('steam')){
         let d=emptyDoc();for(const [i,prim]of ['tri','hex'].entries()){d=addShape(d,prim,{cx:(i-.5)*.72,cy:0,R:.12,rot:0}).doc;d=addShape(d,'circle',{cx:(i-.5)*.4,cy:0,r:.4}).doc}
         const did=q.createDesign('Optional supply check',d),spatial=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:1,did:Number(did.slice(1))})
         if(!q.saveDesign(practice,spatial))throw new Error('Optional supply placement')
         const hub=q.state.spatialWorld.hub!;if(!q.state.blueprint.links.some(l=>l.from===hub&&l.to==='gp-merge'))q.connect(hub,'out','gp-merge','in')
         seconds=q.timeToAfford(bill)
       }
       if(optimized){let weight=2;seconds=Infinity;for(const w of [0,.25,.5,1,2,4,8,16,32]){q.setNodeCfg('gp-split',{n:6,w1:0,w2:w,w3:1,w4:1,w5:1,w6:1});const dt=q.timeToAfford(bill);if(dt<seconds){seconds=dt;weight=w}}q.setNodeCfg('gp-split',{n:6,w1:0,w2:weight,w3:1,w4:1,w5:1,w6:1})}
       if(!Number.isFinite(seconds)){
         const evidence=Object.fromEntries(Object.entries(bill).map(([e,n])=>[e,{cost:n.toString(),stock:q.state.res[e].toString(),rate:q.rate(e).toString(),original:g.rate(e).toString()}]))
         throw new Error('Unavailable optional material: '+key+' '+JSON.stringify(evidence))
       }
       if(seconds>0)q.tick(Math.ceil(seconds)+1,0)
       if(!q.research(r.id))throw new Error('Optional payment failed: '+key)
       if(!seen.has(key))optional.push({research:r.id,chapter,level,seconds,cost:Object.fromEntries(Object.entries(bill).map(([e,n])=>[e,n.toString()]))});seen.add(key)
     }
   }
 }
 const ringColors=(modules:SpatialSigilDoc[]):SpatialSigilDoc[]=>{
   const ctx=paintContext(g.state);if(!ctx||!optimized)return modules
   const rings=modules.flatMap((doc,index)=>doc.spatial.objects.filter(o=>o.kind==='circle').map(o=>({index,o,e:['fire','earth','water','wind'][index] as ElementId,geometry:{c:center3(o.p),r:o.p.r,n:rotate3(v3(0,0,1),o.p)}})))
   return modules.map((doc,index)=>({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>{
     if(o.kind!=='circle')return o
     const a=rings.find(r=>r.index===index&&r.o.id===o.id)!,neighbors=rings.filter(b=>b!==a&&b.e!==a.e).map(b=>({b,link:relateClosedCurves(closedCircle('a',a.geometry),closedCircle('b',b.geometry))})).filter(r=>r.link.kind==='linked').sort((x,y)=>y.link.stability-x.link.stability).slice(0,2)
     let bands=paintInterval(undefined,0,1,a.e)
     for(const {b,link}of neighbors){const p=link.points.find(p=>Math.abs(dist3(p,a.geometry.c)-a.geometry.r)<1e-8&&Math.abs(dot3(sub3(p,a.geometry.c),a.geometry.n))<1e-8&&dist3(p,b.geometry.c)<b.geometry.r-1e-8);if(!p)continue;const local=inverseRotate3(sub3(p,a.geometry.c),o.p),t=((Math.atan2(local.y,local.x)/(2*Math.PI))%1+1)%1;let lo=t-.125,hi=t+.125;if(lo<0){bands=paintInterval(bands,1+lo,1,b.e);lo=0}if(hi>1){bands=paintInterval(bands,0,hi-1,b.e);hi=1}bands=paintInterval(bands,lo,hi,b.e)}
     return {...o,paint:bands}
   })}}))
 }
 return {stage,paint,ringColors,inspectOptional,snapshots,optional,measure:(d:SigilDoc)=>measurePaint(d,did=>g.state.designs['d'+did]?.doc),palette:(e:ElementId)=>elementBases(e)}
}
