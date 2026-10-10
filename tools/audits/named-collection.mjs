import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const out = resolve('docs/reviews/2026-10-10/named-collection')
mkdirSync(out, {recursive: true})
const base = process.env.SIGILWRIGHT_AUDIT_URL ?? 'http://127.0.0.1:5197'
const browser = await chromium.launch({channel:'msedge',headless:true})
const report = []
try {
 for (const locale of ['zh','en']) {
  const page = await browser.newPage({viewport:{width:1440,height:1000}})
  const errors=[];page.on('pageerror', e=>errors.push(e.message))
  await page.goto(`${base}/tests/fixtures/named-collection.html?locale=${locale}`,{waitUntil:'domcontentloaded'})
  await page.locator('.studio-canvas').waitFor();await page.waitForTimeout(500)
  const snapshot=async()=>JSON.parse(await page.locator('[data-fixture="snapshot"]').textContent())
  assert.equal((await snapshot()).discovered,false)
  const box=await page.locator('.studio-canvas').boundingBox()
  const radius=Math.min(box.width,box.height)*.42*.7
  for(const phase of [0,Math.PI/6]) {
   const points=Array.from({length:6},(_,i)=>({x:box.x+box.width/2+radius*Math.cos(i*Math.PI/3+phase),y:box.y+box.height/2-radius*Math.sin(i*Math.PI/3+phase)}))
   for(let i=0;i<6;i++) {
    const a=points[i],b=points[(i+1)%6]
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:5});await page.mouse.up()
   }
  }
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-fixture="snapshot"]').textContent).discovered,null,{timeout:15000})
  const found=await snapshot()
  assert.equal(found.shapes,12);assert.equal(found.collectionEvents,0)
  assert.equal(found.collected,false);assert.equal(found.canCollect,false);assert.deepEqual(found.missing,['hex'])
  await page.locator('[data-observed-named="named.c.twelve"]').waitFor()
  await page.addStyleTag({content:'.fixture-controls {visibility:hidden;}'})
  await page.screenshot({path:`${out}/${locale}-desktop-drawing.png`})
  const notification=page.locator('.toast').filter({hasText:locale==='zh'?'发现图形':'Figure discovered'})
  assert.ok(await notification.count()>0)
  await page.locator('[data-observed-named="named.c.twelve"]').click()
  const card=page.locator('[data-atlas-entry="named:named.c.twelve"]')
  await card.waitFor()
  assert.equal(await card.locator('[data-collect-named]').isDisabled(),true)
  assert.equal(await card.locator('.cx-curio-reward').count(),0)
  assert.equal(await card.locator('.cx-collection-preview').count(),1)
  while(await page.locator('.toast-x').count())await page.locator('.toast-x').first().click()
  await page.screenshot({path:`${out}/${locale}-desktop-discovered.png`})
  await page.setViewportSize({width:390,height:844})
  await page.evaluate(async locale=>{const {useUI}=await import('/src/ui/store.ts');useUI.getState().setSettings({fontScale:1.5,locale:locale==='en'?'en-US':'zh-CN'})},locale)
  await page.waitForTimeout(500)
  assert.equal(await page.locator('html').getAttribute('lang'),locale==='en'?'en-US':'zh-CN')
  await page.evaluate(async()=>{(await import('/src/ui/store.ts')).useUI.getState().focusCodex('named.c.twelve')})
  await page.waitForTimeout(250)
  const targetBox=await card.boundingBox()
  assert.ok(targetBox.x>=-1 && targetBox.x+targetBox.width<=391 && targetBox.y>=0 && targetBox.y+targetBox.height<=844)
  await page.screenshot({path:`${out}/${locale}-mobile-font150-discovered.png`})
  const overflow=await card.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}))
  assert.ok(overflow.scroll<=overflow.client+1)
  await page.addStyleTag({content:'.fixture-controls {visibility:visible;}'})
  await page.locator('[data-fixture="delete-drawing"]').click()
  await page.locator('[data-fixture="unlock-tools"]').click()
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-fixture="snapshot"]').textContent).canCollect)
  const ready=await snapshot()
  assert.equal(ready.shapes,0);assert.equal(ready.designs,0);assert.equal(ready.collected,false);assert.equal(ready.collectionEvents,0)
  assert.equal(await card.locator('[data-collect-named]').isEnabled(),true)
  await page.addStyleTag({content:'.fixture-controls {visibility:hidden;}'})
  const readyBox=await card.boundingBox()
  assert.ok(readyBox.x>=-1 && readyBox.x+readyBox.width<=391 && readyBox.y>=0 && readyBox.y+readyBox.height<=844)
  await page.screenshot({path:`${out}/${locale}-mobile-font150-ready.png`})
  await card.locator('[data-collect-named]').click()
  await page.waitForFunction(()=>JSON.parse(document.querySelector('[data-fixture="snapshot"]').textContent).collected)
  const collected=await snapshot()
  assert.equal(collected.collectionEvents,1);assert.equal(collected.discoveryEvents,1)
  assert.equal(await card.locator('[data-collect-named]').count(),0);assert.equal(await card.locator('.cx-curio-reward').count(),1)
  const receipt=page.locator('.toast').filter({hasText:locale==='zh'?'拾遗已收录':'Curio collected'})
  await receipt.first().waitFor()
  assert.ok(await receipt.count()>0)
  const collectedBox=await card.boundingBox()
  assert.ok(collectedBox.x>=-1 && collectedBox.x+collectedBox.width<=391 && collectedBox.y>=0 && collectedBox.y+collectedBox.height<=844)
  await page.screenshot({path:`${out}/${locale}-mobile-font150-collected.png`})
  assert.deepEqual(errors,[])
  report.push({locale,found,ready,collected,overflow,targetBox,readyBox,collectedBox,errors})
  await page.close()
 }
 writeFileSync(`${out}/browser-results.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))
}finally{await browser.close()}
