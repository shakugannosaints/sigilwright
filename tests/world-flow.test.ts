import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import { addFlow, amplifyFlow, consumeFlow, elementFlow, flowDepths, fuseFlow, fuseRecipeFlow, internalFlow, layeredFlow, markInternal, scaleFlow, zeroFlow } from '../src/core/graph/types'
import { FUSION_RECIPES } from '../src/core/elements'

const owned = (parts: Partial<ReturnType<typeof zeroFlow>>) => markInternal({...zeroFlow(),...parts})
describe('world flow provenance and actual consumption', () => {
  it('does not classify a recipe with an external ingredient as internal production', () => {
    const f = addFlow(owned({fire:4}), {...zeroFlow(),earth:4})
    const out = fuseFlow(f,'fire','earth','magma',new Decimal(1))
    expect(new Decimal(out.magma).eq(4)).toBe(true)
    expect(new Decimal(internalFlow(out).magma).eq(0)).toBe(true)
  })
  it('tracks only the possible internal batches of a mixed pool', () => {
    const f = addFlow(owned({fire:4,earth:8}), {...zeroFlow(),fire:4})
    const out = fuseFlow(f,'fire','earth','magma',new Decimal(1))
    expect(new Decimal(out.magma).eq(8)).toBe(true)
    expect(new Decimal(internalFlow(out).magma).eq(4)).toBe(true)
  })
  it('tracks every tertiary recipe without relabelling existing external products', () => {
    for (const recipe of FUSION_RECIPES.filter(r=>r.research==='r.dimension.ternary')) {
      const raw=zeroFlow(); for(const i of recipe.ingredients) raw[i.element]=4
      const f=addFlow(markInternal(raw),{...zeroFlow(),[recipe.product]:11})
      const out=fuseRecipeFlow(f,recipe.ingredients,recipe.product,new Decimal(.5))
      expect(new Decimal(out[recipe.product]).eq(13),recipe.id).toBe(true)
      expect(new Decimal(internalFlow(out)[recipe.product]).eq(2),recipe.id).toBe(true)
      const missing=addFlow(owned(Object.fromEntries(recipe.ingredients.slice(1).map(i=>[i.element,4]))),{...zeroFlow(),[recipe.ingredients[0].element]:4})
      expect(new Decimal(internalFlow(fuseRecipeFlow(missing,recipe.ingredients,recipe.product,new Decimal(.5)))[recipe.product]).eq(0),recipe.id).toBe(true)
    }
  })
  it('retains internal shares through splitting and capacity-limited amplification', () => {
    const input=addFlow(owned({fire:3,earth:2}),{...zeroFlow(),fire:7})
    const amplified=amplifyFlow(input,3,f=>scaleFlow(f,2)).flow
    expect(new Decimal(internalFlow(amplified).fire).eq(6)).toBe(true)
    const picked=elementFlow(scaleFlow(amplified,.5),'fire')
    expect(new Decimal(internalFlow(picked).fire).eq(3)).toBe(true)
    expect(new Decimal(internalFlow(picked).earth).eq(0)).toBe(true)
  })
  it('consumes internal upkeep without spending external surplus or losing depth history', () => {
    const f=layeredFlow(new Map([[0,{...zeroFlow(),fire:10}],[2,owned({fire:4})]]))
    const out=consumeFlow(f,{fire:3},true)
    expect(new Decimal(out.fire).eq(11)).toBe(true)
    expect(new Decimal(internalFlow(out).fire).eq(1)).toBe(true)
    expect(new Decimal(flowDepths(out).get(0)!.fire).eq(10)).toBe(true)
    expect(new Decimal(flowDepths(out).get(2)!.fire).eq(1)).toBe(true)
    expect(JSON.stringify(out)).not.toContain('world')
  })
  it('keeps a small internally produced channel beside enormous external flow', () => {
    const f=addFlow(owned({fire:3}),{...zeroFlow(),fire:new Decimal('1e500')})
    const out=consumeFlow(f,{fire:2},true)
    expect(new Decimal(internalFlow(out).fire).eq(1)).toBe(true)
    expect(new Decimal(out.fire).gte('1e499')).toBe(true)
  })
})
