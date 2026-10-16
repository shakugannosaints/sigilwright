import {expect,it} from 'vitest'
import '../src/content'
import {runSpatialCommands} from '../src/core/spatial/commands'
import {emptySpatialDoc} from '../src/core/spatial/types'
import {resolveSpatial} from '../src/core/spatial/ops'
import {runCommand} from '../src/core/commands/parse'
import {tryEvaluate} from '../src/core/math/expr'
import {emptyDoc} from '../src/core/sigil/types'
import {EXAMPLE_PAINT} from '../src/ui/codex/referenceExamples'

const cap={level:6,planeLevel:3},env={doc:emptyDoc(),selection:[],unlocked:()=>true,num:tryEvaluate}
it('specifies solid kinds independently of the current picker and evaluates degree expressions',()=>{
  const {doc}=runSpatialCommands('solid kind=cube r=0.3\ncircle r=0.3 rx=90\nsphere r=cos(60)',emptySpatialDoc(),{cap,solid:'tetrahedron'})
  expect(doc.spatial.objects[0].solid).toBe('cube');expect(doc.spatial.objects[1].p.rx).toBeCloseTo(Math.PI/2)
  expect(doc.spatial.objects[2].p.r).toBeCloseTo(.5)
})
it('retains the entire original when any line is invalid, including painting and derived geometry',()=>{
  const base=emptySpatialDoc(),before=JSON.stringify(base)
  expect(()=>runSpatialCommands('sphere r=0.4\nsolid kind=wrong',base,{cap})).toThrow()
  expect(()=>runSpatialCommands('solid kind=toString',base,{cap})).toThrow('spatial.command.invalid')
  expect(()=>runSpatialCommands('sphere r=0.4\npaint #1 color=fire',base,{cap})).toThrow()
  expect(JSON.stringify(base)).toBe(before)
})
it('shares the capability gate for numeric poses, explicit solids, and construction bindings',()=>{
  expect(()=>runSpatialCommands('circle z=0.1',emptySpatialDoc(),{cap:{level:6,planeLevel:0}})).toThrow('r.dimension.planeOffset')
  expect(()=>runSpatialCommands('solid kind=cube rx=15',emptySpatialDoc(),{cap:{level:6,planeLevel:1}})).toThrow('r.dimension.planeFree')
  expect(()=>runSpatialCommands('solid kind=cube',emptySpatialDoc(),{cap:{level:1,planeLevel:0}})).toThrow('r.dimension.solids')
  expect(()=>runSpatialCommands('point x=-0.2\npoint x=0.2\npoint y=0.2 z=0.2\nderive planePoints #1 #2 #3',emptySpatialDoc(),{cap:{level:6,planeLevel:1}})).toThrow('r.dimension.planeConstruct')
})
it('preserves real source bindings and routes segmented paint through the shared transaction',()=>{
  const {doc}=runSpatialCommands('sphere r=0.5\nplane z=0.3\nderive spherePlane #1 #2\npaint #3 color=fire from=0.25 to=0.75 strength=0.5',emptySpatialDoc(),{cap,paint:EXAMPLE_PAINT})
  expect(resolveSpatial(doc).objects[2].p.r).toBeCloseTo(.4)
  expect(doc.spatial.objects[2].bind?.sources).toEqual(['v1','v2'])
  expect(doc.spatial.objects[2].paint).toEqual([{from:.25,to:.75,color:'fire',strength:.5}])
  expect(()=>runSpatialCommands('paint #1 color=fire from=0.25 to=0.75',doc,{cap,paint:EXAMPLE_PAINT})).toThrow('coating.surface')
})
it('allows basic 2D drawing colors while retaining inscription permissions and geometric identity',()=>{
  const made=runCommand('tri r=0.3',env).doc!,shape=made.shapes[0]
  expect(runCommand('paint #1 color=fire',{...env,doc:made}).ok).toBe(false)
  expect(runCommand('paint #1 color=fire',{...env,doc:made,paint:EXAMPLE_PAINT}).ok).toBe(true)
  const painted=runCommand('paint #1 color=fire from=0 to=0.5',{...env,doc:made,paint:EXAMPLE_PAINT}).doc!
  expect(painted.shapes[0].id).toBe(shape.id);expect(painted.shapes[0].p).toEqual(shape.p)
  expect(runCommand('ins text=ABC',{...env,doc:made}).ok).toBe(false)
  expect(runCommand('ins text=ABC',{...env,doc:made,inscription:true}).doc?.ins?.text).toBe('ABC')
})
