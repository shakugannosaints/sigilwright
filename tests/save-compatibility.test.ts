import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, exportSave, importSave, serialize, unpack } from '../src/core/save/save'
import { recoverSave } from '../src/core/save/compatibility'
import { SavePartsBuilder, joinSave, mergeSave } from '../src/core/save/parts'
import { applyReset } from '../src/core/economy/reset'
import { strToU8,zlibSync } from 'fflate'

function source() {
  const game=new Game(),doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc
  game.createDesign('玩家作品',doc)
  return JSON.parse(serialize(game.state))
}

describe('works-first save compatibility',()=>{
  it('archives successful ordinary migrations and retired discoveries before cleaning them',()=>{
    const raw=source();raw.schema=17;raw.namedDiscoveries={retired:123}
    const input=JSON.stringify(raw),state=deserialize(input)
    expect(state.heritage!.exploration.namedDiscoveries.retired).toBe(123)
    expect(unpack('SWO1.',state.heritage!.originals[0].encoded)).toBe(input)
    expect(deserialize(serialize(state)).heritage!.originals).toHaveLength(1)
  })
  it.each([1,12,18,999])('recovers schema %s without requiring its economy migration chain',schema=>{
    const raw=source();raw.schema=schema;raw.res.mana='invalid';raw.dimensionProgress={introSeen:true}
    const input=JSON.stringify(raw),state=new Game(recoverSave(input,'restart',1234)).state
    expect(state.designOrder).toEqual(['d2'])
    expect(state.designs.d2.name).toBe('玩家作品')
    expect(state.designs.d2.doc).toEqual(raw.designs.d2.doc)
    expect(state.res.mana.eq(0)).toBe(true)
    expect(unpack('SWO1.',state.heritage!.originals[0].encoded)).toBe(input)
  })
  it('archives 3D works and unsupported revisions without rejecting their 2D siblings',()=>{
    const raw=source();raw.designs.d2.history=[{rev:0,at:5,doc:{dimension:3,spatial:{objects:[{}]}}}]
    raw.designs.d3={name:'三维作品',doc:{dimension:3,spatial:{objects:[{id:'sphere'}]}}}
    raw.designOrder.push('d3');raw.studioDrafts={'3':{name:'三维草稿',doc:{dimension:3}}}
    expect(()=>deserialize(JSON.stringify(raw))).toThrow('save.unsupported3d')
    const state=recoverSave(JSON.stringify(raw),'progress')
    expect(state.designOrder).toEqual(['d2'])
    expect(state.heritage!.works.unavailable.map(w=>w.path)).toEqual(['designs.d2.history.0','designs.d3','drafts.3'])
    expect(deserialize(serialize(state)).heritage).toEqual(state.heritage)
  })
  it('retains reference identity and marks a parent of an archived child unresolved',()=>{
    const raw=source(),sub=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.5,rot:0,did:3}).doc
    raw.designs.d2.doc=sub;raw.designs.d3={name:'Future child',doc:{dimension:3}}
    const state=recoverSave(JSON.stringify(raw),'restart')
    expect(state.designs.d2.doc.shapes[0].p.did).toBe(3)
    expect(state.designs.d2.unresolved).toBe(true)
    expect(state.nextId).toBeGreaterThan(3)
    const game=new Game(state),newId=game.createDesign('new',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc)
    expect(newId).not.toBe('d3')
    expect(game.state.designs.d2.doc.shapes[0].p.did).toBe(3)
  })
  it('skips invalid progress entries individually while retaining recognized values',()=>{
    const raw=source();raw.res.mana='12345';raw.res.insight='NaN';raw.res.removed='12'
    raw.research=['r.square','r.dimension.1','removed.research'];raw.researchLv={'r.square':1,removed:10}
    raw.upgrades={'u.ink':2,removed:99};raw.blueprint.nodes.push({id:'n99',type:'removed',x:1,y:2})
    raw.blueprint.links=[{id:'e1',from:'n1',to:'n99',fromPort:'out',toPort:'in'}]
    raw.run.manaTotal='broken';raw.automation={queue:'broken'};raw.offlineProgress={remaining:1e99}
    const state=new Game(recoverSave(JSON.stringify(raw),'progress')).state
    expect(state.res.mana.eq(12345)).toBe(true)
    expect(state.res.insight.eq(0)).toBe(true)
    expect(state.research).toContain('r.square')
    expect(state.research).not.toContain('r.dimension.1')
    expect(state.upgrades['u.ink']).toBe(2)
    expect(state.blueprint.nodes.every(n=>R.nodes.has(n.type))).toBe(true)
    expect(state.blueprint.links).toEqual([])
    expect(state.offlineProgress).toBeUndefined()
    expect(state.heritage!.report.skipped.map(x=>x.path)).toEqual(expect.arrayContaining(['res.insight','res.removed','research.r.dimension.1','upgrades.removed','run.manaTotal','blueprint.nodes.1','blueprint.links.0']))
  })
  it('preserves discovery/collection facts, including retired IDs, without paying instant rewards',()=>{
    const raw=source(),id=R.named.all()[0].id
    raw.named={[id]:100,retired:20};raw.namedDiscoveries={[id]:90,retired:10};raw.leyDiscoveries={retiredLey:30}
    raw.research=['r.square'];raw.res.mana='999';raw.flags.ending=1
    const state=new Game(recoverSave(JSON.stringify(raw),'restart')).state
    expect(state.named[id]).toBe(100)
    expect(new Game(state).collectNamed(id)).toBe(false)
    expect(state.research).not.toContain('r.square')
    expect(state.res.mana.eq(0)).toBe(true)
    expect(state.flags.ending).toBeFalsy()
    expect(state.heritage!.exploration.named.retired).toBe(20)
    expect(state.heritage!.exploration.leyDiscoveries.retiredLey).toBe(30)
  })
  it('archives old portfolio assignments on restart rather than completing the new campaign',()=>{
    const raw=source();raw.album=Array.from({length:7},(_,i)=>({id:`a${i}`,name:'old',did:'d2',doc:raw.designs.d2.doc,P:100,sig:[],named:['named.yantra'],at:1}))
    const state=recoverSave(JSON.stringify(raw),'restart')
    expect(state.album).toEqual([])
    expect(state.heritage!.works.unavailable).toHaveLength(7)
    expect(state.flags.ending).toBeFalsy()
  })
  it('keeps archives through normal exports, background patches, and all prestige resets',()=>{
    const input=JSON.stringify(source()),state=recoverSave(input,'restart'),builder=new SavePartsBuilder()
    const first={...builder.capture(state),seq:1},second={...builder.capture({...state,lastSeen:999}),seq:2}
    expect(first.records.heritage).toBeTypeOf('string')
    expect(second.records.heritage).toBeUndefined()
    const loaded=deserialize(joinSave(mergeSave(first,second))!)
    const exported=importSave(exportSave(loaded)),game=new Game(exported)
    for(const layer of ['reforge','ascend','unity'] as const)applyReset(game.state,game.stats,layer)
    expect(unpack('SWO1.',game.state.heritage!.originals[0].encoded)).toBe(input)
    expect(game.state.designs.d2).toBeDefined()
    const fresh=newState();expect(builder.capture(fresh).heritage).toBeUndefined()
  })
  it('recovers diagnostic envelopes even when a single compressed work record is corrupt',()=>{
    const raw=source(),image={...new SavePartsBuilder().capture(deserialize(JSON.stringify(raw))),seq:1}
    const dbRecords=Object.entries(image.records).map(([key,value])=>({key:[1,key],data:btoa(String.fromCharCode(...zlibSync(strToU8(value)))),encoding:'base64-zlib'}))
    image.designs.push('d3')
    dbRecords.push({key:[1,'design:d3'],data:'broken',encoding:'base64-zlib'})
    const backup=JSON.stringify({format:'sigilwright-raw-save-v1',slot:1,storage:{},database:{head:image,records:dbRecords}})
    const state=recoverSave(backup,'progress')
    expect(state.designOrder).toEqual(['d2'])
    expect(state.heritage!.works.unavailable[0].path).toBe('designs.d3')
    expect(unpack('SWO1.',state.heritage!.originals[0].encoded)).toBe(backup)
  })
  it('treats malformed prior archives and unknown discovery payloads as opaque history',()=>{
    const raw=source();raw.named={future:{dimension:3,anything:['kept']}}
    raw.heritage={version:1,originals:[{encoded:'bad',at:1}],works:{unavailable:[null]}}
    const state=recoverSave(JSON.stringify(raw),'progress')
    expect(state.designOrder).toEqual(['d2'])
    expect(state.heritage!.exploration.named.future).toEqual(raw.named.future)
    expect(deserialize(serialize(state)).heritage).toEqual(state.heritage)
  })
  it('preserves earlier original archives without duplicating their tree on repeated recovery',()=>{
    const input=JSON.stringify(source()),first=recoverSave(input,'restart'),second=recoverSave(serialize(first),'progress')
    expect(second.heritage!.originals).toHaveLength(1)
    const earlier=JSON.parse(unpack('SWO1.',second.heritage!.originals[0].encoded))
    expect(unpack('SWO1.',earlier.heritage.originals[0].encoded)).toBe(input)
  })
})
