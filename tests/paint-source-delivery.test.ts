import {describe,it,expect} from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import graduation from '../src/content/migrations/graduation-v1.json'
import {Game} from '../src/core/economy/game'
import {deserialize} from '../src/core/save/save'
import {R} from '../src/core/registry'
import {emptyDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {EconomicSigils} from '../src/core/sigil/economy'
import {measurePaint} from '../src/core/paint/geometry'
import {editPaint} from '../src/core/paint/edit'
import {paintContext} from '../src/core/paint/progression'
import {emptySpatialDoc} from '../src/core/spatial/types'
import {addSpatial} from '../src/core/spatial/ops'

function game(){const g=new Game(deserialize(JSON.stringify(graduation.state)))
 for(const r of R.research.all())if(r.id.startsWith('r.coating.')||r.campaign==='dimension')g.state.research.push(r.id)
 for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate();return g}
describe('individual painted source delivery across reference paths',()=>{
 it('preserves differing native source gains rather than redistributing the painted module total by geometric size',()=>{
  const g=game();let d=addShape(emptyDoc(),'tri',{cx:-.3,cy:0,R:.1,rot:0}).doc
  d=addShape(d,'tri',{cx:.3,cy:0,R:.15,rot:.1}).doc
  d=editPaint(d,['s1'],paintContext(g.state),{color:'fire'})
  const leaf=g.createDesign('Two different sources',d),engine=new EconomicSigils(g.state.designs,g.ctx(),10,false)
  const raw=engine.evaluateUnpainted(leaf)!,colored=engine.evaluate(leaf)!,budget={used:measurePaint(d).used,dilution:1}
  const sources=raw.analysis.cores.map(c=>c.core.id)
  expect(new Decimal(engine.sourceValue(leaf,sources[0],budget)!.value).div(engine.sourceValue(leaf,sources[0])!.value).toNumber()).toBeCloseTo(1.15)
  expect(new Decimal(engine.sourceValue(leaf,sources[1],budget)!.value).div(engine.sourceValue(leaf,sources[1])!.value).toNumber()).toBeCloseTo(1)
  const sum=sources.reduce((n,id)=>n.add(engine.sourceValue(leaf,id,budget)!.value),new Decimal(0))
  expect(sum.div(colored.economy.output.fire).toNumber()).toBeCloseTo(1)
 })
 it('transports exact per-source shares through two differently scaled nested placements and agrees with the spatial module output',()=>{
  const g=game(),d=editPaint(addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc,['s1'],paintContext(g.state),{color:'fire'})
  const leaf=g.createDesign('Leaf',d),did=Number(leaf.slice(1))
  let root=addShape(emptyDoc(),'sub',{cx:-.4,cy:0,r:.2,rot:0,did}).doc
  root=addShape(root,'sub',{cx:.4,cy:0,r:.3,rot:.4,did}).doc
  const parent=g.createDesign('Parent',root),engine=new EconomicSigils(g.state.designs,g.ctx(),10,false),core=engine.evaluateUnpainted(leaf)!.analysis.cores[0].core.id
  const used=measurePaint(root,id=>g.state.designs['d'+id]?.doc).used,budget={used,dilution:1}
  const sum=root.shapes.reduce((n,s)=>n.add(engine.sourceValue(parent,s.id+'/'+core,budget)!.value),new Decimal(0))
  expect(sum.div(engine.evaluate(parent)!.economy.output.fire).toNumber()).toBeCloseTo(1)
  const space=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:.5,did:Number(parent.slice(1))})
  expect(g.economicForDoc(space)!.output.fire.div(g.economicForDesign(parent)!.output.fire).toNumber()).toBeCloseTo(.25)
 })
})
