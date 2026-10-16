// Real economic search and browser review, using isolated in-memory saves.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'

const base=process.argv[2]??'http://127.0.0.1:5191'
const output=process.argv[3]??'F:/temp/codex/sigilwright-color-structure-20261016'
mkdirSync(output,{recursive:true})
const scratch=join(output,'browser-temp');mkdirSync(scratch,{recursive:true});process.env.TMP=scratch;process.env.TEMP=scratch
const browser=await chromium.launch({channel:'msedge',headless:true})
const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'zh-CN'}),page=await context.newPage(),errors=[]
page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message))
const capture=async name=>{
 for(let i=0;i<16&&await page.locator('.toast-x:visible').count();i++)await page.locator('.toast-x:visible').first().click()
 await page.screenshot({path:join(output,name+'.png')})
}
try{
 await page.goto(base+'/tests/fixtures/font-size.html')
 await page.locator('[data-guide="nav-library"]').waitFor()
 await page.evaluate(async()=>{
  const [runtime,{Game},{R},ops,areas,drawing,examples,{useUI},{useStudio},wiki,i18n,metrics]=await Promise.all([
   import('/src/ui/runtime.ts'),import('/src/core/economy/game.ts'),import('/src/core/registry/index.ts'),
   import('/src/core/sigil/ops.ts'),import('/src/core/paint/areas.ts'),import('/src/core/paint/drawing.ts'),
   import('/src/ui/codex/referenceExamples.ts'),import('/src/ui/store.ts'),import('/src/ui/studio/studioStore.ts'),
   import('/src/ui/codex/wikiReference.ts'),import('/src/i18n/index.ts'),import('/src/ui/studio/metrics.ts')])
  runtime.stopLoop();const g=new Game();g.state.ward=6;g.state.flags.started=1;g.state.upgrades['u.capacity']=30
  for(const r of R.research.all())if(!r.campaign&&!r.retired){g.state.research.push(r.id);if(r.id.startsWith('r.coating.')&&r.levels)g.state.researchLv[r.id]=r.levels}
  for(const r of R.rules.all())if((r.tier??1)<=6)g.state.rules[r.id]='mastered'
  g.invalidate();if(!runtime.replaceGame(g))throw new Error('In-memory fixture could not replace its prepared game')
  useUI.setState(s=>({view:'studio',modal:null,studioDesign:undefined,studioResume:false,studioNonce:s.studioNonce+1,
   settings:{...s.settings,locale:'zh-CN',music:0,sfx:0,guide:false,reduceMotion:true,performanceWarnings:false}}))
  useStudio.getState().load(undefined)
  const clear=d=>({...d,paint:undefined,areaPaint:undefined,shapes:d.shapes.map(s=>({...s,paint:undefined}))})
  const actualTotal=doc=>metrics.designRate({...g.analyzeDoc(doc),economy:g.economicForDoc(doc)},g).toString()
  window.colorStudy={g,useUI,useStudio,...ops,...areas,...drawing,...examples,...wiki,...i18n,...metrics,actualTotal,clear,results:{},docs:{},evaluations:0}
 })
 await page.locator('[data-studio-layer="geometry"]').waitFor()
 // Coordinate ascent accepts only actual production improvements. It has no
 // aesthetic score, paint-amount penalty or preference for any drawing style.
 const report=await page.evaluate(()=>{
  const a=window.colorStudy,palette=[undefined,'fire','earth','water','magma'],details={}
  const sample=id=>a.exampleDrawing(a.referenceExamples().find(e=>e.id===id)).doc
  let geometry
  const rate=d=>{a.evaluations++;return a.designRate({...geometry,economy:a.g.economicForDoc(d)},a.g).toNumber()}
  const result=d=>{const e=a.g.economicForDoc(d),production={...geometry,economy:e};return {total:a.designRate(production,a.g).toString(),output:Object.fromEntries(Object.entries(a.designRates(production,a.g)).filter(([,v])=>v.gt(0)).map(([e,v])=>[e,v.toString()])),economyTotal:e.total.toString(),quota:e.paint.used,dilution:e.paint.dilution,source:e.paint.source,fusion:e.paint.fusion,amplifier:e.paint.amplifier}}
  let seed=87231;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
  for(const [name,original]of [['orbit',sample('paint-symmetry-orbit')],['confluence',sample('paint-boundary')]]){
   const raw=a.clear(original),faces=a.paintFaces(raw),actions=[]
   geometry=a.g.analyzeDoc(raw)
   for(const face of faces.regions){const region=a.regionFill(faces,face);actions.push((d,color)=>a.fillArea(d,region,color,1))}
   for(const s of raw.shapes){
    const windows=s.prim==='circle'&&name==='confluence'?[{from:0,to:1/6},{from:1/6,to:1/3},{from:1/3,to:2/3},{from:2/3,to:5/6},{from:5/6,to:1}]:[{from:0,to:1}]
    for(const window of windows)actions.push((d,color)=>a.editStroke(d,[s.id],[window],color))
   }
   let noise=raw;for(const action of actions)noise=action(noise,palette[1+Math.floor(random()*(palette.length-1))])
   let wash=raw;for(const action of actions)wash=action(wash,'fire')
   const starts=[raw,noise,wash,original],search=[];let best=raw,bestRate=rate(raw)
   if(name==='confluence'){
    let outlined=a.editStroke(a.editStroke(original,['s3'],[{from:0,to:1}],'fire'),['s4'],[{from:0,to:1}],'earth')
    starts.push(a.editStroke(a.editStroke(outlined,['s1'],[{from:0,to:1}],'fire'),['s2'],[{from:0,to:1}],'earth'))
    outlined=a.editStroke(outlined,['s1'],[{from:1/6,to:5/6}],'fire')
    starts.push(a.editStroke(outlined,['s2'],[{from:0,to:1/3},{from:2/3,to:1}],'earth'))
   }
   for(let start=0;start<starts.length;start++){
    let d=starts[start],value=rate(d),changes=0
    for(let pass=0;pass<4;pass++){
     let improved=false
     for(const action of actions){
      let next=d,top=value
      for(const color of palette){const candidate=action(d,color),income=rate(candidate)
       if(income>top+Math.max(1,Math.abs(top))*1e-10){next=candidate;top=income}}
      if(next!==d){d=next;value=top;changes++;improved=true}
     }
     if(!improved)break
    }
    search.push({start,changes,total:value})
    if(value>bestRate+Math.max(1,Math.abs(bestRate))*1e-10){best=d;bestRate=value}
   }
   a.docs[name]={raw,noise,wash,best};details[name]={unpainted:result(raw),random:result(noise),wash:result(wash),optimized:result(best),search,actions:actions.length}
  }
  const amp=sample('paint-amplifier');geometry=a.g.analyzeDoc(amp);a.docs.amplifier={best:amp};details.amplifier=result(amp)
  a.results=details
  return {details,evaluations:a.evaluations,docs:Object.fromEntries(Object.entries(a.docs).map(([id,docs])=>[id,docs.best]))}
 })
 for(const [name,row]of Object.entries(report.details))if(name!=='amplifier'){
  assert.ok(Number(row.optimized.total)>Number(row.unpainted.total),name+' has no actual improvement')
  assert.ok(Number(row.optimized.total)>=Number(row.random.total),name+' random paint beats the search')
  assert.ok(Number(row.optimized.total)>=Number(row.wash.total),name+' monochrome wash beats the search')
 }
 writeFileSync(join(output,'search.json'),JSON.stringify(report,null,2)+'\n')
 const shares=await page.evaluate(async()=>{
  const p=await import('/src/core/save/designPackage.ts'),a=window.colorStudy,out={}
  for(const [id,docs]of Object.entries(a.docs)){
   const bundle=p.buildDesignPackage({designs:{d1:{name:id,doc:docs.best}}},['d1'],id,'design'),code=p.exportDesignPackage(bundle)
   if(JSON.stringify(p.importDesignPackage(code))!==JSON.stringify(bundle))throw new Error('Share round-trip changed '+id)
   out[id]=code
  }
  return out
 })
 for(const [name,code]of Object.entries(shares))writeFileSync(join(output,name+'.txt'),code+'\n')
 for(const name of ['orbit','confluence','amplifier']){
  for(const variant of name==='amplifier'?['best']:['noise','wash','best']){
   await page.evaluate(({name,variant})=>{const a=window.colorStudy;a.useStudio.getState().load(undefined);a.useStudio.getState().set({name:name+' · '+variant,solveEnabled:true});a.useStudio.getState().commit(a.docs[name][variant],[])},{name,variant})
   await page.locator('#studio-coating-tab').click();await page.locator('[data-paint-analysis]').waitFor()
   await page.waitForFunction(()=>window.colorStudy.useStudio.getState().previewPending!==true)
   await page.waitForTimeout(350)
   await capture(name+'-'+variant)
  }
 }
 await page.evaluate(()=>{const a=window.colorStudy;a.useStudio.getState().load(undefined);a.useStudio.getState().set({name:'交融配色实测',solveEnabled:true});a.useStudio.getState().commit(a.docs.confluence.best,[])})
 await page.locator('#studio-coating-tab').click()
 await page.locator('[data-paint-usage]').waitFor();await page.locator('[data-paint-usage] summary').click()
 await capture('quota-details')
 // Native tool actions: erase the product region, undo it, then save the result.
 await page.locator('[data-tool="paint"]').click()
 await page.waitForFunction(()=>window.colorStudy.useStudio.getState().paintStatus==='ready')
 await page.locator('[data-paint-tool="erase"]').click()
 const point=await page.locator('[data-studio-layer="geometry"] > g').first().evaluate(el=>{const p=new DOMPoint(0,0).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}})
 const before=await page.evaluate(()=>window.colorStudy.actualTotal(window.colorStudy.useStudio.getState().doc))
 await page.mouse.click(point.x,point.y)
 const erased=await page.evaluate(()=>window.colorStudy.actualTotal(window.colorStudy.useStudio.getState().doc))
 assert.ok(Number(erased)<Number(before),'Product-region erase did not reduce actual income')
 await page.keyboard.press('Control+z')
 assert.equal(await page.evaluate(()=>window.colorStudy.actualTotal(window.colorStudy.useStudio.getState().doc)),before)
 await page.locator('[data-guide="save"]').click()
 const saved=await page.evaluate(()=>{const a=window.colorStudy,id=a.useStudio.getState().designId;return {id,total:a.designRate({...a.g.analysisFor(id),economy:a.g.economicForDesign(id)},a.g).toString()}})
 assert.equal(saved.total,before)
 await page.evaluate(()=>window.colorStudy.openWiki({id:'coating',section:'structure'}))
 await page.locator('[data-wiki-example="paint-core-choice"]').waitFor()
 await page.locator('#wiki-coating-structure').scrollIntoViewIfNeeded();await capture('wiki-structure')
 const wiki=await page.locator('.wiki-article').innerText()
 assert.ok(wiki.includes('取较强')&&wiki.includes('装饰'))
 await page.evaluate(()=>window.colorStudy.setLocale('en-US'))
 assert.ok((await page.locator('.wiki-article').innerText()).includes('Color and sigil structure'))
 await capture('wiki-english')
 await page.setViewportSize({width:390,height:844})
 await page.evaluate(id=>{const a=window.colorStudy;a.setLocale('zh-CN');a.useUI.setState(s=>({view:'studio',studioDesign:id,studioResume:false,studioNonce:s.studioNonce+1}));a.useStudio.getState().set({tool:'select'})},saved.id)
 const tab=page.locator('[data-sheet="studio"] .m-sheet-tab')
 if(await tab.isVisible())await tab.click()
 await page.locator('#studio-coating-tab').click();await page.locator('[data-paint-usage]').waitFor()
 await page.waitForFunction(()=>document.querySelector('[data-paint-analysis]')?.textContent.includes('来源倍率'))
 await capture('mobile-analysis')
 assert.deepEqual(errors,[])
 writeFileSync(join(output,'report.json'),JSON.stringify({evaluations:report.evaluations,results:report.details,saved,eraseUndo:{before,erased},errors},null,2)+'\n')
 console.log(JSON.stringify({evaluations:report.evaluations,results:report.details,saved,errors,output},null,2))
}catch(error){
 await capture('failure').catch(()=>{})
 writeFileSync(join(output,'failure.json'),JSON.stringify({message:error.message,errors,state:await page.evaluate(async()=>{
  const {useUI}=await import('/src/ui/store.ts');return {view:useUI.getState().view,text:document.body.innerText.slice(-8000)}
 }).catch(()=>undefined)},null,2)+'\n')
 throw error
}finally{await context.close();await browser.close()}
