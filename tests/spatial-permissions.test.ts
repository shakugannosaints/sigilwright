import {describe,it,expect} from 'vitest'
import '../src/content'
import {emptySpatialDoc} from '../src/core/spatial/types'
import {addSpatial,deriveSpatial,resolveSpatial,updateSpatial,deleteSpatial,currentWorkPlane} from '../src/core/spatial/ops'
import {spatialPermissionIssues,spatialEditPermission,workPlanePermission} from '../src/core/spatial/permissions'
import {center3,dist3,rotate3,transform3,v3} from '../src/core/spatial/math'
import {geometryDoc,sameDoc} from '../src/core/sigil/ops'
const cap=(planeLevel:number)=>({level:6,planeLevel})
describe('progressive spatial construction capabilities',()=>{
 it('rejects offset and arbitrary angles at every core-edit entry, while free planes preserve precision',()=>{
  const base=emptySpatialDoc(),offset=addSpatial(base,'planar',{x:.1,y:.2,z:.3,rx:0,ry:0,rz:0,did:2,scale:.1})
  expect(spatialEditPermission(base,offset,cap(0))).toBe('r.dimension.planeOffset')
  expect(spatialEditPermission(base,offset,cap(1))).toBeUndefined()
  const tilted=updateSpatial(offset,'v1',{rx:.123456789})
  expect(spatialEditPermission(offset,tilted,cap(2))).toBe('r.dimension.planeFree')
  expect(spatialPermissionIssues(tilted,cap(3)).size).toBe(0)
  expect(tilted.spatial.objects[0].p.rx).toBe(.123456789)
  expect(workPlanePermission({x:0,y:0,z:.1},cap(0))).toBe('r.dimension.planeOffset')
  expect(workPlanePermission({x:0,y:0,z:0,ry:Math.PI/2},cap(0))).toBeUndefined()
 })
 it('validates real sources, and updates framed circles and segments when the sources move',()=>{
  let doc=emptySpatialDoc()
  for(const p of [v3(.1,0,0),v3(0,.2,0),v3(0,0,.3)])doc=addSpatial(doc,'point',{...p})
  const plane=deriveSpatial('planePoints',doc.spatial.objects)!
  doc=addSpatial(doc,'plane',plane.p,{bind:{construct:'planePoints',sources:['v1','v2','v3']}})
  doc={...doc,spatial:{...doc.spatial,workPlaneId:'v4'}}
  doc=addSpatial(doc,'circle',{...plane.p,r:.05})
  const a=transform3(v3(.01,0,0),plane.p),b=transform3(v3(.02,0,0),plane.p)
  doc=addSpatial(doc,'segment',{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z})
  expect(spatialPermissionIssues(doc,cap(1)).get('v4')).toBe('r.dimension.planeConstruct')
  expect(spatialPermissionIssues(doc,cap(2)).size).toBe(0)
  const changed=updateSpatial(doc,'v1',{x:.2}),resolved=resolveSpatial(changed).objects
  expect(dist3(center3(resolved[4].p),center3(resolved[3].p))).toBeLessThan(1e-12)
  expect(dist3(rotate3(v3(0,0,1),resolved[4].p),rotate3(v3(0,0,1),resolveSpatial(doc).objects[4].p))).toBeGreaterThan(.05)
  const direction=rotate3(v3(1,0,0),resolved[3].p),moved=updateSpatial(changed,'v6',{ax:resolved[5].p.ax+direction.x*.01,ay:resolved[5].p.ay+direction.y*.01,az:resolved[5].p.az+direction.z*.01})
  expect(resolveSpatial(moved).objects[5].frame?.local.ax).toBeCloseTo(.02,10)
  expect(deleteSpatial(changed,['v1']).spatial.objects.map(o=>o.id)).toEqual(['v2','v3'])
 })
 it('switches working planes without changing geometric cache identity or previously drawn objects',()=>{
  let doc=addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.3})
  const switched={...doc,spatial:{...doc.spatial,workPlane:{x:0,y:0,z:.2,rx:.123}}}
  expect(sameDoc(geometryDoc(doc),geometryDoc(switched))).toBe(true)
  expect(resolveSpatial(doc)).toBe(resolveSpatial(switched))
  expect(currentWorkPlane(switched).z).toBe(.2)
 })
 it('never accepts a framed source that bypasses plane permissions',()=>{
  let doc=addSpatial(emptySpatialDoc(),'plane',{x:0,y:0,z:0,rx:.123})
  doc={...doc,spatial:{...doc.spatial,workPlaneId:'v1'}}
  doc=addSpatial(doc,'circle',{x:0,y:0,z:0,r:.2,rx:.123})
  expect(spatialPermissionIssues(doc,cap(2)).get('v2')).toBe('r.dimension.planeFree')
 })
})
