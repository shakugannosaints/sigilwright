import { describe,expect,it } from 'vitest'
import '../src/content'
import { defaultContext } from '../src/core/sigil/analyze'
import { analyzeSpatial } from '../src/core/spatial/analyze'
import { addSpatial,deriveSpatial,resolveSpatial,updateSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc,type SpatialSigilDoc } from '../src/core/spatial/types'
import { solidGeometry } from '../src/core/spatial/solids'
import { circleContacts,dist3,rotate3,threeSpheres,v3 } from '../src/core/spatial/math'

const ctx=()=>defaultContext({wardTier:6,capacity:4096,precision:.00001,ruleState:()=> 'mastered',dimension:{level:6,capacity:4096,depth:2}})
const check=(doc:SpatialSigilDoc)=>analyzeSpatial(doc,ctx(),{key:'geometry',document:()=>undefined,planar:()=>undefined})
export function tripleDesign():SpatialSigilDoc {
  let doc=emptySpatialDoc()
  const centers=[v3(.3,0,0),v3(0,.3,0),v3(0,0,.3)]
  for(const [i,c]of centers.entries()) {
    doc=addSpatial(doc,'sphere',{...c,r:.3})
    doc=addSpatial(doc,'solid',{...c,r:.03,rx:0,ry:0,rz:0},{solid:['tetrahedron','cube','icosahedron'][i] as 'cube'})
  }
  return doc
}
describe('analytic spatial geometry',()=>{
  it('solves both transverse triple points and their physical residuals',()=>{
    const points=threeSpheres(v3(.3,0,0),.3,v3(0,.3,0),.3,v3(0,0,.3),.3)
    expect(points).toHaveLength(2)
    for(const p of points)for(const c of [v3(.3,0,0),v3(0,.3,0),v3(0,0,.3)])expect(dist3(p,c)).toBeCloseTo(.3,12)
  })
  it('rejects coincident and collinear sphere centers',()=>{
    expect(threeSpheres(v3(),.4,v3(),.4,v3(0,.2,0),.4)).toEqual([])
    expect(threeSpheres(v3(-.2,0,0),.4,v3(),.4,v3(.2,0,0),.4)).toEqual([])
  })
  it('checks a circle against the spherical workspace analytically between display samples',()=>{
    const angle=Math.PI/64,doc=addSpatial(emptySpatialDoc(),'circle',{x:.8*Math.cos(angle),y:.8*Math.sin(angle),z:0,r:.2001})
    const a=check(doc)
    expect(a.spatial!.issues).toContainEqual(expect.objectContaining({key:'bounds'}))
    expect(a.spatial!.paths).toHaveLength(0)
  })
  it('rejects a tangent triple and reduces yield continuously near degeneration',()=>{
    const r=.3,a=v3(r,0,0),b=v3(-r/2,r*Math.sqrt(3)/2,0),c=v3(-r/2,-r*Math.sqrt(3)/2,0)
    expect(threeSpheres(a,r,b,r,c,r)).toEqual([])
    const base=tripleDesign(),well=check(base).output.fireEarthWater
    const value=(radius:number)=>check({...base,spatial:{...base.spatial,objects:base.spatial.objects.map(o=>({...o,p:{...o.p,...(o.kind==='sphere'?{r:radius}:{})}}))}}).output.fireEarthWater
    expect(value(.271)).toBeLessThan(value(.281))
    expect(value(.281)).toBeLessThan(well)
  })
  it('does not turn projected crossings into spatial contacts',()=>{
    let doc=addSpatial(emptySpatialDoc(),'segment',{ax:-.5,ay:0,az:0,bx:.5,by:0,bz:0})
    doc=addSpatial(doc,'segment',{ax:0,ay:-.5,az:.1,bx:0,by:.5,bz:.1})
    expect(check(doc).spatial!.contacts).toHaveLength(0)
    doc=updateSpatial(doc,'v2',{az:0,bz:0})
    expect(check(doc).spatial!.contacts).toHaveLength(1)
  })
  it('finds exact oblique circle intersections between sampling vertices',()=>{
    const a={c:v3(),r:.43,n:v3(0,0,1)},b={c:v3(),r:.43,n:rotate3(v3(0,0,1),{rx:.37,ry:.81,rz:.27})}
    expect(circleContacts(a,b)).toHaveLength(2)
    let doc=addSpatial(emptySpatialDoc(),'circle',{x:0,y:0,z:0,r:.43,rx:0,ry:0,rz:0})
    doc=addSpatial(doc,'circle',{x:0,y:0,z:0,r:.43,rx:.37,ry:.81,rz:.27})
    const points=check(doc).spatial!.contacts
    expect(points).toHaveLength(2)
    expect(points.every(p=>Math.abs(dist3(p.point,v3())-.43)<1e-10)).toBe(true)
  })
  it('keeps exact sphere sections after distant-circle rejection, including a rigidly rotated section',()=>{
    let doc=addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.5})
    doc=addSpatial(doc,'circle',{x:0,y:0,z:.3,r:.4})
    doc=addSpatial(doc,'circle',{x:.8,y:0,z:0,r:.05})
    const a=check(doc),section=a.spatial!.contacts.filter(c=>c.kind==='circle')
    expect(section).toHaveLength(1);expect(section[0].ids).toEqual(['v1','v2']);expect(section[0].radius).toBeCloseTo(.4,12)
    const rotation={rx:.37,ry:.81,rz:.27}
    const turned={...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>({...o,p:{...o.p,...rotate3(v3(o.p.x,o.p.y,o.p.z),rotation),...(o.kind==='circle'?rotation:{})}}))}}
    expect(check(turned).spatial!.contacts.filter(c=>c.kind==='circle')).toHaveLength(1)
  })
  it('keeps a small gap between parallel circles',()=>{
    expect(circleContacts({c:v3(),r:.4,n:v3(0,0,1)},{c:v3(0,0,.00001),r:.4,n:v3(0,0,1)})).toEqual([])
  })
  it('updates bound geometry and reports lost transverse intersections',()=>{
    let doc=addSpatial(emptySpatialDoc(),'sphere',{x:-.2,y:0,z:0,r:.4})
    doc=addSpatial(doc,'sphere',{x:.2,y:0,z:0,r:.4})
    const derived=deriveSpatial('sphereSphere',doc.spatial.objects)!
    doc=addSpatial(doc,derived.kind,derived.p,{bind:{construct:'sphereSphere',sources:['v1','v2']}})
    const before=resolveSpatial(doc).objects[2].p.r
    doc=updateSpatial(doc,'v2',{x:.3})
    expect(resolveSpatial(doc).objects[2].p.r).toBeLessThan(before)
    doc=updateSpatial(doc,'v2',{x:.7})
    expect(resolveSpatial(doc).invalid).toEqual(['v3'])
  })
  it('recognizes all five complete regular solids once, including their hand-drawn edges',()=>{
    for(const kind of ['tetrahedron','cube','octahedron','icosahedron','dodecahedron'] as const) {
      const shortcut=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.25,rx:0,ry:0,rz:0},{solid:kind}),a=check(shortcut)
      expect(a.spatial!.cores).toHaveLength(1)
      let hand=emptySpatialDoc();const g=solidGeometry(kind)
      for(const [i,j]of g.edges) {const x=g.vertices[i],y=g.vertices[j];hand=addSpatial(hand,'segment',{ax:x.x*.25,ay:x.y*.25,az:x.z*.25,bx:y.x*.25,by:y.y*.25,bz:y.z*.25})}
      const b=check(hand)
      expect(b.spatial!.cores).toHaveLength(1)
      expect(b.total).toBeCloseTo(a.total,10)
      expect(b.spatial!.symmetry).toBe(a.spatial!.symmetry)
      const extra={ax:g.vertices[0].x*.25,ay:g.vertices[0].y*.25,az:g.vertices[0].z*.25,bx:.41,by:.32,bz:.27}
      const withLead=check(addSpatial(hand,'segment',extra)),shortcutLead=check(addSpatial(shortcut,'segment',extra))
      expect(withLead.spatial!.cores).toHaveLength(1)
      expect(withLead.total).toBeCloseTo(shortcutLead.total,10)
      expect(withLead.load).toBeCloseTo(shortcutLead.load,10)
    }
  })
  it('counts a triple sphere group once and allocates its three sources once',()=>{
    const a=check(tripleDesign()),f=a.spatial!.fusions.filter(f=>f.product==='fireEarthWater')
    expect(a.spatial!.complete).toBe(true)
    expect(f).toHaveLength(1);expect(f[0].points).toHaveLength(2);expect(f[0].angle).toBeCloseTo(1,12)
    expect(a.spatial!.fusions.flatMap(f=>f.sources)).toHaveLength(3)
    expect(a.output.fireEarthWater).toBeGreaterThan(0)
  })
  it('keeps fusion yield and symmetry invariant under a rigid rotation',()=>{
    const doc=tripleDesign(),a=check(doc),rotation={rx:.37,ry:.81,rz:.27}
    const turned={...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>{const c=rotate3(v3(o.p.x,o.p.y,o.p.z),rotation);return {...o,p:{...o.p,...c,...(o.kind==='solid'?rotation:{})}}})}}
    const b=check(turned)
    expect(b.output.fireEarthWater).toBeCloseTo(a.output.fireEarthWater,12)
    for(const kind of ['tetrahedron','cube','icosahedron'] as const) {
      const x=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.2,rx:0,ry:0,rz:0},{solid:kind})
      expect(check(updateSpatial(x,'v1',rotation)).spatial!.symmetry).toBe(check(x).spatial!.symmetry)
    }
  })
  it('does not multiply output through coincident duplicates',()=>{
    const doc=tripleDesign(),a=check(doc);let doubled=doc
    for(const o of doc.spatial.objects)doubled=addSpatial(doubled,o.kind,o.p,{solid:o.solid})
    const b=check(doubled)
    expect(b.spatial!.cores).toHaveLength(3);expect(b.spatial!.spheres).toHaveLength(3)
    expect(b.output.fireEarthWater).toBeCloseTo(a.output.fireEarthWater,12)
  })
  it('includes extra strokes in the symmetry test',()=>{
    const doc=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.2},{solid:'cube'})
    expect(check(doc).spatial!.symmetry).toBe(24)
    expect(check(addSpatial(doc,'segment',{ax:.03,ay:.05,az:.07,bx:.11,by:.13,bz:.17})).spatial!.symmetry).toBe(1)
    const g=solidGeometry('cube'),a=g.vertices[0],b=g.vertices[7]
    const chord=check(addSpatial(doc,'segment',{ax:a.x*.2,ay:a.y*.2,az:a.z*.2,bx:b.x*.2,by:b.y*.2,bz:b.z*.2}))
    expect(chord.spatial!.symmetry).toBeLessThan(24)
  })
  it('discovers spatial structure freely and observes manual solids before their research',()=>{
    let doc=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.2},{solid:'cube'})
    doc=addSpatial(doc,'sphere',{x:0,y:0,z:0,r:.2})
    const a=analyzeSpatial(doc,{...ctx(),ruleState:()=> 'unknown'},{key:'unknown',document:()=>undefined,planar:()=>undefined})
    expect(a.unknown).toContain('st.space.circumsphere')
    expect(a.output.earth).toBeCloseTo(check(doc).output.earth/5,10)
    let hand=emptySpatialDoc();const geo=solidGeometry('tetrahedron')
    for(const [i,j]of geo.edges){const a=geo.vertices[i],b=geo.vertices[j];hand=addSpatial(hand,'segment',{ax:a.x*.2,ay:a.y*.2,az:a.z*.2,bx:b.x*.2,by:b.y*.2,bz:b.z*.2})}
    const early=analyzeSpatial(hand,{...ctx(),dimension:{level:1,capacity:64,depth:2}},{key:'early',document:()=>undefined,planar:()=>undefined})
    expect(early.spatial!.cores).toHaveLength(0)
    expect(early.observations).toContainEqual(expect.objectContaining({rule:'core.space.tetrahedron'}))
  })
  it('does not expose a partial productive result after exceeding the object budget',()=>{
    const doc=tripleDesign();doc.spatial.objects.push(...Array.from({length:2049},(_,i)=>({id:`over${i}`,seq:100+i,kind:'point' as const,p:{x:0,y:0,z:0}})))
    const a=check(doc)
    expect(a.spatial!.complete).toBe(false);expect(a.total).toBe(0)
  })
})
