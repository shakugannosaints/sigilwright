import '../../src/content'
import Decimal from 'break_eternity.js'
import {Game} from '../../src/core/economy/game'
import {R} from '../../src/core/registry'
import {deserialize,serialize} from '../../src/core/save/save'
import {emptyWorldLayout} from '../../src/core/spatial/worldTypes'
import {emptySpatialDoc} from '../../src/core/spatial/types'
import {addSpatial} from '../../src/core/spatial/ops'
import {paintContext} from '../../src/core/paint/progression'
import {editPaint} from '../../src/core/paint/edit'
import {coatingController} from './coating-controller'
import type {ElementId} from '../../src/core/sigil/types'
import {TERNARY_RECIPES} from '../../src/content/economy/dimension'
import graduation from '../../src/content/migrations/graduation-v1.json'

/** Fixed paid inventory, graph and poses. Only authored source/paint choices
 * change; quotations remain the registry's fixed bills. No research is granted. */
export function compareGrowthMilestone(name:string,g:Game){
 const snapshot=serialize(g.state),fork=()=>new Game(deserialize(snapshot))
 const plain=fork(),planar=fork(),elements:ElementId[]=['fire','earth','water','wind','aether']
 const kinds=['tetrahedron','cube','icosahedron','octahedron','dodecahedron']
 const leafNames=['tri','square','hex','wind','pent']
 const leaves=leafNames.map(p=>g.state.designOrder.filter(id=>g.state.designs[id].name==='Planar '+p+' circle').at(-1)!)
 for(const id of g.state.designOrder){
  const d=g.state.designs[id].doc
  const unpainted={...d,paint:undefined,shapes:d.shapes.map(s=>({...s,paint:undefined})),...(d.spatial?{spatial:{...d.spatial,objects:d.spatial.objects.map(o=>({...o,paint:undefined}))}}:{})}
  plain.state.designs[id]={...plain.state.designs[id],doc:unpainted}
  if(d.spatial)planar.state.designs[id]={...planar.state.designs[id],doc:{...d,spatial:{...d.spatial,objects:d.spatial.objects.map(o=>{
   if(o.kind!=='solid'||!o.solid||!leaves[kinds.indexOf(o.solid)])return o
   const {r,...p}=o.p,index=kinds.indexOf(o.solid)
   return {...o,kind:'planar' as const,solid:undefined,paint:undefined,p:{...p,scale:r/.8,did:Number(leaves[index].slice(1))}}
  })}}}
 }
 plain.invalidate();planar.invalidate()
 const currencies=['fireWind','earthWater','fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind','aether']
 const next=name==='binary'?'solids':name==='solid-sources'?'ternary':name==='ternary'?'compound':name==='compound'?'worldCore':undefined
 const row=(q:Game)=>{
  const rates=Object.fromEntries(currencies.map(e=>[e,q.rate(e).toString()])),worldComplete=q.worldAnalysis()?.complete
  let seconds=Infinity,weight=0
  if(next)for(const w of [0,.25,.5,1,2,4,8,16,32]){
   q.setNodeCfg('gp-split',{n:6,w1:0,w2:w,w3:1,w4:1,w5:1,w6:1})
   const t=Object.entries(q.researchCost('r.dimension.'+next)).reduce((n,[e,c])=>c.gt(0)?Math.max(n,q.rate(e).gt(0)?c.div(q.rate(e)).toNumber():Infinity):n,0)
   if(t<seconds){seconds=t;weight=w}
  }
  return {rates,worldComplete,slots:q.slotsUsed(),...(next?{nextBill:next,grossFundingSeconds:seconds,altarWeight:weight}:{})}
 }
 const inventory=(q:Game)=>JSON.stringify([q.state.research,q.state.researchLv,q.state.upgrades,q.state.res,q.state.blueprint,q.state.spatialWorld.placements])
 if(inventory(g)!==inventory(plain)||inventory(g)!==inventory(planar))throw new Error('Growth comparison changed paid investment or graph')
 return {name,samePaidInvestment:true,sameGraphAndPoses:true,actual:row(fork()),unpainted:row(plain),planarSources:row(planar),sourceElements:elements}
}

