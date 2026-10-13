import { describe,expect,it } from 'vitest'
import '../src/content'
import { defaultContext } from '../src/core/sigil/analyze'
import { analyzeSpatial } from '../src/core/spatial/analyze'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc,type SpatialSigilDoc } from '../src/core/spatial/types'
import { closedCircle,relateClosedCurves,stableCurveTree } from '../src/core/spatial/topology'
import { add3,rotate3,v3 } from '../src/core/spatial/math'
import { settleEconomy } from '../src/core/sigil/economy'
import { SECONDARY_FUSIONS, TERNARY_FUSIONS } from '../src/core/elements'
import { TERNARY_RECIPES } from '../src/content/economy/dimension'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { StatSheet } from '../src/core/stats/stats'
import Decimal from 'break_eternity.js'
import type { ElementId } from '../src/core/sigil/types'
import type { Flow } from '../src/core/graph/types'
import { linkedSpatialBench } from './fixtures/spatialBench'

const ctx=(mastered=true)=>defaultContext({ruleState:id=>!mastered&&id==='st.space.link'?'unknown':'mastered',dimension:{level:6,capacity:4096,depth:2,planeLevel:3}})
const analyze=(doc:SpatialSigilDoc,context=ctx())=>analyzeSpatial(doc,context,{key:JSON.stringify([context.dimension,context.ruleState('st.space.link')]),document:()=>undefined,planar:()=>undefined})
const types={fire:'tetrahedron',earth:'cube',water:'icosahedron',wind:'octahedron'} as const
const base={fire:.1,earth:.08,water:.06,wind:.1}
function chain(elements:readonly (keyof typeof types)[]=['fire','earth','water']):SpatialSigilDoc {
  let doc=emptySpatialDoc()
  for(const [i,e]of elements.entries()){
    const center={x:(i-1)*.3,y:0,z:0},radius=.03*Math.cbrt(.1/base[e])
    doc=addSpatial(doc,'sphere',{...center,r:.25})
    doc=addSpatial(doc,'circle',{...center,r:.25,rx:i===1?Math.PI/2:0,ry:0,rz:0})
    doc=addSpatial(doc,'solid',{...center,r:radius,rx:0,ry:0,rz:0},{solid:types[e]})
  }
  return doc
}
const a=closedCircle('a',{c:v3(-.3,0,0),r:.25,n:v3(0,0,1)}),b=closedCircle('b',{c:v3(),r:.25,n:v3(0,1,0)}),c=closedCircle('c',{c:v3(.3,0,0),r:.25,n:v3(0,0,1)})

