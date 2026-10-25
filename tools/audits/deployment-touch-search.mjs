import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium} from 'playwright'
import {silenceBrowserContext} from '../../scripts/browser-test-audio.mjs'

const base=process.argv[2]??'http://127.0.0.1:5202'
const out=path.resolve(process.argv[3]??'F:/temp/codex/sigilwright-deployment-review-568d30c/browser')
await mkdir(out,{recursive:true});process.env.TEMP=process.env.TMP=process.env.TMPDIR=out
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
const checks=[],errors=[],sizes=[[390,844],[844,390]]
const check=(name,ok,detail)=>{assert.ok(ok,`${name}: ${JSON.stringify(detail)}`);checks.push(name)}
let page
try{
  for(const [width,height] of sizes){
    const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,locale:'tr-TR',reducedMotion:'reduce'})
    await silenceBrowserContext(context)
    await context.addInitScript(()=>localStorage.setItem('sigilwright.settings.v1',JSON.stringify({locale:'zh-CN',guide:false,music:0,sfx:0,geometrySound:false,reduceMotion:true,performanceWarnings:false})))
    await context.addInitScript(()=>{
      // Chromium's context locale does not set the engine's default case locale.
      const native=String.prototype.toLocaleLowerCase
      String.prototype.toLocaleLowerCase=function(locales){return native.call(this,locales??'tr')}
    })
    page=await context.newPage();page.on('pageerror',error=>errors.push(error.message))
    await page.goto(base,{waitUntil:'networkidle'})
    await page.getByRole('button',{name:'开始',exact:true}).click();await page.locator('.studio-stage').waitFor()
    await page.evaluate(async()=>{await(await import('/src/ui/runtime.ts')).initializeSaves()})
    await page.waitForFunction(async()=>!(await import('/src/ui/runtime.ts')).saveIsBusy())
    const line=await page.evaluate(async()=>{
      const runtime=await import('/src/ui/runtime.ts'),fixture=await import('/tests/fixtures/mobile-experience.ts'),{t}=await import('/src/i18n/index.ts')
      runtime.stopLoop();fixture.seedMobileExperience();runtime.stopLoop()
      window.deploymentQA=fixture
      fixture.game.markSeen(['help.ley.tools'])
      fixture.useUI.setState({modal:null,toasts:[]});fixture.useUI.getState().setView('ley')
      return t('ley.tool.line')
    })
    await page.locator('.ley-svg').waitFor()
    await page.getByRole('button',{name:line,exact:true}).first().click()
    const box=await page.locator('.ley-svg').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2
    const a={id:1,x:cx-45,y:cy},b={id:2,x:cx+45,y:cy},c={id:3,x:cx,y:cy+30}
    const cdp=await context.newCDPSession(page)
    const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    const view=()=>page.locator('.ley-svg').getAttribute('viewBox')
    const geometry=()=>page.evaluate(()=>JSON.stringify(window.deploymentQA.game.state.ley))
    const before=await geometry(),initial=await view()
    await touch('touchStart',[a]);await touch('touchStart',[a,b])
    a.x-=15;b.x+=15;await touch('touchMove',[a,b])
    await page.waitForFunction(value=>document.querySelector('.ley-svg').getAttribute('viewBox')!==value,initial)
    check(`${width}: two fingers navigate`,true)
    await touch('touchStart',[a,b,c]);const frozen=await view()
    await touch('touchEnd',[b,c]);b.x+=20;c.x-=20;await touch('touchMove',[b,c])
    check(`${width}: changing the pair after a third contact keeps the camera frozen`,await view()===frozen)
    const d={id:4,x:cx,y:cy-30};await touch('touchStart',[b,c,d])
    await touch('touchEnd',[c,d]);await touch('touchEnd',[d]);d.x+=10;await touch('touchMove',[d])
    check(`${width}: partial lifts keep edit input blocked`,await view()===frozen&&await geometry()===before)
    await touch('touchEnd',[])
    const freshA={id:5,x:cx-40,y:cy},freshB={id:6,x:cx+40,y:cy}
    await touch('touchStart',[freshA,freshB]);freshA.x-=20;freshB.x+=20;await touch('touchMove',[freshA,freshB])
    await page.waitForFunction(value=>document.querySelector('.ley-svg').getAttribute('viewBox')!==value,frozen)
    await touch('touchEnd',[])
    check(`${width}: a fresh gesture resumes after all contacts lift`,true)
    check(`${width}: navigation preserves the map document`,await geometry()===before)
    await cdp.detach()
    await page.screenshot({path:path.join(out,`${width}-map.png`)})

    await page.evaluate(()=>{
      window.deploymentQA.useUI.getState().setSettings({locale:'en-US'})
      window.deploymentQA.useUI.getState().setView('library')
    })
    check(`${width}: host casing is simulated with Turkish rules`,await page.evaluate(()=>'SIGIL'.toLocaleLowerCase())==='sıgıl')
    await page.locator('.wiki-search input').fill('INSCRIPTION')
    await page.locator('[data-wiki-result="inscription"]').click()
    await page.locator('#calculation-inscription [data-wiki-search-hit]').waitFor()
    const hits=await page.evaluate(()=>[...(CSS.highlights?.get('wiki-search')??[])].map(range=>range.toString().toLowerCase()))
    check(`${width}: local results and source highlights use the same casing`,hits.some(text=>text.includes('inscription')),hits)
    await page.keyboard.press('Control+f');await page.locator('.page-search input').fill('INSCRIPTION')
    const global=page.locator('.page-search-result').filter({hasText:'Inscription'}).first()
    await global.click();await page.locator('[data-wiki-search-hit]').waitFor()
    check(`${width}: global search reaches a matching passage`,(await page.locator('[data-wiki-search-hit]').innerText()).toLowerCase().includes('inscription'))
    check(`${width}: searching keeps reference solutions concealed`,await page.locator('.wiki-code,[data-wiki-diagram]').count()===0)
    await page.screenshot({path:path.join(out,`${width}-search.png`)})
    await context.close()
  }
  check('no uncaught page exceptions',errors.length===0,errors)
}catch(error){await page?.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});throw error}
finally{await writeFile(path.join(out,'results.json'),JSON.stringify({realDevices:0,engine:'Edge Chromium',sizes,checks,errors},null,2));await browser.close()}
console.log(JSON.stringify({checks:checks.length,errors,out}))
