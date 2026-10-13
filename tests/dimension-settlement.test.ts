import { describe,expect,it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { defaultContext } from '../src/core/sigil/analyze'
import { settleEconomy } from '../src/core/sigil/economy'
import { analyzeSpatial } from '../src/core/spatial/analyze'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc,type SolidKind } from '../src/core/spatial/types'
import { StatSheet } from '../src/core/stats/stats'
import { generatorRates } from '../src/content/economy/nodes'
import { TERNARY_RECIPES } from '../src/content/economy/dimension'
import { SECONDARY_ELEMENTS, ELEMENTS } from '../src/core/sigil/types'
import { TERNARY_FUSIONS,secondaryOf } from '../src/core/elements'
import { zeroFlow } from '../src/core/graph/types'
import { deserialize,serialize } from '../src/core/save/save'
import { packPreview,unpackPreview,pointTransfers } from '../src/ui/studio/preview'

const context=()=>defaultContext({wardTier:6,capacity:4096,ruleState:()=> 'mastered',dimension:{level:6,capacity:4096,depth:2}})
const types={fire:'tetrahedron',earth:'cube',water:'icosahedron',wind:'octahedron'} as const
const coefficients={fire:.1,earth:.08,water:.06,wind:.1}
function balanced(bases:readonly (keyof typeof types)[]) {
  let doc=emptySpatialDoc()
  for(const [i,e]of bases.entries()) {
    const p={x:i===0?.3:0,y:i===1?.3:0,z:i===2?.3:0}
    doc=addSpatial(doc,'sphere',{...p,r:.3})
    doc=addSpatial(doc,'solid',{...p,r:.03*Math.cbrt(.1/coefficients[e]),rx:0,ry:0,rz:0},{solid:types[e] as SolidKind})
  }
  return doc
}
const resolver={key:'settlement',document:()=>undefined,planar:()=>undefined}
const stats=(mods:ConstructorParameters<typeof StatSheet>[1]=[])=>new StatSheet(new Map(R.stats.all().map(s=>[s.id,s])),mods)