describe('analytic closed-curve topology',()=>{
  it('certifies two disk crossings, rejects projection, coplanarity, repeated rings and touching',()=>{
    const linked=relateClosedCurves(a,b)
    expect(linked.kind).toBe('linked');expect(linked.stability).toBeCloseTo(1,12);expect(linked.points).toHaveLength(4)
    expect(relateClosedCurves(a,closedCircle('p',{...a.geometry,c:v3(0,0,.05)})).kind).not.toBe('linked')
    expect(relateClosedCurves(a,closedCircle('same',a.geometry)).kind).not.toBe('linked')
    expect(relateClosedCurves(closedCircle('same-center',{...a.geometry,c:v3()}),b).kind).toBe('touching')
    expect(relateClosedCurves(a,c).kind).not.toBe('linked')
  })
  it('keeps topology stable under rigid transforms and normal reversal',()=>{
    const rotation={rx:.31,ry:.47,rz:.82},translation=v3(.14,-.21,.17)
    const turn=(curve:typeof a)=>closedCircle(curve.id,{...curve.geometry,c:add3(rotate3(curve.geometry.c,rotation),translation),n:rotate3(curve.geometry.n,rotation)})
    expect(relateClosedCurves(turn(a),turn(b)).stability).toBeCloseTo(relateClosedCurves(a,b).stability,12)
    expect(relateClosedCurves(a,closedCircle('reverse',{...b.geometry,n:v3(0,-1,0)})).stability).toBeCloseTo(1,12)
  })
  it('reduces efficiency continuously near a shallow plane crossing or ring contact',()=>{
    const shallow=(angle:number)=>relateClosedCurves(a,closedCircle('tilted',{...b.geometry,n:v3(0,Math.sin(angle),Math.cos(angle))})).stability
    expect(shallow(.01)).toBeGreaterThan(0);expect(shallow(.01)).toBeLessThan(shallow(.1))
    const near=(x:number)=>relateClosedCurves(a,closedCircle('near',{...b.geometry,c:v3(x,0,0)})).stability
    expect(near(-.2999)).toBeGreaterThan(0);expect(near(-.2999)).toBeLessThan(near(-.299))
  })
  it('selects a connected spanning tree without summing cycles or using extra relay rings',()=>{
    const ab=relateClosedCurves(a,b),bc=relateClosedCurves(b,c),ac=relateClosedCurves(a,c)
    expect(stableCurveTree(['a','b','c'],[ab,bc,ac])).toHaveLength(2)
    expect(stableCurveTree(['a','c'],[ab,bc,ac])).toBeUndefined()
    expect(stableCurveTree(['a','b','c'],[ab,bc,{...ac,kind:'touching'}])).toBeUndefined()
    const cycle={...ac,kind:'linked' as const,stability:.8}
    expect(stableCurveTree(['a','b','c'],[ab,bc,cycle])?.map(r=>r.stability)).toEqual([1,1])
  })
})
describe('linked-ring production',()=>{
  it('settles all six geometric binary products, gates the two new pairs, and fades at tangency',()=>{
    const checkPair=(elements:readonly (keyof typeof types)[],distance=.42,level=6,unlocked=true)=>{
      let doc=emptySpatialDoc();for(const [i,e]of elements.entries()){const p={x:(i-.5)*distance,y:0,z:0};doc=addSpatial(doc,'sphere',{...p,r:.3});doc=addSpatial(doc,'solid',{...p,r:.025},{solid:types[e]})}
      return analyze(doc,{...ctx(),ruleState:id=>!unlocked&&id==='st.space.binaryComplete'?'unknown':'mastered',dimension:{level,capacity:4096,depth:2,planeLevel:3}})
    }
    for(const [product,elements]of Object.entries(SECONDARY_FUSIONS)){
      const a=checkPair(elements);expect(a.output[product as ElementId]).toBeGreaterThan(0);expect(a.spatial!.fusions).toHaveLength(1);expect(a.spatial!.fusions[0].route).toBe('geometric')
      expect(checkPair(elements,.59999).output[product as ElementId]).toBeLessThan(a.output[product as ElementId]);expect(checkPair(elements,.6).output[product as ElementId]).toBe(0)
    }
    const locked=checkPair(['fire','wind'],.42,4,false)
    expect(locked.output.fireWind).toBe(0)
    expect(locked.observations).toContainEqual(expect.objectContaining({rule:'st.space.binaryComplete'}))
  })

  it('settles the fixed three-ring chain despite disjoint end spheres and no common triple point',()=>{
    const result=analyze(chain()),fusion=result.spatial!.fusions.find(f=>f.product==='fireEarthWater')!
    expect(result.spatial!.complete).toBe(true);expect(fusion.route).toBe('linked')
    expect(fusion.rings).toHaveLength(3);expect(fusion.links).toHaveLength(2);expect(fusion.stability).toBeCloseTo(1,12)
    expect(result.spatial!.confluences!.some(g=>g.sourceSets.length===3&&g.route==='geometric')).toBe(false)
    expect(fusion.value).toBeCloseTo(result.spatial!.cores[0].value*.75,12)
  })
  it('requires the branch but preserves an early discovery and its research discount evidence',()=>{
    const locked=analyze(chain(),ctx(false))
    expect(locked.output.fireEarthWater).toBe(0)
    expect(locked.observations).toContainEqual(expect.objectContaining({rule:'st.space.link'}))
    expect(analyze(chain()).output.fireEarthWater).toBeGreaterThan(0)
    const game=new Game(),price=game.researchCost('r.dimension.link').fireWind
    game.notice(locked)
    expect(game.researchDiscount('r.dimension.link')).toBe(.5)
    expect(game.researchCost('r.dimension.link').fireWind.eq(price.mul(.5))).toBe(true)
    expect(game.hasResearch('r.dimension.link')).toBe(false)
  })
  it('does not duplicate source allocation across geometric and linked paths or duplicate geometry',()=>{
    const original=chain(),before=analyze(original);let duplicate=original
    for(const o of original.spatial.objects)duplicate=addSpatial(duplicate,o.kind,o.p,{solid:o.solid})
    const after=analyze(duplicate),sources=after.spatial!.fusions.flatMap(f=>f.sources)
    expect(new Set(sources).size).toBe(sources.length)
    expect(after.output.fireEarthWater).toBeCloseTo(before.output.fireEarthWater,12)
    expect(after.spatial!.cores).toHaveLength(3)
  })
  it('refuses empty-ring relays, sources centered in another domain, and unequal equator radii',()=>{
    const original=chain()
    const noMiddle={...original,spatial:{...original.spatial,objects:original.spatial.objects.filter(o=>o.id!=='v6')}}
    expect(analyze(noMiddle).output.fireEarthWater).toBe(0)
    const unequal={...original,spatial:{...original.spatial,objects:original.spatial.objects.map(o=>o.id==='v5'?{...o,p:{...o.p,r:.24}}:o)}}
    expect(analyze(unequal).output.fireEarthWater).toBe(0)
    const misplaced={...original,spatial:{...original.spatial,objects:original.spatial.objects.map(o=>o.id==='v3'?{...o,p:{...o.p,x:-.1}}:o)}}
    expect(analyze(misplaced).output.fireEarthWater).toBe(0)
  })
  it('completes fixed 128/8 and 512/32 productive ring drafts without truncating candidates or source groups',()=>{
    for(const [count,refs]of [[128,8],[512,32]] as const){
      const sample=linkedSpatialBench(count,refs),game=new Game()
      game.state.ward=6;game.state.flags.ending=1;game.state.research=R.research.all().map(r=>r.id)
      for(const r of R.rules.all())game.state.rules[r.id]='mastered'
      game.invalidate()
      const child=game.createDesign('benchmark planar',sample.library[1])
      const doc={...sample.doc,spatial:{...sample.doc.spatial,objects:sample.doc.spatial.objects.map(o=>o.kind==='planar'?{...o,p:{...o.p,did:Number(child.slice(1))}}:o)}}
      const result=game.analyzeDoc(doc)
      expect(doc.spatial.objects).toHaveLength(count);expect(result.spatial!.complete).toBe(true)
      expect(result.spatial!.candidateCount).toBeLessThan(100000)
      expect(result.spatial!.fusions.filter(f=>f.route==='linked'&&f.sources.length===3)).toHaveLength(sample.groups)
    }
  })
  it('calibrates every tier-three product to 1.5 times its complete furnace chain, without double income boosts',()=>{
    const env={stats:new StatSheet(new Map(R.stats.all().map(s=>[s.id,s])),[{stat:'dimension.stage',op:'set',value:6,source:'test'}]),unit:new Decimal(1),inv:1,k:1}
    for(const [product,elements]of Object.entries(TERNARY_FUSIONS)){
      const doc=chain(elements),analysis=analyze(doc),economy=settleEconomy(analysis,ctx()).economy
      const emptyCenters=[{x:.4,y:-.4,z:0},{x:-.4,y:.4,z:0},{x:0,y:-.4,z:.4}]
      const furnaceDoc={...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map((o,i)=>o.kind==='sphere'||o.kind==='circle'?{...o,p:{...o.p,...emptyCenters[Math.floor(i/3)]}}:o)}}
      const furnaceAnalysis=analyze(furnaceDoc),furnaceEconomy=settleEconomy(furnaceAnalysis,ctx()).economy
      expect(furnaceAnalysis.spatial!.complete).toBe(true);expect(furnaceAnalysis.output[product as ElementId]).toBe(0)
      expect(furnaceAnalysis.load).toBeCloseTo(analysis.load,12)
      for(const e of elements)expect(furnaceAnalysis.output[e]).toBeCloseTo(analysis.output[e],12)
      const supplied=Object.fromEntries(Object.entries(furnaceEconomy.output).map(([e,v])=>[e,v.toNumber()])) as Flow
      for(const recipe of TERNARY_RECIPES.filter(r=>r.product===product)){
        let input=supplied
        if(recipe.ingredients.length===2){const index=R.nodes.must('fusion');const fused=recipe.ingredients[0].element;const ids=['steam','magma','thunder','dust','fireWind','earthWater'];input=index.solve({id:'f',type:'fusion',x:0,y:0,cfg:{recipe:ids.indexOf(fused)}},{in:input},env).out.out}
        const out=R.nodes.must('fusion3').solve({id:'t',type:'fusion3',x:0,y:0,cfg:{recipe:TERNARY_RECIPES.indexOf(recipe)}},{in:input},env).out.out
        expect(economy.output[recipe.product].div(out[recipe.product]).toNumber()).toBeCloseTo(1.5,9)
      }
      const boosted=settleEconomy(analysis,{...ctx(),elementIncome:{fire:'1e500',earth:'1e500',water:'1e500',wind:'1e500'}}).economy.output[product as keyof typeof economy.output]
      expect(boosted.div(economy.output[product as keyof typeof economy.output]).log10().toNumber()).toBeCloseTo(500,9)
    }
  })
})
