/** Exercise the self-contained experiment in a fresh, isolated Edge context. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const dir=resolve('docs/reviews/2026-10-22/ley-resonance'),data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))))
const browser=await chromium.launch({channel:'msedge',headless:true})
try {
  const context=await browser.newContext({viewport:{width:1500,height:1080},deviceScaleFactor:1}),page=await context.newPage(),errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(!r.url().startsWith('file:'))requests.push(r.url())})
  await page.goto(pathToFileURL(resolve(dir,'gallery.html')).href);await page.locator('#board .node').last().waitFor()
  const state=()=>page.evaluate(()=>window.resonanceWorkbench.state());let families=0
  for(const s of data.scenes) {
    await page.locator('#scene').selectOption(s.id);let actual=await state();const run=data.runs.find(r=>r.scene===s.id)
    assert.ok(Math.abs(actual.result.score-run.score)<1e-9);assert.equal(await page.locator('#board .node').count(),s.n)
    assert.ok(Math.abs(actual.result.residual)<1e-8)
    for(const family of Object.values(run.families).filter(Boolean)) {
      await page.locator('#families [data-candidate="'+family.id+'"]').click();actual=await state();families++
      assert.ok(Math.abs(actual.result.score-family.score)<1e-9)
    }
  }
  await page.locator('#scene').selectOption('seven-steady')
  await page.locator('#board').scrollIntoViewIfNeeded()
  const before=await state(),p=await page.locator('#board').evaluate(el=>{
    const p=window.resonanceWorkbench.state().layout.sites[0];const screen=new DOMPoint(p.x,-p.y).matrixTransform(el.getScreenCTM());return{x:screen.x,y:screen.y}
  })
  await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+18,p.y+5,{steps:5});await page.mouse.up()
  const dragged=await state();assert.ok(Math.abs(dragged.layout.sites[0].x-before.layout.sites[0].x)>.02);assert.ok(dragged.result.score<before.result.score)
  await page.locator('#reset').click();await page.locator('#selected').selectOption('2');await page.locator('#curve').selectOption('0.35')
  assert.equal((await state()).layout.leads[2].bulge,.35);await page.locator('#band').selectOption('long');assert.equal((await state()).layout.leads[2].band,'long')
  await page.locator('#enabled').uncheck();assert.equal((await state()).layout.leads[2].enabled,false)
  await page.locator('#reset').click()
  // Drag a whole array onto the core: invalid occupancy is visible and unscored.
  await page.locator('#board').scrollIntoViewIfNeeded()
  const target=await page.locator('#board .node[data-index="0"]').boundingBox(),centre=await page.locator('#board').evaluate(el=>{const p=new DOMPoint(0,0).matrixTransform(el.getScreenCTM());return{x:p.x,y:p.y}})
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2);await page.mouse.down();await page.mouse.move(centre.x,centre.y,{steps:4});await page.mouse.up()
  const invalid=await state();assert.equal(invalid.model.legal,false);assert.equal(await page.locator('#score').innerText(),'待调整');await page.locator('#reset').click();assert.equal((await state()).model.legal,true)
  await page.locator('#scene').selectOption('twenty-pulse');const pulse=(await state()).result.score
  await page.locator('#cut').click();assert.ok((await state()).result.score<pulse*.4)
  await page.locator('#cut').click();assert.ok(Math.abs((await state()).result.score-pulse)<1e-9)
  await page.locator('#compress').click();assert.ok((await state()).result.score<pulse)
  await page.locator('#reset').click();await page.locator('#idle').click();const clutter=await state();assert.equal(clutter.layout.idle.length,1);assert.ok(clutter.result.score<pulse)
  const proofScenes={cut:'twenty-pulse',compressed:'twenty-pulse',phaseMix:'twenty-dual',clutter:'twenty-pulse',translation:'twenty-pulse',angularVoid:'seven-steady'}
  for(const [key,scene]of Object.entries(proofScenes)) {
    await page.locator('[data-proof="'+key+'"]').click();const s=await state();assert.equal(s.scene,scene)
    const expected=await page.evaluate(key=>window.resonanceWorkbench.data.audit[key].after.result.score,key);assert.ok(Math.abs(expected-s.result.score)<1e-9)
  }
  await page.locator('#scene').selectOption('twenty-dual');await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
  await page.screenshot({path:resolve(dir,'overview.png')});await page.locator('#workbench').screenshot({path:resolve(dir,'workbench.png')})
  for(const id of ['all-winners','families','proof-cut','proof-compressed','proof-phaseMix','proof-clutter','proof-translation','proof-angularVoid'])await page.locator('#'+id).screenshot({path:resolve(dir,id+'.png')})
  await page.setViewportSize({width:390,height:844});await page.goto(pathToFileURL(resolve(dir,'gallery.html')).href);await page.locator('#board .node').last().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:resolve(dir,'mobile.png')})
  await page.locator('#scene').selectOption('seven-steady');await page.locator('#compress').click();assert.ok((await state()).result.score<data.runs.find(r=>r.scene==='seven-steady').score)
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  const result={browser:'Microsoft Edge / Playwright',version:browser.version(),scenarios:data.scenes.length,familyViews:families,interactive:['drag whole array','reject invalid occupancy','select port','change curve','change band','enable/disable port','cut and close','compress','add idle ink','load six counterexamples','restore winner'],screens:[1500,390],pageErrors:errors,externalRequests:requests,scope:'Self-contained file:// prototype in an isolated context; exact audited model; normalized temporal rules.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));await context.close()
}finally{await browser.close()}
