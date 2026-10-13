import { expect,it } from 'vitest'
import { spatialTransformChanges } from '../src/ui/spatial/spatialTransforms'
import { addSpatial,resolveSpatial,updateSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { v3 } from '../src/core/spatial/math'

it('scales a point/segment layout along one axis without changing the other coordinates or accumulating proposals',()=>{
  let doc=addSpatial(emptySpatialDoc(),'point',{x:.1,y:.2,z:.3})
  doc=addSpatial(doc,'segment',{ax:-.2,ay:.1,az:.3,bx:.2,by:.4,bz:.5})
  const original=JSON.stringify(doc),changes=spatialTransformChanges(doc.spatial.objects,'scale',2,v3(1,0,0),v3(),undefined,true)
  expect(changes[0].p).toEqual({x:.2,y:.2,z:.3})
  expect(changes[1].p).toEqual({ax:-.4,ay:.1,az:.3,bx:.4,by:.4,bz:.5})
  expect(spatialTransformChanges(doc.spatial.objects,'scale',2,v3(1,0,0),v3(),undefined,true)).toEqual(changes)
  expect(JSON.stringify(doc)).toBe(original)
})
it('reuses unchanged derived objects and invalidates only their changed source chain',()=>{
  let doc=addSpatial(emptySpatialDoc(),'plane',{x:0,y:0,z:0,rx:0,ry:0,rz:0})
  doc={...doc,spatial:{...doc.spatial,workPlaneId:'v1'}}
  doc=addSpatial(doc,'circle',{x:.1,y:0,z:0,r:.1})
  doc=addSpatial(doc,'point',{x:0,y:.1,z:0})
  const before=resolveSpatial(doc).objects[1],other=updateSpatial(doc,'v3',{y:.2}),same=resolveSpatial(other).objects[1]
  expect(same).toBe(before)
  const changed=updateSpatial(other,'v1',{z:.2}),after=resolveSpatial(changed).objects[1]
  expect(after).not.toBe(before);expect(after.p.z).toBeCloseTo(.2,12)
})
