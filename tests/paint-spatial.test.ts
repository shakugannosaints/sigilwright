import {describe,expect,it} from 'vitest'
import '../src/content'
import {defaultContext} from '../src/core/sigil/analyze'
import {analyzeSpatial} from '../src/core/spatial/analyze'
import {addSpatial} from '../src/core/spatial/ops'
import {emptySpatialDoc,type SpatialSigilDoc} from '../src/core/spatial/types'
import {settleEconomy} from '../src/core/sigil/economy'
import {SOLID_ELEMENTS,solidGeometry} from '../src/core/spatial/solids'
import {center3,composeRotation,dist3,dot3,inverseRotate3,rotate3,scale3,sub3} from '../src/core/spatial/math'
import {ELEMENTS,type ElementId} from '../src/core/sigil/types'
import {paintInterval} from '../src/core/paint/profile'
import {PAINT_LAWS,type PaintBand,type PaintContext} from '../src/core/paint/types'

const band=(e:ElementId):PaintBand[]=>[{from:0,to:1,color:e,strength:1}]
const paint:PaintContext={version:1,grade:6,budget:48,colors:[...ELEMENTS],laws:[...PAINT_LAWS],levels:Object.fromEntries(PAINT_LAWS.map(l=>[l,12]))}
const ctx=(colored=true)=>defaultContext({paint:colored?paint:undefined,dimension:{level:6,capacity:4096,depth:3,planeLevel:3}})
const analysis=(doc:SpatialSigilDoc)=>analyzeSpatial(doc,ctx(),{key:'paint',document:()=>undefined,planar:()=>undefined})
const economy=(doc:SpatialSigilDoc,colored=true)=>settleEconomy(analysis(doc),ctx(colored),undefined,true,undefined,doc).economy
function pair(){
 let doc=emptySpatialDoc()
 for(const [i,solid]of (['tetrahedron','icosahedron'] as const).entries()){
  const p={x:(i-.5)*.42,y:0,z:0};doc=addSpatial(doc,'sphere',{...p,r:.3});doc=addSpatial(doc,'solid',{...p,r:.025},{solid})
 }
 return doc
}
function chain(){
 let doc=emptySpatialDoc()
 for(const [i,solid]of (['tetrahedron','cube','icosahedron'] as const).entries()){
  const center={x:(i-1)*.3,y:0,z:0},base=[.1,.08,.06][i]
  doc=addSpatial(doc,'sphere',{...center,r:.25});doc=addSpatial(doc,'circle',{...center,r:.25,rx:i===1?Math.PI/2:0,ry:0,rz:0})
  doc=addSpatial(doc,'solid',{...center,r:.03*Math.cbrt(.1/base)},{solid})
 }
 return doc
}
describe('true spatial coloring and shared economic allocation',()=>{
 it('colors physical solid edges and valid sphere domains, without changing geometric quality',()=>{
  const base=pair(),raw=economy(base,false),doc={...base,spatial:{...base.spatial,objects:base.spatial.objects.map(o=>({...o,
   paint:o.solid?band(SOLID_ELEMENTS[o.solid]):band('steam')}))}}
  const result=economy(doc)
  expect(result.spatialComplete).toBe(true)
  expect(result.output.steam.div(raw.output.steam).toNumber()).toBeCloseTo(2.05*1.2)
  expect(result.paint!.lines.some(l=>l.law==='domain'&&Math.abs(l.score-1)<1e-8)).toBe(true)
  expect(analysis(doc).geometricFour).toBe(analysis(base).geometricFour)
 })
 it('implements the fixed three-ring sequence with base colors only and stays rigid-rotation invariant',()=>{
  const base=chain(),a=analysis(base),proof=a.spatial!.confluences!.find(g=>g.route==='linked'&&g.sourceSets.length===3)!
  const elements=['fire','earth','water'] as ElementId[],rings=proof.rings!
  const objects=base.spatial.objects.map(o=>({...o,paint:o.solid?band(SOLID_ELEMENTS[o.solid]):o.kind==='circle'?band(elements[rings.indexOf(o.id)]):undefined}))
  for(const link of proof.links!)for(const [id,other]of [[link.a,link.b],[link.b,link.a]]){
   const o=objects.find(o=>o.id===id)!,neighbor=a.spatial!.circles!.find(c=>c.id===other)!,c=a.spatial!.circles!.find(c=>c.id===id)!
   const p=link.points.find(p=>Math.abs(dist3(p,c.c)-c.r)<1e-8&&Math.abs(dot3(sub3(p,c.c),c.n))<1e-8&&dist3(p,neighbor.c)<neighbor.r-1e-8)!
   const local=inverseRotate3(sub3(p,center3(o.p)),o.p),t=((Math.atan2(local.y,local.x)/(2*Math.PI))%1+1)%1,e=elements[rings.indexOf(other)]
   let lo=t-.125,hi=t+.125
   if(lo<0){o.paint=paintInterval(o.paint,1+lo,1,e);lo=0}
   if(hi>1){o.paint=paintInterval(o.paint,0,hi-1,e);hi=1}
   o.paint=paintInterval(o.paint,lo,hi,e)
  }
  const doc={...base,spatial:{...base.spatial,objects}},result=economy(doc),raw=economy(base,false)
  expect(result.output.fireEarthWater.div(raw.output.fireEarthWater).toNumber()).toBeCloseTo(2.05*1.2)
  expect(result.paint!.lines.find(l=>l.law==='link'&&l.element==='fireEarthWater')!.score).toBeCloseTo(1)
  const uniform={...doc,spatial:{...doc.spatial,objects:objects.map(o=>o.kind==='circle'?{...o,paint:band(elements[rings.indexOf(o.id)])}:o)}}
  const simple=economy(uniform)
  expect(simple.spatialComplete).toBe(true)
  expect(simple.paint!.lines.find(l=>l.law==='link'&&l.element==='fireEarthWater')!.score).toBe(0)
  expect(simple.output.fireEarthWater.lt(result.output.fireEarthWater)).toBe(true)
  const rotation={rx:.31,ry:.47,rz:.82},turned={...doc,spatial:{...doc.spatial,objects:objects.map(o=>{
   const c=rotate3(center3(o.p),rotation);return {...o,p:{...o.p,...c,...composeRotation(rotation,o.p)}}
  })}}
  expect(economy(turned).output.fireEarthWater.toNumber()).toBeCloseTo(result.output.fireEarthWater.toNumber(),12)
 })
 it('uses the same painted physical cage for manual and shortcut solids',()=>{
  const shortcut=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.2},{solid:'cube'}),g=solidGeometry('cube')
  const doc={...shortcut,spatial:{...shortcut.spatial,objects:shortcut.spatial.objects.map(o=>({...o,paint:band('earth')}))}}
  let manual=emptySpatialDoc()
  for(const [x,y]of g.edges){const a=scale3(g.vertices[x],.2),b=scale3(g.vertices[y],.2);manual=addSpatial(manual,'segment',{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z})}
  manual={...manual,spatial:{...manual.spatial,objects:manual.spatial.objects.map(o=>({...o,paint:band('earth')}))}}
  expect(economy(manual).output.earth.toNumber()).toBeCloseTo(economy(doc).output.earth.toNumber(),12)
 })
 it('combines correct dual colors under the shared source cap and does not repair a wrong dual orientation',()=>{
  let raw=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.4},{solid:'tetrahedron'})
  raw=addSpatial(raw,'solid',{x:0,y:0,z:0,r:.4/3,rz:Math.PI/2},{solid:'tetrahedron'})
  const colored={...raw,spatial:{...raw.spatial,objects:raw.spatial.objects.map(o=>({...o,paint:band('fire')}))}}
  const result=economy(colored),base=economy(raw,false)
  expect(result.output.fire.div(base.output.fire).toNumber()).toBeCloseTo(2.5)
  expect(result.paint!.lines.filter(l=>l.law==='duality'&&Math.abs(l.score-1)<1e-8)).toHaveLength(2)
  const wrong={...colored,spatial:{...colored.spatial,objects:colored.spatial.objects.map((o,i)=>i?{...o,paint:band('water')}:o)}}
  expect(economy(wrong).paint!.lines.filter(l=>l.law==='duality').every(l=>l.score===0)).toBe(true)
  expect(economy(wrong).output.steam.eq(0)).toBe(true)
  const turned={...colored,spatial:{...colored.spatial,objects:colored.spatial.objects.map((o,i)=>i?{...o,p:{...o.p,rz:0}}:o)}}
  expect(analysis(turned).spatial!.dualities).toHaveLength(0)
  expect(economy(turned).paint!.lines.some(l=>l.law==='duality')).toBe(false)
 })
 it('retains authentic geometry failure and refuses a colored tangent or duplicated source payout',()=>{
  const base=pair(),doc={...base,spatial:{...base.spatial,objects:base.spatial.objects.map(o=>({...o,paint:o.solid?band(SOLID_ELEMENTS[o.solid]):band('steam')}))}}
  let duplicate:SpatialSigilDoc=doc
  for(const o of doc.spatial.objects){duplicate=addSpatial(duplicate,o.kind,o.p,{solid:o.solid});duplicate={...duplicate,spatial:{...duplicate.spatial,objects:duplicate.spatial.objects.map((x,i)=>i===duplicate.spatial.objects.length-1?{...x,paint:o.paint}:x)}}}
  expect(economy(duplicate).output.steam.toNumber()).toBeCloseTo(economy(doc).output.steam.toNumber(),12)
  const tangent={...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>({...o,p:{...o.p,x:o.p.x<0?-.3:.3}}))}}
  expect(economy(tangent).output.steam.eq(0)).toBe(true)
 })
})
