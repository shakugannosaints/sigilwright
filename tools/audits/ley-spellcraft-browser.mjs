import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const dir=resolve('docs/reviews/2026-10-23/ley-spellcraft'),data=JSON.parse(readFileSync(resolve(dir,'data.json'),'utf8')),browser=await chromium.launch({channel:'msedge',headless:true}),errors=[],requests=[]
try{
  const context=await browser.newContext({viewport:{width:1440,height:1050},deviceScaleFactor:1}),page=await context.newPage(),url=pathToFileURL(resolve(dir,'gallery.html')).href
  page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))requests.push(r.url())})
  await page.goto(url);await page.locator('#board .array').last().waitFor();await page.evaluate(()=>document.fonts.ready)
  const state=()=>page.evaluate(()=>window.spellcraftWorkbench.state()),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);let frames=0,offsetChecks=0
  for(const e of data.examples)for(const order of['story','greedy']){
    await page.locator('[data-scene="'+e.id+'"]').click();await page.locator('[data-order="'+order+'"]').click();await page.locator('#start').click()
    const expected=order==='story'?e.story:e.greedy.states
    for(let k=0;k<expected.length;k++){
      if(k)await page.locator('#next').click();const actual=await state();frames++;assert.equal(actual.scene,e.id);assert.equal(actual.order,order);assert.equal(actual.step,k);near(actual.model.score,expected[k].model.score);assert.equal(await page.locator('#board .array').count(),e.nodes.length)
    }
    assert.equal(await page.locator('#next').isDisabled(),true);await page.locator('#prev').click();assert.equal((await state()).step,expected.length-2);await page.locator('#next').click()
    await page.locator('#duplicate').click();near((await state()).model.score,expected.at(-1).model.score);assert.equal((await state()).raw.length,expected.at(-1).ids.length+1);await page.locator('#duplicate').click()
    if(order==='story'){
      await page.locator('#offset').click();near((await state()).model.score,e.offset.model.score);assert.ok((await state()).model.score<expected.at(-1).model.score);offsetChecks++;await page.locator('#offset').click()
      await page.locator('#progress-panel').screenshot({path:resolve(dir,'progress-'+e.id+'.png')});await page.locator('.workshop').screenshot({path:resolve(dir,'workshop-'+e.id+'.png')})
      await page.locator('#plain').check();await page.locator('#progress-panel').screenshot({path:resolve(dir,'progress-'+e.id+'-plain.png')});await page.locator('#plain').uncheck()
    }
  }
  await page.locator('[data-load="combined"][data-mode="story"]').click();assert.equal((await state()).scene,'combined');assert.equal((await state()).order,'story')
  await page.locator('#proof').check();assert.ok(await page.locator('#board .proof-point').count()>0);await page.locator('#proof').uncheck()
  await page.locator('.fact-panel summary').click();await page.locator('[data-fact]').first().hover();assert.ok(await page.locator('#board .ink.emphasis').count()>0);await page.locator('.fact-panel summary').click()
  await page.locator('#hide-score').check();assert.equal(await page.locator('#score').isVisible(),false);await page.locator('#hide-score').uncheck();assert.equal(await page.locator('#score').isVisible(),true)
  await page.locator('#plain').check();assert.equal(await page.locator('#board .native').first().isVisible(),false);await page.locator('#plain').uncheck()
  await page.locator('#step').focus();await page.keyboard.press('Home');assert.equal((await state()).step,0);await page.keyboard.press('End');assert.equal((await state()).step,7)
  for(const e of data.examples)await page.locator('#compare-'+e.id).screenshot({path:resolve(dir,'comparison-'+e.id+'.png')})
  await page.locator('#comparisons').screenshot({path:resolve(dir,'comparisons.png')});await page.locator('#plain').check();await page.locator('#comparisons').screenshot({path:resolve(dir,'comparisons-plain.png')});await page.locator('#plain').uncheck()
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:resolve(dir,'overview.png')})
  await page.setViewportSize({width:390,height:844});await page.goto(url);await page.locator('#board .array').last().waitFor();await page.evaluate(()=>document.fonts.ready)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:resolve(dir,'mobile.png')})
  await page.locator('[data-scene="combined"]').click();await page.locator('#start').click();await page.locator('#next').click();near((await state()).model.score,data.examples.find(e=>e.id==='combined').story[1].model.score)
  await page.locator('#step').focus();await page.keyboard.press('End');assert.equal((await state()).step,7);await page.locator('.workshop').screenshot({path:resolve(dir,'mobile-workshop.png')})
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  const report={browser:'Microsoft Edge / Playwright',version:browser.version(),frames,examples:data.examples.length,orders:2,offsetChecks,humanParticipants:0,screens:[1440,390],interactive:['scene and construction order','every individual stroke','previous next and restart','range keyboard controls','load comparison','offset and restore','duplicate physical ink','monochrome line drawing','hide score','reveal geometric evidence','highlight relation participants','mobile controls'],pageErrors:errors,externalRequests:requests}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));await context.close()
}catch(e){console.error(JSON.stringify({errors,requests}));throw e}finally{await browser.close()}
