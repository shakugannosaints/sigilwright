import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const out=fileURLToPath(new URL('../../docs/reviews/2026-10-10/expression-format',import.meta.url))
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true}), results=[]
try {
 for (const locale of ['zh-CN','en-US']) for (const width of [1440,390]) {
  const page=await browser.newPage({viewport:{width,height:width===390?844:1000}}), errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(`${process.env.SIGILWRIGHT_AUDIT_URL??'http://127.0.0.1:4184'}/tests/fixtures/font-size.html`)
  await page.waitForSelector('.app-root')
  await page.evaluate(async({locale,width})=>{
   const {useUI}=await import('/src/ui/store.ts'), {game}=await import('/src/ui/runtime.ts')
   useUI.getState().setSettings({locale,fontScale:width===390?1.5:1,guide:false})
   useUI.getState().openStudio(game.state.designOrder[0])
  },{locale,width})
  await page.waitForSelector('.an-geometry',{state:'attached'})
  if(width===390) await page.locator('[data-sheet="studio"] .m-sheet-tab').first().click()
  await page.waitForTimeout(700)
  await page.waitForFunction(()=>[...document.querySelectorAll('.an-load-row .mono')].some(e=>/^\d+\.\d{2} \/ \d+\.\d{2}$/.test(e.textContent)),{},{timeout:10000})
  const data=await page.evaluate(async()=>{
   const {game}=await import('/src/ui/runtime.ts'),{R}=await import('/src/core/registry/index.ts')
   game.bus.emit('trial:record',{id:R.trials.all()[0].id,score:1.234})
   const peek=document.querySelector('.m-peek-sub')?.textContent
   const load=[...document.querySelectorAll('.an-load-row .mono')].map(e=>e.textContent).find(s=>/^\d+\.\d{2} \/ \d+\.\d{2}$/.test(s))
   const peekBounds=[...document.querySelectorAll('.m-peek > span')].map(e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].map(r=>({x:r.x,right:r.right}))}).flat()
   return {peek,load,peekBounds}
  })
  await page.waitForSelector('.toast-title')
  data.toast=await page.locator('.toast-title').allTextContents()
  assert(data.load, 'Settled load must use two decimal places on both sides')
  if(width===390) assert(data.peek.endsWith(data.load), 'Compact load must match the full analysis')
  assert(data.peekBounds.every(r=>r.x>=0&&r.right<=width),'Summary text must fit the viewport')
  assert(data.toast.some(s=>s.includes('P 1.234')), 'Record toast must preserve shared quality precision')
  assert.deepEqual(errors,[])
  await page.screenshot({path:`${out}/${locale}-${width}.png`,fullPage:true})
  results.push({locale,width,...data,errors}); await page.close()
 }
 writeFileSync(`${out}/browser.json`,JSON.stringify(results,null,2))
 console.log(`Verified ${results.length} locale/viewport combinations`)
} finally {await browser.close()}
