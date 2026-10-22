/** Static artifact verification in a fresh, isolated Edge context. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,extname,sep} from 'node:path'
import {createServer} from 'node:http'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const root=resolve('.'),dir=resolve('docs/reviews/2026-10-22/ley-routing'),data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))))
const types={'.html':'text/html; charset=utf-8','.png':'image/png','.md':'text/plain; charset=utf-8','.json':'application/json'}
const server=createServer((req,res)=>{const file=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!file.startsWith(root+sep)||!existsSync(file)){res.statusCode=404;res.end();return}res.setHeader('Content-Type',types[extname(file)]??'application/octet-stream');res.end(readFileSync(file))})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser
try {
  browser=await chromium.launch({channel:'msedge',headless:true})
  const context=await browser.newContext({viewport:{width:1600,height:1100},deviceScaleFactor:1}),page=await context.newPage(),errors=[],failed=[]
  page.on('pageerror',e=>errors.push(String(e)));page.on('response',r=>{if(r.status()>=400)failed.push(r.url())})
  const url=`http://127.0.0.1:${server.address().port}/docs/reviews/2026-10-22/ley-routing/gallery.html`
  await page.goto(url);await page.locator('#comparison .card').last().waitFor();let variants=0,familyViews=0
  for(const s of data.scenarios)for(const cost of [0,.06,.12,.24])for(const capacity of [.01,1,100]) {
    await page.locator('#scene').selectOption(s.id);await page.locator('#cost').selectOption(String(cost));await page.locator('#capacity').selectOption(String(capacity))
    const run=data.runs.find(r=>r.scenario===s.id).sensitivity.find(r=>r.cost===cost&&r.capacity===capacity)
    assert.equal(await page.locator('#comparison .card').last().getAttribute('data-candidate'),run.winner.id)
    assert.equal(await page.locator('#comparison svg .node').count(),s.points.length*2)
    const cards=await page.locator('#families .card').evaluateAll(xs=>xs.map(x=>x.dataset.candidate))
    assert.deepEqual(cards,Object.keys(data.modes).filter(k=>run.families[k]).map(k=>run.families[k].id));familyViews+=cards.length;variants++
  }
  await page.locator('#scene').selectOption('end-long');await page.locator('#cost').selectOption('0.12');await page.locator('#capacity').selectOption('1')
  for(const [id,name]of [['comparison','comparison'],['families','families'],['clutter','unused-ink'],['one-gap','one-gap'],['winner-clutter','winner-clutter'],['translation','translation'],['all-winners','all-winners']])await page.locator('#'+id).screenshot({path:resolve(dir,name+'.png')})
  await page.screenshot({path:resolve(dir,'overview.png')})
  const images=await page.locator('svg image').evaluateAll(xs=>xs.map(x=>x.getAttribute('href')));for(const p of images)assert.ok(existsSync(resolve(dir,p)))
  await page.locator('#native').uncheck();await page.locator('#labels').check();assert.equal(await page.locator('.native').first().evaluate(x=>getComputedStyle(x).display),'none');assert.equal(await page.locator('.node-label').first().evaluate(x=>getComputedStyle(x).display),'block')
  await page.locator('#bare').check();assert.equal(await page.locator('.footprint').first().evaluate(x=>getComputedStyle(x).display),'none')
  await page.locator('#comparison').screenshot({path:resolve(dir,'lines-only.png')})
  await page.locator('#one-gap').screenshot({path:resolve(dir,'one-gap-lines.png')})
  await page.setViewportSize({width:390,height:844});await page.goto(url);await page.locator('#comparison .card').last().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:resolve(dir,'mobile.png')})
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[])
  const result={browser:'Microsoft Edge / Playwright',variants,familyViews,desktopWidth:1600,mobileWidth:390,pageErrors:errors,failedResponses:failed,storage:'Fresh isolated context. Static audit artifact; player saves are not accessed.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));await context.close()
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