/** Same paid inventory, rights and levels. Only source size, segmentation and paint allocation differ. */
export function compareCheckpoint(chapter:number,g:Game){
 if(![3,5,6].includes(chapter))return
 const q=new Game(deserialize(serialize(g.state))),before=JSON.stringify([q.state.research,q.state.researchLv,q.state.upgrades,q.state.res]),edits:{id:string;before:number;after:number}[]=[]
 for(const id of q.state.designOrder){const d=q.state.designs[id];if(d.name.startsWith('Planar ')&&d.name.endsWith(' circle')){
   const e=q.analysisFor(id)?.cores.find(c=>c.core.kind!=='sub')?.core.element;if(!e)continue
   let spoke=0
   const color=paintContext(q.state)!,doc={...d.doc,paint:undefined,shapes:d.doc.shapes.filter(s=>s.prim!=='segment'||!d.name.includes('wind')||spoke++%4===0).map(s=>({...s,
     p:{...s.p,...(s.prim==='segment'?{x2:s.p.x2*.225,y2:s.p.y2*.225}:{...('R'in s.p?{R:.18}:{}),...('r'in s.p?{r:.18}:{})})},paint:undefined}))}
   const uniform=editPaint(editPaint(doc,doc.shapes.map(s=>s.id),color,{color:e}),['$boundary'],color,{color:e})
   const previous=q.economicForDesign(id)!.total.toNumber()
   if(!q.saveDesign(id,uniform))throw new Error('Checkpoint could not save '+id)
   edits.push({id,before:previous,after:q.economicForDesign(id)!.total.toNumber()})
 }}
 for(const id of q.state.designOrder){const d=q.state.designs[id];if(d.doc.dimension===3)q.saveDesign(id,{...d.doc,spatial:{...d.doc.spatial!,objects:d.doc.spatial!.objects.map(o=>o.kind==='circle'?{...o,paint:o.paint?.length?[{from:0,to:1,color:o.paint.find(b=>b.to-b.from>.25)?.color??o.paint[0].color,strength:1}]:undefined}:o)}})}
 q.setNodeCfg('gp-split',Object.fromEntries(Object.entries(graduation.state.blueprint.nodes.find(n=>n.id==='gp-split')!.cfg!).filter(([,value])=>value!==undefined)) as Record<string,number>)
 if(before!==JSON.stringify([q.state.research,q.state.researchLv,q.state.upgrades,q.state.res]))throw new Error('Checkpoint changed paid investment')
 const elements=chapter===3?['fireWind','earthWater']:['fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind']
 return {chapter,sameResearch:true,sameWallet:true,edits,slots:[g.slotsUsed(),q.slotsUsed()],budget:[g.slotsMax(),q.slotsMax()],capacity:[g.stats.get('dimension.worldCapacity'),q.stats.get('dimension.worldCapacity')],
   elements:Object.fromEntries(elements.map(e=>[e,{optimized:g.rate(e).toString(),simple:q.rate(e).toString(),ratio:g.rate(e).div(q.rate(e)).toNumber(),
    nativeRatio:g.worldAnalysis()!.hub.economy!.output[e as ElementId].div(q.worldAnalysis()!.hub.economy!.output[e as ElementId]).toNumber()}]))}
}

