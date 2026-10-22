/** Existing audit convention: isolated Edge / Playwright, own loopback server. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,extname,sep} from 'node:path'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
const root=resolve('.'),dir=resolve('docs/reviews/2026-10-22/ley-structure')
const data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))))
const types={'.html':'text/html; charset=utf-8','.png':'image/png','.json':'application/json','.md':'text/plain; charset=utf-8'}
const server=createServer((req,res)=>{
  const file=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname))
  if(!file.startsWith(root+sep)||!existsSync(file)){res.statusCode=404;res.end();return}
  res.setHeader('Content-Type',types[extname(file)]??'application/octet-stream');res.end(readFileSync(file))
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const url=`http://127.0.0.1:${server.address().port}/docs/reviews/2026-10-22/ley-structure/gallery.html`
let browser
try {
  browser=await chromium.launch({channel:'msedge',headless:true})
  const context=await browser.newContext({viewport:{width:1600,height:1100},deviceScaleFactor:1}),page=await context.newPage(),errors=[],failed=[]
  page.on('pageerror',e=>errors.push(String(e)));page.on('response',r=>{if(r.status()>=400)failed.push(r.url())})
  await page.goto(url);await page.locator('#stages .card').last().waitFor()
  await page.screenshot({path:resolve(dir,'overview.png'),fullPage:false})
  let variants=0,alternatives=0
  for(const scenario of data.scenarios)for(const scheme of data.schemes) {
    await page.locator('#scenario').selectOption(scenario.id);await page.locator('#scheme').selectOption(scheme.id)
    const run=data.runs.find(r=>r.scenario===scenario.id&&r.scheme===scheme.id)
    assert.equal(await page.locator('#stages .card').last().getAttribute('data-candidate'),run.winner)
    assert.equal(await page.locator('#stages svg .node').count(),scenario.slots*3)
    const paths=await page.locator('#stages svg image').evaluateAll(xs=>xs.map(x=>x.getAttribute('href')))
    for(const src of paths)assert.ok(existsSync(resolve(dir,src)))
    const options=await page.locator('#candidate option').evaluateAll(xs=>xs.map(x=>x.value))
    for(const id of options){await page.locator('#candidate').selectOption(id);assert.equal(await page.locator('#selected .card').getAttribute('data-candidate'),id);alternatives++}
    if(scheme.id==='quality')await page.locator('#stages').screenshot({path:resolve(dir,`stages-${scenario.id}.png`)})
    variants++
  }
  await page.locator('#scenario').selectOption('end-long');await page.locator('#scheme').selectOption('quality')
  await page.locator('#comparison').screenshot({path:resolve(dir,'rules-comparison.png')})
  await page.locator('#counterexample').screenshot({path:resolve(dir,'equal-production.png')})
  await page.locator('#all-winners').screenshot({path:resolve(dir,'all-winners.png')})
  await page.locator('#native').uncheck();await page.locator('#rooms').check();await page.locator('#labels').check()
  assert.equal(await page.locator('.native').first().evaluate(x=>getComputedStyle(x).display),'none')
  assert.notEqual(await page.locator('.rooms').first().evaluate(x=>getComputedStyle(x).display),'none')
  await page.locator('#stages').screenshot({path:resolve(dir,'relations.png')})
  await page.setViewportSize({width:390,height:844});await page.goto(url);await page.locator('#stages .card').last().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
  await page.screenshot({path:resolve(dir,'mobile.png')})
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[])
  const result={browser:'Microsoft Edge / Playwright',variants,alternativeStructureViews:alternatives,width:1600,mobileWidth:390,pageErrors:errors,failedResponses:failed,storage:'Fresh isolated context; static experimental gallery; player storage is not accessed.',assets:'Original native array thumbnails from ley-external, with unchanged artwork and actual full occupancy scale.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result))
  await context.close()
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
