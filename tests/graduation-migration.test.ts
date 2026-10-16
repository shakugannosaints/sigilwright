import { afterEach,describe,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize,serialize,unpack } from '../src/core/save/save'
import { backupRetiredStage,readRetiredBackups } from '../src/core/save/retiredBackup'
import { needsGraduationMigration } from '../src/core/save/retiredStage'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { validDimensionReferences } from '../src/core/spatial/validate'
import template from '../src/content/migrations/graduation-v1.json'
import Decimal from 'break_eternity.js'
afterEach(()=>vi.unstubAllGlobals())
const triangle=()=>addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.2,rot:0}).doc

describe('fixed ordinary graduation migration',()=>{
  it('upgrades a previous drawings-only migration without duplicating alias drafts, overwriting IDs or losing histories',()=>{
    const raw=JSON.parse(serialize(newState(1)));raw.schema=14;delete raw.flags['fix.dimensionGraduation'];raw.flags['dimension.migrated']=1
    raw.designFolders=[{id:'f3',name:'我的收藏'}]
    raw.designs={d2:{id:'d2',name:'引用原作',folderId:'f3',doc:addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.2,rot:0,did:22}).doc,rev:3,created:4,updated:5,history:[{doc:triangle(),at:4,rev:2}]},d22:{id:'d22',name:'保留基础',folderId:'f3',doc:triangle(),rev:1,history:[],created:2,updated:3}}
    raw.designOrder=['d2','d22'];raw.nextId=2
    const draft={name:'独立草稿',doc:triangle()};raw.studioDraft=draft;raw.studioDrafts={'2':draft}
    const before=structuredClone(raw.designs),state=deserialize(JSON.stringify(raw))
    expect(state.designs.d2).toEqual({...before.d2,unresolved:true});expect(state.designs.d22).toEqual({...before.d22,unresolved:true})
    expect(state.designs.d2.doc.shapes[0].p.did).toBe(22)
    expect(state.designOrder).toHaveLength(2+1+template.state.designOrder.length)
    expect(state.designFolders.find(f=>f.id==='f3')?.name).toBe('我的收藏')
    const example=state.designFolders.find(f=>f.name==='毕业示例')!
    expect(example.id).not.toBe('f3')
    expect(state.designOrder.filter(id=>state.designs[id].folderId===example.id)).toHaveLength(template.state.designOrder.length)
    for(const d of Object.values(state.designs))expect(validDimensionReferences(d.doc,did=>state.designs[`d${did}`]?.doc,Number(d.id.slice(1)))).toBe(true)
    const second=deserialize(serialize(state))
    expect(second.designOrder).toEqual(state.designOrder);expect(second.designs).toEqual(state.designs);expect(needsGraduationMigration(second)).toBe(false)
  })
  it('preserves framed source references when recovering an independent spatial draft that reused its source identity',()=>{
    let doc=addSpatial(emptySpatialDoc(),'plane',{x:0,y:0,z:0,rx:0,ry:0,rz:0})
    doc={...doc,spatial:{...doc.spatial,workPlaneId:'v1'}}
    doc=addSpatial(doc,'planar',{x:0,y:0,z:0,scale:.2,did:2})
    const raw=JSON.parse(serialize(newState(1)));raw.schema=14;delete raw.flags['fix.dimensionGraduation'];raw.flags['dimension.migrated']=1
    raw.designs={d2:{id:'d2',name:'引用原作',doc:triangle(),rev:1,history:[],created:1,updated:1}};raw.designOrder=['d2']
    raw.studioDraft={name:'引用草稿',designId:'d2',doc};raw.studioDrafts={'3':raw.studioDraft}
    const state=deserialize(JSON.stringify(raw)),recovered=Object.values(state.designs).find(d=>d.name==='引用草稿 · 草稿')!
    const storedDoc=JSON.parse(JSON.stringify(doc))
    expect(recovered.doc).toEqual(storedDoc);expect(recovered.doc.spatial!.objects[1].frame!.local.did).toBe(2)
    expect(validDimensionReferences(recovered.doc,did=>state.designs[`d${did}`]?.doc,Number(recovered.id.slice(1)))).toBe(true)
    expect(deserialize(serialize(state)).designs[recovered.id].doc).toEqual(storedDoc)
  })
  it('preserves current dimension progress while backfilling its pre-existing free-plane licence only once',()=>{
    const raw=JSON.parse(serialize(newState()));raw.schema=14;delete raw.flags['fix.dimensionGraduation']
    raw.research=['r.dimension.entry','r.dimension.spheres'];raw.researchHistory=[...raw.research];raw.ward=6;raw.flags.ending=1
    raw.res.fireEarthWater='123';raw.upgrades['u.ink']=12
    const state=deserialize(JSON.stringify(raw)),g=new Game(state)
    expect(state.res.fireEarthWater.eq(123)).toBe(true);expect(state.upgrades['u.ink']).toBe(12)
    expect(g.ctx().dimension?.planeLevel).toBe(3)
    expect(state.research).not.toContain('r.dimension.link');expect(state.research).not.toContain('r.dimension.duality')
    expect(deserialize(serialize(state)).research).toEqual(state.research)
    const fresh=new Game();fresh.state.research.push('r.dimension.entry');fresh.invalidate()
    expect(new Game(deserialize(serialize(fresh.state))).ctx().dimension?.planeLevel).toBe(0)
  })
  it('keeps every wallet empty, fixed initial investments, ordinary tool licences and a usable production chain',()=>{
    const raw=JSON.parse(serialize(newState()));raw.flags['ink.0']=1;raw.res.mana='1e300';raw.upgrades['u.ink']=99
    const state=deserialize(JSON.stringify(raw)),g=new Game(state)
    expect(Object.values(state.res).every(v=>v.eq(0))).toBe(true)
    expect(state.upgrades).toEqual(template.state.upgrades);expect(state.life.sealTotal.eq(1000)).toBe(true)
    expect(state.flags.ending).toBe(1);expect(state.ward).toBe(6);expect(g.isUnlocked('prim','sub')).toBe(true)
    expect(g.ctx().dimension?.level).toBe(0);expect(g.ctx().dimension?.planeLevel).toBe(0)
    expect(g.researchCost('r.dimension.entry')).toEqual({})
    expect(g.rate('mana').gt(0)).toBe(true);expect(g.rate('insight').gt(0)).toBe(true);expect(g.rate('aether').gt(0)).toBe(true)
  })
  it('retains ahead-of-progress spatial originals verbatim while withholding editing and production permissions',()=>{
    const doc=addSpatial(emptySpatialDoc(),'solid',{x:.11,y:.12,z:.13,r:.1,rx:.37},{solid:'cube'}),raw=JSON.parse(serialize(newState()))
    raw.flags['ink.0']=1;raw.designs={d2:{id:'d2',name:'超前作品',doc,rev:1,created:1,updated:1,history:[]}};raw.designOrder=['d2']
    const g=new Game(deserialize(JSON.stringify(raw)))
    expect(g.state.designs.d2.doc).toEqual(doc);expect(g.designToolsAvailable(doc)).toBe(false);expect(g.productionShape('d2')).toBeUndefined()
  })
  it('preserves normal campaign balances and removes retired bridge records at the new migration version',()=>{
    const raw=JSON.parse(serialize(newState()));raw.schema=13;raw.research=['r.square','r.boundary.load','r.ink.foundation'];raw.res.mana='77';raw.upgrades['u.ink']=2
    const state=deserialize(JSON.stringify(raw))
    expect(state.ward).toBe(1);expect(state.research).toEqual(['r.square']);expect(state.res.mana.eq(77)).toBe(true);expect(state.upgrades['u.ink']).toBe(2)
    expect(state.designOrder).toEqual([]);expect(state.flags['fix.dimensionGraduation']).toBe(1)
    expect(new Game(state).state.res.mana.eq(new Decimal(77))).toBe(true)
  })
})

