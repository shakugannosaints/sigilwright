/** Native, full-detail migration and fixed-price checkpoint verification.
 * node tools/audits/verify-paint-branches.mjs OUTPUT PAID_REPORT [PREFIX_REPORT PREFIX_ROOT]
 * node tools/audits/verify-paint-branches.mjs OUTPUT EXPERT_REPORT --post EXPERT_PREFIX GRADUATION_SAVE */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {createServer} from 'vite'

const out=resolve(process.argv[2]),reportFile=process.argv[3],postOnly=process.argv[4]==='--post'
const prefixFile=postOnly?undefined:process.argv[4],prefixRoot=postOnly?undefined:process.argv[5]
const expertPrefixFile=postOnly?process.argv[5]:undefined,sharedGraduation=postOnly?process.argv[6]:undefined
const readReport=file=>JSON.parse((file.endsWith('.gz')?gunzipSync(readFileSync(file)):readFileSync(file)).toString())
mkdirSync(out,{recursive:true})
const server=await createServer({root:process.cwd(),configFile:false,cacheDir:join(out,'.vite'),
 optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:{
  'break_eternity.js':fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/,'break_eternity.esm.js'),
  fflate:fileURLToPath(import.meta.resolve('fflate')),
 }},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
const sha=text=>createHash('sha256').update(text).digest('hex')
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
 const {deserialize,serialize,exportSave,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
 const {paintContext}=await server.ssrLoadModule('/src/core/paint/progression.ts')
 const {PAINT_LAWS,paintCoefficient}=await server.ssrLoadModule('/src/core/paint/types.ts')
 const {PAINT_STARS}=await server.ssrLoadModule('/src/core/paint/stars.ts')
 const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
 const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
 const error=(a,b)=>new Decimal(a).eq(b)?0:new Decimal(a).div(b).sub(1).abs().toNumber()
 const art=s=>sha(JSON.stringify([s.designs,s.blueprint,s.ley,s.album]))
 const results={native:true,shortenedDetails:false,legacy:[],checkpoints:[]}
 const snapshotRoot=prefixRoot??(expertPrefixFile?dirname(expertPrefixFile):reportFile?dirname(reportFile):out)
 const futureSnapshot=join(snapshotRoot,'post-elements-before.ts.txt')
 const futureBillCompatible=(file,hash)=>{
  const actual=readFileSync(file)
  if(sha(actual)===hash)return
  assert.equal(file,'src/content/economy/post-elements.ts','Unexpected source change '+file)
  const old=readFileSync(futureSnapshot),needle='"earthWaterWind": "4e178"'
  assert.equal(sha(old),hash,'Future-bill snapshot changed')
  assert.equal(old.toString().split(needle).length,2)
  assert.equal(actual.toString(),old.toString().replace(needle,'"earthWaterWind": "4e179"'))
  results.futureBillChange={research:'r.elements.sample.earthWaterWind',before:'4e178',after:'4e179',snapshotSHA256:hash}
 }
 for(const label of ['first-unity-funding','ward5','graduated','post-final']){
  const path=join('docs/reviews/2026-10-17/color-geometry-comparison/data/checkpoints',label+'.txt.gz')
  const bytes=readFileSync(path),raw=gunzipSync(bytes).toString(),previous=JSON.parse(raw),before=paintContext(previous)
  assert(before&&!before.coefficients,'Expected a real pre-branch save')
  const g=new Game(deserialize(raw)),baseline=new Game(deserialize(raw)),ctx=baseline.ctx.bind(baseline)
  baseline.ctx=()=>({...ctx(),paint:before})
  assert.equal(art(g.state),art(previous),'Migration changed artwork')
  for(const [id,value]of Object.entries(previous.res))assert(g.state.res[id].eq(value),'Migration changed wallet '+id)
  for(const law of before.laws)assert(paintCoefficient(g.ctx().paint,law)+1e-12>=paintCoefficient(before,law),'Lost paid '+law)
  assert.deepEqual(g.ctx().paint.colors,before.colors)
  assert.deepEqual(g.ctx().paint.laws,before.laws)
  const rates={},errors={}
  for(const id of ['mana','insight','aether']){
   rates[id]=g.rate(id).toString();errors[id]=error(rates[id],baseline.rate(id))
   assert(errors[id]<=1e-9,'Migrated native rate changed '+label+'/'+id)
  }
  const again=new Game(importSave(exportSave(g.state)))
  assert.deepEqual(again.ctx().paint,g.ctx().paint)
  results.legacy.push({label,inputSHA256:sha(bytes),rates,errors,colors:before.colors.length,laws:before.laws.length,budget:before.budget})
  console.log(JSON.stringify({legacy:label,errors}))
 }
 if(reportFile){
  const bytes=readFileSync(reportFile),report=readReport(reportFile)
  assert(report.completed&&report.ending&&!report.error&&!report.quoteColors&&!report.compile&&!report.trainingPrices,'Expected fixed-price paid graduation')
  for(const [file,hash]of Object.entries(report.sourceSHA256))futureBillCompatible(file,hash)
  results.reportSHA256=sha(bytes)
  const prefix=prefixFile&&readReport(prefixFile)
  if(prefix){
   assert(prefixRoot&&!prefix.compile&&!prefix.quoteColors&&!prefix.trainingPrices,'A paid prefix and its definitions are required')
   const oldPaths={'src/content/economy/planar-prices.ts':'prices-before.ts.txt','src/core/paint/star-definitions.ts':'stars-before.ts.txt'}
   for(const [file,hash]of Object.entries(prefix.sourceSHA256)){
    const path=oldPaths[file]?join(prefixRoot,oldPaths[file]):file
    if(oldPaths[file])assert.equal(sha(readFileSync(path)),hash,'Prefix source changed '+file)
    else futureBillCompatible(file,hash)
   }
   const input=existsSync(report.input)?report.input:join(prefixRoot,'work1.txt.gz')
   assert.equal(sha(readFileSync(input)),report.inputSHA256,'Prefix input bytes changed')
   const state=deserialize(gunzipSync(readFileSync(input)).toString())
   const oldSource=readFileSync(join(prefixRoot,'stars-before.ts.txt'),'utf8')
   const oldStars=oldSource.split('\n').filter(l=>l.trim().startsWith('{')).map(l=>JSON.parse(l.trim().replace(/,$/,'')))
   for(const star of oldStars){
    const current=PAINT_STARS.find(s=>s.id===star.id)
    assert(current,'Removed prefix star')
    if(state.stars.includes(star.id))assert.deepEqual(current,star,'Changed an already paid prefix ability '+star.id)
    else assert.deepEqual({...current,targets:star.targets},star,'Changed prefix gates or geometry '+star.id)
   }
   const oldPriceText=readFileSync(join(prefixRoot,'prices-before.ts.txt'),'utf8')
   const oldPrices=JSON.parse(oldPriceText.slice(oldPriceText.indexOf('= {')+2))
   const {PLANAR_PRICES}=await server.ssrLoadModule('/src/content/economy/planar-prices.ts')
   assert.deepEqual(PLANAR_PRICES.research,oldPrices.research)
   assert.deepEqual(PLANAR_PRICES.commissions,oldPrices.commissions)
   const paid=prefix.events.filter(e=>e.kind==='paint-purchase'&&e.t<=state.life.playTime)
   for(const event of paid){assert(new Decimal(event.cost).eq(PLANAR_PRICES.coloring[event.id]),'Changed a paid prefix bill '+event.id)}
   const checkpoint=prefix.checkpoints.find(c=>c.label==='work1'),g=new Game(state)
   assert(!g.hasResearch('r.elements.sample.earthWaterWind'),'Future material already paid in prefix')
   assert(error(g.rate('mana'),checkpoint.rates.mana)<=1e-9,'Prefix economy changed')
   results.prefix={reportSHA256:sha(readFileSync(prefixFile)),inputSHA256:report.inputSHA256,paidColors:paid.length,
    unchanged:'All research and commissions, paid abilities and bills, every gate and position, and native prefix output. Only future targets and bills changed.'}
  }
  if(postOnly){
   assert(expertPrefixFile&&sharedGraduation&&report.post?.completed,'Expected a completed post-graduation continuation')
   const prior=readReport(expertPrefixFile)
   assert(!prior.compile&&!prior.quoteColors&&!prior.trainingPrices)
   for(const [file,hash]of Object.entries(prior.sourceSHA256))futureBillCompatible(file,hash)
   assert.equal(prior.inputSHA256,sha(readFileSync(sharedGraduation)),'Post cohorts must share the exact graduation input')
   const input=existsSync(report.input)?report.input:join(dirname(expertPrefixFile),'element-fireWaterWind.txt.gz')
   assert.equal(sha(readFileSync(input)),report.inputSHA256,'Expert prefix bytes changed')
   const g=new Game(deserialize(gunzipSync(readFileSync(input)).toString())),at=prior.checkpoints.find(c=>c.label==='element-fireWaterWind')
   assert(!g.hasResearch('r.elements.sample.earthWaterWind'),'New final material bill must still be unpaid')
   assert(error(g.rate('mana'),at.rates.mana)<=1e-9,'Expert prefix economy changed')
   results.sharedGraduationSHA256=prior.inputSHA256
   results.expertPrefix={reportSHA256:sha(readFileSync(expertPrefixFile)),inputSHA256:report.inputSHA256,at:at.t}
   const {POST_ELEMENT_PRICES}=await server.ssrLoadModule('/src/content/economy/post-elements.ts')
   const paid=report.post.elementPrices['r.elements.sample.earthWaterWind']?.earthWaterWind
   assert(paid&&new Decimal(paid).eq(POST_ELEMENT_PRICES['sample.earthWaterWind'].earthWaterWind),'Final material must pay the current fixed bill')
   results.finalMaterialPaid=paid
  }
  const labels=postOnly?['post-final']:['ward5','ward6','work2','work4','graduated',...(report.post?.completed?['post-final']:report.post?.budgetRates?['post-budget']:[])]
  for(const label of labels){
   const fromPrefix=prefix&&['ward5','ward6'].includes(label)
   const checkpoint=label==='post-budget'?{rates:report.post.budgetRates}:(fromPrefix?prefix:report).checkpoints.find(c=>c.label===label)
   assert(checkpoint,'Missing '+label)
   const raw=gunzipSync(readFileSync(join(fromPrefix?prefixRoot:dirname(reportFile),label+'.txt.gz'))).toString(),g=new Game(deserialize(raw))
   if(!postOnly&&results.futureBillChange)assert(!g.hasResearch('r.elements.sample.earthWaterWind'),'Historical source exception applies only to an unpaid future bill')
   assert(!Object.keys(g.state.flags).some(k=>k.startsWith('coating.legacy.')),'Fresh cohort inherited old-law floors')
   const rates=independentProduction(g),errors={}
   for(const [id,expected]of Object.entries(rates)){
    errors[id]=error(g.rate(id),expected);assert(errors[id]<=1e-9,'Native delivery '+label+'/'+id)
   }
   assert(error(g.rate('mana'),checkpoint.rates.mana)<=1e-9,'Saved checkpoint changed '+label)
   if(label==='graduated'){
    assert(PAINT_STARS.filter(s=>!s.flags.includes('ending')).every(s=>g.state.starHistory.includes(s.id)))
    assert(!PAINT_STARS.filter(s=>s.flags.includes('ending')).some(s=>g.state.starHistory.includes(s.id)))
   }
   const encoded=exportSave(g.state),loaded=new Game(importSave(encoded))
   assert.equal(art(loaded.state),art(g.state));assert.deepEqual(loaded.ctx().paint,g.ctx().paint)
   assert(error(loaded.rate('mana'),g.rate('mana'))<=1e-9)
   writeFileSync(join(out,label+'.txt'),encoded+'\n')
   if(postOnly){
    assert(PAINT_STARS.every(s=>g.state.stars.includes(s.id)),'Missing final branch purchase')
    const initial=deserialize(gunzipSync(readFileSync(sharedGraduation)).toString())
    results.totalPostHours=(g.state.life.playTime-initial.life.playTime)/3600
   }
   results.checkpoints.push({label,rates,errors,paint:g.ctx().paint,saveSHA256:sha(encoded)})
   console.log(JSON.stringify({checkpoint:label,maxError:Math.max(...Object.values(errors))}))
  }
 }
 writeFileSync(join(out,'native-verification.json'),JSON.stringify(results,null,2)+'\n')
}finally{await server.close()}
