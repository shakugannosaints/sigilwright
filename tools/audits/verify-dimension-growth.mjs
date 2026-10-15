import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const directory=resolve(process.argv[2]),server=await createServer({configFile:false,cacheDir:'F:/temp/codex/dimension-growth-20261015/verify-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
 const {WORLD_CORE_DEMAND}=await server.ssrLoadModule('/src/core/spatial/worldBalance.ts'),proof=[]
 for(const route of ['geometry','rings','furnaces','unpainted-geometry']){
  const raw=gunzipSync(readFileSync(directory+'/'+route+'.save.json.gz')).toString('utf8'),s=JSON.parse(raw),g=new Game(deserialize(raw))
  const w=g.worldAnalysis(),core=g.state.spatialWorld.core,info=g.flow.nodes.get(core).info
  assert.equal(g.state.flags['dimension.ending'],1);assert.ok(g.state.worldEnding)
  assert.equal(w.complete,true);assert.equal(w.crossBenefit,true);assert.equal(w.nonCoplanar,true)
  assert.equal(Number(info.externalOpen),0);assert.equal(Number(info.ratio),1);assert.ok(Number(info.cover)>=1.1)
  assert.equal(g.state.spatialWorld.run.seconds,60);assert.ok(g.slotsUsed()<=g.slotsMax())
  // A v13 label must retain purchased rights, wallet and the earned ending.
  s.economyVersion=13;const h=new Game(deserialize(JSON.stringify(s)))
  assert.equal(h.state.economyVersion,14);assert.deepEqual(h.state.research,g.state.research)
  assert.deepEqual(h.state.researchLv,g.state.researchLv);assert.deepEqual(h.state.worldEnding,g.state.worldEnding)
  for(const [id,value] of Object.entries(g.state.res))assert.ok(h.state.res[id].eq(value),id)
  proof.push({route,complete:true,ratio:Number(info.ratio),internalCoverage:String(info.cover),externalOpen:Number(info.externalOpen),seconds:g.state.spatialWorld.run.seconds,
   supply:Object.fromEntries(Object.keys(WORLD_CORE_DEMAND).map(e=>[e,String(info['supply.'+e])])),demand:WORLD_CORE_DEMAND,
   slots:g.slotsUsed(),slotBudget:g.slotsMax(),worldLoad:w.load,worldCapacity:w.capacity,v13RetainsPurchasesWalletAndEnding:true})
 }
 writeFileSync(directory+'/reload-proof.json',JSON.stringify(proof,null,2));console.log(JSON.stringify(proof))
}finally{await server.close()}
