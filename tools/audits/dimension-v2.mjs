import { createServer } from 'vite'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { dirname,resolve } from 'node:path'
import assert from 'node:assert/strict'
const output=resolve(process.argv[2]??'docs/reviews/2026-10-13/dimension-v2/prices.json')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/dimension-v2/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts'),{emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {addSpatial}=await server.ssrLoadModule('/src/core/spatial/ops.ts'),{emptySpatialDoc}=await server.ssrLoadModule('/src/core/spatial/types.ts')
  const {TERNARY_FUSIONS}=await server.ssrLoadModule('/src/core/elements.ts')
  const frozen=JSON.parse(readFileSync('src/content/migrations/graduation-v1.json','utf8'))
  const game=new Game(deserialize(JSON.stringify(frozen.state))),baseline={}
  for(const e of ['mana','insight','aether','fire','earth','water','wind'])baseline[e]=game.rate(e).toString()
  console.log('Fixed ordinary initial rates:',JSON.stringify(baseline))
  const native={}
  for(const [i,e]of ['fire','earth','water','wind'].entries()){let doc=emptyDoc();if(e==='wind'){for(let j=0;j<12;j++){const a=j*Math.PI/6;doc=addShape(doc,'segment',{x1:0,y1:0,x2:.8*Math.cos(a),y2:.8*Math.sin(a)}).doc}}else doc=addShape(doc,['tri','square','hex'][i],{cx:0,cy:0,R:.8,rot:0}).doc;doc=addShape(doc,'circle',{cx:0,cy:0,r:.8}).doc;native[e]=game.createDesign('bounded calibration '+e,doc)}
  assert.ok(Object.values(native).every(Boolean))
  for(const r of R.research.all().filter(r=>r.id.startsWith('r.dimension.'))){game.state.research.push(r.id);for(const id of r.unlocks.rules??[])game.state.rules[id]='mastered'}
  game.invalidate()
  const peaks=Object.fromEntries(Object.entries(native).map(([e,id])=>[e,game.productionShape(id).economy.output[e].mul(game.ctx().elementIncome[e])]))
  const minimum=Object.values(peaks).reduce((a,b)=>a.min(b))
  const scales=Object.fromEntries(Object.entries(peaks).map(([e,n])=>[e,.15*minimum.div(n).sqrt().toNumber()]))
  console.log('Balanced bounded reference scales:',JSON.stringify(scales))
  const build=(elements)=>{
    let doc=emptySpatialDoc()
    for(const [i,e]of elements.entries()){
      const p=elements.length===2?{x:(i-.5)*.45,y:0,z:0}:{x:i===0?.3:0,y:i===1?.3:0,z:i===2?.3:0}
      doc=addSpatial(doc,'sphere',{...p,r:.3})
      doc=addSpatial(doc,'planar',{...p,rx:i===1?Math.PI/2:0,ry:i===2?Math.PI/2:0,scale:scales[e],did:Number(native[e].slice(1))})
    }
    const a=game.analyzeDoc(doc);assert.equal(a.spatial.complete,true,JSON.stringify(a.spatial.issues))
    return game.createDesign('calibration '+elements.join(' '),doc)
  }
  const original=structuredClone(game.state.blueprint),projected={}
  const sourceNodes=original.nodes.filter(n=>n.type==='sigil'&&n.cfg?.combined)
  for(const [product,elements]of Object.entries({fireWind:['fire','wind'],earthWater:['earth','water'],...TERNARY_FUSIONS})){
    const id=build(elements),blueprint=structuredClone(original)
    blueprint.nodes.find(n=>n.id===sourceNodes[0].id).design=id
    game.state.blueprint=blueprint;game.invalidate('flow')
    projected[product]=game.rate(product).toString();if(!game.rate(product).gt(0)){console.log('failed product',product,game.analysisFor(id).spatial.fusions,game.productionShape(id)?.economy.spatialFusions);throw new Error(product)}
  }
  const rates={...baseline,...projected}
  const prices=R.research.all().filter(r=>r.id.startsWith('r.dimension.')).map(r=>({id:r.id,cost:r.cost,secondsAtFixedReference:Object.fromEntries(Object.entries(r.cost).map(([e,n])=>[e,new game.state.res.mana.constructor(n).div(rates[e]).toString()]))}))
  const result={scope:'Frozen ordinary graduation initial investments, no retired rights, no wallet. Projected new elements replace one of ten generators in the same fixed 20-slot blueprint and shared amplifier chain; other ordinary supply remains. Each projection is a separate equal-budget run. This is a static price calibration, not a natural campaign playthrough or simultaneous six-product capacity claim.',templateVersion:frozen.version,baseline,projected,prices}
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2))
} finally {await server.close()}
