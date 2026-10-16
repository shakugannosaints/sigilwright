import {describe,expect,it} from 'vitest'
import '../src/content'
import graduation from '../src/content/migrations/graduation-v1.json'
import {deserialize} from '../src/core/save/save'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {emptyDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {emptySpatialDoc} from '../src/core/spatial/types'
import {addSpatial} from '../src/core/spatial/ops'
import type {PaintResult} from '../src/core/paint/types'

function game(){
 const g=new Game(deserialize(JSON.stringify(graduation.state)))
 for(const r of R.research.all())if(r.campaign==='dimension')g.state.research.push(r.id)
 for(const r of R.rules.all())if(!r.id.startsWith('paint.'))g.state.rules[r.id]='mastered'
 g.invalidate();return g
}
function local(){
 let doc=emptyDoc()
 for(const [prim,cx]of [['tri',-.36],['hex',.36]]as const)doc=addShape(doc,prim,{cx,cy:0,R:.12,rot:0}).doc
 for(const cx of [-.2,.2])doc=addShape(doc,'circle',{cx,cy:0,r:.4}).doc
 return doc
}
describe('local planar and outer spatial fusion have one source ledger',()=>{
 it('preserves a referenced planar fusion with its complete dependencies and real source identities',()=>{
  const g=game(),child=g.createDesign('Planar',local()),raw=g.economicForDesign(child)!
  expect(raw.output.steam.gt(0)).toBe(true);expect(raw.planarConfluences).toHaveLength(1)
  const doc=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:1,did:Number(child.slice(1))}),actual=g.economicForDoc(doc)!
  expect(actual.output.steam.toNumber()).toBeCloseTo(raw.output.steam.toNumber(),10)
  expect(actual.spatialFusions?.filter(f=>f.route==='planar')).toHaveLength(1)
 })
 it('chooses between a planar lens and outer spheres instead of allocating the same sources twice',()=>{
  const g=game(),child=g.createDesign('Planar',local())
  let doc=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:1,did:Number(child.slice(1))})
  for(const x of [-.36,.36])doc=addSpatial(doc,'sphere',{x,y:0,z:0,r:.45})
  const actual=g.economicForDoc(doc)!,fusions=actual.spatialFusions!
  expect(fusions).toHaveLength(1)
  expect(fusions[0].product).toBe('steam')
  expect(new Set(fusions.flatMap(f=>f.sources)).size).toBe(fusions.flatMap(f=>f.sources).length)
 })
 it('records verified color descriptions without granting purchases, discounts or stage practices',()=>{
  const g=game();g.state.research.push('r.coating.entry');g.invalidate()
  const before={...g.state.dimensionProgress.practices},evidence:PaintResult={version:1,complete:true,used:1,budget:8,dilution:1,
   source:{},fusion:{},lines:[{law:'weave',score:.8,gain:0,active:false,ids:['v1','v2'],element:'steam'}]}
  g.noticePaint(evidence);g.noticePaint(evidence)
  expect(g.state.rules['paint.weave']).toBe('aware');expect(g.state.researchDiscoveries.filter(id=>id==='r.coating.law.weave')).toHaveLength(0)
  expect(g.researchDiscount('r.coating.law.weave')).toBe(1)
  expect(g.researchDiscount('r.coating.refine.weave')).toBe(1)
  expect(g.state.dimensionProgress.practices).toEqual(before)
 })
})
