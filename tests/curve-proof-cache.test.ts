import {afterEach,expect,it,vi} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {serialize,deserialize} from '../src/core/save/save'
import {curveSampleDocument} from '../src/content/economy/subarray-samples'
import {addShape} from '../src/core/sigil/ops'
import {emptyDoc} from '../src/core/sigil/types'
import {SaveSimulationEngine} from '../src/ui/saveSimulationEngine'
import {CurveProofStorage,packStoredCurveProofs,unpackStoredCurveProofs} from '../src/ui/regionCacheStorage'
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
function setup(nested=false) {
 const g=new Game();g.state.ward=4;g.state.research.push('r.arc','r.sub');g.invalidate()
 const child=g.createDesign('child',addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.3}).doc)
 const doc=nested?addShape(curveSampleDocument(),'sub',{did:Number(child.slice(1)),cx:.6,cy:0,r:.2,rot:0}).doc:curveSampleDocument()
 const id=g.createDesign('curve',doc);g.bestCurveP()
 return {g,id,child,proof:g.curveProofCacheEntries().find(r=>r.id===id)!}
}
it('restores actual fixed proofs without invoking curve analysis or mutating state',async()=>{
 const {g,proof}=setup(),raw=serialize(g.state),expected=g.bestCurveP()
 expect(proof).toBeDefined()
 const record=await packStoredCurveProofs('solver-a',[proof]),rows=await unpackStoredCurveProofs('solver-a',record)
 const target=new Game(deserialize(raw)),before=serialize(target.state),score=vi.spyOn(target,'curveQuality')
 expect(target.rememberCurveProof(rows[0])).toBe(true)
 expect(target.bestCurveP()).toBe(expected)
 expect(score.mock.calls.every(([doc])=>doc!==target.state.designs[proof.id].doc)).toBe(true)
 expect(serialize(target.state)).toBe(before)
 expect(target.peekCurveQuality(target.state.designs[proof.id].doc)).toEqual(proof.quality)
})
it('rejects same-revision changed roots and transitive reference bodies',()=>{
 const {g,id,child,proof}=setup(true),raw=serialize(g.state)
 expect(Object.keys(proof.references)).toContain(child)
 for(const changed of [id,child]) {
  const target=new Game(deserialize(raw))
  target.state.designs[changed].doc=addShape(target.state.designs[changed].doc,'circle',{cx:.7,cy:.1,r:.1}).doc
  target.invalidate()
  expect(target.curveScoreKey(id)).toBe(proof.key)
  expect(target.rememberCurveProof(proof)).toBe(false)
  const oracle=new Game(deserialize(serialize(target.state)))
  expect(target.bestCurveP()).toBe(oracle.bestCurveP())
 }
 // The producer must not label an old benchmark with newly replaced source
 // references merely because revisions and economic context stayed equal.
 g.state.designs[child].doc=addShape(g.state.designs[child].doc,'circle',{cx:.7,cy:.1,r:.1}).doc
 g.invalidate()
 expect(g.curveProofCacheEntries().some(row=>row.id===id)).toBe(false)
})
it('rejects context changes, unavailable references, invalid scores and damaged persisted records',async()=>{
 const {g,child,proof}=setup(true),raw=serialize(g.state)
 const stronger=new Game(deserialize(raw));stronger.state.ward=5;stronger.invalidate()
 expect(stronger.rememberCurveProof(proof)).toBe(false)
 const unresolved=new Game(deserialize(raw));unresolved.state.designs[child].unresolved=true;unresolved.invalidate()
 expect(unresolved.rememberCurveProof(proof)).toBe(false)
 expect(new Game(deserialize(raw)).rememberCurveProof({...proof,q:proof.q+1})).toBe(false)
 const record=await packStoredCurveProofs('solver-a',[proof])
 expect(await unpackStoredCurveProofs('solver-b',record)).toEqual([])
 expect(await unpackStoredCurveProofs('solver-a',{...record,text:record!.text+' '})).toEqual([])
 vi.stubGlobal('indexedDB',undefined)
 expect((await new CurveProofStorage('solver-a').restore()).rows).toEqual([])
 g.state.ward=5;g.invalidate()
 expect(g.curveProofCacheEntries()).toEqual([])
})
it('seeds before authoritative simulation and supplies the same production, events, scores and payout',()=>{
 const {g,id,proof}=setup()
 g.state.blueprint.nodes.push({id:'curve-source',type:'sigil',design:id,x:0,y:0,cfg:{combined:1}})
 g.state.blueprint.links.push({id:'curve-flow',from:'curve-source',fromPort:'out',to:'n1',toPort:'in'})
 g.invalidate('flow')
 const request={id:1,kind:'begin' as const,raw:serialize(g.state),now:g.state.lastSeen,offline:true,waiting:0}
 const seeded=new SaveSimulationEngine(),cold=new SaveSimulationEngine()
 seeded.seedCurveProofs([proof]);seeded.compute(request);cold.compute(request)
 const tick={id:2,kind:'tick' as const,now:request.now+60_000,dt:60,onlineSeconds:60}
 const tickA=seeded.compute(tick),tickB=cold.compute(tick)
 expect(tickA.raw).toBe(tickB.raw);expect(tickA.events).toEqual(tickB.events)
 const a=seeded.compute({id:3,kind:'handoff',now:tick.now}),b=cold.compute({id:3,kind:'handoff',now:tick.now})
 expect(a.raw).toBe(b.raw);expect(a.curves).toEqual(b.curves);expect(a.events).toEqual(b.events)
 expect(new Game(deserialize(a.raw)).reforgeGain().eq(new Game(deserialize(b.raw)).reforgeGain())).toBe(true)
})
