/** Existing repo convention: Playwright API, fresh Edge context, no player save. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
const dir=resolve('docs/reviews/2026-10-22/ley-diversity'),data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))).toString())
const base=process.env.LEY_AUDIT_URL??'http://127.0.0.1:4189',url=base+'/docs/reviews/2026-10-22/ley-diversity/gallery.html'
const browser=await chromium.launch({channel:'msedge',headless:true})
try {
  const context=await browser.newContext({viewport:{width:1600,height:1050},deviceScaleFactor:1}),page=await context.newPage(),errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('response',r=>{if(r.status()>=400)requests.push({url:r.url(),status:r.status()})})
  await page.goto(url);await page.locator('#stages .card').last().waitFor()
  assert.equal(await page.locator('#stages .card').count(),3)
  await page.screenshot({path:resolve(dir,'overview.png'),fullPage:false})
  // Static positioning for element captures prevents the existing sticky
  // control bar from covering the top of a scroll-target screenshot.
  await page.addStyleTag({content:'.toolbar{position:static!important}'})
  let variants=0,candidateCards=0
  for(const scenario of data.scenarios)for(const scheme of data.schemes) {
    await page.locator('#scenario').selectOption(scenario.id);await page.locator('#scheme').selectOption(scheme.id)
    const run=data.runs.find(r=>r.scenario===scenario.id&&r.scheme===scheme.id)
    assert.equal(await page.locator('#stages .card').last().getAttribute('data-candidate'),run.crossWinner)
    assert.equal(await page.locator('#stages svg .node').count(),60)
    const images=await page.locator('#stages svg image').evaluateAll(xs=>xs.map(x=>x.getAttribute('href')))
    for(const src of images)assert.ok(existsSync(resolve(dir,src)))
    const options=await page.locator('#candidate option').evaluateAll(xs=>xs.map(x=>x.value))
    for(const id of options) {
      await page.locator('#candidate').selectOption(id)
      assert.equal(await page.locator('#candidate-card .card').getAttribute('data-candidate'),id)
      assert.equal(await page.locator('#candidate-card svg .node').count(),20)
      assert.ok(existsSync(resolve(dir,'layouts',id+'.json')));candidateCards++
    }
    variants++
    if(scheme.id==='balanced'||scheme.id==='complete'&&scenario.id==='end-mana')
      await page.locator('#stages').screenshot({path:resolve(dir,`stages-${scenario.id}-${scheme.id}.png`)})
  }
  await page.locator('#scenario').selectOption('end-balanced');await page.locator('#scheme').selectOption('balanced')
  await page.locator('#schemes').screenshot({path:resolve(dir,'comparison-schemes.png')})
  await page.locator('#faces').check();assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.faces')).display!=='none'))
  await page.locator('#labels').check();assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.node-label')).display!=='none'))
  await page.locator('#native').uncheck();assert.ok(await page.evaluate(()=>getComputedStyle(document.querySelector('.native-art')).display==='none'))
  await page.locator('#stages').screenshot({path:resolve(dir,'relations.png')})
  await page.locator('#faces').uncheck();await page.locator('#labels').uncheck();await page.locator('#native').check()
  await page.setViewportSize({width:390,height:844});await page.goto(url);await page.locator('#stages .card').last().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'mobile width overflow')
  await page.screenshot({path:resolve(dir,'mobile.png')})
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  const result={browser:'Microsoft Edge / Playwright',productionAndRuleVariants:variants,familyCandidateInteractions:candidateCards,stageCards:variants*3,
    viewport:1600,mobileWidth:390,pageErrors:errors,failedResponses:requests,
    assets:'Six original gift design PNGs from the preceding native thumbBitmap capture, unchanged; no substitute art.',
    liveStorage:'Fresh isolated browser context; this static gallery imports no game runtime and accesses no player storage.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2))
  await context.close()
}finally{await browser.close()}
