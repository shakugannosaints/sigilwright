import { describe,expect,it,vi } from 'vitest'
import '../src/content'
import { Game,completeDesignSolve } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import template from '../src/content/migrations/graduation-v1.json'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { addSpatial,resolveSpatial,updateSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { spatialDrawing } from '../src/core/spatial/drawing'
import { deserialize,serialize } from '../src/core/save/save'
import { buildDesignPackage,exportDesignPackage,importDesignPackage,validateDesignPackage } from '../src/core/save/designPackage'

const triangle=()=>addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.2,rot:0}).doc
describe('spatial save and retired-stage migration',()=>{
  it('persists editor isolation, edit locks and display options without changing geometry',()=>{
    const g=new Game(),doc=addSpatial(addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.3}),'point',{x:.1,y:0,z:0})
    g.state.studioDraft={name:'编辑偏好',doc,editor:{selection:['v2'],spatial:{panel:'properties',hidden:['v1'],isolated:['v2'],locked:['v1'],showGrid:false,showBoundary:false}}}
    const restored=deserialize(serialize(g.state)).studioDraft!
    expect(restored.doc).toEqual(doc)
    expect(restored.editor).toEqual(g.state.studioDraft.editor)
    expect(restored.doc.spatial!.objects.every(o=>!o.guide)).toBe(true)
  })
  it('filters stale editor IDs, keeps empty isolation and reads legacy single-object isolation',()=>{
    const g=new Game(),doc=addSpatial(emptySpatialDoc(),'point',{x:0,y:0,z:0})
    g.state.studioDraft={name:'旧草稿',doc,editor:{spatial:{panel:'objects',solo:'v1',hidden:['v1','v1','missing'],isolated:[],locked:['missing','v1','v1']}}}
    const restored=deserialize(serialize(g.state)).studioDraft!.editor!.spatial!
    expect(restored).toMatchObject({panel:'objects',solo:'v1',hidden:['v1'],isolated:[],locked:['v1']})
    g.state.studioDraft.editor!.spatial={panel:'canvas',locked:['v1'],showGrid:true}
    expect(deserialize(serialize(g.state)).studioDraft!.editor!.spatial).toEqual({panel:'canvas',locked:['v1'],showGrid:true})
  })
  it('round-trips spatial poses, bindings and planar dependencies without flattening',()=>{
    const g=new Game(),id=g.createDesign('平面',triangle());let doc=addSpatial(emptySpatialDoc(),'planar',{x:.1,y:.2,z:.3,rx:.4,ry:.5,rz:.6,scale:.2,did:Number(id.slice(1))})
    doc=addSpatial(doc,'sphere',{x:0,y:0,z:0,r:.4})
    const root=g.createDesign('空间',doc,undefined,true),loaded=deserialize(serialize(g.state))
    expect(loaded.designs[root].doc).toEqual(doc)
    const bundle=buildDesignPackage(g.state,[root],'mixed','design'),code=exportDesignPackage(bundle)
    expect(code.startsWith('SWDP2.')).toBe(true)
    const imported=importDesignPackage(code)
    expect(imported.designs).toHaveLength(2)
    expect(imported.designs[0].doc.spatial!.objects[0].p.did).toBe(2)
  })
  it('keeps framed planar references coherent through global package ID remapping and local edits',()=>{
    const g=new Game(),child=g.createDesign('framed source',triangle());let doc=addSpatial(emptySpatialDoc(),'plane',{x:0,y:0,z:0,rx:0,ry:0,rz:0})
    doc={...doc,spatial:{...doc.spatial,workPlaneId:'v1'}}
    doc=addSpatial(doc,'planar',{x:0,y:0,z:0,scale:.2,did:Number(child.slice(1))})
    const root=g.createDesign('framed root',doc,undefined,true),bundle=buildDesignPackage(g.state,[root],'framed','design'),copy=importDesignPackage(exportDesignPackage(bundle))
    const space=copy.designs[0].doc as typeof doc,reference=space.spatial.objects[1]
    expect(reference.p.did).toBe(2);expect(reference.frame?.local.did).toBe(2);expect(resolveSpatial(space).objects[1].p.did).toBe(2)
    const changed=updateSpatial(space,reference.id,{scale:.3},true)
    expect(changed.spatial.objects[1].p.scale).toBe(.3);expect(resolveSpatial(changed).objects[1].p.scale).toBe(.3)
    const invalid=structuredClone(bundle);invalid.designs[0].doc.spatial!.objects[1].frame!.local.did=999
    expect(()=>validateDesignPackage(invalid)).toThrow()
  })
  it('keeps SWDP1 for purely planar exports',()=>{
    const g=new Game(),id=g.createDesign('old',triangle())
    expect(exportDesignPackage(buildDesignPackage(g.state,[id],'old','design')).startsWith('SWDP1.')).toBe(true)
  })
  it('rejects reverse dimension references and spatial cycles',()=>{
    const space=addSpatial(emptySpatialDoc(),'reference',{x:0,y:0,z:0,scale:1,did:1})
    expect(()=>validateDesignPackage({version:2,name:'bad',kind:'design',roots:[1],designs:[{id:1,name:'bad',doc:space}]})).toThrow()
    const planar=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.2,rot:0,did:2}).doc
    expect(()=>validateDesignPackage({version:2,name:'bad',kind:'design',roots:[1],designs:[{id:1,name:'bad',doc:planar},{id:2,name:'space',doc:emptySpatialDoc()}]})).toThrow()
    const g=new Game(),child=g.createDesign('child',triangle());g.createDesign('parent',addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.2,rot:0,did:Number(child.slice(1))}).doc)
    expect(g.saveDesign(child,emptySpatialDoc())).toBe(false)
    const raw=JSON.parse(serialize(g.state));raw.designs[child].doc=emptySpatialDoc()
    expect(()=>deserialize(JSON.stringify(raw))).toThrow('dimensionReferences')
    raw.designs[child].doc=addSpatial(emptySpatialDoc(),'reference',{x:0,y:0,z:0,scale:1,did:Number(child.slice(1))})
    expect(()=>deserialize(JSON.stringify(raw))).toThrow('dimensionReferences')
  })
  it('migrates retired-stage saves to a fixed graduation template and recovers originals and drafts once',()=>{
    const g=new Game(),id=g.createDesign('保留',triangle()),raw=JSON.parse(serialize(g.state))
    raw.schema=13;raw.flags['ink.0']=1;raw.flags.ending=1;raw.research=['r.square','r.boundary.precision','r.ink.foundation'];raw.res.mana='1e300';raw.res['ink.raw']='200';raw.upgrades['u.ink']=8
    raw.album=[{id:'old',did:id,name:'原稿',doc:triangle(),P:100,sig:[],named:[],at:1}];raw.studioDraft={name:'未保存',doc:triangle()}
    const state=deserialize(JSON.stringify(raw))
    expect(state.schema).toBe(17);expect(state.research).toEqual(template.state.research);expect(state.upgrades).toEqual(template.state.upgrades);expect(state.res.mana.eq(0)).toBe(true)
    expect(state.ward).toBe(6);expect(state.album).toHaveLength(7);expect(state.designOrder).toHaveLength(3+template.state.designOrder.length)
    expect(state.life.sealTotal.toString()).toBe('1000');expect(state.designFolders.some(f=>f.name==='毕业示例')).toBe(true)
    expect(state.designs[id].doc).toEqual(g.state.designs[id].doc);expect(state.designs[id].unresolved).toBe(true)
    expect(state.inkWorld).toBeUndefined();expect(state.res['ink.raw']).toBeUndefined();expect(state.flags.ending).toBe(1)
    expect(state.research.some(id=>id.startsWith('r.dimension.'))).toBe(false)
    const reloaded=deserialize(serialize(state));expect(reloaded.designOrder).toEqual(state.designOrder);expect(reloaded.research).toEqual(state.research);expect(reloaded.designs).toEqual(state.designs)
  })
  it('preserves ordinary campaign progress while withdrawing all bridge effects and receipts',()=>{
    const g=new Game(),raw=JSON.parse(serialize(g.state));raw.schema=13;raw.flags.ending=1;raw.ward=6;raw.research=['r.square','r.boundary.scale','r.boundary.precision'];raw.researchHistory=[...raw.research];raw.life.precisionBest=0;raw.res.mana='1234'
    const state=deserialize(JSON.stringify(raw))
    expect(state.research).toEqual(['r.square']);expect(state.researchHistory).toEqual(['r.square']);expect(state.flags.ending).toBe(1);expect(state.res.mana.eq(1234)).toBe(true)
    expect(state.life.precisionBest).toBeGreaterThan(0)
  })
  it('keeps archived drawings viewable and requires a fresh complete solve before enabling their production',()=>{
    const original=new Game(),square=addShape(emptyDoc(),'square',{cx:0,cy:0,R:.2,rot:0}).doc
    const child=original.createDesign('square',square),root=original.createDesign('nested',addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.5,rot:0,did:Number(child.slice(1))}).doc)
    const raw=JSON.parse(serialize(original.state));raw.schema=13;raw.flags['ink.0']=1
    const g=new Game(deserialize(JSON.stringify(raw)))
    expect(g.state.designs[root].doc.shapes).toHaveLength(1)
    expect(g.designToolsAvailable(g.state.designs[child].doc)).toBe(true)
    expect(g.productionShape(child)).toBeUndefined();expect(g.productionShape(root)).toBeUndefined()
    expect(g.state.designs[child].unresolved).toBe(true)
    g.state.research.push('r.square');g.state.rules['core.square']='mastered';g.invalidate()
    expect(g.designToolsAvailable(g.state.designs[child].doc)).toBe(true)
    expect(completeDesignSolve(g,child,square,g.analyzeDoc(square,child),g.geometryContextKey(),g.designsKey())).toBe(true)
    expect(g.productionShape(child)?.economy?.output.earth.gt(0)).toBe(true)
    expect(g.designToolsAvailable(g.state.designs[root].doc)).toBe(true)
    g.state.research.push('r.sub');g.invalidate()
    expect(g.designToolsAvailable(g.state.designs[root].doc)).toBe(true)
  })
  it('refreshes analysis and production after a referenced planar design changes',()=>{
    const g=new Game();g.state.flags.ending=1;g.state.ward=6;g.state.research.push(...R.research.all().filter(r=>r.id.startsWith('r.dimension.')).map(r=>r.id));g.state.rules['core.square']='mastered';g.invalidate()
    const id=g.createDesign('child',triangle()),space=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:.5,did:Number(id.slice(1))}),root=g.createDesign('root',space)
    expect(g.analysisFor(root)!.output.fire).toBeGreaterThan(0)
    const before=spatialDrawing(space,id=>g.state.designs[id]?.doc)
    const square=addShape(emptyDoc(),'square',{cx:0,cy:0,R:.2,rot:0}).doc;g.saveDesign(id,square)
    const fresh=g.analysisFor(root)!
    const shown=spatialDrawing(space,id=>g.state.designs[id]?.doc)
    expect(shown.paths.length).not.toBe(before.paths.length)
    expect(fresh.output.fire).toBe(0);expect(fresh.output.earth).toBeGreaterThan(0)
    expect(g.productionShape(root)!.economy!.output.earth.gt(0)).toBe(true)
  })
  it('reuses the local reference expansion for unrelated spatial edits, then refreshes changed nested geometry',()=>{
    const g=new Game();g.state.flags.ending=1;g.state.ward=6;g.state.research=R.research.all().map(r=>r.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate()
    const child=g.createDesign('child',triangle()),parent=g.createDesign('parent',addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.5,rot:0,did:Number(child.slice(1))}).doc)
    const doc=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:.5,did:Number(parent.slice(1))}),trace=vi.spyOn(g,'analysisFor')
    const a=g.analyzeDoc(doc),firstVisits=trace.mock.calls.filter(([id])=>id===child).length
    expect(firstVisits).toBeGreaterThan(0)
    const unrelated=addSpatial(doc,'point',{x:.4,y:.3,z:.2}),b=g.analyzeDoc(unrelated)
    expect(trace.mock.calls.filter(([id])=>id===child)).toHaveLength(firstVisits)
    expect(b.output.fire).toBeCloseTo(a.output.fire,12)
    g.saveDesign(child,addShape(emptyDoc(),'square',{cx:0,cy:0,R:.2,rot:0}).doc)
    const changed=g.analyzeDoc(unrelated)
    expect(trace.mock.calls.filter(([id])=>id===child).length).toBeGreaterThan(firstVisits)
    expect(changed.output.earth).toBeGreaterThan(0);expect(changed.output.fire).toBe(0)
  })
  it('does not inherit planar bonuses from strokes outside the spherical workspace',()=>{
    const g=new Game();g.state.flags.ending=1;g.state.ward=6;g.state.research=R.research.all().map(r=>r.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate()
    const child=addShape(addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.02,rot:0}).doc,'circle',{cx:0,cy:0,r:.7}).doc
    const id=g.createDesign('oversized boundary',child),doc=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:2,did:Number(id.slice(1))})
    const a=g.analyzeDoc(doc)
    expect(a.spatial?.complete).toBe(false);expect(a.spatial?.issues).toContainEqual(expect.objectContaining({key:'bounds'}))
    expect(a.total).toBe(0)
  })
})
