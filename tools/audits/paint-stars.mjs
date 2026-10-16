import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const [base='http://127.0.0.1:5198',output='F:/temp/codex/sigilwright-paint-stars']=process.argv.slice(2)
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true}),errors=[],report={}
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}})
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000)
 await page.goto(`${base}/tests/fixtures/paint-stars.html`);await page.waitForSelector('[data-guide="star-s.paintDust.entry"]')
 const state=()=>page.evaluate(()=>window.paintStarsFixture.state())
 assert.equal((await state()).paint,undefined)
 await page.locator('[data-guide="star-s.paintDust.entry"]').click()
 await page.waitForFunction(()=>window.paintStarsFixture.state().stars.includes('s.paintDust.entry'))
 let s=await state();assert.deepEqual(s.paint.tools,['stroke']);assert.equal(s.res.stardust,'9992')
 await page.evaluate(()=>window.paintStarsFixture.studio());await page.waitForSelector('[data-paint-toolbar]')
 assert.equal(await page.locator('[data-paint-tool="fill"]').isDisabled(),true)
 assert.equal(await page.locator('[data-paint-color="water"]').isDisabled(),true)
 assert.equal(await page.locator('[data-paint-range="section"]').isDisabled(),true)
 await page.keyboard.press('g')
 assert.equal(await page.locator('[data-paint-tool="stroke"]').getAttribute('aria-pressed'),'true')
 const comparisonBefore=await state()
 await page.locator('.paint-editor-details > summary').click()
 await page.locator('[data-paint-refinement] button').click()
 await page.waitForFunction(()=>document.querySelector('[data-paint-refinement] .mono')?.textContent.includes('/s'))
 assert.deepEqual(await state(),comparisonBefore)
 report.marginalComparisonRetained=true
 await page.locator('.paint-editor-details > summary').click()
 await page.screenshot({path:join(output,'entry-tools.png')})
 for(const [sky,colors,budget]of [['paintDust',4,12],['paintCrown',8,26],['paintSeal',15,48]]){
  await page.evaluate(sky=>{window.paintStarsFixture.stage(sky);window.paintStarsFixture.chart(sky)},sky)
  await page.waitForSelector(`.sky-${sky}`);s=await state()
  assert.equal(s.paint.colors.length,colors);assert.equal(s.paint.budget,budget)
  assert.equal(await page.locator('.st-panels').getByText(/基础染色|复合配色|环带染色|交融配色/).count(),0)
  const labels=await page.locator('.st-label,.st-cost').evaluateAll(els=>els.map(el=>({text:el.textContent,r:el.getBoundingClientRect().toJSON()})))
  const overlaps=[];for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i].r,b=labels[j].r;if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)overlaps.push([labels[i].text,labels[j].text])}
  assert.deepEqual(overlaps,[])
  report[sky]={colors:s.paint.colors,tools:s.paint.tools,laws:s.paint.laws,budget,nodeLabels:labels.length,overlaps}
  await page.screenshot({path:join(output,sky+'.png')})
 }
 const before=await state();await page.evaluate(()=>{window.paintStarsFixture.reset();window.paintStarsFixture.reload()})
 assert.deepEqual((await state()).paint,before.paint)
 await page.evaluate(()=>window.paintStarsFixture.studio());await page.waitForSelector('[data-paint-toolbar]')
 assert.equal(await page.locator('[data-paint-tool="fill"]').isDisabled(),false)
 await page.locator('[data-paint-tool="fill"]').click()
 assert.equal(await page.locator('[data-paint-fill-range="band"]').isDisabled(),false)
 assert.equal(await page.locator('[data-paint-fill-range="confluence"]').isDisabled(),false)
 await page.screenshot({path:join(output,'all-tools.png')})
 await page.evaluate(()=>window.paintStarsFixture.wiki());await page.waitForSelector('.wiki-article')
 assert.match(await page.locator('.wiki-article').innerText(),/星图.*购买/)
 await page.screenshot({path:join(output,'wiki.png')})
 await page.setViewportSize({width:390,height:844})
 await page.evaluate(()=>{window.paintStarsFixture.locale('en-US');window.paintStarsFixture.chart('paintSeal')})
 await page.waitForSelector('.sky-paintSeal');await page.waitForSelector('.is-mobile')
 await page.waitForFunction(()=>document.documentElement.lang==='en-US'&&document.querySelector('.st-title')?.textContent.includes('Advanced Coloring'))
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 await page.screenshot({path:join(output,'mobile-en.png')})
 const large=await browser.newPage({viewport:{width:1440,height:1000}})
 large.on('pageerror',e=>errors.push(e.message))
 await large.goto(`${base}/tests/fixtures/paint-stars.html`);await large.waitForSelector('.st-star')
 await large.evaluate(()=>{window.paintStarsFixture.locale('en-US');window.paintStarsFixture.fontScale(1.5)})
 await large.waitForFunction(()=>document.documentElement.lang==='en-US'&&document.querySelector('.st-title')?.textContent.includes('Stardust'))
 report.largeFont={}
 for(const sky of ['paintDust','paintCrown','paintSeal']){
  await large.evaluate(s=>window.paintStarsFixture.chart(s),sky);await large.waitForSelector('.sky-'+sky)
  await large.evaluate(()=>document.fonts.ready)
  const overlaps=await large.locator('.st-label,.st-cost').evaluateAll(es=>{const out=[];for(let i=0;i<es.length;i++)for(let j=i+1;j<es.length;j++){const a=es[i].getBoundingClientRect(),b=es[j].getBoundingClientRect();if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)out.push([es[i].textContent,es[j].textContent])}return out})
  assert.deepEqual(overlaps,[]);report.largeFont[sky]={overlaps}
 }
 await large.screenshot({path:join(output,'desktop-large.png')})
 await large.setViewportSize({width:390,height:844})
 await large.evaluate(()=>window.paintStarsFixture.chart('paintDust'));await large.waitForSelector('.is-mobile .sky-paintDust')
 await large.locator('[data-guide="star-s.paintDust.entry"]').click()
 assert.equal((await large.evaluate(()=>window.paintStarsFixture.state())).res.stardust,'9992')
 const camera=await large.locator('.st-svg').getAttribute('viewBox'),bounds=await large.locator('.st-svg').boundingBox()
 await large.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height*.6);await large.mouse.down();await large.mouse.move(bounds.x+bounds.width*.6,bounds.y+bounds.height*.4,{steps:6});await large.mouse.up()
 assert.notEqual(await large.locator('.st-svg').getAttribute('viewBox'),camera)
 assert.equal(await large.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 await large.screenshot({path:join(output,'mobile-large.png')})
 report.mobileLargePurchaseAndPan=true
 report.retainedAfterAllResets=true;report.errors=errors;assert.deepEqual(errors,[])
 writeFileSync(join(output,'browser.json'),JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report,null,2))
}finally{await browser.close()}
