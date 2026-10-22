/** Verify the isolated prototype through real controls; automated answers are not player observations. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const dir=resolve('docs/reviews/2026-10-22/ley-relations'),data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz')))),audit=JSON.parse(readFileSync(resolve(dir,'audit.json'),'utf8'))
const browser=await chromium.launch({channel:'msedge',headless:true}),errors=[],requests=[]
try{
  const context=await browser.newContext({viewport:{width:1500,height:1080},deviceScaleFactor:1,reducedMotion:'reduce'}),page=await context.newPage()
  page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))requests.push(r.url())})
  const url=pathToFileURL(resolve(dir,'gallery.html')).href
  await page.goto(url);await page.locator('#board .node').last().waitFor()
  const state=()=>page.evaluate(()=>window.relationsWorkbench.state()),near=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`)
  let familyViews=0,scenarioViews=0
  for(const s of data.scenarios)for(const scheme of data.schemes){
    await page.locator('#scene').selectOption(s.id);await page.locator('#scheme').selectOption(scheme.id)
    const run=data.runs.find(r=>r.scene===s.id&&r.scheme===scheme.id),actual=await state();near(actual.result.score,run.score);scenarioViews++
    assert.equal(await page.locator('#board .node').count(),s.points.length)
    for(const form of Object.values(run.forms).filter(v=>v.kinds!=='none')){
      await page.locator('#families [data-candidate="'+form.id+'"]').click();const view=await state();familyViews++;near(view.result.score,form.score)
      assert.equal([...new Set(view.result.groups.filter(g=>view.result.selected.includes(g.id)).map(g=>g.kind))].sort().join('+'),form.kinds)
    }
  }
  // The answer is revealed only after an actual choice, independently for each case.
  for(const q of audit.quiz){
    const s=await state();assert.equal(audit.quiz[s.quizIndex].id,q.id)
    assert.equal(await page.locator('#quiz-answer').innerText(),'选择后显示几何判定与协作条件。')
    const expected=q.geometric?(q.eligible?'active':'geometry'):'missing'
    await page.locator('[data-answer="'+expected+'"]').click()
    assert.equal((await state()).answers[q.id],expected);assert.ok((await page.locator('#quiz-answer').innerText()).includes(q.explanation))
    await page.locator('#quiz-load').click();const loaded=await state();assert.equal(loaded.scene,'seven-end');near(loaded.result.score,q.result.score)
    await page.locator('#quiz-next').click()
  }
  assert.equal(Object.keys((await state()).answers).length,14)
  await page.locator('#quiz-reset').click();assert.deepEqual((await state()).answers,{})
  await page.locator('[data-answer="unsure"]').click();assert.equal((await state()).answers.axis,'unsure')
  await page.locator('#quiz-prev').click();assert.equal((await state()).quizIndex,13);await page.locator('#quiz-next').click();assert.equal((await state()).quizIndex,0)
  await page.locator('#quiz-reset').click()
  const loadExample=async id=>{await page.locator('[data-example="'+id+'"]').click();await page.evaluate(()=>document.getElementById('board').scrollIntoView({behavior:'instant',block:'center'}))}
  const dragTo=async(site,target)=>{
    await page.evaluate(()=>document.getElementById('board').scrollIntoView({behavior:'instant',block:'center'}))
    const p=await page.locator('#board').evaluate((el,{site,target})=>{
      const current=window.relationsWorkbench.state().geometry.sites[site],screen=p=>{const s=new DOMPoint(p.x,-p.y).matrixTransform(el.getScreenCTM());return{x:s.x,y:s.y}}
      return{from:screen(current),to:screen(target)}
    },{site,target})
    await page.mouse.move(p.from.x,p.from.y);await page.mouse.down();await page.mouse.move(p.to.x,p.to.y,{steps:5});await page.mouse.up()
  }
  await loadExample('guard');await page.locator('#snap').uncheck();const guard=await state()
  await dragTo(0,{x:.42,y:0});const displaced=await state();assert.ok(displaced.model.legal);near(displaced.geometry.sites[0].x,.42,1e-5);assert.ok(displaced.result.score<guard.result.score)
  await loadExample('guard');await page.locator('#selected').selectOption('0');await page.locator('#other').selectOption('6');await page.locator('#swap').click()
  const swapped=await state();assert.deepEqual(swapped.model.facts,guard.model.facts);assert.equal(swapped.result.groups.some(g=>g.kind==='guard'),false)
  await loadExample('guard');await page.locator('#duplicate').click();const redraw=await state();near(redraw.model.length,guard.model.length);near(redraw.result.score,guard.result.score)
  await loadExample('guard');await page.locator('#erase').click();assert.equal((await state()).model.facts.enclosures,0);assert.equal((await state()).result.groups.length,0)
  await loadExample('guard');await page.locator('#selected').selectOption('0');await page.locator('#other').selectOption('3');await page.locator('#axis').click()
  const withAxis=await state();assert.ok(withAxis.model.legal);assert.ok(withAxis.result.groups.some(g=>g.kind==='guard'));assert.ok(withAxis.result.groups.some(g=>g.kind==='axis'))
  assert.equal(withAxis.model.facts.axes,1);assert.ok(withAxis.model.length>guard.model.length)
  await loadExample('guard');await dragTo(0,{x:0,y:0});assert.equal((await state()).model.legal,false);assert.equal(await page.locator('#score').innerText(),'待调整')
  await page.locator('#reset').click();assert.ok((await state()).model.legal)
  await loadExample('guard');await page.locator('#snap').check();await dragTo(0,{x:.325,y:0});near((await state()).geometry.sites[0].x,.31);near((await state()).result.score,guard.result.score)
  await loadExample('weave');assert.ok((await state()).result.groups.some(g=>g.kind==='weave'))
  await loadExample('axis');assert.ok((await state()).result.groups.some(g=>g.kind==='axis'))
  await page.locator('#scene').selectOption('end-short');await page.locator('#scheme').selectOption('ordered')
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:resolve(dir,'overview.png')})
  await page.locator('.workbench').screenshot({path:resolve(dir,'workbench.png')})
  for(const id of ['examples','all-winners','comparison','proof-translation','proof-clutter'])await page.locator('#'+id).screenshot({path:resolve(dir,id+'.png')})
  await page.locator('#native').uncheck();assert.equal(await page.locator('#board .native').first().isVisible(),false)
  await page.locator('#all-winners').screenshot({path:resolve(dir,'all-winners-plain.png')});await page.locator('#proof-translation').screenshot({path:resolve(dir,'proof-translation-plain.png')})
  await page.locator('#native').check()
  for(let i=0;i<7;i++)await page.locator('#quiz-next').click()
  await page.locator('[data-answer="active"]').click();await page.locator('.quiz').screenshot({path:resolve(dir,'quiz-interior.png')});await page.locator('#quiz-reset').click()
  await page.setViewportSize({width:390,height:844});await page.goto(url);await page.locator('#board .node').last().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:resolve(dir,'mobile.png')})
  await loadExample('guard');await page.locator('#duplicate').click();near((await state()).result.score,guard.result.score)
  await page.locator('.workbench').screenshot({path:resolve(dir,'mobile-workbench.png')})
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  const result={browser:'Microsoft Edge / Playwright',version:browser.version(),scenarioViews,familyViews,quizCases:audit.quiz.length,humanParticipants:0,interactive:['load every scored family','quiz reveal and reset','quiz navigation and load','drag whole array','snap to existing outline','swap roles with unchanged geometry','union duplicate ink','erase enclosure','add full axis while retaining enclosure','invalid occupancy and restore','native thumbnail and role views','mobile controls'],screens:[1500,390],pageErrors:errors,externalRequests:requests,scope:'Isolated file:// prototype. Automated quiz responses verify interface behavior only; player comprehension and preferences remain unmeasured.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));await context.close()
}catch(error){console.error(JSON.stringify({pageErrors:errors,externalRequests:requests}));throw error}finally{await browser.close()}
