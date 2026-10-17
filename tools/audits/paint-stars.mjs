import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const [base='http://127.0.0.1:5198',output='F:/temp/codex/sigilwright-unified-stars']=process.argv.slice(2)
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true}),errors=[],report={layout:[]}
try{
 const page=await browser.newPage({viewport:{width:1440,height:1050}})
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000)
 await page.goto(base+'/tests/fixtures/paint-stars.html',{waitUntil:'domcontentloaded',timeout:60000});await page.waitForSelector('.st-star')
 const state=()=>page.evaluate(()=>window.paintStarsFixture.state())
 const snapshot=()=>page.evaluate(()=>window.paintStarsFixture.snapshot())
 const hit=id=>page.locator('[data-guide="star-'+id+'"] .st-hit')
 const top=()=>page.locator('.view.stars').evaluate(e=>e.scrollTop=0)
 report.floatingControls=await page.evaluate(()=>{
  const header=document.querySelector('.st-header'),chart=document.querySelector('.st-chart'),canvas=document.querySelector('.st-field-viewport'),camera=document.querySelector('.st-camera'),a=document.querySelector('.st-primary-skies').getBoundingClientRect(),b=document.querySelector('.st-skies').getBoundingClientRect()
  return {position:getComputedStyle(header).position,background:getComputedStyle(header).backgroundColor,shadow:getComputedStyle(header).boxShadow,headerHeight:header.getBoundingClientRect().height,reservedHeight:canvas.getBoundingClientRect().top-chart.getBoundingClientRect().top,cameraBackground:getComputedStyle(camera).backgroundColor,gapPassThrough:!document.elementFromPoint((a.right+b.left)/2,(a.top+a.bottom)/2)?.closest('.st-header')}
 })
 assert.equal(report.floatingControls.position,'absolute')
 assert.equal(report.floatingControls.background,'rgba(0, 0, 0, 0)')
 assert.equal(report.floatingControls.cameraBackground,'rgba(0, 0, 0, 0)')
 assert.equal(report.floatingControls.shadow,'none')
 assert.equal(report.floatingControls.reservedHeight,0)
 assert.equal(report.floatingControls.gapPassThrough,true)
 assert.equal(await page.locator('[data-star-chart]').count(),3)
 assert.equal(await page.locator('[data-star-constellation]').count(),5)
 assert.equal(await page.locator('.st-star:not([data-paint-star])').count(),15)
 assert.equal(await page.locator('[data-paint-star]').count(),13)
 assert.equal((await state()).paint,undefined)
 await hit('s.paintDust.entry').click()
 await page.waitForFunction(()=>window.paintStarsFixture.state().stars.includes('s.paintDust.entry'))
 let s=await state();assert.deepEqual(s.paint.tools,['stroke']);assert.equal(s.res.stardust,s.entryCost)
 const beforeMusic=await snapshot()
 await page.evaluate(()=>window.starMusicTones.splice(0))
 await hit('s.paintDust.entry').click()
 assert.equal(await snapshot(),beforeMusic)
 assert.ok(await page.evaluate(()=>window.starMusicTones.some(h=>Math.abs(h-349.228231433)<.01)))
 report.nativePurchasedNote=true
 await page.evaluate(()=>window.paintStarsFixture.studio());await page.waitForSelector('[data-paint-toolbar]')
 assert.equal(await page.locator('[data-paint-tool="fill"]').isDisabled(),true)
 assert.equal(await page.locator('[data-paint-color="water"]').isDisabled(),true)
 assert.equal(await page.locator('[data-paint-range="section"]').isDisabled(),true)
 await page.keyboard.press('g')
 assert.equal(await page.locator('[data-paint-tool="stroke"]').getAttribute('aria-pressed'),'true')
 const comparisonBefore=await snapshot()
 await page.locator('.paint-editor-details > summary').click()
 await page.locator('[data-paint-refinement] button').click()
 await page.waitForFunction(()=>document.querySelector('[data-paint-refinement] .mono')?.textContent.includes('/s'))
 assert.equal(await snapshot(),comparisonBefore);report.marginalComparisonRetained=true
 await page.locator('[data-paint-stars]').click()
 await page.waitForSelector('.st-star')
 assert.equal(await page.locator('[data-star-chart]').count(),3)
 assert.ok((await page.locator('.st-svg').getAttribute('viewBox')).includes('-'))
 report.toolbarFocusUsesSameCanvas=true
 await page.evaluate(()=>window.paintStarsFixture.clearToasts())
 for(const [sky,chart,colors,budget]of [['paintDust','stardust',4,12],['paintCrown','crown',8,26],['paintSeal','seal',15,48]]){
  await page.evaluate(s=>window.paintStarsFixture.stage(s),sky)
  await page.locator('[data-star-chart="'+chart+'"]').click();await page.locator('[data-star-overview]').click();await top()
  s=await state();assert.equal(s.paint.colors.length,colors);assert.equal(s.paint.budget,budget)
  assert.equal(await page.locator('.st-panels').getByText(/基础染色|复合配色|环带染色|交融配色/).count(),0)
  report[chart]={colors:s.paint.colors,tools:s.paint.tools,laws:s.paint.laws,budget,primaryNodes:await page.locator('.st-star:not([data-paint-star])').count(),paintNodes:await page.locator('[data-paint-star]').count()}
  await page.screenshot({path:join(output,chart+'.png')})
 }
 const before=await state();await page.evaluate(()=>{window.paintStarsFixture.reset();window.paintStarsFixture.reload()})
 assert.deepEqual((await state()).paint,before.paint);report.retainedAfterAllResets=true
 await page.evaluate(()=>window.paintStarsFixture.studio());await page.waitForSelector('[data-paint-toolbar]')
 assert.equal(await page.locator('[data-paint-tool="fill"]').isDisabled(),false)
 await page.locator('[data-paint-tool="fill"]').click()
 assert.equal(await page.locator('[data-paint-fill-range="band"]').isDisabled(),false)
 assert.equal(await page.locator('[data-paint-fill-range="confluence"]').isDisabled(),false)
 await page.evaluate(()=>window.paintStarsFixture.wiki());await page.waitForSelector('.wiki-article')
 assert.match(await page.locator('.wiki-article').innerText(),/星图.*购买/)
 const fresh=await browser.newPage({viewport:{width:1440,height:1050}})
 fresh.on('pageerror',e=>errors.push(e.message));fresh.setDefaultTimeout(15000)
 await fresh.goto(base+'/tests/fixtures/paint-stars.html',{waitUntil:'domcontentloaded',timeout:60000});await fresh.waitForSelector('.st-star')
 await fresh.locator('.st-lightall').click()
 assert.equal(await fresh.evaluate(()=>window.paintStarsFixture.state().stars.some(id=>id.startsWith('s.paint'))),false)
 report.bulkMainLeavesOptionalPaintUnpurchased=true
 const overlaps=()=>fresh.locator('.st-label,.st-cost').evaluateAll(es=>{
  const out=[]
  for(let i=0;i<es.length;i++)for(let j=i+1;j<es.length;j++){
   const a=es[i].getBoundingClientRect(),b=es[j].getBoundingClientRect()
   if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)out.push([es[i].textContent,es[j].textContent])
  }
  return out
 })
 for(const locale of ['zh-CN','en-US'])for(const scale of [1,1.5]){
  await fresh.evaluate(([l,s])=>{window.paintStarsFixture.locale(l);window.paintStarsFixture.fontScale(s)},[locale,scale])
  for(const chart of ['stardust','crown','seal']){
   await fresh.locator('[data-star-chart="'+chart+'"]').click();await fresh.locator('[data-star-overview]').click()
   await fresh.evaluate(()=>document.fonts.ready)
   if(chart==='stardust')for(const constellation of ['I','II','III','IV','V']){
    await fresh.locator('[data-star-constellation="'+constellation+'"]').click()
    const collisions=await overlaps();assert.deepEqual(collisions,[],locale+' '+scale+' '+constellation)
    report.layout.push({locale,scale,chart,constellation,overlaps:collisions})
   }else{
    const collisions=await overlaps();assert.deepEqual(collisions,[],locale+' '+scale+' '+chart)
    report.layout.push({locale,scale,chart,overlaps:collisions})
   }
  }
 }
 await fresh.locator('.view.stars').evaluate(e=>e.scrollTop=0)
 await fresh.screenshot({path:join(output,'seal-en-large.png')})
 await fresh.locator('[data-star-chart="stardust"]').click()
 await fresh.locator('[data-star-constellation="I"]').click()
 await fresh.locator('[data-star-overview]').click()
 const musicBefore=await fresh.evaluate(()=>window.paintStarsFixture.snapshot())
 for(const note of ['C','C','G','G','A','A','G','F','F','E','E','D','D','C']){
  const key=fresh.locator('.st-star.on[data-note="'+note+'"][data-octave="5"]').first()
  await key.focus();await key.press('Enter')
 }
 await fresh.waitForSelector('[data-star-burst]')
 assert.equal(await fresh.evaluate(()=>window.paintStarsFixture.snapshot()),musicBefore)
 assert.equal(await fresh.locator('.st-music-particle').count(),72)
 const noSpend=await fresh.evaluate(()=>window.paintStarsFixture.snapshot())
 await fresh.locator('[data-star-chart="crown"]').click()
 assert.equal(await fresh.locator('[data-star-burst]').count(),0)
 assert.equal(await fresh.evaluate(()=>window.paintStarsFixture.snapshot()),noSpend)
 report.themeKeyboardAndCosmeticOnly=true
 await fresh.setViewportSize({width:390,height:844})
 await fresh.locator('[data-star-chart="stardust"]').click();await fresh.waitForSelector('.is-mobile')
 report.mobileFloatingControls=await fresh.locator('.st-header').evaluate(header=>{
  const boxes=[...header.querySelectorAll('button,.st-dust')].map(el=>({el,r:el.getBoundingClientRect()})),overlaps=[],overflow=[]
  for(let i=0;i<boxes.length;i++){
   const a=boxes[i],range=document.createRange();range.selectNodeContents(a.el);const text=range.getBoundingClientRect()
   if(text.bottom>a.r.bottom+2||text.top<a.r.top-2)overflow.push(a.el.textContent)
   for(let j=i+1;j<boxes.length;j++){const b=boxes[j].r;if(a.r.left<b.right&&a.r.right>b.left&&a.r.top<b.bottom&&a.r.bottom>b.top)overlaps.push([a.el.textContent,boxes[j].el.textContent])}
  }
  return {overlaps,overflow,height:header.getBoundingClientRect().height}
 })
 assert.deepEqual(report.mobileFloatingControls.overlaps,[])
 assert.deepEqual(report.mobileFloatingControls.overflow,[])
 await fresh.locator('[data-star-focus-paint]').click()
 await fresh.locator('[data-guide="star-s.paintDust.entry"] .st-hit').click()
 assert.ok(await fresh.evaluate(()=>window.paintStarsFixture.state().stars.includes('s.paintDust.entry')))
 const svg=fresh.locator('.st-svg'),camera=await svg.getAttribute('viewBox'),bounds=await svg.boundingBox()
 const dragBefore=await fresh.evaluate(()=>window.paintStarsFixture.snapshot())
 await fresh.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height*.6);await fresh.mouse.down()
 await fresh.mouse.move(bounds.x+bounds.width*.6,bounds.y+bounds.height*.4,{steps:6});await fresh.mouse.up()
 assert.notEqual(await svg.getAttribute('viewBox'),camera)
 assert.equal(await fresh.evaluate(()=>window.paintStarsFixture.snapshot()),dragBefore)
 assert.equal(await fresh.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 await fresh.locator('.view.stars').evaluate(e=>e.scrollTop=0)
 await fresh.screenshot({path:join(output,'mobile-en-large.png')})
 report.mobilePurchaseFocusPan=true
 report.errors=errors;assert.deepEqual(errors,[])
 writeFileSync(join(output,'browser.json'),JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report,null,2))
}finally{await browser.close()}
