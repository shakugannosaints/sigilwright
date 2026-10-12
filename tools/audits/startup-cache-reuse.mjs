/** In-process feasibility experiment, not a product worker protocol or timing promise. */
import { createServer } from 'vite'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import assert from 'node:assert/strict'
const [input,output]=process.argv.slice(2)
const server=await createServer({appType:'custom',server:{middlewareMode:true,ws:false,hmr:false,watch:null}})
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
 const {importSave,serialize}=await server.ssrLoadModule('/src/core/save/save.ts')
 const {ShellPreviewEngine,shellPreviewKey,unpackShell,packShell,adoptShellCaches}=await server.ssrLoadModule('/src/ui/shell/shellPreview.ts')
 const initial=new Game(importSave(readFileSync(input,'utf8')))
 for(const f of R.familiars.all())initial.setFamiliarEnabled(f.id,false)
 initial.setAutomation({supply:false,queue:[],target:''})
 const snapshot=serialize(initial.state),key=shellPreviewKey(initial,'base')
 function run(ctor){const engine=new ShellPreviewEngine(ctor),start=performance.now(),replies=[];let first
  for(const reply of engine.evaluateSteps({seq:1,key,snapshot,demand:'base'})){first??=performance.now()-start;replies.push(unpackShell(reply.preview))}
  const rows={production:[],processing:[],curves:[],geometry:[]}
  for(const r of replies)for(const k of Object.keys(rows))rows[k].push(...r[k]??[])
  return {firstRateMs:first,totalMs:performance.now()-start,rows,display:replies.at(-1),firstDisplay:replies[0]}
 }
 const cold=run(Game);console.log(JSON.stringify({phase:'cold',first:cold.firstRateMs,total:cold.totalMs}))
 const snapshotOnly=run(Game);console.log(JSON.stringify({phase:'snapshot-only-same-realm',first:snapshotOnly.firstRateMs,total:snapshotOnly.totalMs}))
 const {geometry,...scalars}=cold.rows
 const seed={...unpackShell(packShell(scalars)),geometry:structuredClone(geometry)}
 const rowCounts=Object.fromEntries(Object.entries(seed).map(([k,v])=>[k,v.length]))
 let adoptionMs=0
 class Seeded extends Game{constructor(state){super(state);const start=performance.now();adoptShellCaches(this,seed);adoptionMs+=performance.now()-start}}
 const reused=run(Seeded)
 const view=x=>({rates:x.firstDisplay.rates,blueprint:x.firstDisplay.blueprint,reforge:x.display.reforge})
 assert.deepEqual(JSON.parse(packShell(view(cold))),JSON.parse(packShell(view(reused))))
 const result={cold:{firstRateMs:cold.firstRateMs,totalMs:cold.totalMs},snapshotOnlySameRealm:{firstRateMs:snapshotOnly.firstRateMs,totalMs:snapshotOnly.totalMs},seeded:{firstRateMs:reused.firstRateMs,totalMs:reused.totalMs,adoptionMs},rows:rowCounts,rateBlueprintAndReforgeIdentical:true,limits:'SSR same realm with warmed global region facts in later runs; includes seed adoption but not inter-worker transport or DOM rendering. Uses actual validated cache adoption, not a shipped seed protocol. Shows feasibility, not end-to-end speedup.'}
 mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result))
}finally{await server.close()}
