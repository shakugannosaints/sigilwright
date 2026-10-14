import {afterEach,it,expect,vi} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {addShape} from '../src/core/sigil/ops'
import {emptyDoc} from '../src/core/sigil/types'
import {addSpatial,updateSpatial} from '../src/core/spatial/ops'
import {emptySpatialDoc} from '../src/core/spatial/types'
import * as spatial from '../src/core/spatial/analyze'
afterEach(()=>vi.restoreAllMocks())
const setup=()=>{const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research=R.research.all().filter(r=>r.campaign==='dimension'||r.id==='r.coating.entry').map(r=>r.id);for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate();return g}
const full=[{from:0,to:1,color:'fire' as const,strength:1}]
it('reuses spatial geometry across paint-only edits while recalculating actual delivery',()=>{
 const g=setup(),spy=vi.spyOn(spatial,'analyzeSpatial'),raw=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.1},{solid:'tetrahedron'})
 const first=g.economicForDoc(raw)!,colored={...raw,spatial:{...raw.spatial,objects:raw.spatial.objects.map(o=>({...o,paint:full}))}}
 const paid=g.economicForDoc(colored)!
 expect(spy).toHaveBeenCalledTimes(1);expect(paid.output.fire.div(first.output.fire).toNumber()).toBeCloseTo(1.15)
 expect(paid.geometricFour.eq(first.geometricFour)).toBe(true)
 g.economicForDoc(updateSpatial(colored,colored.spatial.objects[0].id,{r:.12}));expect(spy).toHaveBeenCalledTimes(2)
})
it('keeps referenced geometry reusable but updates its paint, and rejects stale same-revision replacements',()=>{
 const g=setup(),leaf=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc,id=g.createDesign('Leaf',leaf),doc=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:.2,did:Number(id.slice(1))}),spy=vi.spyOn(spatial,'analyzeSpatial')
 const first=g.economicForDoc(doc)!
 g.saveDesign(id,{...leaf,shapes:leaf.shapes.map(s=>({...s,paint:full}))});const paid=g.economicForDoc(doc)!
 expect(spy).toHaveBeenCalledTimes(1);expect(paid.output.fire.div(first.output.fire).toNumber()).toBeCloseTo(1.15)
 g.state={...g.state,designs:{...g.state.designs,[id]:{...g.state.designs[id],doc:addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc}}};g.invalidate();g.economicForDoc(doc);expect(spy).toHaveBeenCalledTimes(2)
})
