/** Evaluate legal generator/amplifier slot splits with the same native saved
 * wallet, studies, drawings and ordinary investments. Diagnostic, not funding. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import assert from 'node:assert/strict'
const output=resolve(process.argv[2]??'F:/temp/codex/ink-extreme/blueprint.json')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/bp-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{importSave,serialize,deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const state=importSave(readFileSync('docs/reviews/2026-10-11/ink-stage-balance/optimized-save.txt','utf8')),g=new Game(state)
  const original=structuredClone(state.blueprint),amp=original.nodes.find(n=>n.id==='audit-amp-0').design
  const roots=Array.from({length:5},(_,i)=>original.nodes.find(n=>n.id==='audit-gen-'+i).design)
  assert.ok(roots.every(id=>g.designReady(id)))
  const rows=[]
  for(const count of [4,5,6,7,8,9,10,12,14,16]){
    const nodeCount=Math.min(16,20-count),last='audit-amp-'+(nodeCount-1)
    const nodes=original.nodes.filter(n=>!n.id.startsWith('audit-gen-')&&!n.id.startsWith('audit-amp-'))
    for(let i=0;i<count;i++)nodes.push({id:'audit-gen-'+i,type:'sigil',design:roots[i%Math.min(5,count)],x:0,y:0,cfg:{combined:1}})
    for(let i=0;i<nodeCount;i++)nodes.push({id:'audit-amp-'+i,type:'sigil',design:amp,x:0,y:0})
    const links=original.links.filter(l=>!l.from.startsWith('audit-gen-')&&!l.from.startsWith('audit-amp-')&&!l.to.startsWith('audit-amp-'))
    for(let i=0;i<count;i++)links.push({id:'x-gen-'+i,from:'audit-gen-'+i,to:'audit-merge',fromPort:'out',toPort:'in'})
    for(let i=0;i<nodeCount;i++)links.push({id:'x-amp-'+i,from:i?'audit-amp-'+(i-1):'audit-merge',to:'audit-amp-'+i,fromPort:'out',toPort:'in'})
    const downstream=original.links.find(l=>l.from==='audit-amp-9');links.push({...downstream,id:'x-end',from:last})
    g.setBlueprint({nodes,links});const sigils=nodes.filter(n=>n.type==='sigil')
    g.setLey({pos:Object.fromEntries(sigils.map((n,i)=>[n.id,{x:-.92+1.84*i/Math.max(1,sigils.length-1),y:0}])),lines:[{id:'audit-line',a:{x:-.98,y:0},b:{x:.98,y:0}}]})
    assert.ok(g.slotsUsed()<=g.slotsMax())
    assert.ok(g.rate('mana').gt(0),'Native graph must produce real mana')
    const row={generators:count,amplifiers:nodeCount,mana:g.rate('mana').toString(),fire:g.rate('fire').toString(),aether:g.rate('aether').toString(),raw:g.productionFor().devices.get(nodes.find(n=>n.type==='ink-source').id).rate.mul(60).toString()}
    rows.push(row);console.log(JSON.stringify(row))
  }
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify({kind:'Native projection at identical final research, investments and paid drawing colours; not a funded replay.',rows},null,2)+'\n')
}finally{await server.close()}
