import { chromium } from 'playwright'
import { mkdir,writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out=resolve('docs/reviews/2026-10-11/processing-game'),scratch='F:/temp/codex/sigilwright-processing-game/browser'
await mkdir(out,{recursive:true});await mkdir(scratch,{recursive:true})
process.env.TEMP=scratch;process.env.TMP=scratch
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],checks=[]
page.setDefaultTimeout(45000)
page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
const ready=async(control=false)=>{
  await page.waitForFunction(control=>window.inkMethodsFixture?.studio.getState().solveReady&&document.querySelector(control?'[data-guide="analysis"][aria-busy="false"]':'[data-processing-factor]'),control)
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
}
try{
  await page.goto(process.env.SW_PROCESSING_GAME_URL??'http://processing-methods-demo.localhost:3023/tests/fixtures/ink-methods.html',{waitUntil:'domcontentloaded'})
  await ready()
  const ids=await page.evaluate(()=>Object.keys(window.inkMethodsFixture.ids))
  for(const id of ids){
    await page.locator(`[data-case="${id}"]`).click();await ready(id==='partition-core')
    const report=await page.evaluate(async()=>{
      const f=window.inkMethodsFixture,r=f.report(),{fmtMul}=await import('/src/core/math/format.ts')
      return {...r,displayE:fmtMul(r.E,f.ui.getState().settings.numberFormat),displayY:fmtMul(r.Y,f.ui.getState().settings.numberFormat)}
    })
    if(id==='partition-core'){assert.equal(report.kind,'generator');assert.equal(report.E,0)}
    else{
      assert.equal(report.kind,'processing');assert.ok(report.E>0&&report.Y>1)
      assert.equal((await page.locator('[data-processing-factor]').innerText()).trim(),report.displayE)
      assert.equal((await page.locator('[data-processing-yield]').innerText()).trim(),report.displayY)
      assert.ok(Math.abs(report.rate-report.capacity)<Math.max(1,report.capacity)*1e-8)
    }
    checks.push({case:id,...report});console.log(id,report.E.toFixed(3),report.Y.toFixed(3))
    if(['combo-rooms','combo-palette','search-105','old-double-eight'].includes(id))await page.screenshot({path:resolve(out,`${id}-zh.png`)})
  }
  await page.locator('[data-case="combo-rooms"]').click();await ready()
  await page.locator('[data-processing-method="circum"] button').click()
  assert.ok(await page.evaluate(()=>window.inkMethodsFixture.studio.getState().focusShapes.length>0))
  await page.getByRole('button',{name:'取消定位',exact:true}).click()
  checks.push({case:'method evidence highlights supporting native strokes'})
  for(const [stage,methods]of [[1,0],[3,1],[4,2],[5,3],[6,4]]){
    await page.evaluate(([stage,methods])=>window.inkMethodsFixture.setStage(stage,methods),[stage,methods]);await ready()
    const report=await page.evaluate(()=>window.inkMethodsFixture.report())
    assert.equal(report.stage,stage);assert.equal(report.methods,methods)
    assert.equal(await page.locator('[data-processing-method]').count(),[0,3,6,8,12][methods])
    checks.push({case:'real research gates',...report})
  }
  const draft=await page.evaluate(async()=>{
    const f=window.inkMethodsFixture,{paintInterval}=await import('/src/core/ink/pigment.ts')
    f.game.setNodeCfg(f.dyer,{auto:0});f.game.setNodeCfg(f.mixer,{auto:0})
    const s=f.studio.getState(),doc={...s.doc,shapes:s.doc.shapes.map(shape=>paintInterval(shape,0,.1,{water:1}))}
    const bill=f.game.inkEditBill(s.doc,doc),wallet=f.game.state.res['ink.water'].toNumber()
    s.commit(doc,[]);return{bill,wallet}
  })
  await ready();assert.equal(await page.evaluate(()=>window.inkMethodsFixture.game.state.res['ink.water'].toNumber()),draft.wallet)
  await page.locator('[data-guide="save"]').click();await ready()
  assert.ok(Math.abs(await page.evaluate(()=>window.inkMethodsFixture.game.state.res['ink.water'].toNumber())-draft.wallet+draft.bill['ink.water'])<1e-7)
  checks.push({case:'preview is free; real save pays pigment',...draft})
  const roundtrip=await page.evaluate(async()=>{
    const f=window.inkMethodsFixture,{Game}=await import('/src/core/economy/game.ts'),{importSave}=await import('/src/core/save/save.ts'),{analyzeProcessing}=await import('/src/core/ink/processing.ts')
    f.game.setNodeCfg(f.dyer,{auto:1})
    const code=f.export(),restored=new Game(importSave(code)),id=f.ids['combo-rooms'],a=analyzeProcessing(restored.state.designs[id].doc,'fire',restored.ctx())
    return{code,actual:f.report(),restored:{E:a.factor,Y:a.yield,rate:restored.productionFor().devices.get(f.dyer).rate.mul(60).toNumber()}}
  })
  assert.ok(Math.abs(roundtrip.actual.E-roundtrip.restored.E)<1e-9)
  assert.ok(Math.abs(roundtrip.actual.Y-roundtrip.restored.Y)<1e-9)
  assert.ok(Math.abs(roundtrip.actual.rate-roundtrip.restored.rate)<1e-7)
  await writeFile(resolve(out,'formal-game-save.txt'),roundtrip.code+'\n')
  checks.push({case:'native SW1 round trip preserves pigment, assignment, speed, yield and real rate',actual:roundtrip.actual,restored:roundtrip.restored})
  await page.locator('[data-demo-blueprint]').click();await page.locator('[data-device-processing-factor]').first().waitFor()
  await page.waitForFunction(()=>{
    const node=document.querySelector(`[data-id="${window.inkMethodsFixture.dyer}"]`),r=node?.getBoundingClientRect()
    return r&&r.left>250&&r.right<innerWidth-250&&r.top>200&&r.bottom<innerHeight
  })
  await page.evaluate(async()=>{await new Promise(r=>setTimeout(r,350))})
  await page.screenshot({path:resolve(out,'blueprint-zh.png')});checks.push({case:'actual blueprint apparatus reports E, Y and production'})
  for(const locale of ['zh-CN','en-US']){
    await page.evaluate(locale=>{const f=window.inkMethodsFixture;f.load('combo-palette');f.ui.getState().setSettings({locale,fontScale:1.5})},locale);await ready()
    const panel=page.getByTestId('processing-analysis'),size=await panel.evaluate(el=>({width:el.clientWidth,content:el.scrollWidth}))
    assert.ok(size.content<=size.width+1)
    await panel.locator('.processing-body').evaluate(el=>{el.scrollTop=el.scrollHeight})
    await page.screenshot({path:resolve(out,`analysis-${locale}-150.png`)});checks.push({case:'analysis '+locale+' 150%',size})
    await panel.locator('.processing-body>button').last().click()
    await page.locator('[data-wiki-entry="ink-processing"]').click()
    const article=page.locator('#wiki-ink-processing-methods').locator('..');await article.waitFor();await article.evaluate(el=>el.scrollIntoView({block:'start'}))
    const text=await article.innerText();assert.ok(!/\{[a-zA-Z]/.test(text));assert.ok(text.includes('0.9')&&text.includes('1.6'))
    await page.screenshot({path:resolve(out,`wiki-${locale}-150.png`)});checks.push({case:'WIKI '+locale+' 150%',text})
  }
  await page.evaluate(()=>window.inkMethodsFixture.load('combo-palette'));await ready()
  await page.setViewportSize({width:390,height:844});await page.locator('[data-sheet="studio"] .m-sheet-tab').click()
  const mobile=page.getByTestId('processing-analysis');await mobile.evaluate(el=>{el.scrollTop=el.scrollHeight})
  const bounds=await mobile.boundingBox(),wiki=await mobile.locator('.processing-body>button').last().boundingBox()
  assert.ok(wiki.y>=bounds.y&&wiki.y+wiki.height<=bounds.y+bounds.height+1)
  assert.ok(await mobile.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await page.screenshot({path:resolve(out,'mobile-en-US-150.png')});checks.push({case:'mobile 150% scroll reaches all methods and WIKI'})
  assert.deepEqual(errors,[])
  await writeFile(resolve(out,'browser.json'),JSON.stringify({checks,errors},null,2)+'\n')
  console.log('Verified',checks.length,'formal-game browser checks')
}catch(e){await page.screenshot({path:resolve(scratch,'failure.png')}).catch(()=>{});console.error(errors);throw e}
finally{await browser.close()}
