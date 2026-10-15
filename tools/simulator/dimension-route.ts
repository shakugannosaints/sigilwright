import '../../src/content'
import Decimal from 'break_eternity.js'
import {coatingController} from './coating-controller'
import {paintContext} from '../../src/core/paint/progression'
import {editPaint} from '../../src/core/paint/edit'
import {Game} from '../../src/core/economy/game'
import {R} from '../../src/core/registry'
import {deserialize,serialize} from '../../src/core/save/save'
import graduation from '../../src/content/migrations/graduation-v1.json'
import {addShape} from '../../src/core/sigil/ops'
import {emptyDoc,type ElementId} from '../../src/core/sigil/types'
import {addSpatial,updateSpatial} from '../../src/core/spatial/ops'
import {emptySpatialDoc,type SpatialSigilDoc,type SolidKind} from '../../src/core/spatial/types'
import {TERNARY_RECIPES} from '../../src/content/economy/dimension'
import {TERNARY_ELEMENTS} from '../../src/core/sigil/types'
import {emptyWorldLayout} from '../../src/core/spatial/worldTypes'
const check=(ok:unknown,why:string):void=>{if(!ok)throw new Error(why)}
export interface DimensionWait {research:string;level:number;seconds:number;bottleneck:string;cost:Record<string,string>;rates:Record<string,string>}
export function playDimensionRoute(optimized=false,route:'geometry'|'rings'|'furnaces'='geometry',options:{coating?:boolean;optional?:boolean;planarOnly?:boolean;onCheckpoint?:(chapter:number,g:Game)=>void;onMilestone?:(name:string,g:Game)=>void}={}) {
 const g=new Game(deserialize(JSON.stringify(graduation.state))),waits:DimensionWait[]=[],search:{phase:string;candidates:number;chosen:number;load:number;rate:string}[]=[]
 const milestones:{name:string;at:number;rates:Record<string,string>;solidCores:number;members:string[];slots:number;load:number;capacity:number}[]=[]
 const milestone=(name:string)=>{const w=g.worldAnalysis();milestones.push({name,at:g.state.life.playTime,rates:Object.fromEntries(R.resources.all().map(e=>[e.id,g.rate(e.id).toString()])),solidCores:w?.analysis.spatial?.cores.filter(c=>!!c.solid).length??0,members:w?.active??[],slots:g.slotsUsed(),load:w?.load??0,capacity:g.stats.get('dimension.worldCapacity')});options.onMilestone?.(name,g)}
 for(const id of Object.keys(g.state.familiars))g.state.familiars[id]=false;g.invalidate()
 const buy=(key:string)=>{const id=key.startsWith('r.')?key:'r.dimension.'+key;check(g.researchReady(id),key+' not ready');const cost=g.researchCost(id);if(optimized){let best=Infinity,weight=2;for(const w of [0,.25,.5,1,2,4,8,16,32]){g.setNodeCfg('gp-split',{n:6,w1:0,w2:w,w3:1,w4:1,w5:1,w6:1});const eta=g.timeToAfford(cost);if(eta<best){best=eta;weight=w}}g.setNodeCfg('gp-split',{n:6,w1:0,w2:weight,w3:1,w4:1,w5:1,w6:1})}const rows=Object.entries(cost).map(([e,n])=>({e,n,rate:g.rate(e),gap:n.sub(g.state.res[e]).max(0)}));let seconds=0,bottleneck='';for(const r of rows)if(r.gap.gt(0)){check(r.rate.gt(0),key+' missing '+r.e);const dt=r.gap.div(r.rate).toNumber();if(dt>seconds){seconds=dt;bottleneck=r.e}};check(Number.isFinite(seconds),key+' unbounded wait');if(seconds>0)g.tick(Math.ceil(seconds)+1,0);check(g.research(id),key+' payment failed');waits.push({research:key,level:g.researchLevel(id),seconds,bottleneck,cost:Object.fromEntries(rows.map(r=>[r.e,r.n.toString()])),rates:Object.fromEntries(rows.map(r=>[r.e,r.rate.toString()]))})}
 const colors=options.coating?coatingController(g,optimized,buy,options.onCheckpoint):undefined;colors?.stage(1);if(options.optional)colors?.inspectOptional(1);
 buy('entry');const practice=g.createSpatialPractice('Spatial learning')!;check(practice,'no practice');let doc=g.state.designs[practice].doc as SpatialSigilDoc;doc=updateSpatial(doc,doc.spatial.objects[1].id,{rx:Math.PI/2});check(g.saveDesign(practice,doc),'first save');g.tick(1);check(g.state.dimensionProgress.practices.orientation!==undefined,'no orientation');buy('spheres')
 const elements:ElementId[]=['fire','earth','water','wind','aether'],solids:SolidKind[]=['tetrahedron','cube','icosahedron','octahedron','dodecahedron'],leaves=new Map<string,number>()
 const native=(wide:boolean)=>['tri','square','hex','wind','pent'].map((p,index)=>{let d=emptyDoc(),radius=wide?.8:.18;if(p==='wind')for(let i=0;i<(wide?12:3);i++)d=addShape(d,'segment',{x1:0,y1:0,x2:radius*Math.cos(i*Math.PI*2/(wide?12:3)),y2:radius*Math.sin(i*Math.PI*2/(wide?12:3))}).doc;else d=addShape(d,p,{cx:0,cy:0,R:radius,rot:0}).doc;d=addShape(d,'circle',{cx:0,cy:0,r:radius}).doc;if(colors)d=colors.paint(d,elements[index]);const id=g.createDesign('Planar '+p+' circle',d);leaves.set(id,index);return id})
 const simple=native(false),wide=optimized?native(true):simple
 const source=(d:SpatialSigilDoc,did:string,c:{x:number;y:number;z:number},r:number,scale:number,axis=0)=>{
  d=addSpatial(d,'sphere',{...c,r});const ctx=paintContext(g.state),index=leaves.get(did)!,e=elements[index]
  if(ctx?.colors.includes(e)&&ctx.laws.includes('weave'))d=editPaint(d,[d.spatial.objects.at(-1)!.id],ctx,{color:e}) as SpatialSigilDoc
  const research=index<2?'solids':solids[index]
  if(!options.planarOnly&&g.hasResearch('r.dimension.'+research)){
   d=addSpatial(d,'solid',{...c,r,rx:axis===1?Math.PI/2:0,ry:axis===2?Math.PI/2:0},{solid:solids[index]})
   if(ctx?.colors.includes(e))d=editPaint(d,[d.spatial.objects.at(-1)!.id],ctx,{color:e}) as SpatialSigilDoc
   return d
  }
  return addSpatial(d,'planar',{...c,rx:axis===1?Math.PI/2:0,ry:axis===2?Math.PI/2:0,rz:0,scale,did:Number(did.slice(1))})
 }
 const pair=(a:number,b:number,x=0,r=.15,ids=simple,scale=.5)=>{let d=emptySpatialDoc();d=source(d,ids[a],{x:x+r,y:0,z:0},r,scale);return source(d,ids[b],{x,y:r,z:0},r,scale)}
 check(g.saveDesign(practice,pair(0,1)),'sphere save');g.notice(g.analysisFor(practice)!);buy('binaryGeometry');buy('planeOffset');colors?.stage(2);if(options.optional)colors?.inspectOptional(2,practice)
 const hub=g.state.spatialWorld.hub!;if(optimized)check(g.connect(hub,'out','gp-merge','in'),'joint outlet routing')
 const choose=(phase:string,candidates:SpatialSigilDoc[],product:ElementId)=>{let best=0,rate=new Decimal(-1),body=candidates[0];const failures:unknown[]=[];for(const [i,d]of candidates.entries()){if(!g.designToolsAvailable(d)){failures.push({i,permission:false});continue}if(!g.saveDesign(practice,d)){failures.push({i,saved:false});continue}const w=g.worldAnalysis();if(!w?.complete){failures.push({i,issues:w?.issues});continue}const n=g.rate(product);if(n.gt(rate)){best=i;rate=n;body=d}}check(rate.gt(0),'no candidate '+phase+' '+JSON.stringify({failures,rate:rate.toString(),fusions:g.worldAnalysis()?.hub.economy?.spatialFusions}));check(g.saveDesign(practice,body),'winner save');search.push({phase,candidates:candidates.length,chosen:best,load:g.worldAnalysis()!.load,rate:rate.toString()});g.tick(1)}
 choose('binary practice',optimized?[pair(0,1),...([.15,.25,.35] as const).map(r=>pair(0,1,0,r,wide,r*.85/.8))]:[pair(0,1)],'magma');check(g.state.dimensionProgress.practices.binary!==undefined,'no binary');buy('binary')
 const completePair=(r=.15,ids=simple,scale=.5)=>{let d=pair(0,3,-.45,r,ids,scale);for(const o of pair(1,2,.35,r,ids,scale).spatial.objects)d=addSpatial(d,o.kind,o.p,{solid:o.solid,paint:o.paint});return d}
 const pairs=optimized?[completePair(),completePair(.2,wide,.2),completePair(.25,wide,.25)]:[completePair()];choose('binary supply',pairs,'fireWind');check(g.rate('earthWater').gt(0),'no EW');g.tick(1);colors?.stage(3);milestone('binary');if(options.optional)colors?.inspectOptional(3,practice);buy('solids')
 if(options.planarOnly){
  let solid=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.12},{solid:'tetrahedron'});solid=addSpatial(solid,'sphere',{x:0,y:0,z:0,r:.12});check(g.saveDesign(practice,solid),'solid save');g.tick(1);check(g.state.dimensionProgress.practices.solid!==undefined,'no solid');g.saveDesign(practice,pairs[search.at(-1)!.chosen])
 }else{
  choose('first solid sources',[completePair(optimized?.25:.15,wide,optimized?.25:.5)],'fireWind');milestone('solid-entry')
  for(const key of ['octahedron','icosahedron','dodecahedron']){
   buy(key);check(g.saveDesign(practice,completePair(optimized?.25:.15,wide,optimized?.25:.5)),'solid source update');g.tick(1)
  }
  check(g.state.dimensionProgress.practices.solid!==undefined,'no solid')
 }
 if(colors&&optimized)buy('duality');colors?.stage(4);milestone('solid-sources');if(options.optional)colors?.inspectOptional(4,practice)
 if(route==='rings'){buy('link');colors?.stage(4)}buy('ternary');if(route==='furnaces')buy('ternaryDirect')
 const groups=[[0,1,2],[0,1,3],[0,2,3],[1,2,3]],span=route==='furnaces'?.12:.32,centers=[{x:span,y:span,z:span},{x:span,y:-span,z:-span},{x:-span,y:span,z:-span},{x:-span,y:-span,z:span}],modules=Array.from({length:4},()=>emptySpatialDoc()),r=optimized?(route==='furnaces'?.55:.22):.13
 for(const [i,els]of groups.entries())for(const [j,e]of els.entries()){const base=centers[i],c=route==='geometry'?{x:base.x+(j===0?r:0),y:base.y+(j===1?r:0),z:base.z+(j===2?r:0)}:{x:base.x+(j-1)*r*(route==='furnaces'?.12:optimized?1.02:1.2),y:base.y,z:base.z};modules[e]=source(modules[e],wide[e],c,r,optimized?r*.92/.8:.25,j===1?1:0);if(route==='rings')modules[e]=addSpatial(modules[e],'circle',{...c,r,rx:j===1?Math.PI/2:0,ry:0,rz:0})}
 if(colors&&route==='rings'){const dyed=colors.ringColors(modules);modules.splice(0,modules.length,...dyed)}
 if(route==='furnaces')for(let i=0;i<modules.length;i++)modules[i]={...modules[i],spatial:{...modules[i].spatial,objects:modules[i].spatial.objects.map(o=>o.kind==='sphere'?{...o,p:{...o.p,r:o.p.r*.94}}:o)}};
 const ether=source(emptySpatialDoc(),wide[4],{x:0,y:0,z:0},.27,.4),sourceNodes=g.state.blueprint.nodes.filter(n=>n.type==='sigil'&&n.cfg?.combined===1).filter((_,i)=>i%2===0).slice(0,5),ids=[...modules,ether].map((d,i)=>g.createDesign('World module '+i,d))
 check(sourceNodes.length===5,'missing graduate producers')
 // The original binary work remains a real producer, supplying later branches and refinements.
 g.setBlueprint({...g.state.blueprint,nodes:g.state.blueprint.nodes.map(n=>{const i=sourceNodes.findIndex(s=>s.id===n.id);return n.id==='gp-source-10'?{...n,design:practice}:i<0?n:{...n,design:ids[i]}})})
 check(!g.replaceWorldLayout({...emptyWorldLayout(),hub:g.state.spatialWorld.hub}),'clear layout')
 // Keep the binary farm independent of the new world's fusion allocation.
 // Its saved work and running blueprint instance continue supplying branch bills.
 for(const n of sourceNodes)check(!g.deployWorldNode(n.id),'module deployment')
 check(g.state.blueprint.links.some(l=>l.from===g.state.spatialWorld.hub&&l.to==='gp-merge')||g.connect(g.state.spatialWorld.hub!,'out','gp-merge','in'),'final joint routing')
 check(g.worldAnalysis()!.complete,'world incomplete '+JSON.stringify(g.worldAnalysis()?.issues))
 while(g.worldAnalysis()!.load>g.stats.get('dimension.worldCapacity')&&!g.researchMaxed('r.dimension.worldCapacity'))buy('worldCapacity')
 if(route==='furnaces'){
  const internal=g.addNode('merger',0,0,undefined,{separate:0})!,router=g.addNode('splitter',0,0,undefined,{n:5,w1:1,w2:1,w3:1,w4:1,w5:optimized?0:1})!,merge=g.addNode('merger',0,0,undefined,{separate:0})!
  for(const node of sourceNodes){g.disconnect(g.state.blueprint.links.filter(l=>l.from===node.id).map(l=>l.id));check(g.connect(node.id,'out',internal,'in'),'internal furnace source')}
  check(g.connect(internal,'out',router,'in'),'furnace routing input')
  for(const [i,e]of TERNARY_ELEMENTS.entries()){const recipe=TERNARY_RECIPES.findIndex(r=>r.product===e&&r.ingredients.length===3),f=g.addNode('fusion3',0,0,undefined,{recipe})!;check(g.connect(router,'o'+(i+1),f,'in'),'furnace source');check(g.connect(f,'out',merge,'in'),'furnace output')}
  check(g.connect(router,'o5',merge,'in'),'retained raw supply');check(g.connect(merge,'out','gp-merge','in'),'preserved bank')
 }
 g.tick(1);g.tick(1);check(g.state.dimensionProgress.practices.ternary!==undefined,'no ternary');colors?.stage(5);milestone('ternary');if(options.optional)colors?.inspectOptional(5,practice)
 buy('compound');colors?.stage(6)
 // Reuse the paid, running source modules through finite spatial references, freeing two instance slots.
 const assemblies=[[0,1],[2,3]],released=[sourceNodes[1].id,sourceNodes[3].id]
 for(const [i,indices]of assemblies.entries()){
  let body=emptySpatialDoc();for(const j of indices)body=addSpatial(body,'reference',{x:0,y:0,z:0,scale:1,did:Number(ids[j].slice(1))})
  const design=g.createDesign('World assembly '+i,body),target=sourceNodes[i*2].id
  g.setBlueprint({...g.state.blueprint,nodes:g.state.blueprint.nodes.map(n=>n.id===target?{...n,design}:n)})
 }
 for(const id of released)check(g.setGeneratorEnabled(id,false),'release consolidated source')
 check(!g.replaceWorldLayout({...g.state.spatialWorld,placements:g.state.spatialWorld.placements.filter(p=>!released.includes(p.node))}),'consolidated layout')
 const amplifier=g.state.blueprint.nodes.find(n=>n.id==='gp-amp-10')!,tail=g.state.blueprint.links.find(l=>l.to==='gp-split')!
 g.disconnect([tail.id]);let from=tail.from,port=tail.fromPort
 for(let i=0;i<(route==='furnaces'?1:2);i++){
  const node=g.addNode('sigil',0,0,amplifier.design,{separate:0,...amplifier.cfg})!;check(node,'assembly amplifier');check(g.connect(from,port,node,'in'),'assembly amplification');from=node;port='out'
 }
 check(g.connect(from,port,tail.to,tail.toPort),'restore funding output')
 if(route==='furnaces'){
  buy('support');const design=g.createDesign('Support shell',addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.999})),node=released[0]
  g.setBlueprint({...g.state.blueprint,nodes:g.state.blueprint.nodes.map(n=>n.id===node?{...n,design,cfg:{combined:1}}:n)})
  check(g.setGeneratorEnabled(node,true),'support slot');check(!g.replaceWorldLayout({...g.state.spatialWorld,placements:[...g.state.spatialWorld.placements,{node,pose:{x:0,y:0,z:0,scale:1},role:'support'}]}),'furnace support')
 }
 g.tick(1);milestone('compound');if(options.optional)colors?.inspectOptional(6,practice)
 if(R.research.must('r.dimension.worldCore').requires.includes('r.dimension.support')&&!g.hasResearch('r.dimension.support'))buy('support');buy('worldCore');const core=g.ensureWorldCore()!,last=g.state.blueprint.links.find(l=>l.to==='gp-split')!;check(last,'missing existing chain');g.disconnect([last.id]);check(g.connect(last.from,last.fromPort,core,'in'),'core input');check(g.connect(core,'out',last.to,last.toPort),'keep existing supply');g.setNodeCfg(core,{externalOpen:0});g.tick(60,0);check(g.state.flags['dimension.ending']===1,'no ending '+JSON.stringify(g.flow.nodes.get(core)?.info));
 const optional:DimensionWait[]=[];if(optimized&&!options.coating&&options.optional){let materials=g.state.designs[ids[0]].doc as SpatialSigilDoc;for(const [els,y]of [[[0,3],.5],[[1,2],-.65]] as const)for(const [j,e]of els.entries())materials=source(materials,wide[e],{x:j===0?.15:0,y:y+(j===1?.15:0),z:0},.15,.15*.85/.8);check(g.saveDesign(ids[0],materials),'retained material save');check(g.rate('fireWind').gt(0)&&g.rate('earthWater').gt(0),'retained materials');const before=waits.length;for(const key of ['intersections','planeConstruct','octahedron','icosahedron','dodecahedron','duality','support','supportSolid','planeFree','ternaryDirect','ternaryMixed','array','symmetry','depth'])if(!g.researchMaxed('r.dimension.'+key))buy(key);for(const key of ['capacity','worldCapacity'])while(!g.researchMaxed('r.dimension.'+key))buy(key);optional.push(...waits.splice(before))}
 milestone('ending')
 return {game:g,report:{optimized,route,coating:!!colors,planarOnly:!!options.planarOnly,milestones,colorCheckpoints:colors?.snapshots,coatingOptional:colors?.optional,scope:'Fixed ordinary graduation, zero initial wallet; real research payments and production; running binary work retained; native source growth and finite spatial consolidation; construction time excluded.',waits,optional,search,maximumWait:Math.max(...waits.map(r=>r.seconds)),maximumOptionalWait:Math.max(0,...optional.map(r=>r.seconds),...colors?.optional.map(r=>r.seconds)??[]),economicWait:waits.reduce((a,b)=>a+b.seconds,0),slots:g.slotsUsed(),slotBudget:g.slotsMax(),worldLoad:g.worldAnalysis()!.load,worldCapacity:g.stats.get('dimension.worldCapacity'),complete:g.state.flags['dimension.ending']===1,practices:g.state.dimensionProgress.practices,save:serialize(g.state)}}
}