describe('durable full backups without IndexedDB',()=>{
  it('falls back to verified compressed local storage when the backup database is denied',async()=>{
    const data=new Map<string,string>()
    vi.stubGlobal('indexedDB',{open:()=>{throw new DOMException('backup database denied','UnknownError')}})
    vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)})
    const original=' {"schema":13,"flags":{}}\n',next='{"schema":14}'
    await backupRetiredStage(original,true);await backupRetiredStage(next,true);await backupRetiredStage(next,true)
    expect((await readRetiredBackups()).map(r=>unpack('SW1.',r.raw))).toEqual([original,next])
    const before=new Map(data)
    vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:()=>{throw new Error('local quota')}})
    await expect(backupRetiredStage('third',true)).rejects.toThrow(/migration backup failed; IndexedDB: .*backup database denied; localStorage: .*local quota/)
    expect(data).toEqual(before)
  })
  it('does not require Web Crypto when a durable local backup can be made',async()=>{
    const data=new Map<string,string>(),open=vi.fn()
    vi.stubGlobal('crypto',{})
    vi.stubGlobal('indexedDB',{open})
    vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)})
    const raw='{"schema":13}'
    await backupRetiredStage(raw,true)
    expect(open).not.toHaveBeenCalled()
    expect(unpack('SW1.',data.get('sigilwright.retired-stage-backup.v1')!)).toBe(raw)
  })
  it('refuses migration when a fallback write silently fails',async()=>{
    vi.stubGlobal('indexedDB',{open:()=>{throw new Error('database denied')}})
    vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{}})
    await expect(backupRetiredStage('{"schema":13}',true)).rejects.toThrow('legacy backup was not persisted')
  })
  it('retains both migration generations, deduplicates repeated input and refuses adoption after a storage error',async()=>{
    const data=new Map<string,string>();vi.stubGlobal('indexedDB',undefined)
    vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)})
    const a=' {"schema":13,"flags":{"ink.0":1}}\n',b='{"schema":14,"flags":{"dimension.migrated":1}}'
    await backupRetiredStage(a,true);await backupRetiredStage(b,true);await backupRetiredStage(b,true)
    const records=await readRetiredBackups();expect(records).toHaveLength(2)
    expect(records.map(r=>unpack('SW1.',r.raw))).toEqual([a,b])
    vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:()=>{throw new Error('quota')}})
    await expect(backupRetiredStage('third',true)).rejects.toThrow('quota')
    expect(await readRetiredBackups()).toEqual(records)
  })
})