/** Real generators and furnace consumption before any optional amplification, within a single-slot budget. */
export function compareProductionChains(snapshot:string){
 const seed=new Game(deserialize(snapshot)),payments:{research:string;seconds:number}[]=[]
 seed.setNodeCfg('gp-split',{n:6,w1:0,w2:32,w3:1,w4:1,w5:1,w6:1})
 const ensureBinary=()=>{
  const leaves=['tri','square','hex','wind'].map(p=>seed.state.designOrder.find(id=>seed.state.designs[id].name==='Planar '+p+' circle')!)
  let doc=emptySpatialDoc();for(const [a,b,x]of [[0,3,-.4],[1,2,.25]])for(const [j,e]of [a,b].entries()){
   const c={x:x+(j===0?.25:0),y:j===1?.25:0,z:0};doc=addSpatial(doc,'sphere',{...c,r:.25});doc=addSpatial(doc,'planar',{...c,scale:.25,did:Number(leaves[e].slice(1))})}
  const did=seed.createDesign('Retained comparison funding',doc),node=seed.state.blueprint.nodes.find(n=>n.type==='sigil'&&n.cfg?.combined===1&&!seed.state.spatialWorld.placements.some(p=>p.node===n.id))!
  seed.setBlueprint({...seed.state.blueprint,nodes:seed.state.blueprint.nodes.map(n=>n.id===node.id?{...n,design:did}:n)})
 }
 for(const id of ['r.dimension.ternaryDirect','r.dimension.link','r.coating.law.link'])if(!seed.hasResearch(id)){
  const bill=seed.researchCost(id);if(Object.entries(bill).some(([e,n])=>['fireWind','earthWater'].includes(e)&&seed.state.res[e].lt(n)&&!seed.rate(e).gt(0)))ensureBinary()
  const seconds=seed.timeToAfford(bill);if(!Number.isFinite(seconds))throw new Error('Comparison lacks legal supply for '+id+' '+JSON.stringify(Object.fromEntries(Object.entries(bill).map(([e,n])=>[e,{cost:n.toString(),stock:seed.state.res[e].toString(),rate:seed.rate(e).toString()}]))))
  if(seconds>0)seed.tick(Math.ceil(seconds)+1,0);if(!seed.research(id))throw new Error('Comparison licence payment '+id);payments.push({research:id,seconds})
 }
 const rights=serialize(seed.state),leaves=['tri','square','hex'].map(p=>seed.state.designOrder.find(id=>seed.state.designs[id].name==='Planar '+p+' circle')!)
 const elements:ElementId[]=['fire','earth','water']
 const nativeRates=leaves.map((design,i)=>{
  const node={id:'calibration',type:'sigil',design,x:0,y:0,cfg:{combined:1}},env=seed.nodeEnv(node,null);env.ley=1
  return new Decimal(R.nodes.must('sigil').solve(node,{},env).out.out[elements[i]])
 }),minimum=nativeRates.reduce((a,b)=>Decimal.min(a,b)),scales=nativeRates.map(n=>minimum.div(n).sqrt().mul(.1).toNumber())
 const run=(route:'geometry'|'rings'|'furnaces',painted:boolean)=>{
  const g=new Game(deserialize(rights));g.state.spatialWorld=emptyWorldLayout()
  if(!painted){g.state.research=g.state.research.filter(id=>!id.startsWith('r.coating.'));g.invalidate()}
  let doc=emptySpatialDoc(),r=.2
  const centers=route==='geometry'?[{x:r,y:0,z:0},{x:0,y:r,z:0},{x:0,y:0,z:r}]:[0,1,2].map(i=>({x:(i-1)*(route==='rings'?.24:.5),y:0,z:0}))
  for(let i=0;i<3;i++){
   const c=centers[i];doc=addSpatial(doc,'sphere',{...c,r});const ctx=paintContext(g.state)
   if(painted&&ctx)doc=editPaint(doc,[doc.spatial.objects.at(-1)!.id],ctx,{color:elements[i]}) as typeof doc
   doc=addSpatial(doc,'planar',{...c,scale:scales[i],rx:i===1?Math.PI/2:0,did:Number(leaves[i].slice(1))})
   doc=addSpatial(doc,'circle',{...c,r,rx:route!=='furnaces'&&i===1?Math.PI/2:0})
  }
  if(painted&&route==='rings'){
    // The controller matches colors to actual inward witnesses on the connected analytic chain.
    const parts=elements.map((_,i)=>({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.slice(i*3,i*3+3)}}))
    const dyed=coatingController(g,true,()=>{throw new Error('Comparison cannot buy research')}).ringColors(parts)
    doc={...doc,spatial:{...doc.spatial,objects:dyed.flatMap(d=>d.spatial.objects)}}
  }
  const design=g.createDesign('Fixed production comparison',doc),source={id:'fixed-source',type:'sigil',design,x:0,y:0,cfg:{combined:1}}
  const fusion={id:'fixed-furnace',type:'fusion3',x:0,y:0,cfg:{recipe:TERNARY_RECIPES.findIndex(r=>r.product==='fireEarthWater'&&r.ingredients.length===3)}}
  const chain=[source,...(route==='furnaces'?[fusion]:[])]
  const links=chain.slice(1).map((n,i)=>({id:'fixed-link-'+i,from:chain[i].id,fromPort:'out',to:n.id,toPort:'in'}))
  g.setBlueprint({...g.state.blueprint,nodes:chain,links})
  const input=g.flow.nodes.get(source.id)!.out.out,out=g.flow.nodes.get(chain.at(-1)!.id)!.out.out,unit=g.nodeEnv(source,null).unit
  return {route,painted,sourceInputs:Object.fromEntries(elements.map(e=>[e,new Decimal(input[e]).mul(unit).toString()])),output:new Decimal(out.fireEarthWater).mul(unit).toString(),
   slots:g.slotsUsed(),load:g.analyzeDoc(doc).load,paintUsed:g.economicForDoc(doc)?.paint?.used??0,remaining:Object.fromEntries(elements.map(e=>[e,new Decimal(out[e]).mul(unit).toString()])),complete:g.economicForDoc(doc)?.spatialComplete}
 }
 return {payments,cases:[false,true].map(painted=>{const rows=(['geometry','rings','furnaces']as const).map(r=>run(r,painted)),furnace=new Decimal(rows[2].output)
  return {painted,rows,geometryToFurnace:new Decimal(rows[0].output).div(furnace).toNumber(),ringsToFurnace:new Decimal(rows[1].output).div(furnace).toNumber()}})}
}