describe('complete dimension production chain',()=>{
  it('calibrates all four products to twice both full furnace routes at equal source, slot and load budgets',()=>{
    for(const [product,bases]of Object.entries(TERNARY_FUSIONS)) {
      const ctx=context(),doc=balanced(bases),a=analyzeSpatial(doc,ctx,resolver),economy=settleEconomy(a,ctx).economy
      // Keep all source cores, objects, sphere radii and load. Place the three
      // unused domains away from the cores for an independent furnace baseline.
      const emptyCenters=[{x:.4,y:-.4,z:0},{x:-.4,y:.4,z:0},{x:0,y:-.4,z:.4}]
      let domain=0
      const furnaceDoc={...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.kind==='sphere'?{...o,p:{...o.p,...emptyCenters[domain++]}}:o)}}
      const furnaceAnalysis=analyzeSpatial(furnaceDoc,ctx,resolver),furnaceEconomy=settleEconomy(furnaceAnalysis,ctx).economy
      expect(furnaceAnalysis.spatial!.complete).toBe(true);expect(furnaceAnalysis.output[product as keyof typeof furnaceAnalysis.output]).toBe(0)
      expect(furnaceDoc.spatial.objects.length).toBe(doc.spatial.objects.length);expect(furnaceAnalysis.load).toBeCloseTo(a.load,12)
      for(const e of bases)expect(furnaceAnalysis.output[e]).toBeCloseTo(a.output[e],12)
      const env={stats:stats([{stat:'dimension.stage',op:'set',value:6,source:'test'}]),unit:new Decimal(1),inv:1,k:1}
      const supplied=generatorRates({...env,analysis:{...furnaceAnalysis,economy:furnaceEconomy}})
      const direct=generatorRates({...env,analysis:{...a,economy}})
      for(const recipe of TERNARY_RECIPES.filter(r=>r.product===product)) {
        let input=supplied
        if(recipe.ingredients.length===2){const fused=recipe.ingredients[0].element,index=SECONDARY_ELEMENTS.indexOf(fused as typeof SECONDARY_ELEMENTS[number]);input=R.nodes.must('fusion').solve({id:'f',type:'fusion',x:0,y:0,cfg:{recipe:index}},{in:input},env).out.out}
        const result=R.nodes.must('fusion3').solve({id:'t',type:'fusion3',x:0,y:0,cfg:{recipe:TERNARY_RECIPES.indexOf(recipe)}},{in:input},env).out.out
        expect(new Decimal(direct[recipe.product]).div(result[recipe.product]).toNumber()).toBeCloseTo(2,9)
      }
      expect(a.load).toBeLessThan(ctx.dimension!.capacity)
    }
  })
  it('applies base-element income once inside direct confluence, including extreme Decimal values',()=>{
    const doc=balanced(['fire','earth','water']),ctx=context(),a=analyzeSpatial(doc,ctx,resolver)
    const original=settleEconomy(a,ctx).economy.output.fireEarthWater
    const boosted=settleEconomy(a,{...ctx,elementIncome:{fire:'1e500',earth:'1e500',water:'1e500'}}).economy
    expect(boosted.output.fireEarthWater.div(original).log10().toNumber()).toBeCloseTo(500,9)
    expect(boosted.output.fire.eq(settleEconomy(a,ctx).economy.output.fire)).toBe(true)
  })
  it('locks ternary processing until its research, then modifies newly synthesized material once',()=>{
    const recipe=TERNARY_RECIPES[0],node={id:'f',type:'fusion3',x:0,y:0,cfg:{recipe:0}},input={...zeroFlow(),fire:4,earth:6,water:8,fireEarthWater:11}
    const env={stats:stats(),unit:new Decimal(1),inv:1,k:1}
    expect(R.nodes.must('fusion3').solve(node,{in:input},env).out.out).toEqual(input)
    env.stats=stats([{stat:'dimension.stage',op:'set',value:5,source:'test'},{stat:'dimension.fusion.mul',op:'mul',value:3,source:'test'},{stat:`${recipe.product}.mul`,op:'mul',value:7,source:'test'}])
    const out=R.nodes.must('fusion3').solve(node,{in:input},env).out.out
    expect(Number(out.fireEarthWater)).toBe(53)
    expect(Number(out.fire)).toBe(0);expect(Number(out.earth)).toBe(2);expect(Number(out.water)).toBe(4)
    expect(secondaryOf('fire','fire')).toBeUndefined();expect(secondaryOf('aether','fire')).toBeUndefined()
  })
  it('round-trips compact spatial worker buffers without losing coordinates or witnesses',()=>{
    const a=analyzeSpatial(balanced(['fire','earth','water']),context(),resolver),packed=packPreview(7,a),copy=structuredClone(packed),unpacked=unpackPreview(copy)
    expect(pointTransfers(packed.points)).toContain(packed.points.spatial!.xyz.buffer)
    expect(packed.analysis.spatial!.paths).toEqual([])
    expect(unpacked.spatial).toEqual(a.spatial)
  })
  it('keeps online and offline ternary furnace production and leftovers consistent',()=>{
    const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.flags.started=1
    g.state.research=R.research.all().filter(r=>r.id.startsWith('r.dimension.')).map(r=>r.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate()
    const id=g.createDesign('supply',balanced(['fire','earth','water'])),source=g.addNode('sigil',0,0,id,{combined:1})!,furnace=g.addNode('fusion3',150,0,undefined,{recipe:0})!
    expect(g.connect(source,'out',furnace,'in')).toBeTruthy()
    const raw=serialize(g.state),online=new Game(deserialize(raw)),offline=new Game(deserialize(raw))
    for(let i=0;i<120;i++)online.tick(.5,.5)
    offline.simulate(60)
    for(const e of ELEMENTS){expect(offline.state.res[e].sub(online.state.res[e]).abs().lte(online.state.res[e].abs().mul(1e-9).add(1e-12))).toBe(true)}
    expect(offline.state.res.fireEarthWater.gt(0)).toBe(true)
  })
})
