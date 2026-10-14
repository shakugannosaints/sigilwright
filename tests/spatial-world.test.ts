import { describe, expect, it, afterAll } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc, type SolidKind } from '../src/core/spatial/types'
import { serialize, deserialize } from '../src/core/save/save'
import { WORLD_CORE_DEMAND } from '../src/core/spatial/worldBalance'
import { FLOW_INTERNAL } from '../src/core/graph/types'

function game() {
  const g = new Game(); g.state.ward=6;g.state.flags.ending=1
  g.state.research=R.research.all().filter(r=>!r.retired&&!r.disabled).map(r=>r.id)
  for(const r of R.rules.all())g.state.rules[r.id]='mastered'
  for(const f of R.familiars.all())g.state.familiars[f.id]=false
  g.state.blueprint={nodes:[],links:[]};g.invalidate();return g
}
function source(g:Game,solid:SolidKind,pose={x:0,y:0,z:0,scale:1}) {
  let doc=addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.3})
  doc=addSpatial(doc,'solid',{x:0,y:0,z:0,r:.03,rx:0,ry:0,rz:0},{solid})
  const did=g.createDesign(solid,doc),node=g.addNode('sigil',0,0,did)!
  expect(g.deployWorldNode(node,pose)).toBeUndefined();return {did,node,doc}
}
describe('shared spatial world production',()=>{
  it('forms a real three-sphere confluence across three owned production instances',()=>{
    const g=game();source(g,'tetrahedron',{x:.3,y:0,z:0,scale:1});source(g,'cube',{x:0,y:.3,z:0,scale:1});source(g,'icosahedron',{x:0,y:0,z:.3,scale:1})
    const w=g.worldAnalysis()!
    expect(w.complete).toBe(true);expect(w.crossBenefit).toBe(true)
    expect(w.analysis.spatial!.fusions.some(f=>f.product==='fireEarthWater')).toBe(true)
    expect(w.hub.economy!.output.fireEarthWater.gt(0)).toBe(true)
    for(const m of w.members.values())expect(m.economy!.output.fireEarthWater.eq(0)).toBe(true)
    expect(g.rate('fireEarthWater').gt(0)).toBe(true)
    expect(Object.values(g.flow.nodes.get(g.state.spatialWorld.hub!)!.out)[0][FLOW_INTERNAL]).toBeDefined()
  })
  it('cannot multiply output by putting an identical instance at the identical pose',()=>{
    const g=game(),a=source(g,'tetrahedron'),before=g.rate('fire')
    const n=g.addNode('sigil',0,0,a.did)!
    expect(g.deployWorldNode(n,{x:0,y:0,z:0,scale:1})).toBeUndefined()
    expect(g.rate('fire').lte(before)).toBe(true)
    expect([...g.worldAnalysis()!.members.values()].filter(m=>m.economy!.output.fire.gt(0))).toHaveLength(1)
  })
  it('requires the whole member geometry to fit inside a support sphere, and disables its generation',()=>{
    const g=game(),a=source(g,'tetrahedron',{x:0,y:0,z:0,scale:.5})
    const supportDoc=addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.7})
    const did=g.createDesign('shell',supportDoc),node=g.addNode('sigil',0,0,did)!
    const w=g.state.spatialWorld
    expect(g.replaceWorldLayout({...w,placements:[...w.placements,{node,pose:{x:0,y:0,z:0,scale:1},role:'support'}]})).toBeUndefined()
    expect(g.worldAnalysis()!.support).toContainEqual(expect.objectContaining({source:node,target:a.node,reduction:.2}))
    expect(g.worldAnalysis()!.members.get(node)!.economy!.total.eq(0)).toBe(true)
    expect(g.replaceWorldLayout({...g.state.spatialWorld,placements:g.state.spatialWorld.placements.map(p=>p.node===a.node?{...p,pose:{...p.pose,x:.6}}:p)})).toBeUndefined()
    expect(g.worldAnalysis()!.support).toHaveLength(0)
  })
  it('updates references and preserves wallets when a source document changes',()=>{
    const g=game(),a=source(g,'tetrahedron'),before=g.rate('fire'),key=g.worldAnalysis()!.key
    g.state.res.fire=new Decimal(17)
    const next={...a.doc,spatial:{...a.doc.spatial,objects:a.doc.spatial.objects.map(o=>o.kind==='solid'?{...o,p:{...o.p,r:.04}}:o)}}
    expect(g.saveDesign(a.did,next)).toBe(true)
    expect(g.rate('fire').gt(before)).toBe(true);expect(g.worldAnalysis()!.key).not.toBe(key)
    expect(g.state.res.fire.eq(17)).toBe(true)
    const loaded=new Game(deserialize(serialize(g.state)))
    expect(loaded.state.spatialWorld.placements).toEqual(g.state.spatialWorld.placements)
    expect(loaded.rate('fire').eq(g.rate('fire'))).toBe(true)
  })
  it('does not grant practice by displaying an analysis and records it only after real production',()=>{
    const g=game();source(g,'tetrahedron')
    g.worldAnalysis();void g.flow
    expect(g.state.dimensionProgress.practices.orientation).toBeUndefined()
    g.tick(.5)
    expect(g.state.dimensionProgress.practices.orientation).toBeDefined()
    expect(g.state.ward).toBe(6)
  })
  it('uses the same production result online and in offline steps',()=>{
    const first=game();source(first,'tetrahedron',{x:.3,y:0,z:0,scale:1});source(first,'cube',{x:0,y:.3,z:0,scale:1});source(first,'icosahedron',{x:0,y:0,z:.3,scale:1})
    const second=new Game(deserialize(serialize(first.state)))
    first.tick(20,20);second.tick(20,0)
    for(const r of R.resources.all())expect(second.state.res[r.id].eq(first.state.res[r.id]),r.id).toBe(true)
    expect(second.state.dimensionProgress).toEqual(first.state.dimensionProgress)
  })
})

