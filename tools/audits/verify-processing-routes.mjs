import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out=resolve('docs/reviews/2026-10-11/processing-routes'), scratch='F:/temp/codex/sigilwright-processing-routes/browser'
await mkdir(out,{recursive:true}); await mkdir(scratch,{recursive:true})
process.env.TEMP=scratch; process.env.TMP=scratch
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
const page=await browser.newPage({viewport:{width:1440,height:1000}}), errors=[], checks=[]
page.setDefaultTimeout(90000)
await page.route('**/favicon.ico',r=>r.fulfill({status:204}))
page.on('pageerror',e=>errors.push(e.message)); page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
const ready=()=>page.waitForFunction(()=>window.inkProcessingFixture?.studio.getState().solveReady&&document.querySelector('[data-processing-overlay]'))
const settle=()=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
const inspect=()=>page.evaluate(async()=>{
  const f=window.inkProcessingFixture,s=f.studio.getState(),{analyzeProcessing}=await import('/src/core/ink/processing.ts')
  const a=analyzeProcessing(s.doc,s.processingRecipe,f.game.ctx()), d=f.game.productionFor().devices.get(s.processingRecipe==='steam'?f.mixer:f.dyer)
  return {name:s.name,speed:a.factor,materialYield:a.yield,stage:a.stage,roles:a.roles,load:a.load,warning:a.warning,
    recipe:s.processingRecipe,capacityPerMinute:d.capacity.mul(60).toNumber(),ratePerMinute:d.rate.mul(60).toNumber(),shapeCount:s.doc.shapes.length}
})
try {
  await page.goto('http://127.0.0.1:3017/tests/fixtures/ink-processing.html?routes=1',{waitUntil:'domcontentloaded'})
  await ready();await settle()
  const keys=await page.locator('[data-case]').evaluateAll(es=>es.map(e=>e.dataset.case))
  for(const key of keys) {
    await page.locator(`[data-case="${key}"]`).click();await ready();await settle()
    const result={key,...await inspect()};assert.ok(result.speed>0&&!result.warning,key)
    await page.locator('.studio-canvas').screenshot({path:resolve(out,`${key}-canvas.png`)})
    if(['route-star','route-flower-center','route-dual-eight','show-collapse'].includes(key)) await page.screenshot({path:resolve(out,`${key}-ui.png`)})
    checks.push(result);console.log(key,result.speed.toFixed(3),result.materialYield.toFixed(3))
  }
  const econ=JSON.parse(await readFile(resolve(out,'results.json'),'utf8'))
  for(const c of checks) {
    const real=econ.cases.find(x=>x.key===c.key)
    assert.ok(Math.abs(c.speed-real.factor)<1e-8,c.key+': native/browser speed')
    assert.ok(Math.abs(c.materialYield-real.materialYield)<1e-8,c.key+': native/browser yield')
    assert.ok(Math.abs(c.ratePerMinute-real.producedIn60Seconds)<1e-6,c.key+': actual rate')
  }
  await page.locator('[data-case="route-flower-center"]').click();await ready()
  for(const stage of [1,2,3]) {
    await page.evaluate(stage=>window.inkProcessingFixture.setStage(stage),stage);await settle()
    const r=await inspect();assert.equal(r.stage,stage)
    assert.equal(await page.locator('[data-processing-yield]').count(),1)
    checks.push({key:'stage-'+stage,...r})
  }
  assert.ok(checks.at(-1).materialYield>checks.at(-2).materialYield)
  await page.getByRole('button',{name:/轮转协同/}).click()
  assert.ok(await page.evaluate(()=>window.inkProcessingFixture.studio.getState().focusShapes.length>0))
  await page.evaluate(()=>window.inkProcessingFixture.ui.getState().setSettings({locale:'en-US'}))
  await settle();assert.equal(await page.getByText('Material yield',{exact:true}).count()>0,true)
  await page.screenshot({path:resolve(out,'english.png')})
  await page.evaluate(()=>window.inkProcessingFixture.ui.getState().setSettings({fontScale:1.5}))
  await settle();await page.locator('[data-processing-yield]').scrollIntoViewIfNeeded()
  assert.ok(await page.locator('[data-processing-yield]').isVisible())
  assert.ok(await page.locator('.processing-panel').evaluate(e=>e.scrollWidth<=e.clientWidth+1))
  await page.screenshot({path:resolve(out,'english-large-font.png')})
  await page.evaluate(()=>window.inkProcessingFixture.ui.getState().setSettings({fontScale:1}))
  await page.evaluate(()=>window.inkProcessingFixture.ui.getState().setSettings({locale:'zh-CN'}));await settle()
  await page.getByRole('button',{name:'查看加工阵 WIKI'}).click()
  await page.locator('#calculation-ink-processing').waitFor({state:'visible'});await settle()
  assert.equal(await page.getByText('研究与构图',{exact:true}).count()>0,true)
  await page.screenshot({path:resolve(out,'wiki.png')})
  await page.evaluate(()=>{window.inkProcessingFixture.load('route-flower-center');window.inkProcessingFixture.ui.getState().setView('blueprint')});await settle()
  assert.ok(await page.locator('[data-device-processing-yield]').count()>0)
  const device=page.locator('.react-flow__node').filter({has:page.locator('[data-device-processing-yield]')}).first()
  await device.dispatchEvent('sw:search-focus',{bubbles:true})
  await page.waitForTimeout(400);await settle()
  assert.ok(await device.evaluate(e=>{const b=e.getBoundingClientRect();return b.x>=0&&b.right<=innerWidth&&b.y>=0&&b.bottom<=innerHeight}))
  await page.screenshot({path:resolve(out,'blueprint.png')})
  await page.evaluate(()=>window.inkProcessingFixture.load('route-flower-center'));await ready()
  await page.setViewportSize({width:390,height:844});await settle()
  assert.ok(await page.locator('.studio-canvas').evaluate(e=>e.clientHeight>250))
  await page.screenshot({path:resolve(out,'mobile.png')})
  await page.locator('[data-sheet="studio"] .m-sheet-tab').click();await settle()
  await page.locator('[data-processing-yield]').scrollIntoViewIfNeeded()
  assert.ok(await page.locator('[data-processing-yield]').isVisible())
  await page.screenshot({path:resolve(out,'mobile-analysis.png')})
  await page.locator('[data-sheet="studio"] .m-sheet-tab').click();await settle()
  assert.deepEqual(errors,[])
  await writeFile(resolve(out,'browser.json'),JSON.stringify({checks,uiChecks:['zh-CN','en-US','150-percent-font','relation-highlight','wiki-link','visible-blueprint-device','mobile-canvas','mobile-analysis'],errors},null,2)+'\n')
  const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
  const groups=[['环域：调整比例',['route-ring-start','route-ring-thin','route-ring-balanced']],['星印：让外部空白参与',['route-star-start','route-star']],['轮转：间距与中央空间',['route-flower-start','route-flower-six','route-flower-center','route-flower-fast']],['调和：配色与完整区域',['route-dual-start','route-dual-six','route-dual-eight']],['失败尝试与反例',['route-ring-layered','route-dual-ring','route-bilateral','show-collapse','show-grid','show-flower-skew']]]
  const sections=groups.map(([title,keys])=>`<section><h2>${title}</h2><div class="grid">${keys.map(key=>{
    const r=checks.find(r=>r.key===key), limited=econ.constrainedCases.find(c=>c.key===key)
    return `<a class="card" href="/tests/fixtures/ink-processing.html?routes=1&amp;case=${key}"><img src="${key}-canvas.png" alt="${esc(r.name)}"><div><h3>${esc(r.name)}</h3><b>速度 ×${r.speed.toFixed(2)}　利用率 ×${r.materialYield.toFixed(2)}</b><span>库存充足 ${r.ratePerMinute.toFixed(2)}/min${limited?' · 原墨受限 '+limited.ratePerMinute.toFixed(2)+'/min':''}</span><span>${r.shapeCount} 个图形 · 负载 ${r.load.toFixed(2)} · 220 点总墨</span></div></a>`
  }).join('')}</div></section>`).join('')
  await writeFile(resolve(out,'gallery.html'),`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>加工阵：沿效率优化构图</title><style>body{margin:0;background:#101423;color:#e8dfce;font:16px/1.65 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1280px;margin:36px auto;padding:0 24px}h1,h2{color:#e8c47a}p{max-width:1000px;color:#b9bac4}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.card{overflow:hidden;background:#191c2c;border:1px solid #343647;border-radius:8px;color:inherit;text-decoration:none}.card img{width:100%;aspect-ratio:1;object-fit:cover;display:block}.card div{padding:12px}.card h3{margin:0 0 6px;font-size:17px}.card b{font:15px monospace;color:#e8c47a}.card span{display:block;color:#b9bac4;font-size:13px}.card:hover{border-color:#e8c47a}a{color:#e8c47a}section{margin-top:30px}@media(max-width:800px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:480px){.grid{grid-template-columns:1fr}}</style></head><body><main><h1>加工阵：追求效率时，构图怎样变化</h1><p>画面均来自游戏绘图界面，点击可编辑与生产。各图使用相同的 220 点总墨、元素供给及成熟承载；加工三项研究、同相与反相已开放，色泽强度 1、覆盖率 0.1。展示构图演变；实际研究按顺序开放作用。</p><p>环域、星印和花阵都能通过具体几何调整提高收益。原墨受限时，利用率仍提高实际产量。两仪扩展为环印也有效，但其视觉仍偏放射轮，需要与花阵、星印一起判断。增加线条并非总有收益，最后一组保留失败尝试。这里只验证有界候选，尚未证明全局最优或完整游玩节奏。</p><p><a href="processing-geometry.txt">几何原稿导入码</a> · <a href="processing-schemes.txt">含染色方案导入码</a> · <a href="README.md">规则、数值与验证说明</a></p>${sections}</main></body></html>\n`)
  await page.setViewportSize({width:1440,height:1000});await page.goto('http://127.0.0.1:3017/docs/reviews/2026-10-11/processing-routes/gallery.html');await page.screenshot({path:resolve(out,'gallery.png'),fullPage:true})
  console.log('Verified',checks.length,'browser comparisons and generated gallery')
}catch(e){await page.screenshot({path:resolve(scratch,'failure.png')}).catch(()=>{});throw e}finally{await browser.close()}
