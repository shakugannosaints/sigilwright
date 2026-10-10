import { chromium } from 'playwright'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-11/processing-designs'), scratch = 'F:/temp/codex/sigilwright-processing-designs/browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [], checks = []
page.setDefaultTimeout(90000)
await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }))
page.on('pageerror', e=>errors.push(e.message)); page.on('console', e=>{ if(e.type()==='error')errors.push(e.text()) })
const ready = () => page.waitForFunction(() => window.inkProcessingFixture?.studio.getState().solveReady && document.querySelector('[data-processing-overlay]'))
const settle = () => page.evaluate(async()=>{ await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))) })
const keys = ['show-single','show-rings','show-quatrefoil','show-flower','show-star','show-steam','show-steam-flat','show-flower-bare','show-flower-skew','show-collapse','show-grid','show-bilateral','show-bilateral-flat']
try {
  await page.goto(process.env.SW_DESIGNS_QA_URL ?? 'http://127.0.0.1:3017/tests/fixtures/ink-processing.html?showcase=1', { waitUntil:'domcontentloaded' })
  await ready(); await settle(); console.log('Showcase ready')
  for(const key of keys) {
    await page.locator(`[data-case="${key}"]`).click(); await ready(); await settle()
    const result = await page.evaluate(async key=>{
      const f=window.inkProcessingFixture, s=f.studio.getState(), { analyzeProcessing }=await import('/src/core/ink/processing.ts')
      const a=analyzeProcessing(s.doc,s.processingRecipe,f.game.ctx()), status=f.game.productionFor().devices.get(s.processingRecipe==='steam'?f.mixer:f.dyer)
      return { key,name:s.name,factor:a.factor,recipe:s.processingRecipe,load:a.load,eta:a.eta,regions:a.geometry.regions.length,
        shapeCount:s.doc.shapes.length,capacityPerMinute:status.capacity.mul(60).toNumber(),ratePerMinute:status.rate.mul(60).toNumber() }
    },key)
    assert.ok(result.factor>0 && result.eta===1)
    await page.locator('.studio-canvas').screenshot({path:resolve(out,`${key}-canvas.png`)})
    if(['show-flower','show-star','show-steam','show-collapse','show-bilateral'].includes(key)) await page.screenshot({path:resolve(out,`${key}-ui.png`)})
    checks.push(result);console.log(key,result.factor.toFixed(3))
  }
  const economic=JSON.parse(await readFile(resolve(out,'results.json'),'utf8'))
  for(const row of checks) {
    const real=economic.cases.find(c=>c.key===row.key)
    assert.ok(Math.abs(row.factor-real.factor)<1e-8, `${row.key}: browser and settlement efficiency`)
    assert.ok(Math.abs(row.ratePerMinute-real.producedIn60Seconds)<1e-6, `${row.key}: browser actual rate`)
  }
  await page.locator('[data-case="show-collapse"]').click(); await ready()
  await page.getByRole('button',{name:/对置/}).click()
  assert.ok(await page.evaluate(()=>window.inkProcessingFixture.studio.getState().focusShapes.length>0))
  checks.push({key:'actual source highlighting on dense-circle counterexample'})
  await page.locator('[data-case="show-flower"]').click(); await ready()
  await page.setViewportSize({width:390,height:844});await settle()
  await page.locator('[data-case="show-collapse"]').click();await ready();await settle()
  assert.ok(await page.locator('[data-case="show-collapse"]').isVisible())
  assert.ok(await page.locator('.studio-canvas').evaluate(el=>el.clientHeight>250))
  checks.push({key:'mobile horizontal controls reach counterexample; canvas retains height'})
  await page.screenshot({path:resolve(out,'mobile.png')})
  assert.deepEqual(errors,[])
  await writeFile(resolve(out,'browser.json'),JSON.stringify({checks,errors},null,2)+'\n')
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
  const galleryOrder=['show-flower','show-quatrefoil','show-star','show-rings','show-steam','show-collapse','show-bilateral','show-bilateral-flat','show-steam-flat','show-grid','show-flower-bare','show-flower-skew','show-single']
  const cards=galleryOrder.map(key=>checks.find(r=>r.key===key)).map(r=>`<a class="card" href="/tests/fixtures/ink-processing.html?showcase=1&amp;case=${r.key}"><img src="${r.key}-canvas.png" alt="${escape(r.name)}"><div><h2>${escape(r.name)}</h2><b>×${r.factor.toFixed(3)}</b><span>${r.ratePerMinute.toFixed(2)} 点/min · ${r.shapeCount} 个图形</span></div></a>`).join('\n')
  await writeFile(resolve(out,'gallery.html'),`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>加工阵方案核验</title><style>body{margin:0;background:#101423;color:#e8dfce;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1200px;margin:40px auto;padding:0 24px}h1{margin:0;font-size:28px;color:#e8c47a}p{max-width:900px;color:#b9bac4}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.card{overflow:hidden;background:#191c2c;border:1px solid #343647;border-radius:8px;color:inherit;text-decoration:none}.card img{width:100%;aspect-ratio:1;object-fit:cover;background:#111523;display:block}.card div{padding:14px}.card h2{margin:0 0 8px;font-size:17px}.card b{font:26px monospace;color:#e8c47a}.card span{display:block;color:#b9bac4;font-size:14px}.card:hover{border-color:#e8c47a}@media(max-width:800px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:480px){.grid{grid-template-columns:1fr}}</style></head><body><main><h1>加工阵方案与反例</h1><p>全部画面来自游戏原生绘图界面。点击任意图形进入可编辑、可实际生产的测试实例。染色案例固定花费 220 点总墨；无墨案例为独立对照。普通研究全开；同相、反相配色已研究，覆盖率 0.1、颜色强度 1，使用同一毕业元素流且原料库存充足。产速不是完整流程耗时。</p><p>目前可画出有效的魔法阵，但效率目标尚未完全成立：密集大圆比六瓣星莲更强；此次尝试的双色花纹未胜过同构同色。是否好看由实际画面判断，没有用自动分数代替审美。</p><div class="grid">${cards}</div></main></body></html>\n`)
  console.log('Verified',checks.length,'browser checks and generated gallery')
}catch(e){await page.screenshot({path:resolve(scratch,'failure.png')}).catch(()=>{});console.error(errors);throw e}finally{await browser.close()}
