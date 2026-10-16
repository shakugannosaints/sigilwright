// Isolated pre-graduation economy searches and native editor interactions.
import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync,readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const base=process.argv[2]??'http://127.0.0.1:5191',output=process.argv[3]??'F:/temp/codex/sigilwright-paint-correspondence-20261016'
mkdirSync(output,{recursive:true});const scratch=join(output,'browser-temp');mkdirSync(scratch,{recursive:true});process.env.TMP=scratch;process.env.TEMP=scratch
const browser=await chromium.launch({channel:'msedge',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000},locale:'zh-CN'}),page=await context.newPage(),errors=[]
page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.text().startsWith('dye-study:'))console.log(m.text())})
const capture=async name=>{for(let i=0;i<10&&await page.locator('.toast-x:visible').count();i++)await page.locator('.toast-x:visible').first().click();await page.screenshot({path:join(output,name+'.png')})}
try{
 await page.goto(base+'/tests/fixtures/font-size.html');await page.locator('[data-guide="nav-library"]').waitFor()
 await page.evaluate(async()=>{
  const [runtime,{Game},{R},ops,drawing,areas,rings,examples,{useUI},{useStudio},metrics,wiki,i18n]=await Promise.all([
   import('/src/ui/runtime.ts'),import('/src/core/economy/game.ts'),import('/src/core/registry/index.ts'),import('/src/core/sigil/ops.ts'),
   import('/src/core/paint/drawing.ts'),import('/src/core/paint/areas.ts'),import('/src/core/paint/ring.ts'),import('/src/ui/codex/referenceExamples.ts'),
   import('/src/ui/store.ts'),import('/src/ui/studio/studioStore.ts'),import('/src/ui/studio/metrics.ts'),import('/src/ui/codex/wikiReference.ts'),import('/src/i18n/index.ts')])
  runtime.stopLoop();const g=new Game();g.state.ward=6;g.state.flags.started=1;g.state.life.precisionBest=.02;g.state.upgrades['u.capacity']=30
  for(const r of R.research.all())if(!r.campaign&&!r.retired){g.state.research.push(r.id);if(r.id.startsWith('r.coating.')&&r.levels)g.state.researchLv[r.id]=r.levels}
  for(const r of R.rules.all())if((r.tier??1)<=6)g.state.rules[r.id]='mastered'
  g.invalidate();if(!runtime.replaceGame(g))throw new Error('Could not replace isolated fixture')
  useUI.setState(s=>({view:'studio',modal:null,studioDesign:undefined,studioResume:false,studioNonce:s.studioNonce+1,settings:{...s.settings,locale:'zh-CN',music:0,sfx:0,guide:false,reduceMotion:true,performanceWarnings:false}}))
  useStudio.getState().load(undefined)
  window.dyeStudy={g,...ops,...drawing,...areas,...rings,...examples,...metrics,...wiki,...i18n,useUI,useStudio,docs:{},evaluations:0}
  window.dyeStudy.result=d=>{const geometry=g.analyzeDoc(d),e=g.economicForDoc(d),paint=e.paint;if(!paint.complete||paint.regionsComplete===false)throw new Error('Incomplete coloring during search');return {total:metrics.designRate({...geometry,economy:e},g).toString(),source:paint.source,used:paint.used,parts:paint.lines.filter(l=>l.correspondence).map(l=>l.correspondence)}}
 })
 await page.locator('[data-studio-layer="geometry"]').waitFor()
 const results=process.argv.includes('--reuse-search')?JSON.parse(readFileSync(join(output,'search.json'),'utf8')):await page.evaluate(()=>{
  const a=window.dyeStudy,g=a.g,empty=()=>({shapes:[],nextSeq:1}),result=a.result
  const rate=d=>{a.evaluations++;return Number(result(d).total)},clear=d=>({...d,paint:undefined,areaPaint:undefined,shapes:d.shapes.map(s=>({...s,paint:undefined}))})
  let seed=71379;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
  const palette=[undefined,'fire','earth','water'],details={}
  const sample=a.exampleDrawing(a.referenceExamples().find(e=>e.id==='paint-ring-fill')).doc
  let layered=empty()
  for(const r of [.68,.8,.87,.25])layered=a.addShape(layered,'circle',{cx:0,cy:0,r}).doc
  for(const rot of [Math.PI/2,-Math.PI/2])layered=a.addShape(layered,'tri',{cx:0,cy:0,R:.22,rot}).doc
  for(let i=0;i<6;i++){
   const t=i*Math.PI/3,cx=.45*Math.cos(t),cy=.45*Math.sin(t)
   layered=a.addShape(layered,'circle',{cx,cy,r:.14}).doc
   layered=a.addShape(layered,'tri',{cx,cy,R:.12,rot:t}).doc
   layered=a.addShape(layered,'segment',{x1:.25*Math.cos(t),y1:.25*Math.sin(t),x2:.31*Math.cos(t),y2:.31*Math.sin(t)}).doc
  }
  for(const [name,input]of [['four',sample],['layered',layered]]){
   const raw=clear(input),geometry=g.analyzeDoc(raw),actions=[]
   const faces=a.paintFaces(raw)
   for(const f of faces.regions){const loops=a.regionFill(faces,f);actions.push((d,c)=>a.fillArea(d,loops,c))}
   for(const shape of raw.shapes)actions.push((d,c)=>a.editStroke(d,[shape.id],[{from:0,to:1}],c))
   const cores=geometry.cores.filter(c=>c.core.kind!=='sub'&&c.value>0).map(c=>c.core)
   actions.push((d,c)=>a.editStroke(d,[...new Set(cores.flatMap(c=>c.shapeIds))],[{from:0,to:1}],c))
   for(const core of cores){
    const w=a.sourceWindow(core,{x:0,y:0});if(!w)continue
    for(const circle of geometry.features.circles.filter(c=>Math.hypot(c.c.x,c.c.y)<1e-8&&c.r>.61)){
     const ranges=a.windowRanges(w).map(([from,to])=>({from,to}));actions.push((d,c)=>a.editStroke(d,[circle.id],ranges,c))
    }
    for(const r of name==='four'?[.76]:[.74,.835]){
     const t=(w.from+w.to)/2*Math.PI*2,section=a.ringSectionAt(geometry,raw,{x:r*Math.cos(t),y:r*Math.sin(t)})
     if(section)actions.push((d,c)=>a.fillArea(d,section.loops,c))
    }
   }
   let noise=raw,wash=raw
   for(const action of actions){noise=action(noise,palette[1+Math.floor(random()*3)]);wash=action(wash,'fire')}
   let structure=a.editStroke(raw,[...new Set(cores.flatMap(c=>c.shapeIds))],[{from:0,to:1}],'fire')
   for(const core of cores){const w=a.sourceWindow(core,{x:0,y:0});if(!w)continue;const t=(w.from+w.to)/2*Math.PI*2,section=a.ringSectionAt(geometry,raw,{x:.76*Math.cos(t),y:.76*Math.sin(t)});if(section)structure=a.fillArea(structure,section.loops,'fire')}
   const starts=[raw,noise,wash,structure],search=[];let best=raw,bestRate=rate(raw)
   for(let start=0;start<starts.length;start++){
    console.log('dye-study: '+name+' start '+start)
    let d=starts[start],income=rate(d),changes=0
    for(let pass=0;pass<2;pass++){
     let improved=false
     for(const action of actions){let next=d,top=income;for(const color of palette){const candidate=action(d,color),n=rate(candidate);if(n>top+Math.max(1,Math.abs(top))*1e-9){next=candidate;top=n}}
      if(next!==d){d=next;income=top;changes++;improved=true}}
     if(!improved)break
    }
    search.push({start,changes,total:income});a.docs[name+'-start'+start]=d
    if(income>bestRate+Math.max(1,Math.abs(bestRate))*1e-9){best=d;bestRate=income}
   }
   a.docs[name]={raw,noise,wash,structure,best}
   details[name]={unpainted:result(raw),random:result(noise),wash:result(wash),structure:result(structure),optimized:result(best),search,actions:actions.length}
  }
  a.result=result
  return {details,evaluations:a.evaluations,docs:Object.fromEntries(['four','layered'].map(name=>[name,a.docs[name]]))}
 })
 writeFileSync(join(output,'search.json'),JSON.stringify(results,null,2)+'\n')
 if(process.argv.includes('--reuse-search'))await page.evaluate(docs=>{window.dyeStudy.docs=docs},results.docs)
 if(process.argv.includes('--reuse-search'))for(const name of ['four','layered']){
  const current=await page.evaluate(name=>window.dyeStudy.result(window.dyeStudy.docs[name].best),name)
  assert.equal(current.total,results.details[name].optimized.total,'Cached search no longer matches current economics')
 }
 for(const [name,row]of Object.entries(results.details)){
  assert.ok(Number(row.optimized.total)>Number(row.unpainted.total),name+' gives no gain')
  assert.ok(Number(row.optimized.total)>=Number(row.wash.total),name+' wash wins')
 }
 for(const name of ['four','layered'])for(const variant of ['wash','structure','best']){
  await page.evaluate(({name,variant})=>{const a=window.dyeStudy;a.useStudio.getState().load(undefined);a.useStudio.getState().set({name:name+' · '+variant,solveEnabled:true});a.useStudio.getState().commit(a.docs[name][variant],[])},{name,variant})
  await page.locator('#studio-coating-tab').click();await page.waitForFunction(()=>window.dyeStudy.useStudio.getState().solveReady===true)
  await page.locator('[data-paint-analysis]').waitFor();await page.waitForTimeout(200)
  await capture(name+'-'+variant)
 }
 // A circle section crossing +x and a bucket each support one rotational transaction.
 await page.evaluate(()=>{const a=window.dyeStudy;a.useStudio.getState().load(undefined);const doc=a.docs.four.raw,cores=a.g.analyzeDoc(doc).cores;const d=a.editStroke(doc,cores.flatMap(c=>c.core.shapeIds),[{from:0,to:1}],'fire');a.useStudio.getState().set({name:'环带分段操作验证',solveEnabled:true});a.useStudio.getState().commit(d,[])})
 await page.locator('[data-tool="paint"]').click();await page.locator('[data-paint-tool="stroke"]').click()
 await page.getByRole('combobox',{name:'旋转染色',exact:true}).selectOption('4')
 const strokePoint=await page.locator('[data-studio-layer="geometry"] > g').first().evaluate(el=>{const p=new DOMPoint(.8,0).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}})
 const strokeBefore=await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))
 await page.mouse.click(strokePoint.x,strokePoint.y)
 const strokeAfter=await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))
 assert.ok(Number(strokeAfter.total)>Number(strokeBefore.total),'Native source-position stroke did not improve output')
 assert.ok(strokeAfter.parts.every(p=>p.ring>.999999),'Circle origin split a native source segment')
 await page.keyboard.press('Control+z');assert.equal((await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))).total,strokeBefore.total)
 await page.locator('[data-paint-tool="fill"]').click();await page.locator('[data-paint-fill-range="band"]').click()
 const point=await page.locator('[data-studio-layer="geometry"] > g').first().evaluate(el=>{const p=new DOMPoint(.76,0).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}})
 const before=await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))
 await page.mouse.move(point.x,point.y);await capture('ring-hover');await page.mouse.click(point.x,point.y)
 const after=await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))
 assert.ok(Number(after.total)>Number(before.total),'Native rotational bucket did not improve output')
 await page.waitForFunction(()=>window.dyeStudy.useStudio.getState().solveReady===true);await capture('ring-tool')
 await page.keyboard.press('Control+z');assert.equal((await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))).total,before.total)
 await page.keyboard.press('Control+y');assert.equal((await page.evaluate(()=>window.dyeStudy.result(window.dyeStudy.useStudio.getState().doc))).total,after.total)
 await page.locator('[data-paint-draw]').click();await page.locator('[data-guide="save"]').click()
 const saved=await page.evaluate(()=>{const a=window.dyeStudy,id=a.useStudio.getState().designId;return {id,total:a.designRate({...a.g.analysisFor(id),economy:a.g.economicForDesign(id)},a.g).toString()}})
 assert.equal(saved.total,after.total)
 await page.locator('#studio-coating-tab').click();await page.locator('.paint-law-group').filter({hasText:'分色对称'}).locator('summary').click();await capture('correspondence-details')
 await page.evaluate(()=>window.dyeStudy.openWiki({id:'coating',section:'structure'}));await page.locator('[data-wiki-example="paint-ring-fill"]').waitFor();await page.locator('[data-wiki-example="paint-ring"]').scrollIntoViewIfNeeded();await capture('wiki-rings')
 assert.ok((await page.locator('.wiki-article').innerText()).includes('单元评分'))
 await page.evaluate(()=>window.dyeStudy.setLocale('en-US'));assert.ok((await page.locator('.wiki-article').innerText()).includes('source-position'));await capture('wiki-english')
 await page.setViewportSize({width:390,height:844})
 await page.evaluate(id=>{const a=window.dyeStudy;a.setLocale('zh-CN');a.useUI.setState(s=>({view:'studio',studioDesign:id,studioResume:false,studioNonce:s.studioNonce+1}));a.useStudio.getState().set({tool:'paint'})},saved.id)
 await page.locator('[data-paint-fill-range="band"]').waitFor();await page.locator('[data-paint-fill-range="band"]').click();await page.waitForFunction(()=>window.dyeStudy.useStudio.getState().solveReady===true);await page.waitForTimeout(200);await capture('mobile-tool')
 const share=await page.evaluate(async()=>{const p=await import('/src/core/save/designPackage.ts'),a=window.dyeStudy,out={};for(const name of ['four','layered']){const bundle=p.buildDesignPackage({designs:{d1:{name,doc:a.docs[name].best}}},['d1'],name,'design'),code=p.exportDesignPackage(bundle);if(JSON.stringify(p.importDesignPackage(code))!==JSON.stringify(bundle))throw new Error('Share changed '+name);out[name]=code}return out})
 for(const [name,code]of Object.entries(share))writeFileSync(join(output,name+'.txt'),code+'\n')
 assert.deepEqual(errors,[])
 writeFileSync(join(output,'report.json'),JSON.stringify({details:results.details,evaluations:results.evaluations,native:{before,after,strokeBefore,strokeAfter,saved},errors},null,2)+'\n')
 console.log(JSON.stringify({evaluations:results.evaluations,totals:Object.fromEntries(Object.entries(results.details).map(([k,v])=>[k,{raw:v.unpainted.total,wash:v.wash.total,best:v.optimized.total}])),saved,errors,output},null,2))
}catch(e){await capture('failure').catch(()=>{});writeFileSync(join(output,'failure.json'),JSON.stringify({message:e.message,errors,text:await page.locator('body').innerText().catch(()=>'' )},null,2)+'\n');throw e}
finally{await context.close();await browser.close()}
