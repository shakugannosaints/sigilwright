import {expect,it} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {emptyDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {clearPhysicalColor,pairedBlueprintProof} from '../tools/audits/color-geometry-pair'

it('keeps geometry and inscription identity while removing every physical paint representation',()=>{
  const source={...addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.4,rot:0}).doc,ins:{text:'ABC'},
    paint:{version:1 as const,bands:[{from:0,to:1,color:'fire' as const,strength:1}]}}
  source.shapes[0].paint=[{from:0,to:1,color:'fire',strength:1}]
  source.shapes[0].ink=[{from:0,to:1,amounts:{fire:1}}]
  const result=clearPhysicalColor(source)
  expect(result.ins).toEqual(source.ins)
  expect(result.shapes[0].p).toEqual(source.shapes[0].p)
  expect(result.paint).toBeUndefined();expect(result.shapes[0].paint).toBeUndefined();expect(result.shapes[0].ink).toBeUndefined()
  expect(source.shapes[0].paint).toHaveLength(1)
})
it('compares nested geometry by content rather than creation IDs and detects real drawing edits',()=>{
  const games=[new Game(),new Game()]
  const install=(g:Game,extra:boolean)=>{
    if(extra)g.createDesign('unrelated',emptyDoc())
    const doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.4,rot:0}).doc
    if(extra)doc.shapes[0].paint=[{from:0,to:1,color:'fire',strength:1}]
    const leaf=g.createDesign('leaf',doc)
    const root=g.createDesign('root',addShape(emptyDoc(),'sub',{did:Number(leaf.slice(1)),cx:0,cy:0,r:.8,rot:0}).doc)
    g.setBlueprint({nodes:[{id:'source',type:'sigil',design:root,x:0,y:0}],links:[]})
    return leaf
  }
  install(games[0],false);const leaf=install(games[1],true)
  expect(pairedBlueprintProof(games[0]).hash).toBe(pairedBlueprintProof(games[1]).hash)
  const old=games[1].state.designs[leaf].doc
  games[1].saveDesign(leaf,{...old,shapes:old.shapes.map(s=>({...s,p:{...s.p,R:.41}}))})
  expect(pairedBlueprintProof(games[0]).hash).not.toBe(pairedBlueprintProof(games[1]).hash)
})
it('compares finite cyclic reference programs without unfolding them',()=>{
  const g=new Game(),a=g.createDesign('cycle A',emptyDoc()),b=g.createDesign('cycle B',emptyDoc())
  g.saveDesign(a,addShape(emptyDoc(),'sub',{did:Number(b.slice(1)),cx:0,cy:0,r:.7,rot:0}).doc)
  g.saveDesign(b,addShape(emptyDoc(),'sub',{did:Number(a.slice(1)),cx:0,cy:0,r:.7,rot:0}).doc)
  g.setBlueprint({nodes:[{id:'source',type:'sigil',design:a,x:0,y:0}],links:[]})
  const proof=pairedBlueprintProof(g)
  expect(proof.documents).toBe(2);expect(proof.hash).toHaveLength(64)
  expect(pairedBlueprintProof(g).hash).toBe(proof.hash)
})
