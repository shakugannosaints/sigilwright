import Decimal from 'break_eternity.js'
import { afterEach,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { BlueprintPreviewEngine } from '../src/ui/blueprint/blueprintPreviewEngine'
import { blueprintPreviewKey, unpackBlueprintPreview } from '../src/ui/blueprint/blueprintPreview'
import { ShellPreviewEngine, shellPreviewKey, unpackShell, type ShellDisplay } from '../src/ui/shell/shellPreview'
afterEach(()=>vi.restoreAllMocks())
function setup(){
  const g=new Game(),doc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.5}).doc
  const id=g.createDesign('quoted "name"\n},"designs":{}',doc),other=g.createDesign('other',structuredClone(doc))
  g.state.album.push({id:'entry',did:id,name:'album',doc:structuredClone(doc),P:20,sig:['core.circle'],named:[],at:1,stage:1})
  return {g,id,other}
}
it.each(['place', 'replace'])('keeps a staged drawing disabled without changing the preview context on %s', action => {
  const { g, id } = setup()
  const waiting = g.createDesign('waiting', emptyDoc(), undefined, true)
  const node = g.addNode('sigil', 0, 0, action === 'place' ? waiting : id)!
  if (action === 'replace') expect(g.replaceNode(node, 'sigil', waiting)).toBeTruthy()
  const snapshot = analysisSnapshot(g)
  const bp = new BlueprintPreviewEngine().evaluate({ seq: 1, key: blueprintPreviewKey(g), snapshot })
  expect(unpackBlueprintPreview(bp.preview!).nodes.get(node)?.active).toBe(false)
  const result = new ShellPreviewEngine(Game).evaluate({ seq: 1, key: shellPreviewKey(g), snapshot })
  const display = unpackShell<ShellDisplay>(result.preview)
  expect(display.blueprint?.display.nodes.get(node)?.active).toBe(false)
  expect(display.reforge).toBeDefined()
  expect(display.ascend).toBeDefined()
})
it('does not apply the legacy shared crown preference to a live forecast', () => {
  const g = new Game()
  g.setFamiliarEnabled('fam.ascend', true)
  expect(g.familiarEnabled('fam.crown')).toBe(false)
  expect(Game.fromRuntimeSnapshot(analysisSnapshot(g)).familiarEnabled('fam.crown')).toBe(false)
  expect(new Game(deserialize(serialize(g.state))).familiarEnabled('fam.crown')).toBe(true)
  const result = new ShellPreviewEngine(Game).evaluate({ seq: 1, key: shellPreviewKey(g), snapshot: analysisSnapshot(g) })
  expect(unpackShell<ShellDisplay>(result.preview).forecasts.ascend).toBeDefined()
})
it('rejects incompatible runtime snapshots instead of migrating them', () => {
  const g = new Game()
  expect(() => Game.fromRuntimeSnapshot(serialize({ ...g.state, schema: g.state.schema - 1 }))).toThrow('Snapshot version mismatch')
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

function legacy(g:Game){const designs=Object.fromEntries(g.state.designOrder.filter(id=>g.state.designs[id]).map(id=>[id,{...g.state.designs[id],history:[]}]));return JSON.parse(serialize({...g.state,designs,speedrun:undefined,studioDraft:undefined}))}
