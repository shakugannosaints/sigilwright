import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { EconomicSigils, settleEconomy } from '../src/core/sigil/economy'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { Game, designP } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { economicDetail, savedEconomicPreview } from '../src/ui/sigil/economicPreview'
import { productionAnalysis, solvedProduction } from '../src/ui/studio/metrics'
import { computeSummary, summariesFor } from '../src/ui/blueprint/librarySummaries'

const ctx = defaultContext({ wardTier:6, capacity:1e6, precision:.001,
  ruleState:id=>['core.tri','core.sub'].includes(id)?'mastered':'unknown',
  tune:(id,base)=>id==='load.point'?0:base })
function triangles(n: number, spread = false): SigilDoc {
  let doc=emptyDoc()
  for(let i=0;i<n;i++) doc=addShape(doc,'tri',{cx:spread?(i%4-1.5)*.4:0,cy:spread?(Math.floor(i/4)-.5)*.4:0,
    R:spread?.05:.5,rot:i*.025}).doc
  return doc
}
function interstices(native: number): SigilDoc {
  let doc=emptyDoc()
  for(let i=0;i<native;i++) doc=addShape(doc,'tri',{cx:0,cy:0,R:.9-i*.06,rot:0}).doc
  for(let i=0;i<8;i++) {
    const points=Array.from({length:3},(_,j)=>({x:(.16-i*.01)*Math.cos(j*Math.PI*2/3),y:(.16-i*.01)*Math.sin(j*Math.PI*2/3)}))
    for(let j=0;j<3;j++) {
      const a=points[j],b=points[(j+1)%3]
      doc=addShape(doc,'segment',{x1:a.x,y1:a.y,x2:b.x,y2:b.y}).doc
    }
  }
  return doc
}
const gapCtx = {...ctx,ruleState:(id:string)=>['core.tri','core.sub','core.interstice'].includes(id)?'mastered' as const:'unknown' as const}
function references(n: number, did: number): SigilDoc {
  let doc=emptyDoc()
  for(let i=0;i<n;i++) doc=addShape(doc,'sub',{did,cx:0,cy:0,r:.5,rot:i*.08}).doc
  return doc
}
function game() {
  const g=new Game(newState())
  g.state.ward=6
  g.state.rules={'core.tri':'mastered'}
  g.invalidate()
  return g
}

