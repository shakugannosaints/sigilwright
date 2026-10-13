import { createServer } from 'vite'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { dirname,resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const output=resolve(process.argv[2]??'F:/temp/codex/dimension-audit/results.json')
mkdirSync(dirname(output),{recursive:true})
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/dimension-audit/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {spatialBench,linkedSpatialBench}=await server.ssrLoadModule('/tests/fixtures/spatialBench.ts')
  const {emptySpatialDoc}=await server.ssrLoadModule('/src/core/spatial/types.ts'),{addSpatial,updateSpatial}=await server.ssrLoadModule('/src/core/spatial/ops.ts')
  const {spatialDrawing}=await server.ssrLoadModule('/src/core/spatial/drawing.ts')
  const {generatorRates}=await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const {SECONDARY_ELEMENTS}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {TERNARY_RECIPES}=await server.ssrLoadModule('/src/content/economy/dimension.ts')
  const {executeTestCode}=await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const {zeroFlow,addFlow}=await server.ssrLoadModule('/src/core/graph/types.ts')
  const fixtureGame=()=>{const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research=R.research.all().map(r=>r.id);for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate();return g}
  const benchmarks=[]
  console.log('Starting bounded spatial benchmarks.')
  for(const [variant,count,refs]of [['mixed',128,8],['mixed',512,32],['linked',128,8],['linked',512,32]]) {
    const g=fixtureGame(),sample=variant==='linked'?linkedSpatialBench(count,refs):spatialBench(count,refs),child=g.createDesign('benchmark planar',sample.library[1])
    let doc={...sample.doc,spatial:{...sample.doc.spatial,objects:sample.doc.spatial.objects.map(o=>o.kind==='planar'?{...o,p:{...o.p,did:Number(child.slice(1))}}:o)}}
    const timings=[];let analysis
    for(let i=0;i<7;i++){doc=updateSpatial(doc,doc.spatial.objects.at(-1).id,{x:doc.spatial.objects.at(-1).p.x+.00001});const at=performance.now();analysis=g.analyzeDoc(doc);timings.push(performance.now()-at)}
    assert.equal(analysis.spatial.complete,true,JSON.stringify(analysis.spatial.issues))
    const at=performance.now(),drawing=spatialDrawing(doc,id=>g.state.designs[id]?.doc),drawMs=performance.now()-at,ordered=[...timings.slice(1)].sort((a,b)=>a-b)
    if(variant==='linked')assert.equal(analysis.spatial.fusions.filter(f=>f.route==='linked'&&f.sources.length===3).length,sample.groups)
    benchmarks.push({variant,objects:count,planarReferences:refs,...(variant==='linked'?{productiveTriples:sample.groups}:{}),coldMs:timings[0],medianMs:ordered[Math.floor(ordered.length/2)],maxWarmMs:ordered.at(-1),drawingMs:drawMs,paths:drawing.paths.length,pathPoints:drawing.paths.reduce((n,p)=>n+p.points.length,0),candidates:analysis.spatial.candidateCount,complete:analysis.spatial.complete,targetMs:count===128?300:2000})
    console.log(JSON.stringify(benchmarks.at(-1)))
  }
  writeFileSync(output,JSON.stringify({benchmarks},null,2)+'\n')
  if(process.argv.includes('--benchmark-only')){await server.close();process.exit(0)}
  console.log('Restoring the recorded mature graduation cohort.')
  const g=new Game(),referencePath='docs/reviews/2026-10-10/graduation-unity/results.json',reference=JSON.parse(readFileSync(referencePath,'utf8')).rows.at(process.argv.includes('--early')?0:-1)
  assert.ok(executeTestCode(g,'whosyourdaddy'))
  console.log('Restored native testing presets.')
  g.state.upgrades={...reference.beforeUnity.upgrades};g.state.life.sealTotal=new g.state.res.mana.constructor(reference.beforeUnity.lifetimeSeals);g.invalidate()
  const matureRates=Object.fromEntries(['fire','earth','water','wind','insight','aether'].map(e=>[e,g.rate(e).toString()]))
  // Use bounded native originals. Exponentially repeated legacy ten-layer drawings exceed the explicit spatial budget.
  const ids=['fire','earth','water'].map(e=>'d'+g.state.flags['testing.production.'+e+'.0'])
  let doc=emptySpatialDoc()
  for(const [i,id]of ids.entries()){const p={x:i===0?.3:0,y:i===1?.3:0,z:i===2?.3:0};doc=addSpatial(doc,'sphere',{...p,r:.3});doc=addSpatial(doc,'planar',{...p,rx:i===1?Math.PI/2:0,ry:i===2?Math.PI/2:0,rz:0,scale:.15,did:Number(id.slice(1))})}
  const at=performance.now(),analysis=g.analyzeDoc(doc),economy=g.economicForDoc(doc),matureMs=performance.now()-at
  assert.equal(analysis.spatial.complete,true,JSON.stringify(analysis.spatial.issues))
  const env={stats:g.stats,...g.flowUnit(),k:g.stats.get('k')},supplied=generatorRates({...env,analysis:{...analysis,economy}})
  const furnaceInput={...zeroFlow(),fire:supplied.fire,earth:supplied.earth,water:supplied.water}
  const native=['fire','earth','water','wind'].map(e=>'d'+g.state.flags['testing.production.'+e+'.0']).map(id=>generatorRates({...env,analysis:g.productionShape(id)})).reduce(addFlow,zeroFlow())
  const calibratedRates={...g.produce}
  for(const [index,product]of SECONDARY_ELEMENTS.entries())if(['fireWind','earthWater'].includes(product)){const out=R.nodes.must('fusion').solve({id:'b',type:'fusion',x:0,y:0,cfg:{recipe:index}},{in:native},env).out.out;calibratedRates[product]=env.unit.mul(out[product])}
  for(const recipe of TERNARY_RECIPES.filter(r=>r.ingredients.length===3)){const out=R.nodes.must('fusion3').solve({id:'t',type:'fusion3',x:0,y:0,cfg:{recipe:TERNARY_RECIPES.indexOf(recipe)}},{in:native},env).out.out;calibratedRates[recipe.product]=env.unit.mul(out[recipe.product])}
  const routes=[]
  for(const recipe of TERNARY_RECIPES.filter(r=>r.product==='fireEarthWater')) {
    let input=furnaceInput
    if(recipe.ingredients.length===2){const index=SECONDARY_ELEMENTS.indexOf(recipe.ingredients[0].element);input=R.nodes.must('fusion').solve({id:'f',type:'fusion',x:0,y:0,cfg:{recipe:index}},{in:input},env).out.out}
    const out=R.nodes.must('fusion3').solve({id:'t',type:'fusion3',x:0,y:0,cfg:{recipe:TERNARY_RECIPES.indexOf(recipe)}},{in:input},env).out.out
    const ratio=new g.state.res.mana.constructor(supplied.fireEarthWater).div(out.fireEarthWater)
    routes.push({recipe:recipe.id,furnacePerSecond:env.unit.mul(out.fireEarthWater).toString(),directPerSecond:env.unit.mul(supplied.fireEarthWater).toString(),ratio:ratio.toString()})
  }
  const prices=R.research.all().filter(r=>r.id.startsWith('r.dimension.')).map(r=>({id:r.id,cost:r.cost,secondsAtReference:Object.fromEntries(Object.entries(r.cost).map(([e,n])=>[e,calibratedRates[e]?.gt(0)?new g.state.res.mana.constructor(n).div(calibratedRates[e]).toString():null]))}))
  const result={scope:'CPU analytical benchmark on this Windows host; no hardware FPS or physical-phone claim. Recorded graduation upgrades and seals restored on native testing presets. New currency projections use the bounded native originals, without an amplifier chain. This is not a fresh campaign pacing simulation.',sources:{reference:referencePath,row:process.argv.includes('--early')?0:4,sha256:createHash('sha256').update(readFileSync(referencePath)).digest('hex')},benchmarks,mature:{rates:matureRates,newCurrencyProjections:Object.fromEntries(Object.entries(calibratedRates).filter(([e])=>e.includes('Wind')||e.includes('Water')||e.includes('Earth')).map(([e,r])=>[e,r.toString()])),analysisMs:matureMs,objects:doc.spatial.objects.length,cores:analysis.spatial.cores.length,fusions:analysis.spatial.fusions.length,load:analysis.load,capacity:analysis.capacity,routes},prices}
  writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2))
}finally{await server.close()}
