import { describe,expect,it } from 'vitest'
import '../src/content'
import type { Params } from '../src/core/sigil/types'
import { defaultContext } from '../src/core/sigil/analyze'
import { analyzeSpatial } from '../src/core/spatial/analyze'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc,type SpatialSigilDoc,type SolidKind } from '../src/core/spatial/types'
import { solidGeometry } from '../src/core/spatial/solids'
import { add3,dist3,scale3,v3 } from '../src/core/spatial/math'
const check=(doc:SpatialSigilDoc,unlocked=true)=>analyzeSpatial(doc,defaultContext({ruleState:id=>id==='st.space.duality'&&!unlocked?'unknown':'mastered',dimension:{level:6,capacity:4096,depth:2}}),{key:String(unlocked),document:()=>undefined,planar:()=>undefined})
function dualCage(kind:SolidKind){
  const g=solidGeometry(kind),centers=g.faces.map(face=>scale3(face.reduce((p,i)=>add3(p,g.vertices[i]),v3()),.4/face.length))
  let doc=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.4},{solid:kind}),edge=Infinity
  for(let i=0;i<centers.length;i++)for(let j=i+1;j<centers.length;j++)edge=Math.min(edge,dist3(centers[i],centers[j]))
  for(let i=0;i<centers.length;i++)for(let j=i+1;j<centers.length;j++)if(Math.abs(dist3(centers[i],centers[j])-edge)<1e-8){const a=centers[i],b=centers[j];doc=addSpatial(doc,'segment',{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z})}
  return doc
}
describe('solid duality',()=>{
  it('recognizes all five directed dual pairs from complete manual cages and applies 1.25 only after research',()=>{
    for(const kind of ['tetrahedron','cube','octahedron','icosahedron','dodecahedron'] as const){
      const doc=dualCage(kind),active=check(doc),locked=check(doc,false)
      expect(active.spatial!.cores).toHaveLength(2);expect(active.spatial!.dualities).toHaveLength(1)
      expect(active.total).toBeCloseTo(locked.total*1.25,12)
      expect(locked.observations).toContainEqual(expect.objectContaining({rule:'st.space.duality'}))
    }
  })
  it('matches shortcut and manually drawn tetrahedral duals and refuses incorrect scale/orientation',()=>{
    let shortcut=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.4},{solid:'tetrahedron'})
    shortcut=addSpatial(shortcut,'solid',{x:0,y:0,z:0,r:.4/3,rz:Math.PI/2},{solid:'tetrahedron'})
    expect(check(shortcut).total).toBeCloseTo(check(dualCage('tetrahedron')).total,12)
    for(const p of [{r:.14},{rz:0}] as Params[]){const wrong={...shortcut,spatial:{...shortcut.spatial,objects:shortcut.spatial.objects.map(o=>o.id==='v2'?{...o,p:{...o.p,...p}}:o)}};expect(check(wrong).spatial!.dualities).toHaveLength(0)}
  })
  it('allocates a core to at most one dual pair and refuses flat symmetry bonuses',()=>{
    let doc=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.4},{solid:'tetrahedron'})
    doc=addSpatial(doc,'solid',{x:0,y:0,z:0,r:.4/3,rz:Math.PI/2},{solid:'tetrahedron'})
    doc=addSpatial(doc,'solid',{x:0,y:0,z:0,r:.4/9,rz:Math.PI},{solid:'tetrahedron'})
    expect(check(doc).spatial!.dualities).toHaveLength(1)
    let flat=emptySpatialDoc();for(const [a,b]of [[[-.2,-.2],[.2,-.2]],[[.2,-.2],[.2,.2]],[[.2,.2],[-.2,.2]],[[-.2,.2],[-.2,-.2]]])flat=addSpatial(flat,'segment',{ax:a[0],ay:a[1],az:.1,bx:b[0],by:b[1],bz:.1})
    expect(check(flat).spatial!.symmetry).toBe(1)
  })
})
