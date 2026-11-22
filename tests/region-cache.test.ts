import {expect,it} from 'vitest'
import '../src/content'
import {analyze,defaultContext} from '../src/core/sigil/analyze'
import {buildFeatures} from '../src/core/sigil/features'
import {regionCacheStats,regionGeometry,inRegion,type Region} from '../src/core/geometry/regions'
import {domainGeometry,interweaves} from '../src/core/geometry/work-domains'
import {emptyDoc,type SigilDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {paintInterval} from '../src/core/ink/pigment'
import {symmetryGeometry} from '../src/core/sigil/symmetry-geometry'
const ctx=defaultContext({precision:0,wardTier:6,capacity:100})
const drawing=()=>addShape(addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.79}).doc,'tri',{cx:0,cy:0,R:.27,rot:.1}).doc
const inspect=(doc:SigilDoc)=>regionGeometry(buildFeatures(doc,ctx))

it('classifies crossing circles without solving outline relations and preserves the full processing result',()=>{
  const doc=addShape(addShape(emptyDoc(),'circle',{cx:-.2,cy:0,r:.4}).doc,'circle',{cx:.2,cy:0,r:.4}).doc
  const geometry=buildFeatures(doc,ctx),before=regionCacheStats()
  const pairs=interweaves(geometry)
  expect(pairs).toHaveLength(1)
  expect(regionCacheStats()).toEqual(before)
  expect(domainGeometry(geometry).g.relations.length).toBeGreaterThan(0)
  const reference=buildFeatures(doc,ctx)
  domainGeometry(reference)
  expect(interweaves(reference)).toEqual(pairs)
})

it('keeps exact containment at boundaries, holes and concave shapes after bounds pruning',()=>{
  const polygon=(p:{x:number;y:number},vs:{x:number;y:number}[])=>{
    let yes=false
    for(let i=0,j=vs.length-1;i<vs.length;j=i++) {
      const a=vs[i],b=vs[j]
      if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes
    }
    return yes
  }
  const region={outer:[{x:-1,y:-1},{x:1,y:-1},{x:1,y:0},{x:0,y:0},{x:0,y:1},{x:-1,y:1}],
    holes:[[{x:-.8,y:-.8},{x:-.2,y:-.8},{x:-.2,y:-.2},{x:-.8,y:-.2}]]} as Region
  for(let x=-12;x<=12;x++)for(let y=-12;y<=12;y++)for(const delta of [0,1e-12,-1e-12]) {
    const p={x:x/10+delta,y:y/10+delta}
    expect(inRegion(p,region)).toBe(polygon(p,region.outer)&&!region.holes.some(h=>polygon(p,h)))
  }
})

it('shares only physical regions across different quality and economic contexts',()=>{
  const doc=drawing(),a=analyze(doc,ctx),b=analyze(structuredClone(doc),{...ctx,capacity:.01,localSubLoad:true,ins:{slots:5,cap:2,a:.1,p:.7,capRatio:.25}})
  expect(a.features).not.toBe(b.features);expect(a.total).not.toBe(b.total)
  expect(regionGeometry(a.features)).toBe(regionGeometry(b.features))
})
it('rejects equal source IDs with changed exact geometry, even below quantization tolerance',()=>{
  const doc=drawing(),old=inspect(doc),changed={...doc,shapes:doc.shapes.map((s,i)=>i? s:{...s,p:{...s.p,r:s.p.r+1e-10}})}
  const next=inspect(changed)
  expect(next).not.toBe(old);expect(next.area).not.toBe(old.area)
})
it('keeps new provenance and precision-dependent active shapes separate',()=>{
  const doc=drawing(),old=inspect(doc),renamed={...doc,shapes:doc.shapes.map(s=>({...s,id:'new-'+s.id}))}
  const next=inspect(renamed)
  expect(next).not.toBe(old);expect(next.edges.every(e=>e.shapeIds.every(id=>id.startsWith('new-')))).toBe(true)
  expect(regionGeometry(buildFeatures(doc,{...ctx,precision:.4}))).not.toBe(old)
})
it('includes proven reflection axes in physical cache identity',()=>{
  const doc=drawing(),a=buildFeatures(doc,ctx),b=buildFeatures(structuredClone(doc),ctx)
  const line=(angle:number)=>addShape(emptyDoc(),'segment',{x1:-.5*Math.cos(angle),y1:-.5*Math.sin(angle),x2:.5*Math.cos(angle),y2:.5*Math.sin(angle)}).doc
  a.geometry=symmetryGeometry(line(0).shapes);b.geometry=symmetryGeometry(line(.17).shapes)
  expect(regionGeometry(a)).not.toBe(regionGeometry(b))
})
it('preserves duplicate stroke aliases when sharing a physical arrangement',()=>{
  const doc=drawing(),old=inspect(doc),aliased={...doc,shapes:[...doc.shapes,{...doc.shapes[0],id:'alias',seq:99}]}
  const next=inspect(aliased)
  expect(next).not.toBe(old);expect(next.edges.some(e=>e.shapeIds.includes('alias'))).toBe(true)
  expect(inspect(structuredClone(aliased))).toBe(next)
})
it('reattaches each paid paint document without leaking pigments into shared geometry',()=>{
  const doc=drawing(),f=buildFeatures(doc,ctx),native=regionGeometry(f)
  const fire={...doc,shapes:doc.shapes.map(s=>paintInterval(s,0,1,{fire:20}))}
  const water={...doc,shapes:doc.shapes.map(s=>paintInterval(s,0,1,{water:30}))}
  const a=regionGeometry(f,fire),b=regionGeometry(f,water)
  expect(a.regions).toBe(native.regions);expect(b.regions).toBe(native.regions)
  expect(a.edges.flatMap(e=>e.sources).every(p=>fire.shapes.includes(p.shape))).toBe(true)
  expect(b.edges.flatMap(e=>e.sources).every(p=>water.shapes.includes(p.shape))).toBe(true)
  expect(native.edges.flatMap(e=>e.sources).every(p=>!p.shape.ink)).toBe(true)
})
