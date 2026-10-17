import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R, validateRegistry } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { applyReset } from '../src/core/economy/reset'
import { FUSION_RECIPES, TERNARY_FUSIONS, elementResearch } from '../src/core/elements'
import { POST_ELEMENTS } from '../src/content/economy/post-elements'
import { postElementDoc } from '../src/content/testing/postElementPresets'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { planarTriconfluences } from '../src/core/sigil/triconfluence'
import { zeroFlow, layeredFlow, flowDepths, amplifyFlow, scaleFlow } from '../src/core/graph/types'
import { addShape } from '../src/core/sigil/ops'
import { fillArea, areaColorAt } from '../src/core/paint/areas'
import { threefoldLoop, triconfluenceBand, confluenceBandAt } from '../src/core/paint/confluence'
import { geometryDoc } from '../src/core/sigil/ops'
import { CONFLUENCE_DETAIL_LIMIT, EconomicSigils, settleEconomy } from '../src/core/sigil/economy'

const context=defaultContext({capacity:10000,precision:.00001,symCap:60,junctionCap:1000,wardTier:6,
  tune:(id,f)=>id.startsWith('elements.')?1:f,researchPending:()=>false,ruleState:id=>id==='core.interstice'?'unknown':'mastered'})
function paidGame() {
  const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.life.precisionBest=.02
  for(const r of R.research.all())if(!r.disabled)g.state.research.push(r.id)
  for(const r of R.rules.all())g.state.rules[r.id]='mastered'
  g.state.researchLv['r.coating.capacity']=5;g.invalidate();return g
}
describe('post-graduation planar elements',()=>{
  it('registers complete references and keeps every new licence, study and color behind graduation',()=>{
    expect(validateRegistry()).toEqual([])
    const g=new Game();g.state.ward=6
    for(const e of POST_ELEMENTS){
      const ids=[elementResearch(e)!,'r.elements.sample.'+e]
      for(const id of ids){expect(g.researchVisible(id)).toBe(false);expect(g.research(id)).toBe(false)}
      expect(g.starReady('s.paintSeal.'+e)).toBe(false)
    }
    expect(g.researchReady('r.elements.threefold')).toBe(false)
    g.state.flags.ending=1;g.state.research.push('r.fusion','r.sub.follow4');g.invalidate()
    expect(g.researchReady('r.elements.fireWind')).toBe(true)
    expect(g.starReady('s.paintSeal.fireWind')).toBe(false)
  })
  it.each(POST_ELEMENTS)('keeps %s income and its paid color across save round trips and reset rights',e=>{
    const g=paidGame();g.state.res[e]=new Decimal('1e180');g.state.stars.push('s.paintSeal.'+e)
    const back=deserialize(serialize(g.state));expect(back.res[e].eq('1e180')).toBe(true)
    expect(new Game(back).ctx().paint!.colors).toContain(e)
    applyReset(back,g.stats,'unity');expect(back.res[e].eq(0)).toBe(true)
    expect(back.research).toContain(elementResearch(e));expect(back.stars).toContain('s.paintSeal.'+e)
    expect(()=>deserialize(serialize(back))).not.toThrow()
  })
  it.each(Object.keys(TERNARY_FUSIONS))('directly makes %s from three real primary sources, with homogeneous scaling',e=>{
    const a=analyze(postElementDoc(e as keyof typeof TERNARY_FUSIONS),context),f=a.features
    const values=new Map(f.cores.map((c,i)=>[c.id,[1,8,27][i]??1]))
    const hit=planarTriconfluences(f,context,values)
    expect(hit).toHaveLength(1);expect(hit[0].sourceIds).toHaveLength(3);expect(hit[0].domainIds).toHaveLength(3)
    expect(hit[0].produce![e as keyof typeof TERNARY_FUSIONS]).toBeCloseTo(.65*6,10)
    const larger=planarTriconfluences(f,context,new Map([...values].map(([id,v])=>[id,v*1e240])))
    expect(larger[0].value!/hit[0].value!/1e240).toBeCloseTo(1,10)
    expect(planarTriconfluences(f,{...context,tune:(_id,f)=>f},values)).toEqual([])
    const g=paidGame(),doc=postElementDoc(e as keyof typeof TERNARY_FUSIONS),before=g.economicForDoc(doc)!
    g.state.rules['dv.triconfluence']='unknown';g.invalidate();const old=g.economicForDoc(doc)!
    for(const x of ['fire','earth','water','wind','steam','magma','thunder','dust'])expect(before.output[x as 'fire'].eq(old.output[x as 'fire'])).toBe(true)
    expect(before.output[e as keyof typeof TERNARY_FUSIONS].gt(0)).toBe(true)
  })
  it('ignores guides, wrong spacing, repeated elements and a source placed in the common region',()=>{
    const d=postElementDoc('fireEarthWater')
    const run=(doc:typeof d)=>{const a=analyze(doc,context);return planarTriconfluences(a.features,context,new Map(a.features.cores.map(c=>[c.id,1])))}
    expect(run({...d,shapes:d.shapes.map((s,i)=>i===0?{...s,guide:true}:s)})).toEqual([])
    expect(run({...d,shapes:d.shapes.map((s,i)=>i===0?{...s,p:{...s.p,cx:s.p.cx+.03}}:s)})).toEqual([])
    expect(run({...d,shapes:d.shapes.map(s=>s.prim==='square'?{...s,prim:'tri'}:s)})).toEqual([])
    expect(run({...d,shapes:d.shapes.map(s=>s.prim==='tri'?{...s,p:{...s.p,cx:0,cy:0}}:s)})).toEqual([])
    const duplicate=addShape(d,'circle',{...d.shapes[0].p}).doc
    expect(run(duplicate)).toHaveLength(1)
  })
  it('retains a lawful threefold result when its candidate cache is exhausted',()=>{
    const f=analyze(postElementDoc('fireEarthWater'),context).features
    const cores=f.cores.flatMap(core=>Array.from({length:21},(_,i)=>({...core,id:core.id+':'+i,
      vertices:core.vertices.map(p=>({x:core.center.x+(p.x-core.center.x)*(1-i*.01),y:core.center.y+(p.y-core.center.y)*(1-i*.01)}))})))
    const values=new Map(cores.map((c,i)=>[c.id,1+i*.01]))
    const hits=planarTriconfluences({...f,cores},context,values)
    expect(hits).toHaveLength(1);expect(hits[0].value).toBeGreaterThan(0)
    expect(new Set(hits[0].sourceIds).size).toBe(3)
    const reversed=planarTriconfluences({...f,circles:[...f.circles].reverse(),cores:[...cores].reverse()},context,values)
    expect(reversed).toEqual(hits)
  })
  it('settles threefold fill and thin product bands equivalently without changing geometry',()=>{
    const g=paidGame(),doc=postElementDoc('fireEarthWater'),a=g.analyzeDoc(doc)
    const circles=doc.shapes.filter(s=>s.prim==='circle').map(s=>({id:s.id,c:{x:s.p.cx,y:s.p.cy},r:s.p.r}))
    const full=fillArea(doc,[threefoldLoop(circles)!],'fireEarthWater',1),plain=g.economicForDoc(doc)!
    for(const width of [.02,.2,.8]){
      const band=triconfluenceBand(circles,width)!,painted=fillArea(doc,band.loops,'fireEarthWater',1)
      expect(areaColorAt(painted,{x:0,y:0})).toBeUndefined()
      expect(geometryDoc(painted)).toEqual(geometryDoc(doc))
      const result=g.economicForDoc(painted)!,filled=g.economicForDoc(full)!
      expect(result.output.fireEarthWater.div(filled.output.fireEarthWater).toNumber()).toBeCloseTo(1,7)
      expect(result.output.fireEarthWater.gt(plain.output.fireEarthWater)).toBe(true)
      expect(result.paint!.used).toBeCloseTo(filled.paint!.used,7)
    }
    expect(confluenceBandAt(doc,{x:0,y:0},.2,3)!.ids).toHaveLength(3)
    expect(a.lines.some(l=>l.rule==='dv.triconfluence'&&l.active)).toBe(true)
  })
  it('blocks a forged fusion recipe before licensing and retains the deepest consumed input history',()=>{
    const g=paidGame(),index=FUSION_RECIPES.findIndex(r=>r.id==='fireEarthWater:raw'),node={id:'f',type:'fusion',x:0,y:0,cfg:{recipe:index}}
    const input=layeredFlow(new Map([[1,{...zeroFlow(),fire:6,earth:9}],[4,{...zeroFlow(),water:3}]]))
    const env={stats:g.stats,unit:new Decimal(1),inv:1,k:1}
    const actual=R.nodes.must('fusion').solve(node,{in:input},env).out.out
    expect(new Decimal(actual.fireEarthWater).eq(1.5)).toBe(true)
    expect([...flowDepths(actual)].filter(([,f])=>new Decimal(f.fireEarthWater).gt(0)).map(([d])=>d)).toEqual([4])
    expect(new Decimal(actual.fire).eq(3)).toBe(true);expect(new Decimal(actual.earth).eq(6)).toBe(true)
    const locked=new Game();const result=R.nodes.must('fusion').solve(node,{in:input},{...env,stats:locked.stats})
    expect(result.out.out).toEqual(input);expect(result.info.made).toBe(0)
  })
  it.each(FUSION_RECIPES.slice(4))('consumes exactly the registered ingredients of $id and multiplies only newly made material',entry=>{
    const g=paidGame(),index=FUSION_RECIPES.findIndex(r=>r.id===entry.id),input={...zeroFlow(),[entry.product]:7}
    for(const x of entry.ingredients)input[x.element]=20*x.amount
    const result=R.nodes.must('fusion').solve({id:'fusion',type:'fusion',x:0,y:0,cfg:{recipe:index}},{in:input},
      {stats:g.stats,unit:new Decimal(1),inv:1,k:1})
    const made=new Decimal(20*entry.yield).mul(g.stats.getD('fusion.mul')).mul(g.stats.getD(entry.product+'.mul'))
    expect(new Decimal(result.out.out[entry.product]).eq(made.add(7))).toBe(true)
    for(const x of entry.ingredients)expect(new Decimal(result.out.out[x.element]).eq(0)).toBe(true)
  })
  it('cannot restart an exhausted amplifier chain through binary and ternary synthesis',()=>{
    const g=paidGame(),env={stats:g.stats,unit:new Decimal(1),inv:1,k:1}
    const solve=(f:ReturnType<typeof zeroFlow>,id:string)=>R.nodes.must('fusion').solve(
      {id:'factory',type:'fusion',x:0,y:0,cfg:{recipe:FUSION_RECIPES.findIndex(r=>r.id===id)}},{in:f},env).out.out
    const input=layeredFlow(new Map([[1,{...zeroFlow(),earth:9,water:9}],[4,{...zeroFlow(),fire:9}]]))
    const fused=solve(solve(input,'magma'),'fireEarthWater:water')
    expect(new Decimal(fused.fireEarthWater).gt(0)).toBe(true)
    expect([...flowDepths(fused)].filter(([,f])=>new Decimal(f.fireEarthWater).gt(0)).map(([n])=>n)).toEqual([4])
    const amplified=amplifyFlow(fused,4,f=>scaleFlow(f,1000))
    expect(new Decimal(amplified.eligible.fireEarthWater).eq(0)).toBe(true)
    expect(new Decimal(amplified.flow.fireEarthWater).eq(fused.fireEarthWater)).toBe(true)
  })
  it('bounds inherited confluence evidence while preserving every transported contribution and its full count',()=>{
    const g=paidGame(),ids=[g.createDesign('Triad',postElementDoc('fireEarthWater'))]
    for(let depth=1;depth<=5;depth++){
      let doc=postElementDoc('fireEarthWater')
      for(let n=0;n<4;n++)doc=addShape(doc,'sub',{did:Number(ids.at(-1)!.slice(1)),cx:0,cy:0,r:.9,rot:n*.17}).doc
      ids.push(g.createDesign('Triad level '+depth,doc))
    }
    const result=g.economicForDesign(ids.at(-1)!)!
    expect(result.planarConfluences!.length).toBeLessThanOrEqual(CONFLUENCE_DETAIL_LIMIT)
    expect(result.confluencesTruncated).toBe(true)
    expect(BigInt(result.planarConfluenceSummary!.fireEarthWater!.count)).toBeGreaterThan(512n)
    const context={...g.ctx(),paint:undefined},engine=new EconomicSigils(g.state.designs,context,g.economicSubDepth(),false,g.subTransfer())
    const parent=engine.evaluate(ids.at(-1)!)!.economy
    expect(new Decimal(parent.planarConfluenceSummary!.fireEarthWater!.value).div(parent.output.fireEarthWater).toNumber()).toBeCloseTo(1,10)
  })
  it('includes primary income in new direct recipes once, beyond Number range, while retaining geometric quality and original recipes',()=>{
    const doc=postElementDoc('fireEarthWater'),a=analyze(doc,context)
    const plain=settleEconomy(a,context,undefined,true,undefined,doc).economy
    const scaled=settleEconomy(a,{...context,elementIncome:{fire:'1e900',earth:'1e600',water:'1e300'}},undefined,true,undefined,doc).economy
    expect(scaled.output.fireEarthWater.isFinite()).toBe(true)
    expect(scaled.output.fireEarthWater.div(plain.output.fireEarthWater).div('1e600').toNumber()).toBeCloseTo(1,8)
    expect(scaled.geometricFour.eq(plain.geometricFour)).toBe(true)
    for(const e of ['fire','earth','water','steam','magma'] as const)expect(scaled.output[e].eq(plain.output[e])).toBe(true)
  })
})