describe('overlap tax in actual production',()=>{
  it('leaves eight mutually overlapping cores untouched and taxes the ninth',()=>{
    for(const [n,factor] of [[7,1],[8,1],[9,.9],[10,.81]] as const) {
      const a=analyze(triangles(n),ctx), result=settleEconomy(a,ctx)
      expect(result.economy.total.toNumber()/a.total).toBeCloseTo(factor,12)
      expect(result.overlap.cores.every(c=>c.count===n-1)).toBe(true)
    }
    const dispersed=analyze(triangles(8,true),ctx)
    expect(settleEconomy(dispersed,ctx).economy.total.toNumber()).toBeCloseTo(dispersed.total,12)
  })
  it.each([8,9])('preserves interstice output alongside %s taxed or untaxed native cores',native=>{
    const a=analyze(interstices(native),gapCtx), result=settleEconomy(a,gapCtx)
    const gaps=a.cores.filter(c=>c.core.rule==='core.interstice')
    const direct=a.cores.filter(c=>c.core.rule==='core.tri')
    expect(gaps).toHaveLength(8)
    expect(direct).toHaveLength(native)
    expect(gaps.every(c=>c.value>0)).toBe(true)
    expect(result.overlap.cores).toHaveLength(native)
    expect(result.overlap.cores.every(c=>c.count===native-1)).toBe(true)
    expect(result.overlap.taxed).toBe(native===9?9:0)
    const gapOutput=gaps.reduce((sum,c)=>sum+c.value,0)
    const directOutput=direct.reduce((sum,c)=>sum+c.value,0)
    expect(result.economy.total.toNumber()).toBeCloseTo(gapOutput+directOutput*(native===9?.9:1),12)
  })
  it('settles exempt interstice output through every nested child before area transfer',()=>{
    const engine=new EconomicSigils({d1:{doc:references(1,2)},d2:{doc:references(1,3)},d3:{doc:interstices(0)}},
      gapCtx,4,false,{reference:100,power:1,coupling:'source'})
    const leaf=engine.evaluate('d3')!, root=engine.inspect('d1')!
    expect(leaf.analysis.cores).toHaveLength(8)
    expect(leaf.economy.total.toNumber()).toBeCloseTo(leaf.analysis.total,12)
    expect(leaf.economy.total.gt(0)).toBe(true)
    expect(root.inspection.nodes).toHaveLength(3)
    expect(root.inspection.nodes.map(n=>n.overlap!.cores.length)).toEqual([1,1,0])
    expect(root.economy.total.div(leaf.economy.total.mul(.25**2)).toNumber()).toBeCloseTo(1,12)
  })
  it('applies the same tax with capacity overload and inscription, keeping quality immutable',()=>{
    const context={...ctx,capacity:3,ins:{slots:12,cap:1.3,a:.08,p:.7,capRatio:.25}}
    const a=analyze({...triangles(9),ins:{text:'ABBBBC'}},context), before=structuredClone({...a,features:undefined})
    const result=settleEconomy(a,context)
    expect(a.eta).toBeLessThan(1)
    expect(result.economy.total.toNumber()/a.total).toBeCloseTo(.9,12)
    expect(result.economy.geometricFour.toNumber()/a.geometricFour).toBeCloseTo(.9,12)
    expect({...a,features:undefined}).toEqual(before)
  })
  it('passes taxed values into fusion rather than allowing derived production to bypass tax',()=>{
    const a=analyze(triangles(9),ctx), rule=R.rules.must('dv.confluence')
    const derive=vi.spyOn(rule,'derive').mockImplementation((_f,_ctx,values)=> {
      const v=[...values.values()].reduce((sum,n)=>sum+n,0)
      return [{produce:{earth:v},highlight:[]}]
    })
    try {
      const result=settleEconomy(a,{...ctx,ruleState:id=>id==='dv.confluence'?'mastered':ctx.ruleState(id)})
      expect(result.economy.output.earth.toNumber()/a.total).toBeCloseTo(.9,12)
    } finally { derive.mockRestore() }
  })
  it('settles each child layer before area-scaled transfer, with one parent count per placement',()=>{
    const leaf=addShape(triangles(9),'square',{cx:0,cy:0,R:.4,rot:.1}).doc
    const context={...ctx,ruleState:(id:string)=>['core.tri','core.square','core.sub'].includes(id)?'mastered' as const:'unknown' as const}
    const engine=new EconomicSigils({d1:{doc:references(9,2)},d2:{doc:leaf}},context,4,false,{reference:100,power:1,coupling:'source'})
    const body=engine.evaluate('d1')!, detail=engine.inspect('d1')!
    const child=engine.evaluate('d2')!.economy
    expect(detail.inspection.nodes[0].overlap!.cores).toHaveLength(9)
    expect(detail.inspection.nodes[0].overlap!.cores.every(c=>c.coreIds.length===2&&c.count===8)).toBe(true)
    expect(detail.inspection.nodes[1].overlap!.cores.every(c=>c.count===9)).toBe(true)
    expect(body.economy.total.div(child.total.mul(9*.25*.9)).toNumber()).toBeCloseTo(1,12)
    expect(detail.inspection.nodes[0].edges.every(e=>Math.abs(Number(e.transferred)/child.total.toNumber()-.25*.9)<1e-12)).toBe(true)
    expect(body.analysis.cores.every(c=>c.muls.every(m=>m.rule!=='overlap'))).toBe(true)
    expect(structuredClone(detail.inspection)).toEqual(detail.inspection)
  })
  it('keeps finite self recursion equal to the same explicit expansion after tax',()=>{
    const depth=4, doc=references(8,1), terminal=triangles(9)
    const cycle={...doc,shapes:[...terminal.shapes,...doc.shapes.map(s=>({...s,id:`r${s.id}`,seq:s.seq+20}))],nextSeq:40}
    const docs=Object.fromEntries(Array.from({length:depth+1},(_,i)=>[`d${i+1}`,{doc:i===depth?terminal:
      {...cycle,shapes:cycle.shapes.map(s=>s.prim==='sub'?{...s,p:{...s.p,did:i+2}}:s)}}]))
    const loop=new EconomicSigils({d1:{doc:cycle}},ctx,depth,true).evaluate('d1')!
    const explicit=new EconomicSigils(docs,ctx,depth,false).evaluate('d1')!
    expect(loop.economy.total.div(explicit.economy.total).toNumber()).toBeCloseTo(1,12)
  })
  it('uses taxed production before sub-sigil research in Game, library, Worker details and solved caches',()=>{
    const g=game(), doc=triangles(9), id=g.createDesign('overlap',doc)
    const shape=g.productionShape(id)!, a=g.analysisFor(id)!, detail=economicDetail(g,doc,id)
    expect(g.hasResearch('r.sub')).toBe(false)
    expect(shape.economy!.total.toNumber()/a.total).toBeCloseTo(.9,12)
    expect(savedEconomicPreview(g,id)!.total).toBe(shape.economy!.total.toString())
    expect(detail.inspection!.nodes[0].overlap!.taxed).toBe(9)
    expect(productionAnalysis(a,detail).economy!.total).toBe(shape.economy!.total.toString())
    expect(solvedProduction(a,detail).economy!.total.eq(shape.economy!.total)).toBe(true)
    const summary=computeSummary(g,{id,key:summariesFor(g).key(g,id)})
    expect(summary.analysis.economy!.total).toBe(shape.economy!.total.toString())
    expect(summary.analysis.P).toBe(designP(a))
    const cache=g.productionCacheEntries().find(c=>c.id===id)!
    expect(cache.key).toContain('core-overlap:3|')
    expect(g.rememberProductionCache({...cache,key:cache.key.replace('core-overlap:3|','core-overlap:2|')})).toBe(false)
    expect(g.rememberProductionCache({...cache,key:cache.key.replace('core-overlap:3|','')})).toBe(false)
    expect(g.rememberProductionCache(cache)).toBe(true)
  })
  it('keeps Game, library and preview output consistent when interstices are exempt',()=>{
    const g=game()
    g.state.life.precisionBest=.001
    g.state.rules['core.interstice']='mastered'; g.invalidate()
    const doc=interstices(7),id=g.createDesign('exempt gaps',doc),a=g.analysisFor(id)!
    expect(a.cores.filter(c=>c.core.rule==='core.interstice')).toHaveLength(8)
    const shape=g.productionShape(id)!,detail=economicDetail(g,doc,id)
    expect(shape.economy!.total.toNumber()).toBeCloseTo(a.total,12)
    expect(detail.inspection!.nodes[0].overlap!.cores).toHaveLength(7)
    expect(detail.inspection!.nodes[0].overlap!.taxed).toBe(0)
    expect(savedEconomicPreview(g,id)!.total).toBe(shape.economy!.total.toString())
    expect(solvedProduction(a,detail).economy!.total.eq(shape.economy!.total)).toBe(true)
    const summary=computeSummary(g,{id,key:summariesFor(g).key(g,id)})
    expect(summary.analysis.economy!.total).toBe(shape.economy!.total.toString())
    expect(summary.analysis.P).toBe(designP(a))
  })
  it('does not solve cached ordinary geometry again just to settle overlap tax',()=>{
    const g=game(), id=g.createDesign('cached',triangles(9))
    g.analysisFor(id)
    const evaluate=vi.spyOn(R.rules.must('core.tri'),'evaluate')
    try {
      g.productionShape(id)
      g.inspectEconomicDoc(g.state.designs[id].doc,id)
      expect(evaluate).not.toHaveBeenCalled()
    } finally { evaluate.mockRestore() }
  })
  it('retains the old geometric-delivery fallback when a saved sub licence lacks economic research',()=>{
    const g=game(), child=g.createDesign('legacy child',triangles(1))
    g.state.rules['core.sub']='mastered'; g.invalidate()
    const doc=references(1,+child.slice(1)), id=g.createDesign('legacy parent',doc), a=g.analysisFor(id)!
    expect(a.cores.some(c=>c.core.kind==='sub')).toBe(true)
    expect(g.hasResearch('r.sub')).toBe(false)
    expect(g.productionShape(id)!.economy!.total.toNumber()).toBeCloseTo(a.total,12)
    expect(economicDetail(g,doc,id).economy!.total).toBe(g.productionShape(id)!.economy!.total.toString())
  })
  it('preserves fixed trial scores, core licences and named recognition',()=>{
    const g=game(), doc=triangles(9), id=g.createDesign('quality',doc)
    const a=g.analysisFor(id)!, score=g.trialCheck(R.trials.all()[0].id,doc)!.score
    const before=a.cores.map(c=>c.value), named=a.named
    g.productionShape(id)
    expect(g.trialCheck(R.trials.all()[0].id,doc)!.score).toBe(score)
    expect(g.analysisFor(id)!.cores.map(c=>c.value)).toEqual(before)
    expect(g.analysisFor(id)!.named).toEqual(named)
  })
})
