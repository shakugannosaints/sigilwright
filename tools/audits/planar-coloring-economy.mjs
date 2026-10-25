import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync,mkdirSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Fresh contexts and an in-memory game; no player profile or save is imported.
const base=process.argv[2]??'http://127.0.0.1:5190'
const output=process.argv[3]??'F:/temp/codex/sigilwright-coloring-entry-20261016'
mkdirSync(output,{recursive:true});const scratch=join(output,'browser-temp');mkdirSync(scratch,{recursive:true})
process.env.TMP=scratch;process.env.TEMP=scratch
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH??(existsSync(edge)?edge:undefined)})
const results=[],errors=[]
async function exercise(name,viewport,mobile=false){
 const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,locale:'zh-CN'})
 const page=await context.newPage();page.setDefaultTimeout(20000)
 page.on('pageerror',e=>errors.push({name,message:e.message}))
 const capture=async suffix=>{
  for(let n=0;n<12&&await page.locator('.toast-x:visible').count();n++)await page.locator('.toast-x:visible').first().click()
  await page.screenshot({path:join(output,name+'-'+suffix+'.png')})
  writeFileSync(join(output,name+'-'+suffix+'.yml'),await page.locator('body').ariaSnapshot())
 }
 try{
  await page.addInitScript(()=>{
   localStorage.setItem('sigilwright.settings.v1',JSON.stringify({locale:'zh-CN',music:0,sfx:0,guide:false,reduceMotion:true,performanceWarnings:false}))
   // Verify copy handlers without changing the user's operating-system clipboard.
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.auditCopied=value}},configurable:true})
  })
  await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForSelector('button')
  await page.getByRole('button',{name:'开始',exact:true}).click()
  await page.locator('[data-studio-layer="geometry"]').waitFor()
  assert.equal(await page.locator('[data-tool="paint"]').count(),0)
  await page.keyboard.press('g')
  assert.equal(await page.locator('[data-paint-toolbar]').count(),0)
  await capture('early-geometry')
  const expected=await page.evaluate(async()=>{
   const [{Game},{R},runtime,{useUI},{useStudio},examples,areas,drawing,wiki,i18n]=await Promise.all([
    import('/src/core/economy/game.ts'),import('/src/core/registry/index.ts'),import('/src/ui/runtime.ts'),import('/src/ui/store.ts'),import('/src/ui/studio/studioStore.ts'),
    import('/src/ui/codex/referenceExamples.ts'),import('/src/core/paint/areas.ts'),import('/src/core/paint/drawing.ts'),
    import('/src/ui/codex/wikiReference.ts'),import('/src/i18n/index.ts'),
   ])
   await runtime.initializeSaves();await runtime.enterPreparedGame();runtime.stopLoop();const g=new Game();g.state.ward=4;g.state.flags.started=1
   for(const r of R.resources.all())g.state.res[r.id]=g.state.res.insight.mul(0).add('1e500')
   for(const r of R.research.all())if(!r.campaign&&!r.retired&&!r.id.startsWith('r.coating.')&&(r.tier??1)<=4)g.state.research.push(r.id)
   for(const r of R.rules.all())if(!r.id.startsWith('paint.')&&(r.tier??1)<=4)g.state.rules[r.id]='mastered'
   g.invalidate()
   for(let pass=0;pass<12;pass++)for(const r of R.research.all())if(r.id.startsWith('r.coating.')&&!r.campaign&&g.researchReady(r.id))g.research(r.id)
   const entry={budget:g.ctx().paint.budget,refinement:g.researchLevel('r.coating.refine.core'),laws:g.ctx().paint.laws}
   if(entry.budget!==8||entry.refinement!==2||entry.laws.length!==2)throw new Error('First entry skipped the basic coloring stage')
   g.state.ward=5
   for(const r of R.research.all())if(!r.campaign&&!r.retired&&!r.id.startsWith('r.coating.')&&r.id!=='r.sub.full'&&(r.tier??1)<=5&&!g.state.research.includes(r.id))g.state.research.push(r.id)
   for(const r of R.rules.all())if(!r.id.startsWith('paint.')&&(r.tier??1)<=5)g.state.rules[r.id]='mastered'
   g.invalidate()
   for(let pass=0;pass<12;pass++)for(const r of R.research.all())if(r.id.startsWith('r.coating.')&&!r.campaign&&g.researchReady(r.id))g.research(r.id)
   if(!runtime.replaceGame(g))throw new Error('Audit fixture import was rejected while save preparation was active')
   useUI.setState(s=>({view:'studio',modal:null,studioDesign:undefined,studioResume:false,studioNonce:s.studioNonce+1,settings:{...s.settings,music:0,sfx:0,guide:false,reduceMotion:true,performanceWarnings:false}}))
   useStudio.getState().load(undefined)
   const sample=examples.referenceExamples().find(e=>e.id==='paint-boundary'),doc=examples.exampleDrawing(sample).doc
   window.colorAudit={g,useUI,useStudio,doc,...areas,...drawing,...wiki,...i18n,...examples}
   return {entry,rate:g.economicForDoc(doc).output.magma.toString(),score:g.economicForDoc(doc).paint.lines.find(l=>l.law==='boundary'&&l.element==='magma').score}
  })
  assert.ok(expected.score>.9999)
  await page.locator('[data-studio-layer="geometry"]').waitFor()
  await page.evaluate(()=>{const a=window.colorAudit;a.useStudio.getState().set({name:'区域与边界试绘',solveEnabled:true});a.useStudio.getState().commit(a.doc,[])})
  if(mobile)await page.locator('[data-sheet="studio"] .m-sheet-tab').click()
  await page.locator('#studio-coating-tab').waitFor();await page.locator('#studio-coating-tab').click()
  await page.locator('[data-paint-analysis]').waitFor()
  await page.waitForFunction(()=>document.querySelector('[data-paint-analysis]')?.textContent.includes('交融区域'))
  const groups=page.locator('.paint-law-group')
  assert.ok(await groups.count()>=3)
  assert.equal(await page.locator('.paint-law-group[open]').count(),0)
  await capture('analysis')
  const group=groups.filter({hasText:'边界分段'})
  await group.locator('summary').click({position:{x:8,y:10}})
  const evidence=group.locator('.paint-evidence').filter({hasText:'熔'});await evidence.click()
  assert.ok(await page.evaluate(()=>window.colorAudit.useStudio.getState().focusShapes.length)>=2)
  if(mobile)await page.locator('[data-sheet="studio"] .m-sheet-tab').click()
  await page.locator('[data-tool="paint"]').click()
  await page.waitForFunction(()=>window.colorAudit.useStudio.getState().paintStatus==='ready')
  const tools=await page.locator('[data-paint-toolbar]').boundingBox()
  assert.ok(tools&&tools.x>=0&&tools.y>=0&&tools.x+tools.width<=viewport.width+1&&tools.y+tools.height<=viewport.height+1)
  await page.locator('[data-paint-tool="erase"]').click()
  const point=await page.locator('[data-studio-layer="geometry"] > g').first().evaluate(el=>{
   const p=new DOMPoint(0,0).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}
  })
  await page.mouse.click(point.x,point.y)
  const erased=await page.evaluate(()=>{const a=window.colorAudit,d=a.useStudio.getState().doc;return {color:a.areaColorAt(d,{x:0,y:0})?.color,rate:a.g.economicForDoc(d).output.magma.toString()}})
  assert.equal(erased.color,undefined);assert.ok(Number(erased.rate)<Number(expected.rate))
  await page.keyboard.press('Control+z')
  assert.equal(await page.evaluate(()=>{const a=window.colorAudit;return a.g.economicForDoc(a.useStudio.getState().doc).output.magma.toString()}),expected.rate)
  await page.locator('[data-guide="save"]').click()
  const saved=await page.evaluate(()=>{const a=window.colorAudit,id=a.useStudio.getState().designId;return {id,rate:a.g.economicForDesign(id).output.magma.toString()}})
  assert.equal(saved.rate,expected.rate)
  await page.waitForFunction(()=>document.querySelector('.paint-quota')?.textContent.includes('／'))
  await capture('painting')
  await page.evaluate(()=>window.colorAudit.openWiki({id:'coating',section:'law-boundary'}))
  const example=page.locator('[data-wiki-example="paint-boundary"]')
  await example.waitFor();await example.scrollIntoViewIfNeeded()
  await example.locator('summary').click()
  await example.locator('.wiki-example-figures').waitFor()
  assert.ok(await example.locator('[data-area-overlay] path[data-fill]').count()>=3)
  await example.locator('.wiki-code button').first().click()
  const copy=await page.evaluate(()=>window.auditCopied)
  assert.equal(copy,await page.evaluate(()=>window.colorAudit.referenceExamples().find(e=>e.id==='paint-boundary').script))
  await capture('wiki-example')
  await page.evaluate(()=>{window.colorAudit.setLocale('en-US');window.colorAudit.openWiki({id:'coating',section:'progression'})})
  await page.locator('#wiki-coating-progression').waitFor()
  const text=await page.locator('.wiki-article').innerText()
  assert.ok(text.includes('Core Regions')&&text.includes('Confluence Regions')&&text.includes('Boundary Segments'))
  assert.ok(text.includes('Late Chapter IV')&&text.includes('refinement limit 2'))
  assert.ok(!text.includes('wiki.coating.')&&!text.includes('rs.coating.'))
  await capture('wiki-english')
  results.push({name,viewport,expected,saved,checks:['hidden early toolbar and shortcut','paid chapter-IV entry at budget 8 and refinement 2','chapter-V region and boundary studies','economic Worker analysis','collapsed law groups','source highlight','region erase and undo','saved actual output','visible area diagrams','copy-handler script','English terminology and new timeline','bounded paint toolbar']})
 }catch(error){
  await capture('failure')
  const state=await page.evaluate(async()=>{const r=await import('/src/ui/runtime.ts'),a=window.colorAudit;return {sameGame:a?.g===r.game,liveStudies:r.game.state.research.filter(id=>id.startsWith('r.coating.')),auditStudies:a?.g.state.research.filter(id=>id.startsWith('r.coating.')),view:a?.useUI.getState().view,shapes:a?.useStudio.getState().doc.shapes.length,save:r.saveStatus(),analysis:document.querySelector('[data-guide="analysis"]')?.textContent}}).catch(()=>undefined)
  writeFileSync(join(output,name+'-failure.json'),JSON.stringify({error:error.message,state,errors},null,2));throw error
 }finally{await context.close()}
}
try{
 await exercise('desktop',{width:1440,height:1000})
 await exercise('mobile',{width:390,height:844},true)
 assert.deepEqual(errors,[])
 writeFileSync(join(output,'report.json'),JSON.stringify({results,errors},null,2))
 console.log(JSON.stringify({results,errors,output},null,2))
}finally{await browser.close()}
