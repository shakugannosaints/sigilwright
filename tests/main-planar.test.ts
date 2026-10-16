import {expect,it} from 'vitest'
import '../src/content'
import {R} from '../src/core/registry'
import {Game} from '../src/core/economy/game'
import {deserialize,serialize} from '../src/core/save/save'
import {validateDesignPackage} from '../src/core/save/designPackage'
import {emptyDoc,ELEMENTS} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {WIKI_ENTRIES} from '../src/ui/codex/wikiCatalog'
import {PAINT_LAWS} from '../src/core/paint/types'

it('has only planar content with complete research prerequisites and no spatial wiki entries',()=>{
  expect(R.research.all().some(r=>r.id.startsWith('r.dimension.'))).toBe(false)
  expect(R.rules.all().some(r=>r.id.includes('.space.'))).toBe(false)
  expect(R.nodes.all().some(n=>['fusion3','world-source','world-core'].includes(n.id))).toBe(false)
  expect(ELEMENTS).toHaveLength(9)
  for(const r of R.research.all())for(const id of r.requires)expect(R.research.has(id),`${r.id} requires ${id}`).toBe(true)
  expect(WIKI_ENTRIES.some(e=>['dimension','spatial-tools','spatial-console'].includes(e.id))).toBe(false)
  for(const law of PAINT_LAWS)expect(R.rules.has('paint.'+law)).toBe(true)
  expect(R.research.must('r.coating.refine.core').levels).toBe(12)
  expect(R.research.must('r.coating.refine.core').retired).toBe(true)
})

it('preserves planar works and collections through a save round trip',()=>{
  const g=new Game(),doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc,id=g.createDesign('Original work',doc)
  g.state.album.push({id:'a1',did:id,name:'My album',doc,P:1,sig:[],named:[],at:1})
  g.state.namedDiscoveries={'named.yantra':123}
  const back=deserialize(serialize(g.state))
  expect(back.designs).toEqual(g.state.designs)
  expect(back.album).toEqual(g.state.album)
  expect(back.namedDiscoveries).toEqual(g.state.namedDiscoveries)
  expect(serialize(back)).not.toMatch(/dimensionProgress|spatialWorld|worldEnding|studioDrafts/)
})

it('rejects spatial saves and share packages before silently losing any player content',()=>{
  const g=new Game(),before=serialize(g.state),raw=JSON.parse(before)
  for(const progress of [{researchHistory:['r.dimension.entry']},{worldPlans:[{name:'Saved world'}]},{worldEnding:{at:1}},{spatialWorld:{placements:[{node:'n2'}]}},
    {dimensionProgress:{practices:{binary:1}}},{dimensionProgress:{introSeen:true}},{res:{fireWind:'1e99'}},
    {stars:['s.paintSeal.fireWind']},{researchHistory:['r.coating.law.domain']}]){
    expect(()=>deserialize(JSON.stringify({...raw,...progress}))).toThrow('save.unsupported3d')
  }
  raw.research.push('r.dimension.entry')
  expect(()=>deserialize(JSON.stringify(raw))).toThrow('save.unsupported3d')
  raw.research=[];raw.studioDraft={name:'Space draft',doc:{...emptyDoc(),dimension:3,spatial:{objects:[]}}}
  expect(()=>deserialize(JSON.stringify(raw))).toThrow('save.unsupported3d')
  expect(()=>validateDesignPackage({version:2,name:'Space work',kind:'design',roots:[1],designs:[{id:1,name:'Space work',doc:raw.studioDraft.doc}]})).toThrow()
  expect(serialize(g.state)).toBe(before)
})

it('recovers a retained planar draft from old split-save metadata',()=>{
  const raw=JSON.parse(serialize(new Game().state)),doc=addShape(emptyDoc(),'circle',{cx:.2,cy:0,r:.4}).doc
  raw.studioDrafts={'2':{name:'Unsaved planar work',doc,solveEnabled:false}}
  raw.spatialWorld={placements:[]};raw.worldPlans=[];raw.dimensionProgress={practices:{}}
  raw.res.fireWind='0'
  const back=deserialize(JSON.stringify(raw))
  expect(back.studioDraft?.doc).toEqual(doc)
  expect(back.studioDraft?.name).toBe('Unsaved planar work')
  expect(serialize(back)).not.toMatch(/dimensionProgress|spatialWorld|worldPlans|studioDrafts/)
  expect(back.res).not.toHaveProperty('fireWind')
})
