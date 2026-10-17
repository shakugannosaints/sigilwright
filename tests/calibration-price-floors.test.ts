import { expect,it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'
import { researchPriceFloors } from '../tools/audits/research-price-floors'

it('closes quotation floors before purchase without mutating the paid campaign or finite growth',()=>{
  const definitions=R.research.all().map(r=>({r,cost:{...r.cost},curves:Object.fromEntries(Object.entries(r.costCurves??{}).map(([c,v])=>[c,{...v}]))}))
  try{
    const player=new Game(),probe=new Game(),id='r.d.petal',parent=R.research.must('r.rose')
    player.state.ward=4;player.state.research=[id];player.state.researchLv[id]=3
    const state=serialize(player.state)
    const ratio=()=>{
      probe.state.researchLv={};const first=probe.researchCost(id).insight
      probe.state.researchLv={[id]:3};return probe.researchCost(id).insight.div(first).toNumber()
    }
    const growth=ratio()
    parent.cost.insight='1e240';parent.costCurves!.insight={...parent.costCurves!.insight,base:'1e240'}
    const floors=researchPriceFloors()
    expect(floors.some(f=>f.id===id&&f.parent===parent.id)).toBe(true)
    probe.state.researchLv={}
    expect(probe.researchCost(id).insight.gte(probe.researchCost(parent.id).insight)).toBe(true)
    expect(ratio()/growth).toBeCloseTo(1,10)
    expect(serialize(player.state)).toBe(state)
    expect(researchPriceFloors()).toEqual([])
  }finally{for(const {r,cost,curves}of definitions){r.cost=cost;r.costCurves=curves}}
})
