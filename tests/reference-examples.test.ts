import { expect,it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyze,defaultContext } from '../src/core/sigil/analyze'
import { analyzeSpatial } from '../src/core/spatial/analyze'
import { isSpatial } from '../src/core/spatial/types'
import { settleEconomy } from '../src/core/sigil/economy'
import { referenceExamples,exampleDrawing,exampleForRule,EXAMPLE_PAINT } from '../src/ui/codex/referenceExamples'
import { Game } from '../src/core/economy/game'
import { analyzeLey } from '../src/core/ley/ley'
import { resolveSpatial } from '../src/core/spatial/ops'
import { runSpatialCommands } from '../src/core/spatial/commands'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { nonCoplanar } from '../src/core/spatial/world'
import { StatSheet } from '../src/core/stats/stats'
import Decimal from 'break_eternity.js'
import { zeroFlow } from '../src/core/graph/types'

const context=()=>defaultContext({wardTier:6,capacity:10000,precision:.0001,symCap:60,junctionCap:1000,
  dimension:{level:6,capacity:10000,depth:3,planeLevel:3},paint:EXAMPLE_PAINT,
  ins:{slots:72,cap:3,a:.05,p:.7,capRatio:.5}})
function evaluate(id:string,counter=false){
  const example=referenceExamples().find(e=>e.id===id)!,{doc,dependency}=exampleDrawing(example,counter),ctx=context()
  const child=dependency?analyze(dependency,ctx):undefined
  if(child)ctx.sub=()=>({output:child.output,total:child.total,load:child.load,sym:child.symmetry.n,geometry:child.features.geometry})
  const a=isSpatial(doc)?analyzeSpatial(doc,ctx,{key:id,document:()=>dependency,planar:()=>child}):analyze(doc,ctx)
  let economy=settleEconomy(a,ctx,undefined,true,undefined,doc).economy
  if(dependency){
    const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research=R.research.all().filter(r=>!r.disabled&&(!r.retired||r.id.startsWith('r.coating.'))).map(r=>r.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered'
    g.invalidate();const childId=g.createDesign('Reference',dependency)
    const placed={...doc,shapes:doc.shapes.map(s=>s.prim==='sub'?{...s,p:{...s.p,did:Number(childId.slice(1))}}:s)}
    economy=g.economicForDoc(placed)!
  }
  return {doc,a,economy}
}
it('the combined amplifier illustration delivers the documented 1500/s for its stated assumptions',()=>{
  const {doc,a,economy}=evaluate('paint-amplifier')
  expect(a.kind).toBe('amplifier')
  expect(economy.paint?.amplifier).toEqual({capacity:2,follow:.1})
  const stats=new StatSheet(new Map(R.stats.all().map(s=>[s.id,s])),[
    {stat:'amp.follow',op:'set',value:0,source:'example'},
    {stat:'amp.chain',op:'set',value:4,source:'example'},
  ])
  const input=zeroFlow();input.fire=new Decimal(1000)
  const node={id:'example',type:'sigil',x:0,y:0}
  const solve=(paint:typeof economy.paint)=>R.nodes.must('sigil').solve(node,{in:input},{analysis:{...a,m:3,T:100,economy:{...economy,paint}},stats,unit:new Decimal(1),aetherUnit:new Decimal(1),inv:0,k:1})
  expect(new Decimal(solve(economy.paint).out.out.fire).toNumber()).toBeCloseTo(1500)
  expect(new Decimal(solve({...economy.paint!,amplifier:{capacity:2,follow:0}}).out.out.fire).toNumber()).toBeCloseTo(1400)
  expect(doc.shapes).toHaveLength(3)
})
it('the illustrated full-color core upgrade changes its actual source output from 115 to 130 proportionally',()=>{
  const {doc}=exampleDrawing(referenceExamples().find(e=>e.id==='paint-core')!)
  const at=(level:number)=>{
    const ctx=context();ctx.paint={...EXAMPLE_PAINT,levels:{core:level}}
    return settleEconomy(analyze(doc,ctx),ctx,undefined,true,undefined,doc).economy.output.fire
  }
  expect(at(1).div(at(0)).toNumber()).toBeCloseTo(130/115,10)
})
it('provides a copyable reference for every registered law',()=>{
  for(const rule of R.rules.all())expect(exampleForRule(rule.id),rule.id).toBeDefined()
})
for(const e of referenceExamples())for(const rule of e.rules)it(`${e.id} actually satisfies ${rule}`,()=>{
  const {a,economy}=evaluate(e.id)
  if(rule.startsWith('paint.'))expect(economy.paint?.lines.some(l=>l.law===rule.slice(6)&&l.score>.8),rule).toBe(true)
  else if(rule==='ld.settle')expect(a.load).toBeGreaterThan(0)
  else expect(a.lines.find(l=>l.rule===rule)?.active,rule).toBe(true)
})
for(const e of referenceExamples().filter(e=>e.counter))for(const rule of e.rules)it(`${e.id} rejects its counterexample for ${rule}`,()=>{
  const {a,economy}=evaluate(e.id,true)
  if(rule.startsWith('paint.'))expect(economy.paint?.lines.some(l=>l.law===rule.slice(6)&&l.score>.001)).toBe(false)
  else expect(a.lines.find(l=>l.rule===rule)?.active??false).toBe(false)
})
for(const e of referenceExamples()){
  if(e.ley)it(`${e.id} satisfies the actual ley predicates`,()=>{
    const a=analyzeLey(e.ley!.points,e.ley!.lines,{tol:.001,maxLines:20,tune:(_k,f)=>f},R.leyRules.all(),R.leyNamed.all())
    for(const rule of e.leyRules??[])expect(a.hits.some(h=>h.rule===rule),rule).toBe(true)
    if(e.leyNamed)expect(a.named).toContain(e.leyNamed)
  })
  else if(e.named)it(`${e.id} console reconstruction is recognized`,()=>{expect(evaluate(e.id).a.named.map(n=>n.id)).toContain(e.named)})
  else if(!e.rules.length)it(`${e.id} console construction is valid`,()=>{const {a,doc}=evaluate(e.id);if(isSpatial(doc)){expect(resolveSpatial(doc).invalid).toEqual([]);expect(a.spatial!.issues.filter(i=>i.key!=='sources')).toEqual([])}})
}
for(const [id,reduction]of [['support-shell',.2],['support-solid',.3],['support-dual',.4]] as const)it(`${id} provides the documented real world support`,()=>{
  const script=referenceExamples().find(e=>e.id===id)!.script.split('\n'),producer=script.pop()!
  const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
  for(const r of R.rules.all())g.state.rules[r.id]='mastered'
  g.state.blueprint={nodes:[],links:[]};g.invalidate()
  const create=(source:string)=>{const doc=runSpatialCommands(source,emptySpatialDoc(),{cap:{level:6,planeLevel:3}}).doc,did=g.createDesign('Reference',doc),node=g.addNode('sigil',0,0,did)!
    expect(g.deployWorldNode(node,{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1})).toBeUndefined();return node}
  const frame=create(script.join('\n')),member=create(producer),world=g.state.spatialWorld
  expect(g.replaceWorldLayout({...world,placements:world.placements.map(p=>p.node===frame?{...p,role:'support'}:p)})).toBeUndefined()
  expect(g.worldAnalysis()!.support).toContainEqual(expect.objectContaining({source:frame,target:member,reduction}))
})
it('the displayed world positions are genuinely noncoplanar',()=>{
  const {doc}=exampleDrawing(referenceExamples().find(e=>e.id==='noncoplanar')!)
  expect(nonCoplanar(doc.spatial!.objects.map(o=>({x:o.p.x,y:o.p.y,z:o.p.z})))).toBe(true)
})
