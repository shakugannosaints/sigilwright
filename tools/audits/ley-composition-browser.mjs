/** Fresh headless Edge context and temporary loopback server, matching existing audits. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,extname,sep} from 'node:path'
import {createServer} from 'node:http'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const root=resolve('.'),dir=resolve('docs/reviews/2026-10-22/ley-composition'),data=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))))
const types={'.html':'text/html; charset=utf-8','.png':'image/png','.json':'application/json','.md':'text/plain; charset=utf-8'}
const server=createServer((req,res)=>{const file=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!file.startsWith(root+sep)||!existsSync(file)){res.statusCode=404;res.end();return}res.setHeader('Content-Type',types[extname(file)]??'application/octet-stream');res.end(readFileSync(file))})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser
try {
  browser=await chromium.launch({channel:'msedge',headless:true})
  const context=await browser.newContext({viewport:{width:1600,height:1100},deviceScaleFactor:1}),page=await context.newPage(),errors=[],failed=[]
  page.on('pageerror',e=>errors.push(String(e)));page.on('response',r=>{if(r.status()>=400)failed.push(r.url())})
  const url=`http://127.0.0.1:${server.address().port}/docs/reviews/2026-10-22/ley-composition/gallery.html`
  await page.goto(url);await page.locator('#comparison .card').last().waitFor()
  await page.screenshot({path:resolve(dir,'overview.png')});let variants=0,families=0
  for(const scenario of data.scenarios)for(const scheme of data.schemes) {
    await page.locator('#scene').selectOption(scenario.id);await page.locator('#scheme').selectOption(scheme.id)
    const run=data.runs.find(r=>r.scenario===scenario.id&&r.scheme===scheme.id)
    assert.equal(await page.locator('#comparison .card').last().getAttribute('data-candidate'),run.winner)
    assert.equal(await page.locator('#comparison svg .node').count(),scenario.slots*2)
    assert.equal(await page.locator('#stages .card').last().getAttribute('data-candidate'),run.winner)
    const cards=await page.locator('#families .card').evaluateAll(xs=>xs.map(x=>x.dataset.candidate))
    assert.deepEqual(cards,Object.entries(data.contracts).filter(([k])=>run.families[k]).map(([k])=>run.families[k].id));families+=cards.length
    const paths=await page.locator('#comparison svg image').evaluateAll(xs=>xs.map(x=>x.getAttribute('href')));for(const p of paths)assert.ok(existsSync(resolve(dir,p)))
    variants++
  }
  await page.locator('#scene').selectOption('end-long');await page.locator('#scheme').selectOption('medium')
  for(const [id,file]of [['comparison','comparison'],['all-winners','all-winners'],['families','families-long'],['counterexample','previous-counterexample'],['clutter','unused-ink']])await page.locator('#'+id).screenshot({path:resolve(dir,file+'.png')})
  await page.locator('#scene').selectOption('end-aether');await page.locator('#families').screenshot({path:resolve(dir,'families-aether.png')})
  await page.locator('#comparison').screenshot({path:resolve(dir,'aether-comparison.png')})
  await page.locator('#native').uncheck();await page.locator('#envelopes').check();await page.locator('#labels').check()
  assert.equal(await page.locator('.native').first().evaluate(x=>getComputedStyle(x).display),'none')
  assert.notEqual(await page.locator('.envelopes').first().evaluate(x=>getComputedStyle(x).display),'none')
  await page.locator('#comparison').screenshot({path:resolve(dir,'geometry.png')})
  await page.locator('#backbone').uncheck();assert.equal(await page.locator('.backbone').first().evaluate(x=>getComputedStyle(x).display),'none')
  await page.setViewportSize({width:390,height:844});await page.goto(url);await page.locator('#comparison .card').last().waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:resolve(dir,'mobile.png')})
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[])
  const result={browser:'Microsoft Edge / Playwright',variants,familyViews:families,width:1600,mobileWidth:390,pageErrors:errors,failedResponses:failed,storage:'Fresh isolated context. Static experiment; player saves are not accessed.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));await context.close()
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
