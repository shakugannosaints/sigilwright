// Fresh browser contexts only. Store navigation is intercepted; no external writes.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const origin=process.argv[2]??'http://127.0.0.1:3214'
if(!['127.0.0.1','localhost'].includes(new URL(origin).hostname))throw Error('Use a local audit server')
const output=resolve(process.argv[3]??'F:/temp/codex/title-other-games-20261021')
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
const checks=[],errors=[]
const check=(name,value)=>{assert.ok(value,name);checks.push(name)}
try{
  for(const scenario of [
    {name:'desktop',width:1440,height:900},
    {name:'mobile',width:390,height:844},
    {name:'small',width:320,height:568},
    {name:'landscape',width:844,height:390},
    {name:'english-large',width:1280,height:800,en:true,large:true},
  ]){
    const context=await browser.newContext({viewport:{width:scenario.width,height:scenario.height},reducedMotion:'reduce'})
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(({en,large})=>localStorage.setItem('sigilwright.settings.v1',JSON.stringify({locale:en?'en-US':'zh-CN',fontScale:large?1.5:1,reduceMotion:true,music:0,sfx:0})),scenario)
    await page.goto(origin);const trigger=page.getByRole('button',{name:scenario.en?'My other games':'我的其他游戏',exact:true})
    await trigger.waitFor()
    // Let the existing title entrance finish before visual comparisons.
    await page.waitForTimeout(3500)
    check(`${scenario.name}: initially collapsed`,await trigger.getAttribute('aria-expanded')==='false')
    const overlaps=await page.evaluate(()=>{
      const a=document.querySelector('.other-games-trigger').getBoundingClientRect(),b=document.querySelector('.ts-go').getBoundingClientRect()
      return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top
    })
    check(`${scenario.name}: entry leaves the start button clear`,!overlaps)
    await page.screenshot({path:resolve(output,`${scenario.name}-collapsed.png`)})
    await trigger.click()
    const panel=page.getByRole('region',{name:scenario.en?'My other games':'我的其他游戏',exact:true})
    await panel.waitFor()
    const link=panel.getByRole('link'),cover=panel.locator('img')
    await cover.evaluate(img=>img.decode())
    check(`${scenario.name}: local cover loaded`,await cover.evaluate(img=>img.naturalWidth>0&&new URL(img.src).origin===location.origin))
    check(`${scenario.name}: Steam URL and new tab are correct`,await link.getAttribute('href')==='https://store.steampowered.com/app/4746450/'&&await link.getAttribute('target')==='_blank'&&(await link.getAttribute('rel')).includes('noopener'))
    check(`${scenario.name}: panel fits viewport`,await panel.evaluate(el=>{const b=el.getBoundingClientRect();return b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight}))
    check(`${scenario.name}: no horizontal page overflow`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.title-screen').scrollWidth<=document.querySelector('.title-screen').clientWidth))
    await page.screenshot({path:resolve(output,`${scenario.name}-expanded.png`)})
    writeFileSync(resolve(output,`${scenario.name}.txt`),await panel.ariaSnapshot())
    await page.keyboard.press('Escape')
    check(`${scenario.name}: Escape collapses and restores focus`,await trigger.getAttribute('aria-expanded')==='false'&&await trigger.evaluate(el=>el===document.activeElement))
    await trigger.click();await page.locator('.ts-top').click({position:{x:4,y:4}})
    check(`${scenario.name}: outside press collapses`,await trigger.getAttribute('aria-expanded')==='false')
    if(scenario.name==='desktop'){
      await trigger.focus();await page.keyboard.press('Enter');await panel.waitFor()
      check('keyboard: expanding focuses the game link',await link.evaluate(el=>el===document.activeElement))
      await context.route('https://store.steampowered.com/**',route=>route.fulfill({contentType:'text/html',body:'<title>Store navigation fixture</title>'}))
      const opened=page.waitForEvent('popup');await link.click();const store=await opened;await store.waitForLoadState()
      check('store: click opens expected URL without an opener',store.url()==='https://store.steampowered.com/app/4746450/'&&await store.evaluate(()=>window.opener===null));await store.close()
      // Stress only the rendered list, without adding fictional products to code.
      await page.evaluate(()=>{const list=document.querySelector('.other-games-list'),item=list.firstElementChild;for(let i=0;i<7;i++)list.append(item.cloneNode(true))})
      check('future list: additional cards scroll inside bounded panel',await panel.locator('ul').evaluate(el=>el.scrollHeight>el.clientHeight)&&await panel.evaluate(el=>el.getBoundingClientRect().top>=0))
      await page.keyboard.press('Escape');await trigger.click()
      await cover.evaluate(img=>{img.src='/__missing_cover.jpg'})
      await page.waitForFunction(()=>document.querySelector('.other-game-cover img')?.hidden)
      check('cover failure: title and store link stay usable',await link.isVisible()&&(await panel.innerText()).includes('Shift Chess'))
    }
    await context.close()
  }
  check('no uncaught browser errors',errors.length===0)
  writeFileSync(resolve(output,'browser.json'),JSON.stringify({checks,errors},null,2)+'\n')
  console.log(JSON.stringify({passed:checks.length,output}))
}finally{await browser.close()}
