import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'

const base=process.argv[2]??'http://127.0.0.1:5189',out=path.resolve(process.argv[3]??'F:/temp/codex/amplifier-coating-ui')
const snapshot=await readFile(process.argv[4],'utf8');await mkdir(out,{recursive:true})
await mkdir(path.join(out,'scratch'),{recursive:true});process.env.TEMP=process.env.TMP=path.join(out,'scratch')
const browser=await chromium.launch({channel:'msedge',headless:true}),report=[]
let active
try{
 for(const mobile of [false,true]){
  const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1440,height:960}})
  const page=await context.newPage(),errors=[];active=page;page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
  await page.waitForFunction(()=>window.__sw&&!window.__sw.getEntryProgress(),{timeout:90000})
  await page.evaluate(async snapshot=>{
   const resource=p=>performance.getEntriesByType('resource').filter(r=>r.name.includes(p)).at(-1).name
   const {deserialize}=await import(resource('/src/core/save/save.ts')),{useUI}=await import(resource('/src/ui/store.ts'))
   const {addShape}=await import('/src/core/sigil/ops.ts'),{emptyDoc}=await import('/src/core/sigil/types.ts')
   const {emptyWorldLayout}=await import('/src/core/spatial/worldTypes.ts')
   const g=new window.__sw.game.constructor(deserialize(snapshot))
   g.state.dimensionProgress.studioArrivalSeen=true;delete g.state.flags['dimension.arrivalPending']
   const id=g.state.blueprint.nodes.find(n=>n.id==='gp-amp-1').design
   let doc=emptyDoc();for(const r of [.15,.3,.45])doc=addShape(doc,'circle',{cx:0,cy:0,r}).doc
   if(!g.saveDesign(id,doc))throw Error('Cannot prepare amplifier')
   // Keep the actually paid rights and levels, but isolate this UI fixture from
   // campaign background solves. Whole-campaign delivery is tested separately.
   g.state.designs={[id]:g.state.designs[id]};g.state.designOrder=[id]
   g.state.blueprint={nodes:[{id:'ui-amp',type:'sigil',design:id,x:0,y:0,cfg:{separate:0}}],links:[]}
   g.state.spatialWorld=emptyWorldLayout();delete g.state.worldEnding;delete g.state.studioDraft;delete g.state.studioDrafts;g.invalidate()
   await window.__sw.initializeSaves()
   for(let i=0;i<30;i++){if(await window.__sw.replaceGamePersisted(g))break;if(i===29)throw Error('save busy');await new Promise(r=>setTimeout(r,200))}
   await window.__sw.enterPreparedGame();window.__testUI=useUI
   useUI.getState().setSettings({reduceMotion:true,guide:false});useUI.getState().setModal(null);useUI.getState().openStudio(id)
   const {useStudio}=await import(resource('/src/ui/studio/studioStore.ts'));window.__testStudio=useStudio
  },snapshot)
  await page.getByRole('button',{name:'收下',exact:true}).click({timeout:1500}).catch(()=>{})
  await page.waitForFunction(()=>window.__testStudio?.getState().doc.shapes.length===3,null,{timeout:90000})
  await page.evaluate(()=>window.__testStudio.getState().select(['s1','s2']))
  assert.equal(await page.evaluate(()=>window.__testStudio.getState().selection.length),2)
  await page.waitForFunction(()=>!document.querySelector('.paint-controls .paint-check input')?.checked)
  await page.locator('.paint-controls .paint-actions button').first().click()
  await page.waitForFunction(()=>window.__testStudio.getState().doc.shapes.slice(0,2).every(s=>s.paint?.length))
  await page.evaluate(()=>window.__testStudio.getState().select(['s3']))
  await page.locator('.paint-controls select').selectOption('water')
  await page.locator('.paint-controls .paint-actions button').first().click()
  await page.waitForFunction(()=>window.__testStudio.getState().doc.shapes.every(s=>s.paint?.length))
  await page.waitForFunction(()=>document.querySelector('[data-paint-analysis]')?.textContent.includes('14.000'),null,{timeout:30000})
  const text=await page.locator('[data-paint-analysis]').innerText();assert.match(text,/130%/);assert.match(text,/同色环带/);assert.match(text,/异色环带/)
  await page.locator('[data-guide=save]').click()
  await page.waitForFunction(()=>{const s=window.__testStudio.getState();return window.__sw.game.state.designs[s.designId]?.doc.shapes.every(s=>s.paint?.length)},null,{timeout:90000})
  const actual=await page.evaluate(()=>{const s=window.__testStudio.getState(),g=window.__sw.game;return g.economicForDoc(s.doc,s.designId).paint.amplifier})
  assert.equal(actual.capacity,14);assert.equal(actual.follow,1.3)
  await page.evaluate(()=>{window.__testStudio.getState().select([]);window.__testUI.setState({toasts:[]})})
  if(mobile){const tab=page.locator('[data-sheet=studio] .m-sheet-tab');if(await tab.getAttribute('aria-expanded')!=='true')await tab.click();await page.locator('[data-paint-analysis]').scrollIntoViewIfNeeded()}
  await page.screenshot({path:path.join(out,(mobile?'mobile':'desktop')+'-amplifier.png')})
  await page.evaluate(async()=>{const ref=performance.getEntriesByType('resource').filter(r=>r.name.includes('/src/ui/codex/wikiReference.ts')).at(-1).name;const {openWiki}=await import(ref);openWiki({id:'coating',section:'law-ampFollow'})})
  await page.waitForSelector('#wiki-coating-law-ampFollow')
  assert.match(await page.locator('#wiki-coating-law-ampFollow').locator('..').innerText(),/max\(1, m − 1\)/)
  await page.screenshot({path:path.join(out,(mobile?'mobile':'desktop')+'-wiki.png')})
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);assert.deepEqual(errors,[])
  report.push({mobile,actual,saved:true,sharedBudget:true,wiki:true,overflow,errors});await context.close()
 }
 await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
}catch(error){await active?.screenshot({path:path.join(out,'failure.png')});console.log(await active?.evaluate(()=>{const s=window.__testStudio?.getState(),g=window.__sw?.game;return JSON.stringify({doc:s?.doc,selection:s?.selection,economic:s&&g?.economicForDoc(s.doc,s.designId)?.paint,analysis:document.querySelector('[data-paint-analysis]')?.textContent,controls:document.querySelector('.paint-controls')?.textContent})}));throw error}
finally{await browser.close()}
