import { describe,expect,it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { FUSION_RECIPES,TERNARY_FUSIONS } from '../src/core/elements'
import { addFlow,flowDepths,fuseRecipeFlow,layeredFlow,zeroFlow } from '../src/core/graph/types'
import { emptySpatialDoc } from '../src/core/spatial/types'

describe('dimension recipes and production',()=>{
  it('provides all six binary pairs and four ternary products with four routes each',()=>{
    expect(FUSION_RECIPES.filter(r=>r.ingredients.length===2&&r.research!=='r.dimension.ternary')).toHaveLength(6)
    for(const product of Object.keys(TERNARY_FUSIONS))expect(FUSION_RECIPES.filter(r=>r.product===product)).toHaveLength(4)
  })
  it('consumes exact ingredients, passes leftovers and applies gains only to new material',()=>{
    for(const recipe of FUSION_RECIPES.filter(r=>r.research==='r.dimension.ternary')) {
      const input=zeroFlow();input.aether=7;input[recipe.product]=11
      recipe.ingredients.forEach((i,q)=>{input[i.element]=2+q})
      const out=fuseRecipeFlow(input,recipe.ingredients,recipe.product,new Decimal(recipe.yield*3))
      expect(Number(out[recipe.product])).toBe(14)
      expect(Number(out.aether)).toBe(7)
      recipe.ingredients.forEach((i,q)=>expect(Number(out[i.element])).toBe(q))
      const missing={...input,[recipe.ingredients[0].element]:0}
      expect(fuseRecipeFlow(missing,recipe.ingredients,recipe.product,new Decimal(3))).toBe(missing)
    }
  })
  it('keeps the deepest amplification history of consumed ingredients',()=>{
    const input=layeredFlow(new Map([[0,{...zeroFlow(),fire:4,earth:4}],[2,{...zeroFlow(),water:4}]]))
    const out=fuseRecipeFlow(input,[{element:'fire',amount:1},{element:'earth',amount:1},{element:'water',amount:1}],'fireEarthWater',new Decimal(.5))
    expect(Number(out.fireEarthWater)).toBe(2)
    expect(Number(flowDepths(out).get(2)!.fireEarthWater)).toBe(2)
    expect(Number(flowDepths(out).get(0)?.fireEarthWater??0)).toBe(0)
  })
  it('retains small channels beside enormous input magnitudes',()=>{
    const input=addFlow({...zeroFlow(),fire:new Decimal('1e500'),earth:new Decimal('1e500')},{...zeroFlow(),water:3})
    const out=fuseRecipeFlow(input,[{element:'fire',amount:1},{element:'earth',amount:1},{element:'water',amount:1}],'fireEarthWater',new Decimal(.5))
    expect(new Decimal(out.fireEarthWater).eq(1.5)).toBe(true)
    expect(Number(out.water)).toBe(0)
  })
  it('opens the spatial workshop with the first free post-graduation study without resetting the game',()=>{
    const g=new Game();g.state.flags.ending=1;g.state.ward=6;g.state.res.mana=new Decimal('1e100');g.invalidate()
    const before=g.state.res.mana.toString();g.research('r.dimension.entry')
    expect(g.hasResearch('r.dimension.entry')).toBe(true)
    expect(g.ctx().dimension?.level).toBe(1)
    expect(g.state.res.mana.toString()).toBe(before)
    expect(g.analyzeDoc(emptySpatialDoc()).spatial?.complete).toBe(true)
    expect(R.research.all().some(r=>r.id.startsWith('r.boundary.')||r.id.startsWith('r.ink.'))).toBe(false)
  })
  it('requires open practice evidence rather than buying through the chapter gates',()=>{
    const g=new Game();g.state.flags.ending=1;g.state.ward=6
    for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e300');g.invalidate()
    expect(g.research('r.dimension.entry')).toBe(true)
    expect(g.research('r.dimension.spheres')).toBe(false)
    g.state.dimensionProgress.practices.orientation=0
    expect(g.research('r.dimension.spheres')).toBe(true)
    expect(g.research('r.dimension.binaryGeometry')).toBe(true)
    expect(g.research('r.dimension.binary')).toBe(false)
    g.state.dimensionProgress.practices.binary=0
    expect(g.research('r.dimension.binary')).toBe(true)
    g.state.dimensionProgress.practices.supply=0
    expect(g.research('r.dimension.solids')).toBe(true)
    g.state.dimensionProgress.practices.solid=0
    expect(g.research('r.dimension.ternary')).toBe(true)
    g.state.dimensionProgress.practices.ternary=0
    expect(g.research('r.dimension.compound')).toBe(true)
    expect(g.ctx().dimension?.level).toBe(6)
  })
})
