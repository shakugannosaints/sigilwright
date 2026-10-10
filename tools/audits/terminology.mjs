import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'
const out = fileURLToPath(new URL('../../docs/reviews/2026-10-10/terminology-second', import.meta.url))
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({channel:'msedge',headless:true})
const results=[]
for (const [locale,width,height,fontScale] of [['zh-CN',1440,1000,1],['en-US',1440,1000,1],['zh-CN',390,844,1.5],['en-US',390,844,1.5]]) {
 const page=await browser.newPage({viewport:{width,height}})
 const errors=[]; page.on('pageerror',e=>errors.push(e.message))
 await page.goto(`${process.env.SIGILWRIGHT_AUDIT_URL ?? 'http://127.0.0.1:4184'}/tests/fixtures/font-size.html`)
 await page.waitForSelector('.app-root')
 await page.evaluate(async ({locale,fontScale})=>{
  const {useUI}=await import('/src/ui/store.ts'); useUI.getState().setSettings({locale,fontScale}); useUI.setState({view:'stars'})
 },{locale,fontScale})
 await page.waitForTimeout(600)
 const data=await page.evaluate(async ()=>{
  const {GLOSSARY}=await import('/src/ui/kit/glossary.ts')
  const tabs=[...document.querySelectorAll('.st-skies button')].map(e=>({text:e.textContent, x:e.getBoundingClientRect().x,right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width,scroll:e.scrollWidth,client:e.clientWidth}))
  const title=document.querySelector('.st-title'); const range=document.createRange(); range.selectNodeContents(title)
  return {tabs,titleBounds:[...range.getClientRects()].map(r=>({x:r.x,right:r.right})),names:Object.fromEntries(GLOSSARY.filter(e=>['design','rule','chart','workshop','slot'].includes(e.id)).map(e=>[e.id,e.name])),viewport:innerWidth,scroll:document.documentElement.scrollWidth}
 })
 await page.screenshot({path:`${out}/${locale}-${width}.png`,fullPage:true})
 await page.evaluate(async()=>{const {useUI}=await import('/src/ui/store.ts');useUI.setState({view:'codex'})})
 await page.locator('.cx-tabs button').filter({hasText:locale==='zh-CN'?'计算方法':'Calculations'}).click()
 const term=page.locator('.calculation-text .glossary-term').filter({hasText:locale==='zh-CN'?'几何品质':/geometric quality/i}).first()
 await term.focus(); await term.press('Enter'); await page.waitForSelector('.tip-title')
 data.tooltip=await page.locator('.tip-title').allTextContents()
 await page.screenshot({path:`${out}/glossary-${locale}-${width}.png`,fullPage:true})
 assert.deepEqual(data.names,locale==='zh-CN'?{design:'阵图',workshop:'工坊',slot:'阵位',rule:'阵律',chart:'星图'}:{design:'Design',workshop:'Workshop',slot:'Sigil slots',rule:'Law',chart:'Star Chart'})
 assert.deepEqual(data.tooltip,[locale==='zh-CN'?'几何品质':'Geometric quality'])
 assert(data.tabs.every(t=>t.x>=0 && t.right<=width && t.scroll<=t.client+1))
 assert(data.titleBounds.every(r=>r.x>=0 && r.right<=width))
 assert.equal(data.scroll,width); assert.deepEqual(errors,[])
 results.push({locale,width,fontScale,...data,errors}); await page.close()
}
writeFileSync(`${out}/browser.json`,JSON.stringify(results,null,2))
console.log(`Verified ${results.length} locale/viewport combinations; evidence: ${out}`); await browser.close()
