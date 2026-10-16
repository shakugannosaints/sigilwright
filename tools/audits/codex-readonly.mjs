// Functional reading regression on an isolated fixture; no player saves.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const base=process.argv[2]??'http://127.0.0.1:5190'
const output=process.argv[3]??'F:/temp/codex/sigilwright-codex-readonly-20261016'
mkdirSync(output,{recursive:true})
const scratch=join(output,'browser-temp');mkdirSync(scratch,{recursive:true})
process.env.TMP=scratch;process.env.TEMP=scratch
const browser=await chromium.launch({channel:'msedge',headless:true})
const context=await browser.newContext({viewport:{width:1440,height:1000}})
const page=await context.newPage(),errors=[],checks=[]
page.setDefaultTimeout(20000)
page.on('pageerror',error=>errors.push(error.message))
try {
 await page.goto(base+'/tests/fixtures/font-size.html')
 await page.locator('[data-guide="nav-library"]').waitFor()
 const before=await page.evaluate(async()=>{
  const runtime=await import('/src/ui/runtime.ts')
  runtime.stopLoop();runtime.game.invalidate('stats')
  // Preserve the old sentinel to expose writes from cold readers; initialization
  // or an already-warm context must not conceal the former getter side effect.
  runtime.game.state.life.precisionBest=1
  window.readonlyGame=runtime.game
  return JSON.stringify(runtime.game.state)
 })
 await page.locator('[data-guide="nav-library"]').click()
 await page.locator('.wiki-article').waitFor()
 for(const id of ['orientation','efficiency','law-reference','research-reference','seal','coating']) {
  await page.locator(`[data-wiki-entry="${id}"]`).click()
  await page.locator(`#calculation-${id}`).waitFor()
  const after=await page.evaluate(()=>JSON.stringify(window.readonlyGame.state))
  assert.equal(after,before,'Reading '+id+' changed player state')
  checks.push(id)
 }
 assert.deepEqual(errors,[])
 await page.screenshot({path:join(output,'reading.png')})
 writeFileSync(join(output,'report.json'),JSON.stringify({checks,unchangedState:true,precisionRecord:1,errors},null,2)+'\n')
 console.log(JSON.stringify({checks,unchangedState:true,errors,output}))
} finally {await context.close();await browser.close()}
