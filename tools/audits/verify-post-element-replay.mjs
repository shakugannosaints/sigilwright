/** Cold, full-detail verification of the fixed-price graduation-tail replay.
 * node tools/audits/verify-post-element-replay.mjs REPORT [CHECKPOINT] */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { simulationLoader } from '../simulator/loader.mjs'

const path=resolve(process.argv[2]),bytes=readFileSync(path)
const report=JSON.parse((path.endsWith('.gz')?gunzipSync(bytes):bytes).toString())
const label=process.argv[3]??(report.post?.completed?'post-final':'post-budget')
assert(report.completed&&report.ending&&!report.error,'The supplied campaign must already have graduated')
assert(report.postElements&&!report.compile&&!report.quoteElements&&!report.quoteColors&&!report.probeSeals&&!report.trainingPrices,
  'Acceptance forbids quotation, diagnostic prices and growth probes')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
for(const [file,hash]of Object.entries(report.sourceSHA256))assert.equal(sha(readFileSync(file)),hash,`Source changed: ${file}`)
assert.equal(sha(readFileSync(report.input)),report.inputSHA256,'Tail-entry save changed')
assert(report.configurationSearch.maxDecisionError<=1e-9,'Independent configuration search disagreed')
const server=await simulationLoader()
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {POST_ELEMENTS}=await server.ssrLoadModule('/src/content/economy/post-elements.ts')
  const {FUSION_RECIPES,SECONDARY_FUSIONS}=await server.ssrLoadModule('/src/core/elements.ts')
  const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const load=file=>deserialize(gunzipSync(readFileSync(file)).toString())
  const entry=new Game(load(report.input)),g=new Game(load(join(dirname(path),label+'.txt.gz')))
  assert(entry.state.flags.ending&&g.state.flags.ending,'A formal graduation is required')
  assert.equal(entry.state.stars.filter(id=>id.startsWith('s.paint')).length,28,'Input must contain the same paid original coloring tail')
  for(const e of POST_ELEMENTS){
    assert(!entry.hasResearch('r.elements.'+e)&&!entry.state.stars.includes('s.paintSeal.'+e),'Input grants a future element')
    assert(entry.state.res[e].eq(0),'Input grants a future material')
  }
  const purchases=report.post.elementGoals.filter(e=>e.t<=g.state.life.playTime+1e-6)
  assert(purchases.length>0,'Selected checkpoint precedes the paid element tail')
  for(const row of purchases){
    const owned=row.id.startsWith('s.')?g.state.starHistory.includes(row.id):g.state.researchHistory.includes(row.id)
    assert(owned,`Missing paid receipt: ${row.id}`)
    const definition=row.id.startsWith('s.')?R.stars.must(row.id):R.research.must(row.id)
    assert.equal(definition.requiresFlag,'ending',`Missing formal ending gate: ${row.id}`)
    if(row.id.startsWith('s.'))assert(new Decimal(row.cost).eq(g.starCost(row.id)),`Color bill changed: ${row.id}`)
  }
  let maxIndependentError=0,maxProductError=0,roundingResidues=0,configurations=0,configuration='saved blueprint'
  const check=target=>{
    const expected=independentProduction(g)
    const scale=Object.entries(expected).reduce((n,[id,value])=>n.max(value.abs()).max(g.rate(id).abs()),new Decimal(1))
    for(const [currency,value]of Object.entries(expected)){
      const error=calibrationRelativeError(g.rate(currency),value)
      const normalized=g.rate(currency).sub(value).abs().div(scale).toNumber()
      // Fully consumed channels can leave a floating-point residue when two
      // almost equal raw sources are compared. Bound it by the whole flow;
      // never relax the relative comparison of the material being produced.
      assert(error<=1e-9||currency!==target&&normalized<=1e-12,
        `Independent delivery differs: ${configuration}/${currency}/${error}; native=${g.rate(currency)}, independent=${value}`)
      if(error>1e-9)roundingResidues++
      maxIndependentError=Math.max(maxIndependentError,normalized)
      if(currency===target)maxProductError=Math.max(maxProductError,error)
    }
    configurations++
  }
  const checkpoint=report.checkpoints.find(c=>c.label===label),canonicalMana=g.rate('mana').toString()
  if(checkpoint)assert(calibrationRelativeError(g.rate('mana'),new Decimal(checkpoint.rates.mana))<=1e-9,'Full-detail native Mana differs from calibration')
  check(label==='post-budget'?report.post.lastFunding?.currency:undefined)
  // Rebuild the final lawful direct and factory candidates in the cold native
  // engine, including all four ternary decompositions. No rights are granted.
  const comparisons=new Map(report.events.filter(e=>e.kind==='post-element-route-comparison'&&e.t<=g.state.life.playTime+1e-6).map(e=>[e.element,e]))
  assert(comparisons.size>0,'Missing actual material-route comparisons')
  let directCandidates=0,factoryRecipes=0
  for(const [element,row]of comparisons){
    if(!g.hasResearch('r.elements.'+element))continue
    const install=(root,recipe)=>{
      configuration=element+'/'+(recipe===undefined?'direct':FUSION_RECIPES[recipe].id)
      const nodes=[{id:'source',type:'sigil',design:root,x:0,y:0,cfg:{combined:1}}],links=[]
      let tail='source'
      const add=index=>{
        const id='factory'+nodes.length
        nodes.push({id,type:'fusion',x:nodes.length*160,y:0,cfg:{recipe:index}})
        links.push({id:'l'+links.length,from:tail,fromPort:'out',to:id,toPort:'in'});tail=id
      }
      if(recipe!==undefined){
        const secondary=FUSION_RECIPES[recipe].ingredients.find(x=>SECONDARY_FUSIONS[x.element])
        if(secondary)add(FUSION_RECIPES.findIndex(r=>r.product===secondary.element))
        add(recipe)
      }
      assert(g.state.designs[root],`Missing editable source ${root}`)
      g.setBlueprint({nodes,links});check(element)
      assert(g.rate(element).gt(0),`Cold candidate has no ${element}`)
    }
    install(row.direct.root);directCandidates++
    for(const [index,recipe]of FUSION_RECIPES.entries())if(recipe.product===element){install(row.synthesis.root,index);factoryRecipes++}
  }
  console.log(JSON.stringify({report:path,checkpoint:label,inputSHA256:report.inputSHA256,canonicalMana,
    receipts:purchases.length,colors:purchases.filter(r=>r.id.startsWith('s.')).length,
    configurations,directCandidates,factoryRecipes,maxIndependentError,maxProductError,roundingResidues,postComplete:report.post.completed,
    economicHours:report.post.elapsed/3600}))
}finally{await server.close()}