const wealthHook=(g:Game)=>g.state.flags['test.worldEconomy']?[{stat:'output.mul',op:'mul' as const,value:'1e100',source:'test.worldEconomy'},{stat:'aether.mul',op:'mul' as const,value:'1e100',source:'test.worldEconomy'}]:[]
Game.modHooks.push(wealthHook)
afterAll(()=>{Game.modHooks.splice(Game.modHooks.indexOf(wealthHook),1)})
function livingWorld() {
  const g=game();g.state.flags['test.worldEconomy']=1;g.invalidate()
  const combinations=[['tetrahedron','cube','icosahedron'],['tetrahedron','cube','octahedron'],['tetrahedron','icosahedron','octahedron'],['cube','icosahedron','octahedron']] as SolidKind[][]
  const offsets=[{x:.346,y:.346,z:.346},{x:.346,y:-.346,z:-.346},{x:-.346,y:.346,z:-.346},{x:-.346,y:-.346,z:.346}]
  for(const [i,kinds] of combinations.entries()) {
    let doc=emptySpatialDoc()
    for(const [j,solid] of kinds.entries()) {
      const c={x:j===0?.3:0,y:j===1?.3:0,z:j===2?.3:0}
      doc=addSpatial(doc,'sphere',{...c,r:.3});doc=addSpatial(doc,'solid',{...c,r:.03,rx:0,ry:0,rz:0},{solid})
    }
    const did=g.createDesign('ternary'+i,doc),node=g.addNode('sigil',0,0,did)!
    expect(g.deployWorldNode(node,{...offsets[i],scale:.3})).toBeUndefined()
  }
  source(g,'dodecahedron',{x:0,y:0,z:0,scale:1})
  const frame=g.createDesign('support',addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.98})),fn=g.addNode('sigil',0,0,frame)!
  expect(g.replaceWorldLayout({...g.state.spatialWorld,placements:[...g.state.spatialWorld.placements,{node:fn,pose:{x:0,y:0,z:0,scale:1},role:'support'}]})).toBeUndefined()
  const merger=g.addNode('merger',0,0,undefined,{separate:0})!,core=g.ensureWorldCore()!
  for(const p of g.state.spatialWorld.placements) if(p.role==='generator') {
    const node=g.state.blueprint.nodes.find(n=>n.id===p.node)!
    for(const port of R.nodes.must('sigil').ports(node,g.nodeEnv(node)))if(port.dir==='out')expect(g.connect(node.id,port.id,merger,'in')).toBeTruthy()
  }
  expect(g.connect(g.state.spatialWorld.hub!,'out',merger,'in')).toBeTruthy()
  expect(g.connect(merger,'out',core,'in')).toBeTruthy()
  g.setNodeCfg(core,{externalOpen:0})
  return g
}
describe('the autonomous world ending',()=>{
  it('consumes real supply, pauses for shortages, completes once and freezes the referenced works',()=>{
    const g=livingWorld(),core=g.state.spatialWorld.core!
    expect(g.worldAnalysis()!.complete).toBe(true)
    expect(g.worldAnalysis()!.nonCoplanar).toBe(true)
    expect(g.worldAnalysis()!.crossBenefit).toBe(true)
    expect(Number(g.flow.nodes.get(core)!.info.ratio)).toBe(1)
    const env={...g.nodeEnv(g.state.blueprint.nodes.find(n=>n.id===core)!),unit:new Decimal(1),aetherUnit:new Decimal(1)}
    const supplied={...g.flow.nodes.get(core)!.input.in};for(const [e,n]of Object.entries(WORLD_CORE_DEMAND))supplied[e as keyof typeof WORLD_CORE_DEMAND]=new Decimal(n!).mul(1.2)
    const controlled=R.nodes.must('world-core').solve({id:core,type:'world-core',x:0,y:0,cfg:{externalOpen:1}},{in:supplied},env).out.out
    for(const [e,n]of Object.entries(WORLD_CORE_DEMAND))expect(new Decimal(supplied[e as keyof typeof WORLD_CORE_DEMAND]!).sub(controlled[e as keyof typeof WORLD_CORE_DEMAND]!).div(n!).sub(1).abs().lt('1e-8'),e).toBe(true)
    g.tick(20);expect(g.state.spatialWorld.run.seconds).toBe(20)
    g.setNodeCfg(core,{externalOpen:1});g.tick(5);expect(g.state.spatialWorld.run.seconds).toBe(0)
    g.setNodeCfg(core,{externalOpen:0});g.tick(60)
    expect(g.state.flags['dimension.ending']).toBe(1);expect(g.state.worldEnding).toBeDefined()
    const snapshot=JSON.stringify(g.state.worldEnding)
    g.tick(10);expect(JSON.stringify(g.state.worldEnding)).toBe(snapshot)
    const d=g.state.blueprint.nodes.find(n=>n.design)!.design!;g.saveDesign(d,emptySpatialDoc())
    expect(JSON.stringify(g.state.worldEnding)).toBe(snapshot)
  })
  it('records the same verified seconds and ending in online and offline settlement',()=>{
    const first=livingWorld(),second=new Game(deserialize(serialize(first.state)))
    first.tick(60,60);second.tick(60,0)
    expect(first.state.flags['dimension.ending']).toBe(1);expect(second.state.flags['dimension.ending']).toBe(1)
    expect(second.state.spatialWorld.run.seconds).toBe(first.state.spatialWorld.run.seconds)
    for(const r of R.resources.all())expect(second.state.res[r.id].eq(first.state.res[r.id]),r.id).toBe(true)
  })
})
