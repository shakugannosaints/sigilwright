import {afterEach,expect,it,vi} from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {serialize,deserialize} from '../src/core/save/save'
import {analysisSnapshot} from '../src/ui/sigil/analysisSnapshot'
import {emptyDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {newSpeedrun} from '../src/core/economy/speedrun'
afterEach(()=>vi.restoreAllMocks())
function setup(){
  const g=new Game(),doc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.5}).doc
  const id=g.createDesign('quoted "name"\n},"designs":{}',doc),other=g.createDesign('other',structuredClone(doc))
  g.state.album.push({id:'entry',did:id,name:'album',doc:structuredClone(doc),P:20,sig:['core.circle'],named:[],at:1,stage:1})
  return {g,id,other}
}
function legacy(g:Game){
  const designs=Object.fromEntries(g.state.designOrder.filter(id=>g.state.designs[id]).map(id=>[id,{...g.state.designs[id],history:[]}]))
  return JSON.parse(serialize({...g.state,designs,speedrun:undefined,studioDraft:undefined,studioDrafts:undefined}))
}
it('preserves the original projection, Decimal wire values and escaped text without mutating state',()=>{
  const {g}=setup();g.state.extra={nested:{designs:{},album:[]}};g.state.studioDraft={name:'draft',doc:emptyDoc()};g.state.speedrun=newSpeedrun()
  const before=serialize(g.state),wire=analysisSnapshot(g)
  expect(JSON.parse(wire)).toEqual(legacy(g));expect(serialize(g.state)).toBe(before)
  const parsed=deserialize(wire);expect(parsed.res.mana.eq(g.state.res.mana)).toBe(true)
  expect(parsed.album[0].stage).toBe(1);expect(JSON.parse(wire).studioDraft).toBeUndefined();expect(JSON.parse(wire).studioDrafts).toBeUndefined();expect(JSON.parse(wire).speedrun).toBeUndefined()
})
it('reuses unchanged records across channels while reading every dynamic root update',()=>{
  const {g,id}=setup(),spy=vi.spyOn(JSON,'stringify')
  analysisSnapshot(g);spy.mockClear()
  g.state.res.mana=new Decimal('1e200');g.state.run.time+=3;g.state.life.playTime+=3;g.state.research.push('r.precision')
  g.state.blueprint.nodes[0].cfg={queued:17};g.state.pin=id
  const next=JSON.parse(analysisSnapshot(g))
  expect(spy.mock.calls.some(([v])=>v&&typeof v==='object'&&'doc' in v)).toBe(false)
  expect(next).toEqual(legacy(g));expect(next.res.mana).toBe('1e200');expect(next.blueprint.nodes[0].cfg.queued).toBe(17)
})
it('serializes only changed records and detects same-revision replacement bodies and metadata',()=>{
  const {g,id,other}=setup();analysisSnapshot(g);const spy=vi.spyOn(JSON,'stringify'),d=g.state.designs[id]
  d.doc={...d.doc,shapes:d.doc.shapes.map(s=>({...s,p:{...s.p,r:.6}}))};d.name='renamed';d.unresolved=true
  expect(JSON.parse(analysisSnapshot(g))).toEqual(legacy(g))
  const records=spy.mock.calls.filter(([v])=>v&&typeof v==='object'&&'doc' in v).map(([v])=>v as {id:string})
  expect(records.filter(v=>v.id===id).length).toBe(1);expect(records.some(v=>v.id===other)).toBe(false)
  spy.mockClear();d.doc.shapes[0].p.r=.7;d.rev++
  expect(JSON.parse(analysisSnapshot(g)).designs[id].doc.shapes[0].p.r).toBe(.7)
})
it('keeps history excluded and detects mutable album metadata arrays',()=>{
  const {g,id}=setup();analysisSnapshot(g);const spy=vi.spyOn(JSON,'stringify')
  g.state.designs[id].history.push({rev:0,doc:emptyDoc(),at:1})
  const first=JSON.parse(analysisSnapshot(g));expect(first.designs[id].history).toEqual([])
  expect(spy.mock.calls.some(([v])=>v&&typeof v==='object'&&'doc' in v)).toBe(false)
  g.state.album[0].stage=2;g.state.album[0].named.push('new-name')
  expect(JSON.parse(analysisSnapshot(g))).toEqual(legacy(g))
})
it('rebuilds on state-owner replacement and follows library order and deletions',()=>{
  const {g,id,other}=setup();analysisSnapshot(g);const spy=vi.spyOn(JSON,'stringify')
  g.state={...g.state};analysisSnapshot(g)
  expect(spy.mock.calls.some(([v])=>v&&typeof v==='object'&&'doc' in v)).toBe(true)
  g.state.designOrder.reverse();expect(Object.keys(JSON.parse(analysisSnapshot(g)).designs)).toEqual(g.state.designOrder)
  delete g.state.designs[id];expect(JSON.parse(analysisSnapshot(g)).designs[id]).toBeUndefined()
  expect(JSON.parse(analysisSnapshot(g)).designs[other]).toBeDefined()
})
