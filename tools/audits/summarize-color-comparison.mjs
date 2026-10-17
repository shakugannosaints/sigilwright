/** Package controlled comparisons, raw figures and native importable examples.
 * node tools/audits/summarize-color-comparison.mjs DATA_DIR CACHE_DIR */
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {resolve,join,relative,dirname} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {zipSync,strToU8} from 'fflate'
import {simulationLoader} from '../simulator/loader.mjs'

const out=resolve(process.argv[2]),cacheDir=resolve(process.argv[3])
const read=name=>JSON.parse(readFileSync(join(out,name),'utf8'))
const write=(name,data)=>writeFileSync(join(out,name),JSON.stringify(data,null,2)+'\n')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const prepared=read('checkpoints/prepared.json'),main=read('measurements.json'),post=read('post-measurements.json')
assert.equal(main.rows.length,30);assert.equal(post.rows.length,12)
assert.equal(main.inputSHA256,sha(readFileSync(join(out,'checkpoints/prepared.json'))))
const server=await simulationLoader({paintDetails:'summary',cacheDir})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize,exportSave,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {clearPhysicalColor,pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const {POST_ELEMENT_PRICES}=await server.ssrLoadModule('/src/content/economy/post-elements.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const divide=(a,b)=>new Decimal(a).div(b).toString()
  const stages=main.rows.map(r=>({...r,
    sourceColorFactor:divide(r.rates.source,r.rates.none),amplifierColorFactor:divide(r.rates.amplifier,r.rates.none),
    savedMinutes:new Decimal(60).sub(r.sameWorkPaintMinutes).toString(),
    savedPercent:new Decimal(1).sub(new Decimal(1).div(r.colorFactor)).mul(100).toString(),
  }))
  const materials=post.rows.map(r=>{
    const bill=POST_ELEMENT_PRICES['sample.'+r.element][r.element]
    return {...r,sampleBill:bill,
      equivalentBillDryHours:divide(divide(bill,r.rates['optimized:none']),3600),
      equivalentBillPaintedHours:divide(divide(bill,r.rates['optimized:both']),3600),
      equivalentBillBeforeOwnInkHours:divide(divide(bill,r.rates['optimized:withoutOwnColor']),3600),
      savedPercent:new Decimal(1).sub(new Decimal(1).div(r.colorFactorOptimized)).mul(100).toString(),
    }
  })
  const purchaseGroups={}
  for(const e of prepared.events.filter(e=>e.kind==='color-goal')){
    const row=purchaseGroups[e.ward]??={ward:e.ward,stars:0,seconds:0}
    row.stars++;row.seconds+=e.seconds
  }
  const summary={
    boundary:'Frozen legitimately paid state. Counterparts retain identical geometry, reference programs, inscriptions, blueprint allocation and investments; only physical paint is removed. The no-paint state retains paid paint rights. Times normalize an identical amount of work to 60 dry minutes and exclude dye purchases, reinvestment and resets. Material sample bills are equivalent repeat-funding benchmarks under the final paid state, not first-unlock times.',
    formulas:{colorFactor:'painted rate / dry rate',sameWorkTime:'dry time / colorFactor',geometryFactor:'current dry rate / previous drawing replayed under current paid state',learningAndDrawingFactor:'current dry rate / previous research and drawing replayed under current ordinary upgrades and stars'},
    stages,materials,historicalPaintFunding:Object.values(purchaseGroups),
  }
  write('summary.json',summary)
  const csv=(name,rows,columns)=>{
    const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"'
    writeFileSync(join(out,name),[columns,...rows.map(r=>columns.map(c=>r[c]))].map(r=>r.map(cell).join(',')).join('\n')+'\n')
  }
  csv('stages.csv',stages,['label','currency','colorFactor','colorIncrementPercent','sameWorkDryMinutes','sameWorkPaintMinutes','savedMinutes','savedPercent','sourceColorFactor','amplifierColorFactor','geometryFactor','learningAndDrawingFactor','geometrySHA256','paidStateSHA256'])
  csv('post-elements.csv',materials,['element','path','recipe','colorFactorOrdinary','colorFactorOptimized','geometryFactorDry','geometryFactorPainted','ownColorFactor','sampleBill','equivalentBillDryHours','equivalentBillPaintedHours','equivalentBillBeforeOwnInkHours','savedPercent'])
  csv('historical-paint-funding.csv',Object.values(purchaseGroups),['ward','stars','seconds'])

  // These eight examples install the exact recorded Insight benchmark, rather
  // than the original controller's potentially different active allocation.
  const archive={},inspection=[]
  for(const label of ['ward5','ward6','graduated','post-final'])for(const painted of [false,true]){
    const state=deserialize(gunzipSync(readFileSync(join(out,'checkpoints',label+'.txt.gz'))).toString())
    const proof=prepared.checkpoints.find(c=>c.label===label).pairedProofs.insight
    state.blueprint={nodes:proof.blueprint.nodes.map(n=>({...n,design:n.design?proof.designIds[n.design]:undefined})),links:structuredClone(proof.blueprint.links)}
    state.ley=structuredClone(proof.blueprint.ley)
    if(!painted)for(const d of Object.values(state.designs))d.doc=clearPhysicalColor(d.doc)
    const code=exportSave(state),restored=importSave(code),g=new Game(restored)
    const measured=main.rows.find(r=>r.label===label&&r.currency==='insight')
    const rate=g.rate('insight'),expected=new Decimal(measured.rates[painted?'both':'none'])
    assert(calibrationRelativeError(rate,expected)<=1e-9,'Importable counterpart delivery')
    assert.equal(pairedBlueprintProof(g).hash,proof.hash,'Importable counterpart geometry')
    const name=label+'-'+(painted?'painted':'dry')+'.txt'
    archive[name]=strToU8(code+'\n')
    inspection.push({name,label,variant:painted?'both':'none',currency:'insight',rate:rate.toString(),geometrySHA256:proof.hash,sha256:sha(archive[name])})
  }
  archive['README.txt']=strToU8('每对存档使用相同阵图、引用、铭文、阵位图、地脉和已付投资。dry 仅移除物理配色，保留染色权益。\nward5=第四章完成；ward6=第五章完成；graduated=毕业；post-final=原28个配色星位完成。\n均安装灵感产线；请在空槽导入，勿覆盖自己的游玩存档。原生 SW1 编码已经 importSave 往返及产量核对。\n这些是冻结状态对照，不是两条独立养成路线。\n')
  writeFileSync(join(out,'inspection-saves.zip'),zipSync(archive,{level:9}))
  write('inspection.json',inspection)

  const roots=['src/core','src/content','tools/simulator']
  const sources=[...roots.flatMap(root=>readdirSync(root,{recursive:true}).filter(f=>/\.(ts|mjs)$/.test(f)).map(f=>join(root,f))),
    ...['color-geometry-pair.ts','prepare-color-checkpoints.mjs','measure-color-geometry.mjs','measure-post-element-color.mjs','post-element-color-study.ts','summarize-color-comparison.mjs','manual-economy-model.ts','subarray-calibration-policy.ts','planar-color-policy.ts'].map(f=>join('tools/audits',f)),
    'tests/color-geometry-pair.test.ts'].sort()
  const entries=files=>Object.fromEntries(files.map(f=>[relative(process.cwd(),f).replaceAll('\\','/'),sha(readFileSync(f))]))
  const dataFiles=readdirSync(out,{recursive:true}).filter(f=>!f.startsWith('.')&&!f.endsWith('manifest.json')).map(f=>join(out,f))
    .filter(f=>/\.(json|csv|gz|zip)$/.test(f))
  write('manifest.json',{
    baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    productionChanges:false,nativeIndependentDeliveryCases:240,relativeErrorTolerance:1e-9,
    originalPostState:{path:post.input,sha256:post.inputSHA256},
    sources:entries(sources),data:entries(dataFiles),report:entries([join(dirname(out),'README.md')]),
  })
  console.log(JSON.stringify({stages:stages.length,postElements:materials.length,importedSaves:inspection.length,deliveryCases:240}))
}finally{await server.close()}
