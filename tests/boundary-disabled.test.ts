import { readFileSync } from 'node:fs'
import { describe,expect,it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import template from '../src/content/migrations/graduation-v1.json'
import { cloneSaveState,deserialize,serialize,importSave,exportSave,unpack,pack } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'
import { SavePartsBuilder,joinSave } from '../src/core/save/parts'

describe('retired post-infinity compatibility',()=>{
  it('withdraws ink, processing and all five bridge studies from the live registry',()=>{
    expect(R.research.all().filter(r=>/^r\.(ink|boundary|infinity)\./.test(r.id))).toEqual([])
    expect(R.nodes.all().filter(n=>n.id.startsWith('ink-'))).toEqual([])
    expect(R.resources.all().filter(r=>r.id.startsWith('ink.'))).toEqual([])
    expect(R.trials.all().filter(r=>r.id.startsWith('t.ink.'))).toEqual([])
    expect(R.primitives.has('limit')).toBe(false);expect(R.primitives.has('sequence')).toBe(false)
  })
  it.each(['n0-before-fractal','n1-completed'])('recovers demonstrated %s artwork into a fresh state',name=>{
    const code=readFileSync(`docs/reviews/2026-10-07/n0-playthrough/${name}.txt`,'utf8').trim(),old=JSON.parse(unpack('SW1.',code)),s=importSave(code)
    for(const [id,d]of Object.entries(old.designs) as [string,any][]){expect(s.designs[id].name).toBe(d.name);expect(s.designs[id].doc).toEqual(d.doc);expect(s.designs[id].history).toEqual(d.history);expect(s.designs[id].unresolved).toBe(true)}
    expect(s.research).toEqual(template.state.research);expect(s.researchHistory).toEqual(template.state.researchHistory);expect(s.upgrades).toEqual(template.state.upgrades);expect(s.album).toHaveLength(7);expect(s.ward).toBe(6)
    expect(s.flags.ending).toBe(1);expect(s.res.mana.eq(0)).toBe(true);expect(s.blueprint.nodes).toHaveLength(template.state.blueprint.nodes.length)
    const image={...new SavePartsBuilder().capture(s),seq:1}
    for(const again of [importSave(exportSave(s)),deserialize(joinSave(image)!)] )expect(again.designs).toEqual(s.designs)
  })
  it.each(['sequence','limit'])('freezes legacy %s geometry and preserves histories, dependencies and drafts',prim=>{
    const g=new Game(),child=g.createDesign('child',addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.3}).doc),root=g.createDesign('root',addShape(emptyDoc(),'sub',{cx:.1,cy:.2,r:.25,rot:.3,did:Number(child.slice(1))}).doc)
    const d=g.state.designs[root];d.doc.shapes[0].prim=prim;Object.assign(d.doc.shapes[0].p,{seed:1,anchor:2,all:1});d.history=[{rev:0,at:1,doc:structuredClone(d.doc)}]
    g.state.studioDraft={designId:root,name:'draft',doc:structuredClone(d.doc)};g.state.flags['infinity.rank']=2
    const old=JSON.parse(serialize(g.state))
    for(const s of [new Game(cloneSaveState(g.state)).state,deserialize(JSON.stringify(old))]){expect(s.designs[root].doc.shapes[0].prim).toBe('sub');expect(s.designs[root].doc.shapes[0].p).toEqual({cx:.1,cy:.2,r:.25,rot:.3,did:Number(child.slice(1))});expect(s.designs[root].history[0].doc.shapes[0].prim).toBe('sub');expect(s.designOrder).toHaveLength(3+template.state.designOrder.length);expect(s.researchHistory).toEqual(template.state.researchHistory);expect(s.flags['infinity.rank']).toBeUndefined()}
    const bundle=importDesignPackage(pack('SWDP1.',JSON.stringify({version:1,name:'legacy',kind:'design',roots:[2],designs:[{id:1,name:'child',doc:old.designs[child].doc},{id:2,name:'root',doc:{...old.designs[root].doc,shapes:old.designs[root].doc.shapes.map((s:any)=>({...s,p:{...s.p,did:1}}))}}]})))
    expect(bundle.designs[1].doc.shapes[0].prim).toBe('sub');expect(bundle.designs[1].doc.shapes[0].p.did).toBe(1)
  })
})
