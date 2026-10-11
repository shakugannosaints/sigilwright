/** Native App/Worker acceptance, with in-memory saves and zero pigment stock. */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out=resolve(process.argv[2]??'F:/temp/codex/ink-pacing-v4/browser')
const url=process.env.INK_PACING_URL??'http://127.0.0.1:3022/tests/fixtures/ink-pacing.html'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true})
const errors=[],checks=[],workers=[]
try {
  const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('worker',w=>workers.push(w.url()))
  await page.goto(url,{waitUntil:'networkidle'})
  const ready=async()=> {
    await page.waitForTimeout(100)
    await page.waitForFunction(()=>window.inkPacingFixture?.studio.getState().solveReady)
    await page.locator('[data-processing-factor]').waitFor()
    await page.waitForFunction(()=>document.querySelector('.trial-bar')?.getAttribute('aria-busy')==='false')
  }
  await ready()
  for(const trial of ['yield','speed','compound']) {
    await page.locator(`[data-pacing-trial="${trial}"]`).click();await ready()
    const result=await page.evaluate(()=>{const f=window.inkPacingFixture,r=f.report();return {trial:f.studio.getState().trial,score:r.score,issues:r.issues,rows:r.processing.rows,
      wallet:Object.fromEntries(Object.entries(f.game.state.res).filter(([id])=>id.startsWith('ink.')).map(([id,n])=>[id,n.toString()]))}})
    assert.deepEqual(result.issues,[]);assert.ok(result.score>0)
    const visible=await page.locator('.tr-score .tr-col').first().innerText()
    assert.ok(visible.includes(await page.evaluate(()=>window.inkPacingFixture.scoreText())))
    assert.equal(await page.locator('[data-trial-production] .chip').count(),trial==='compound'?4:1)
    const submit=page.getByRole('button',{name:'提交纪录',exact:true})
    await submit.click()
    await page.waitForFunction(()=>window.inkPacingFixture.game.state.trials[window.inkPacingFixture.studio.getState().trial]>0)
    assert.ok(await submit.isDisabled())
    const after=await page.evaluate(()=>Object.fromEntries(Object.entries(window.inkPacingFixture.game.state.res).filter(([id])=>id.startsWith('ink.')).map(([id,n])=>[id,n.toString()])))
    assert.deepEqual(after,result.wallet)
    checks.push({case:'fixed trial record through actual App and Worker',...result})
  }
  await page.screenshot({path:out+'/desktop-compound.png'})
  await page.locator('[data-guide="ink-controls"]').click()
  assert.ok((await page.locator('.ink-controls').innerText()).includes('虚拟预算剩余'))
  assert.equal(await page.locator('.ink-controls .ink-cost').count(),0)
  checks.push({case:'virtual palette shows budget instead of inventory bill'})
  await page.keyboard.press('Escape')
  const before=await page.evaluate(()=>window.inkPacingFixture.report().score)
  await page.evaluate(()=>{const f=window.inkPacingFixture,s=f.studio.getState(),doc=structuredClone(s.doc);doc.shapes.find(s=>s.ink?.length).ink[0].amounts.steam=(doc.shapes.find(s=>s.ink?.length).ink[0].amounts.steam??0)+1;s.commit(doc)})
  await ready()
  const budgetCheck=await page.evaluate(()=>window.inkPacingFixture.report())
  assert.ok(budgetCheck.issues.some(i=>i.key==='trial.issue.budget'),JSON.stringify(budgetCheck.processing))
  await page.waitForFunction(()=>document.querySelector('.tr-issues')?.textContent.includes('预算'))
  assert.ok(await page.getByRole('button',{name:'提交纪录',exact:true}).isDisabled())
  await page.keyboard.press('Control+z');await ready()
  const restored=await page.evaluate(()=>window.inkPacingFixture.report().score)
  assert.ok(Math.abs(restored-before)<1e-8)
  checks.push({case:'over-budget pigment blocks submission and undo restores score'})
  // Unpainted guides force the background path without changing native work or load.
  await page.evaluate(()=>{const s=window.inkPacingFixture.studio.getState(),d=s.doc; s.commit({...d,nextSeq:d.nextSeq+100,
    shapes:[...d.shapes,...Array.from({length:100},(_,i)=>({id:'trial-guide-'+i,seq:d.nextSeq+i,prim:'circle',p:{cx:2+i*.02,cy:0,r:.001},guide:true}))]})})
  await ready()
  assert.ok(workers.some(url=>url.includes('compute.worker')))
  assert.equal(await page.evaluate(()=>window.inkPacingFixture.report().score),restored)
  assert.ok((await page.locator('.tr-score .tr-col').first().innerText()).includes(await page.evaluate(()=>window.inkPacingFixture.scoreText())))
  checks.push({case:'background Worker preserves pigment scores, matching the native main-thread result'})
  await page.keyboard.press('Control+z');await ready()

  await page.locator('[data-pacing-codex]').click()
  await page.getByRole('button',{name:'试炼',exact:true}).click()
  const cards=page.locator('.cx-tech').filter({hasText:'复合制墨'})
  assert.equal(await cards.count(),1);assert.ok((await cards.innerText()).includes('/min'))
  await page.screenshot({path:out+'/codex-trials.png'})
  checks.push({case:'new trials listed in Codex with processing rate records'})

  await page.evaluate(()=>window.inkPacingFixture.load('t.ink.compound','phase-0.5'));await ready()
  await page.setViewportSize({width:460,height:920});await page.waitForTimeout(350)
  const layout=await page.evaluate(()=> {
    const score=document.querySelector('.tr-score').getBoundingClientRect(),rows=document.querySelector('[data-trial-production]').getBoundingClientRect()
    const canvas=document.querySelector('.studio-stage').getBoundingClientRect()
    return {scoreBottom:score.bottom,rowsTop:rows.top,canvasHeight:canvas.height,overflow:document.documentElement.scrollWidth>innerWidth+1}
  })
  assert.ok(layout.rowsTop>=layout.scoreBottom-1);assert.ok(layout.canvasHeight>100);assert.equal(layout.overflow,false)
  await page.screenshot({path:out+'/mobile-compound.png'})
  checks.push({case:'mobile trial rows remain separate and leave room to draw',...layout})
  assert.deepEqual(errors,[])
  writeFileSync(out+'/browser.json',JSON.stringify({url,checks,errors,workers,scope:'Headless Edge desktop and mobile viewport; actual App/Worker and native records. Does not cover touch hardware or full player pacing.'},null,2)+'\n')
  console.log(JSON.stringify({out,checks:checks.length,errors}))
}finally{await browser.close()}
