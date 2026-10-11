/** Current ink-stage worksheet and paid native replay. Formula capacities and
 * restored-economy checkpoints are labelled separately from fresh recovery. */
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.argv[2] ?? 'F:/temp/codex/ink-stage-balance/baseline.json')
const server = await createServer({ configFile:false, cacheDir:'F:/temp/codex/ink-stage-balance/vite',
  server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom' })
const referencePath='docs/reviews/2026-10-10/graduation-unity/results.json'
const reference=JSON.parse(readFileSync(referencePath,'utf8')).rows.at(-1)
const spatial=JSON.parse(readFileSync('tests/fixtures/processingSpatial.json','utf8'))
const methods=JSON.parse(readFileSync('docs/reviews/2026-10-11/processing-methods/results.json','utf8')).rows
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const strings=values=>Object.fromEntries(Object.entries(values).map(([id,n])=>[id,n.toString()]))
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {executeTestCode}=await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const {analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {paintInterval}=await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const {compressedInkFeed,INK_FEED_RATE,INK_IDLE_RATE}=await server.ssrLoadModule('/src/core/ink/production.ts')
  const {exportSave,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const g=new Game(),Decimal=g.state.res.mana.constructor
  assert.ok(executeTestCode(g,'whosyourdaddy'))
  g.state.upgrades={...reference.beforeUnity.upgrades}
  g.state.life.sealTotal=new Decimal(reference.beforeUnity.lifetimeSeals)
  g.invalidate()
  const ordinaryRates=strings(g.produce)
  for(const [id,rate]of Object.entries(reference.finalRates))assert.ok(g.rate(id).div(rate).sub(1).abs().lt(1e-6),id)
  console.log('Verified recorded mature graduation supply.')
  const matureState=importSave(exportSave(g.state))
  const gift=key=>'d'+matureState.flags['testing.production.'+key]
  const generators=['fire','earth','water','wind','aether'].map(e=>gift(e+'.10')),amplifier=gift('amplifier')
  const prototype={...emptyDoc(),shapes:[{id:'s1',seq:1,prim:'tri',p:{cx:0,cy:0,R:.4,rot:Math.PI/2}}],nextSeq:2}
  const self=g.createDesign('墨律校准·无穷递归',prototype)
  assert.ok(g.saveDesign(self,{...prototype,shapes:[...prototype.shapes,{id:'s2',seq:2,prim:'sub',p:{did:Number(self.slice(1)),cx:0,cy:0,r:.25,rot:0}}],nextSeq:3}))
  assert.ok(g.state.inkWorld);assert.equal(g.state.research.length,0);assert.equal(g.state.res['ink.raw'].toNumber(),1)
  const initial={research:0,raw:1,nodes:g.state.blueprint.nodes.map(n=>n.type)}
  const studies=R.research.all().filter(r=>r.branch==='ink')
  const bills=studies.map(r=>({id:r.id,levels:r.levels??1,bills:Array.from({length:r.levels??1},(_,lv)=>strings(g.researchCostAt(r.id,lv)))}))
  const totals={raw:0,basic:0,secondary:0}
  for(const r of bills)for(const bill of r.bills)for(const [id,n]of Object.entries(bill))if(id.startsWith('ink.'))
    totals[id==='ink.raw'?'raw':['fire','earth','water','wind'].includes(id.slice(4))?'basic':'secondary']+=new Decimal(n).toNumber()
  const strip=doc=>({...doc,shapes:doc.shapes.map(s=>({...s,ink:undefined}))})
  const length=doc=>doc.shapes.reduce((n,s)=>n+(shapePaths(s)[0]?.total??0),0)
  const uniform=(doc,amount,color,coverage)=>{
    doc=strip(doc);const L=length(doc),f=Math.min(1,amount*coverage/L)
    return {...doc,shapes:doc.shapes.map(s=>{const l=shapePaths(s)[0]?.total??0;return l?paintInterval(s,0,f,{[color]:amount*l/L}):s})}
  }
  const stages=[
    {id:'交织起步',stage:1,local:0,spatial:0,power:1,coverage:.1,levels:0,amount:30},
    {id:'分域与内切',stage:2,local:1,spatial:1,power:1.6,coverage:.2,levels:4,amount:80},
    {id:'环列与闭合',stage:3,local:2,spatial:1,power:2.2,coverage:.3,levels:8,amount:160},
    {id:'编织与包络',stage:4,local:3,spatial:2,power:2.5,coverage:.35,levels:10,amount:240},
    {id:'孔域与复合',stage:5,local:4,spatial:3,power:3.1,coverage:.4,levels:12,amount:400},
    {id:'多心与配色',stage:6,local:4,spatial:4,power:3.4,coverage:.4,levels:16,amount:400},
  ]
  const cases=[{id:'双圆',doc:methods.find(r=>r.id==='lens-base').doc},...spatial.filter(r=>['circle-start','circle-roles','旋叶编织-rich','多心镶嵌-scarce','compound-overlap','phase-0','phase-0.5'].includes(r.id))]
  const matrix=[]
  for(const stage of stages){
    const ctx=defaultContext({capacity:g.ctx().capacity,precision:0,symCap:20,junctionCap:20,
      ink:{coverage:stage.coverage,power:stage.power,geometry:true,similar:stage.stage===6,opposite:stage.stage===6,
        processingStage:stage.stage,processingMethods:stage.local,processingSpatial:stage.spatial}})
    const C=compressedInkFeed(new Decimal(reference.finalRates.fire)).mul(INK_FEED_RATE*(1+.25*Math.min(12,stage.levels))).add(INK_IDLE_RATE).mul(60).toNumber()
    const raw=compressedInkFeed(new Decimal(reference.finalRates.fire)).mul(INK_FEED_RATE*(1+.25*stage.levels)).add(INK_IDLE_RATE).mul(60).toNumber()
    for(const row of cases)for(const colored of [false,true]){
      let doc=colored?uniform(row.doc,stage.amount,'fire',stage.coverage):strip(row.doc)
      const base=analyzeProcessing(doc,'fire',ctx)
      // Secondary comparison keeps the same retained color bill and geometry.
      doc=colored?uniform(row.doc,stage.amount,'steam',stage.coverage):strip(row.doc)
      const second=analyzeProcessing(doc,'steam',ctx)
      matrix.push({stage:stage.id,id:row.id,colored,ink:colored?stage.amount:0,length:length(doc),E:base.factor,Y:base.yield,
        basicPerMinute:Math.min(C*base.factor,raw*base.yield),secondaryE:second.factor,secondaryY:second.yield,
        secondaryPerMinute:Math.min(C*second.factor,Math.min(C*base.factor,raw*base.yield)*second.yield),C,raw})
    }
    console.log(stage.id,JSON.stringify(matrix.filter(r=>r.stage===stage.id&&r.colored).map(r=>({id:r.id,E:+r.E.toFixed(2),Y:+r.Y.toFixed(2),basic:+r.basicPerMinute.toFixed(1),secondary:+r.secondaryPerMinute.toFixed(1)}))))
  }
  const economic=[]
  if(process.argv.includes('--economic')){
    const h=new Game(matureState)
    h.state.flags['ink.0']=1;h.state.inkWorld=g.state.inkWorld
    h.state.research.push(...studies.map(r=>r.id));for(const r of studies)h.state.researchLv[r.id]=r.levels??1
    for(const id of R.research.get('r.ink.processing').unlocks.rules)h.state.rules[id]='mastered'
    h.state.familiars=Object.fromEntries(R.familiars.all().map(f=>[f.id,false]))
    for(const id of Object.keys(h.state.res).filter(id=>id.startsWith('ink.')))h.state.res[id]=new Decimal(100000)
    h.invalidate()
    const sample=label=>{const row={label,rates:strings(h.produce)};economic.push(row);console.log('ECONOMIC',JSON.stringify(row));return row}
    sample('full ink studies, unpainted native graduation blueprint')
    // These are diagnostic stocks and research flags; painted saves are paid
    // natively, but this isolated projection does not prove affordable pacing.
    for(const id of [...generators.flatMap((_,i)=>Array.from({length:11},(_,depth)=>gift(['fire','earth','water','wind','aether'][i]+'.'+depth)))]){
      const i=generators.findIndex((_,j)=>Array.from({length:11},(_,depth)=>gift(['fire','earth','water','wind','aether'][j]+'.'+depth)).includes(id))
      const color=['fire','earth','water','wind','dust'][i]
      assert.ok(h.saveDesign(id,uniform(h.state.designs[id].doc,25,color,.4)))
    }
    assert.ok(h.saveDesign(amplifier,uniform(h.state.designs[amplifier].doc,100,'fire',.4)))
    sample('25 ink per original across five 11-original families; 100 amplifier ink')
  }
  const result={revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),reference:{path:referencePath,sha256:hash(referencePath),ordinaryRates},initial,bills,totals,matrix,economic,
    limitations:'Static matched-condition construction worksheet. Real native analyses and current feed curve, one single-element input; secondary projection uses the complete basic supply for one recipe. Neither all colors simultaneously nor player duration. N0 reset verified, recovered rates independently verified; no fresh recovery pacing asserted.'}
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n')
  console.log('Written',output,totals)
}finally{await server.close()}
