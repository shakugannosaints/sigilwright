import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const out=resolve('docs/reviews/2026-10-11/ink-production-blueprint')
const scratch='F:/temp/codex/sigilwright-ink-blueprint/browser'
await mkdir(out,{recursive:true});await mkdir(scratch,{recursive:true})
process.env.TEMP=scratch;process.env.TMP=scratch
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
const page=await browser.newPage({viewport:{width:2300,height:1400}}),errors=[]
page.setDefaultTimeout(45000)
page.on('pageerror',e=>errors.push(e.message))
page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1,Math.abs(a),Math.abs(b))*1e-8,`${a} != ${b}`)
try{
 await page.goto(process.env.SW_INK_BLUEPRINT_URL??'http://ink-production-demo.localhost:3023/tests/fixtures/ink-production-blueprint.html',{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>window.inkProductionFixture&&document.querySelector('[data-device-processing-factor]'))
 await page.evaluate(async()=>{await document.fonts.ready})
 const ample={},supply={},natural={}
 for(const kind of ['builtin','spiral','flower']){
  const cases=await page.evaluate(kind=>{
   const f=window.inkProductionFixture
   f.setDrawing(kind)
   return Object.fromEntries(['ample','supply','natural'].map(mode=>{f.materials(mode);return[mode,f.report()]}))
  },kind)
  ample[kind]=cases.ample;supply[kind]=cases.supply;natural[kind]=cases.natural
  const a=cases.ample,b=cases.supply,c=cases.natural
  assert.ok(a.fire.rate>0&&a.water.rate>0&&a.steam.rate>0)
  near(a.fire.rate,a.fire.capacity);near(a.steam.rate,a.steam.capacity)
  near(a.net['ink.raw'],a.raw.rate-a.fire.rate/a.fire.Y-a.water.rate/a.water.Y)
  near(a.net['ink.fire'],a.fire.rate-a.steam.rate/(2*a.steam.Y))
  near(a.net['ink.water'],a.water.rate-a.steam.rate/(2*a.steam.Y))
  near(b.net['ink.raw'],0);near(c.net['ink.raw'],0)
  assert.equal(b.fire.limitedBy,'ink.raw');assert.equal(c.fire.limitedBy,'ink.raw')
  near(c.raw.rate,.01)
  assert.equal(c.fire.feed,a.fire.feed)
  assert.equal(c.water.feed,a.water.feed)
  assert.ok(b.fire.rate<a.fire.rate&&c.fire.rate<b.fire.rate)
  console.log(kind,'ample',a.fire.rate.toFixed(4),'supply',b.fire.rate.toFixed(4),'natural',c.fire.rate.toFixed(6))
 }
 assert.equal(ample.builtin.fire.E,1);assert.equal(ample.builtin.fire.Y,1)
 near(ample.spiral.fire.rate/ample.builtin.fire.rate,ample.spiral.fire.E)
 near(ample.flower.fire.rate/ample.builtin.fire.rate,ample.flower.fire.E)
 assert.equal(ample.spiral.fire.feed,ample.flower.fire.feed)
 assert.ok(ample.spiral.fire.rate>ample.flower.fire.rate)
 assert.ok(ample.flower.fire.Y>ample.spiral.fire.Y)
 assert.ok(supply.flower.fire.rate>supply.spiral.fire.rate)
 await page.evaluate(()=>{const f=window.inkProductionFixture;f.setDrawing('spiral');f.materials('ample')})
 await page.locator('[data-demo-focus="overview"]').click()
 await page.waitForTimeout(500)
 const framing=await page.locator('.react-flow__node').evaluateAll(nodes=>nodes.map(node=>{
  const r=node.getBoundingClientRect();return{id:node.dataset.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom}
 }))
 assert.equal(framing.length,8)
 for(const r of framing)assert.ok(r.left>=26&&r.right<=2300-26&&r.top>=250&&r.bottom<=1400,JSON.stringify(r))
 await page.screenshot({path:resolve(out,'blueprint.png')})
 for(const name of ['炎墨','汽墨']){
  await page.locator(`[data-demo-focus="${name}"]`).click();await page.waitForTimeout(400)
  const nodeId=await page.evaluate(name=>window.inkProductionFixture.ids[name==='炎墨'?'fire':'mixer'],name)
  const node=page.locator(`[data-id="${nodeId}"]`)
  assert.ok((await node.innerText()).includes('加工速度'))
  assert.ok((await node.innerText()).includes('原料利用率'))
  await node.screenshot({path:resolve(out,name==='炎墨'?'fire-device.png':'steam-device.png')})
 }
 const roundtrip=await page.evaluate(async()=>{
  const f=window.inkProductionFixture
  f.materials('ample')
  const code=f.export(),{Game}=await import('/src/core/economy/game.ts'),{importSave}=await import('/src/core/save/save.ts')
  const restored=new Game(importSave(code)),p=restored.productionFor(),r=f.report()
  return{code,current:r,restored:Object.fromEntries(['raw','fire','water','mixer'].map(key=>{
   const s=p.devices.get(f.ids[key]);return[key==='mixer'?'steam':key,{E:s.processingFactor??1,Y:s.processingYield??1,rate:s.rate.mul(60).toNumber()}]
  })),nodes:restored.state.blueprint.nodes.length,links:restored.state.blueprint.links.length}
 })
 assert.equal(roundtrip.nodes,8);assert.equal(roundtrip.links,7)
 for(const key of ['raw','fire','water','steam'])for(const value of ['E','Y','rate'])near(roundtrip.current[key][value],roundtrip.restored[key][value])
 await writeFile(resolve(out,'demo-save.txt'),roundtrip.code+'\n')
 delete roundtrip.code
 await page.setViewportSize({width:1100,height:920})
 await page.locator('[data-demo-focus="炎墨"]').click();await page.waitForTimeout(400)
 const fireId=await page.evaluate(()=>window.inkProductionFixture.ids.fire)
 const bounds=await page.locator(`[data-id="${fireId}"]`).boundingBox()
 assert.ok(bounds.x>=26&&bounds.x+bounds.width<=1074&&bounds.y>=260&&bounds.y+bounds.height<=920)
 await page.screenshot({path:resolve(out,'sidebar-fire.png')})
 assert.deepEqual(errors,[])
 await writeFile(resolve(out,'verification.json'),JSON.stringify({ample,supply,natural,framing,roundtrip,sidebar:bounds,errors},null,2)+'\n')
 console.log('Verified native flow, speed, material bills, depletion, SW1 round trip and framing')
}catch(e){await page.screenshot({path:resolve(scratch,'failure.png')}).catch(()=>{});console.error(errors);throw e}
finally{await browser.close()}
