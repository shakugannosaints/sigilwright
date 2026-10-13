// Development-only generator. Runtime migration reads the frozen JSON and never
// imports testing helpers, a cheat dispatcher, or the current research registry.
import { createServer } from 'vite'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import assert from 'node:assert/strict'

const output='src/content/migrations/graduation-v1.json',referencePath='docs/reviews/2026-10-10/graduation-unity/results.json'
const reference=JSON.parse(readFileSync(referencePath,'utf8')).initial
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/graduation-template/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {fillTestAlbum}=await server.ssrLoadModule('/src/content/testing/albumPresets.ts')
  const {fillGraduationProduction}=await server.ssrLoadModule('/src/content/testing/productionPresets.ts')
  const {serialize,deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const game=new Game(),state=game.state
  state.ward=6;Object.assign(state.flags,{started:1,altar:1,'ability.fusion':1,'ability.ley':1})
  state.life.reforges=state.life.ascensions=state.life.unities=1
  state.life.sealTotal=new state.life.sealTotal.constructor(reference.lifetimeSeals)
  state.upgrades={...reference.upgrades};state.familiars={...reference.familiars}
  const ordinary=R.research.all().filter(r=>!r.disabled&&!r.retired&&r.branch!=='ink'&&!r.id.startsWith('r.dimension.'))
  state.research=ordinary.map(r=>r.id);state.researchHistory=[...state.research]
  for(const r of ordinary)if((r.levels??1)>1)state.researchLv[r.id]=r.levels
  for(const r of R.rules.all())if(r.dimension!==3)state.rules[r.id]='mastered'
  state.techniques=R.techniques.all().map(t=>t.id);state.stars=R.stars.all().map(s=>s.id)
  state.guide.done=R.guide.all().map(s=>s.id)
  game.invalidate();console.log('Building fixed ordinary graduation originals.')
  fillTestAlbum(game);fillGraduationProduction(game)
  for(const key of Object.keys(state.flags))if(key.startsWith('testing.'))delete state.flags[key]
  const folder=`f${state.nextId++}`;state.designFolders=[{id:folder,name:'毕业示例'}]
  for(const d of Object.values(state.designs)){d.folderId=folder;d.created=d.updated=0;d.history=[]}
  for(const e of state.album)e.at=0
  for(const key of Object.keys(state.res))state.res[key]=new state.res[key].constructor(0)
  state.created=state.lastSeen=state.run.start=0
  assert.equal(state.flags.ending,1);assert.ok(!state.research.some(id=>id.startsWith('r.dimension.')))
  assert.deepEqual(state.upgrades,reference.upgrades)
  const frozen=JSON.parse(serialize(state));deserialize(JSON.stringify(frozen))
  mkdirSync(dirname(output),{recursive:true})
  writeFileSync(output,JSON.stringify({version:1,source:{path:referencePath,record:'initial',sha256:createHash('sha256').update(readFileSync(referencePath)).digest('hex')},state:frozen})+'\n')
  console.log(JSON.stringify({output,bytes:readFileSync(output).length,designs:state.designOrder.length,research:state.research.length,album:state.album.length,upgrades:state.upgrades,lifetimeSeals:state.life.sealTotal.toString()}))
} finally {await server.close()}
