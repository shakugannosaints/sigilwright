import {expect,it} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import graduation from '../src/content/migrations/graduation-v1.json'
import {deserialize} from '../src/core/save/save'
import {addSpatial,updateSpatial} from '../src/core/spatial/ops'
import {emptySpatialDoc} from '../src/core/spatial/types'
import {addShape} from '../src/core/sigil/ops'
import {emptyDoc} from '../src/core/sigil/types'
import {buildWorldRoute} from './fixtures/worldRoutes'
import {mkdirSync,writeFileSync} from 'node:fs'
it('completes six chapters with real practices and real bills from an ordinary graduation save',()=>{
 const g=new Game(deserialize(JSON.stringify(graduation.state))),waits:{research:string;seconds:number}[]=[]
 for(const id of Object.keys(g.state.familiars))g.state.familiars[id]=false;g.invalidate()
 const buy=(key:string)=>{const id='r.dimension.'+key;expect(g.researchReady(id),key+' readiness').toBe(true);let wait=0;for(const [e,n]of Object.entries(g.researchCost(id))){const gap=n.sub(g.state.res[e]);if(gap.gt(0)){const rate=g.rate(e);expect(rate.gt(0),key+' supply '+e).toBe(true);wait=Math.max(wait,gap.div(rate).toNumber())}}expect(Number.isFinite(wait)).toBe(true);if(wait>0)g.tick(Math.ceil(wait*1.02)+1,0);expect(g.research(id),key+' actual payment').toBe(true);waits.push({research:key,seconds:wait})}
 buy('entry');const practice=g.createSpatialPractice('learning copy')!;expect(practice).toBeTruthy();let doc=g.state.designs[practice].doc as ReturnType<typeof emptySpatialDoc>;doc=updateSpatial(doc,doc.spatial.objects[1].id,{rx:Math.PI/2});expect(g.saveDesign(practice,doc)).toBe(true);g.tick(1);expect(g.state.dimensionProgress.practices.orientation).toBeDefined()
 buy('spheres');buy('binaryGeometry');buy('planeOffset')
 const prims=['tri','square','hex'],basic=prims.map(p=>g.createDesign(p,addShape(emptyDoc(),p,{cx:0,cy:0,R:.18,rot:0}).doc));let wind=emptyDoc();for(let i=0;i<3;i++)wind=addShape(wind,'segment',{x1:0,y1:0,x2:.18*Math.cos(i*Math.PI*2/3),y2:.18*Math.sin(i*Math.PI*2/3)}).doc;basic.push(g.createDesign('wind',wind))
 const pair=(a:number,b:number,x=0)=>{let d=emptySpatialDoc();for(const [i,did]of [basic[a],basic[b]].entries()){const c={x:x+(i===0?.15:0),y:i===1?.15:0,z:0};d=addSpatial(d,'sphere',{...c,r:.15});d=addSpatial(d,'planar',{...c,rx:0,ry:0,rz:0,scale:.5,did:Number(did.slice(1))})}return d}
 doc=pair(0,1);g.saveDesign(practice,doc);g.tick(1);expect(g.state.dimensionProgress.practices.binary).toBeDefined();buy('binary')
 let binary=pair(0,3,-.45),second=pair(1,2,.45);for(const o of second.spatial.objects)binary=addSpatial(binary,o.kind,o.p);g.saveDesign(practice,binary);g.tick(1);expect(g.rate('fireWind').gt(0)&&g.rate('earthWater').gt(0)).toBe(true);expect(g.acknowledgeDimensionLesson('routes')).toBe(true);g.tick(1);expect(g.state.dimensionProgress.practices.supply).toBeDefined();buy('solids')
 let solid=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.12,rx:0,ry:0,rz:0},{solid:'tetrahedron'});solid=addSpatial(solid,'sphere',{x:0,y:0,z:0,r:.12});g.saveDesign(practice,solid);g.tick(1);g.tick(1);expect(g.state.dimensionProgress.practices.solid).toBeDefined();g.saveDesign(practice,binary)
 buy('octahedron');buy('icosahedron');buy('dodecahedron');buy('support');buy('ternary');buy('ternaryDirect')
 const saved={name:'Original graduation production',blueprint:structuredClone(g.state.blueprint),placements:structuredClone(g.state.spatialWorld.placements),hub:g.state.spatialWorld.hub};g.state.worldPlans=[saved]
 buildWorldRoute('geometry',g);g.tick(1);expect(g.acknowledgeDimensionLesson('competition')).toBe(true);g.tick(1);expect(g.state.dimensionProgress.practices.ternary).toBeDefined();buy('compound');buy('worldCore');const core=g.ensureWorldCore()!;expect(core).toBeTruthy();for(const id of [...g.state.spatialWorld.placements.filter(p=>p.role==='generator').map(p=>p.node),g.state.spatialWorld.hub!]){const node=g.state.blueprint.nodes.find(n=>n.id===id)!;for(const p of R.nodes.must(node.type).ports(node,g.nodeEnv(node)))if(p.dir==='out')g.connect(node.id,p.id,core,'in')}g.setNodeCfg(core,{externalOpen:0});g.tick(5,0);expect(g.state.flags['dimension.ending']).toBeUndefined();expect(Number(g.flow.nodes.get(core)!.info['gap.aether'])).toBeGreaterThan(0);const ether=g.state.blueprint.nodes.find(n=>n.type==='sigil'&&n.design&&g.state.designs[n.design].doc.spatial?.objects.some(o=>o.solid==='dodecahedron'))!;const etherDoc=g.state.designs[ether.design!].doc as ReturnType<typeof emptySpatialDoc>;expect(g.saveDesign(ether.design!,updateSpatial(etherDoc,etherDoc.spatial.objects[0].id,{r:.025}))).toBe(true);g.tick(60,0);expect(g.state.flags['dimension.ending'],JSON.stringify(g.flow.nodes.get(core)?.info)).toBe(1);expect(g.state.ward).toBe(6);expect(g.state.worldEnding).toBeDefined()
 if(process.env.DIMENSION_BALANCE_REPORT){mkdirSync('F:/temp/codex/dimension-chapters',{recursive:true});writeFileSync('F:/temp/codex/dimension-chapters/journey.json',JSON.stringify({waits,economicWait:waits.reduce((v,x)=>v+x.seconds,0),practices:g.state.dimensionProgress.practices},null,2))}
},120000)
