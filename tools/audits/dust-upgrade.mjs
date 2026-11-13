/** Check the player's upgrade button on an isolated, silent mobile fixture. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from 'playwright'
import {silenceBrowserContext} from '../../scripts/browser-test-audio.mjs'
const base=process.argv[2]??'http://127.0.0.1:3224',out=path.resolve(process.argv[3]??'F:/temp/codex/dust-upgrade-20261113')
await mkdir(out,{recursive:true});process.env.TEMP=process.env.TMP=process.env.TMPDIR=out
const words=JSON.parse(await readFile('src/i18n/zh-CN.json','utf8'))
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  await silenceBrowserContext(context)
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'/tests/fixtures/mobile-upgrades-trial.html',{waitUntil:'domcontentloaded',timeout:60000})
  const before=await page.evaluate(async()=>{
    const {game}=await import('/src/ui/runtime.ts'),{useUI}=await import('/src/ui/store.ts')
    useUI.getState().setSettings({buyQty:1})
    game.state.res.dust=game.upgradeCost('u.dust');game.bus.emit('change',undefined)
    window.dustUpgradeBefore=game.stats.getD('ampT.mul')
    return {level:game.state.upgrades['u.dust']??0,multiplier:window.dustUpgradeBefore.toString(),dust:game.state.res.dust.toString()}
  })
  await page.locator('.bp-upgrades .panel-title').getByRole('button',{name:words['up.tab.element'],exact:true}).tap()
  const row=page.locator('[data-guide="upg-u.dust"]'),oldLabel=await row.locator('.up-eff').innerText()
  await row.locator('.up-cost').tap()
  await page.waitForFunction(()=>document.querySelector('[data-guide="upg-u.dust"] .up-lv').textContent.includes('1'))
  const after=await page.evaluate(async()=>{const {game}=await import('/src/ui/runtime.ts');return {
    level:game.state.upgrades['u.dust'],multiplier:game.stats.getD('ampT.mul').toString(),dust:game.state.res.dust.toString(),
    ratio:game.stats.getD('ampT.mul').div(window.dustUpgradeBefore).toNumber()}})
  assert.equal(after.level,before.level+1);assert.equal(after.dust,'0');assert.ok(Math.abs(after.ratio-1.15)<1e-10)
  assert.notEqual(await row.locator('.up-eff').innerText(),oldLabel);assert.deepEqual(errors,[])
  await page.screenshot({path:path.join(out,'purchase.png')})
  await writeFile(path.join(out,'browser.json'),JSON.stringify({browser:browser.version(),before,after,errors,passed:true},null,2)+'\n')
  console.log(JSON.stringify({before,after,passed:true}))
}finally{await browser.close()}
