import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R, defineNodeType } from '../src/core/registry'
import { defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { analyzeProcessing } from '../src/core/ink/processing'
import { pigmentTotals } from '../src/core/ink/pigment'
import { zeroFlow, compact } from '../src/core/graph/types'
import { serialize, deserialize } from '../src/core/save/save'
import { transformCurved } from '../tools/design/processing-curved'
import exampleData from './fixtures/processingSpatial.json'

const examples=(exampleData as unknown as {id:string;doc:SigilDoc;E:number;Y:number}[]).map(r=>({...r,doc:{...r.doc,purpose:'processing' as const}}))
const drawing=(id:string)=>examples.find(r=>r.id===id)!.doc
const ctx=defaultContext({capacity:355,precision:.001,symCap:24,junctionCap:32,wardTier:6,
  ink:{coverage:.4,power:3.4,similar:true,opposite:true,geometry:true,processingStage:6,processingMethods:4,processingSpatial:4}})
const studies=['rooms','weaving','holeCorrespondence','multicentre']
const inspect=(doc:SigilDoc,c=ctx)=>analyzeProcessing(doc,'steam',c)
const close=(a:Decimal,b:Decimal)=>expect(a.sub(b).abs().div(b.abs().max(1)).toNumber()).toBeLessThan(1e-8)
defineNodeType({id:'test-spatial-feed',nameKey:'node.sigil',descKey:'node.sigil.desc',icon:'sigil',usesSlot:false,unlock:null,
  ports:()=>[{id:'out',dir:'out'}],solve:(_node,_input,env)=>({out:{out:{...zeroFlow(),steam:compact(new Decimal('1e273').div(env.unit))}},produce:{},info:{}})})
function setup(){
  const g=new Game();g.state.flags['ink.0']=1;g.state.ward=6
  g.state.inkWorld={version:1,enteredAt:0,sourceId:'d0',sourceDoc:emptyDoc(),usage:{capacity:355,precision:.001,symCap:24,junctionCap:32,ward:6,subDepth:10}}
  g.state.research=R.research.all().filter(r=>!r.disabled).map(r=>r.id)
  g.state.researchLv=Object.fromEntries(R.research.all().filter(r=>!r.disabled).map(r=>[r.id,r.levels??1]))
  g.state.familiars=Object.fromEntries(R.familiars.all().map(f=>[f.id,false]))
  for(const id of Object.keys(g.state.res))g.state.res[id]=new Decimal(id.startsWith('ink.')?100000:'1e500')
  for(const rule of R.rules.all())g.state.rules[rule.id]='mastered'
  g.invalidate();return g
}
function apparatus(g:Game,doc:SigilDoc){
  const d=g.createDesign('空间炼域',doc),n=g.addNode('ink-mixer',0,0)!,feed=g.addNode('test-spatial-feed',0,0)!
  g.setNodeCfg(n,{color:4,auto:1});expect(g.connect(feed,'out',n,'in')).toBeTruthy()
  expect(g.setInkProcessingDesign(n,d)).toBe(true);return {d,n}
}
describe('native spatial processing',()=>{
  it('reproduces fixed-budget mature constructions and records meaningful counterfactuals',()=>{
    for(const row of examples){
      const a=inspect(row.doc)
      expect(a.factor,row.id).toBeCloseTo(row.E,6);expect(a.yield,row.id).toBeCloseTo(row.Y,6)
      const bill=pigmentTotals(row.doc);expect(bill.fire).toBeCloseTo(120,7);expect(bill.water).toBeCloseTo(120,7);expect(bill.steam).toBeCloseTo(160,7)
      for(const law of a.spatial){expect(law.without.E).toBeLessThanOrEqual(a.factor+1e-8);expect(Number.isFinite(law.without.Y)).toBe(true)}
      for(const method of a.methods)expect(method.withoutE+method.deltaE).toBeCloseTo(a.factor,7)
    }
    expect(inspect(drawing('旋叶编织-rich')).spatial.find(l=>l.id==='weave')!.score).toBeGreaterThan(0)
    expect(inspect(drawing('多心镶嵌-scarce')).spatial.find(l=>l.id==='compound')!.score).toBeGreaterThan(0)
    expect(inspect(drawing('compound-overlap')).spatial.find(l=>l.id==='compound')!.score).toBe(0)
  },20000)
  it('unlocks spatial laws through paid research while preserving existing studies on reload',()=>{
    const g=setup(),doc=drawing('旋叶编织-rich')
    g.state.research=g.state.research.filter(id=>!studies.includes(id.slice(6)))
    for(const id of studies)delete g.state.researchLv['r.ink.'+id]
    g.invalidate();expect(inspect(doc,g.ctx()).spatialStage).toBe(0)
    const original=g.researchLevel('r.ink.power')
    for(const [i,id] of studies.entries()){
      expect(g.research('r.ink.'+id),id).toBe(true)
      const a=inspect(doc,g.ctx());expect(a.spatialStage).toBe(i+1);expect(a.spatial).toHaveLength(i+1)
    }
    const restored=new Game(deserialize(serialize(g.state)))
    expect(restored.researchLevel('r.ink.power')).toBe(original)
    expect(inspect(doc,restored.ctx()).factor).toBeCloseTo(inspect(doc,g.ctx()).factor,7)
  })
  it('makes recipe opposition increase yield rather than speed, using position and research',()=>{
    const aligned=inspect(drawing('phase-0')),opposed=inspect(drawing('phase-0.5'))
    expect(opposed.yield).toBeGreaterThan(aligned.yield);expect(opposed.factor).toBeLessThan(aligned.factor)
    const disabled=inspect(drawing('phase-0.5'),{...ctx,ink:{...ctx.ink!,opposite:false}})
    expect(disabled.factor).toBeCloseTo(opposed.factor,8);expect(disabled.yield).toBeLessThan(opposed.yield)
    expect(disabled.phase.opposite.enabled).toBe(false)
    expect(analyzeProcessing(drawing('phase-0.5'),'fire',ctx).phase.opposite.score).toBe(0)
    const before=inspect(drawing('phase-0.5'),{...ctx,ink:{...ctx.ink!,processingStage:5}})
    expect(before.phase.same.enabled||before.phase.opposite.enabled).toBe(false)
  })
  it('preserves physical correspondences under whole-drawing rotation and shape ordering',()=>{
    const doc=drawing('phase-0.5'),a=inspect(doc)
    for(const changed of [transformCurved(doc,.73),{...doc,shapes:[...doc.shapes].reverse()}]){
      const b=inspect(changed);expect(b.factor).toBeCloseTo(a.factor,6);expect(b.yield).toBeCloseTo(a.yield,6)
    }
  })
  it('charges real dye once and uses the same E/Y for saved apparatus, scarce ingredients and offline settlement',()=>{
    const g=setup(),doc=drawing('phase-0.5'),before=g.state.res['ink.fire'],{d,n}=apparatus(g,doc)
    close(before.sub(g.state.res['ink.fire']),new Decimal(120))
    const stock=g.state.res['ink.fire'],a=inspect(g.state.designs[d].doc,g.ctx())
    expect(a.factor).toBeGreaterThan(0);close(stock,g.state.res['ink.fire'])
    const full=g.productionFor(60).devices.get(n)!
    expect(full.processingFactor).toBeCloseTo(a.factor,8);expect(full.processingYield).toBeCloseTo(a.yield,8)
    g.state.res['ink.fire']=new Decimal(.1);g.state.res['ink.water']=new Decimal(.1);g.state.res['ink.steam']=new Decimal(0)
    const limited=g.productionFor(60).devices.get(n)!
    expect(limited.rate.lt(limited.capacity)).toBe(true)
    close(limited.rate.mul(60).div(2*a.yield),new Decimal(.1))
    const online=new Game(deserialize(serialize(g.state))),offline=new Game(deserialize(serialize(g.state)))
    for(let i=0;i<120;i++)online.simulate(1);offline.simulate(120)
    for(const id of ['ink.fire','ink.water','ink.steam'])close(online.state.res[id],offline.state.res[id])
    expect(offline.state.res['ink.steam'].toNumber()).toBeCloseTo(.2*a.yield,7)
    expect(offline.state.blueprint.nodes.find(x=>x.id===n)!.design).toBe(d)
  },20000)
})
