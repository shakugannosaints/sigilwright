import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {focusedFamilyDoc} from './ink-extreme-family.mjs'
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/paint-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{importSave,serialize,deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts'),{shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts'),{paintInterval}=await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const base=importSave(readFileSync('docs/reviews/2026-10-11/ink-stage-balance/optimized-save.txt','utf8')),rows=[]
  const roots=Array.from({length:5},(_,i)=>base.blueprint.nodes.find(n=>n.id==='audit-gen-'+i).design),families=roots.map(root=>{const ids=[root];for(let i=0;i<10;i++){const child=base.designs[ids.at(-1)].doc.shapes.find(s=>s.prim==='sub');ids.push('d'+child.p.did)}return ids.reverse()})
  // Projection fixture: remove previous generator colours, provide a declared
  // test wallet, then verify each new native painting payment. Not a timing run.
  for(const ids of families)for(const id of ids)base.designs[id].doc.shapes=base.designs[id].doc.shapes.map(s=>({...s,ink:undefined}))
  for(const mode of ['uniform','focused']){
    const g=new Game(deserialize(serialize(base))),Decimal=g.state.res.mana.constructor,bill={}
    for(const color of ['fire','earth','water','wind','dust'])g.state.res['ink.'+color]=new Decimal(10000)
    for(const [j,ids]of families.entries())for(const id of ids){
      const before=g.state.designs[id].doc,color=['fire','earth','water','wind','dust'][j],lengths=before.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((a,b)=>a+b,0),fraction=Math.min(1,25*g.ctx().ink.coverage/L)
      const doc=mode==='focused'?focusedFamilyDoc(before,25,color,addShape,shapePaths,paintInterval,g.ctx().ink.coverage):{...before,shapes:before.shapes.map((s,i)=>lengths[i]?paintInterval(s,0,fraction,{[color]:25*lengths[i]/L}):s)}
      const cost=g.inkEditBill(before,doc);for(const [r,n]of Object.entries(cost))bill[r]=(bill[r]??0)+n
      assert.ok(g.saveDesign(id,doc))
    }
    const row={mode,bill,mana:g.rate('mana').toString(),fire:g.rate('fire').toString(),aether:g.rate('aether').toString()};rows.push(row);console.log(JSON.stringify(row))
  }
  writeFileSync('F:/temp/codex/ink-extreme/painting.json',JSON.stringify({kind:'Equal 25 ink per original drawing native projection, with explicit diagnostic wallet. Not a funded run.',rows},null,2)+'\n')
}finally{await server.close()}
