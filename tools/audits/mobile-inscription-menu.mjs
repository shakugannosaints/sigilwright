/** Inscription popover containment and touch editing on isolated late-game states. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium,webkit} from 'playwright'
import {silenceBrowserContext} from '../../scripts/browser-test-audio.mjs'

const base=process.argv[2]??'http://127.0.0.1:3224',out=path.resolve(process.argv[3]??'F:/temp/codex/mobile-inscription-menu')
const engine=process.env.MOBILE_ENGINE??'chromium',baseline=process.env.INSCRIPTION_BASELINE==='1'
await mkdir(out,{recursive:true});process.env.TEMP=process.env.TMP=process.env.TMPDIR=out
const words={zh:JSON.parse(await readFile('src/i18n/zh-CN.json','utf8')),en:JSON.parse(await readFile('src/i18n/en-US.json','utf8'))}
const browser=engine==='webkit'?await webkit.launch({headless:true}):await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
const report={engine,browser:browser.version(),baseline,checks:[],layouts:[],errors:[]}
let currentPage
const check=(name,value)=>{assert.ok(value,name);report.checks.push(name)}
const bounds=page=>page.locator('.ins-pop').evaluate(el=>{
  const menu=el.closest('.studio-more-body')??el,p=el.getBoundingClientRect(),palette=el.querySelector('.ins-palette').getBoundingClientRect()
  return {panelHeight:p.height,panelBottom:p.bottom,paletteBottom:palette.bottom,panelWidth:el.clientWidth,panelScrollWidth:el.scrollWidth,panelScrollHeight:el.scrollHeight,menuWidth:menu.clientWidth,menuScrollWidth:menu.scrollWidth,menuHeight:menu.clientHeight,menuScrollHeight:menu.scrollHeight,childrenContained:[...el.children].every(c=>{const r=c.getBoundingClientRect();return r.top>=p.top&&r.bottom<=p.bottom+1&&r.left>=p.left&&r.right<=p.right+1})}
})
try{
  const matrix=baseline?[[390,844,'zh',1,true]]:[[320,568,'zh',1,true],[390,844,'zh',1.5,true],[430,932,'en',1,true],[844,390,'zh',1,true],[820,1180,'en',1.5,true],[320,568,'en',1.5,true],[1440,900,'zh',1,false]]
  for(const [width,height,language,scale,touch] of matrix){
    if(process.env.INSCRIPTION_WIDTH&&width!==Number(process.env.INSCRIPTION_WIDTH))continue
    const context=await browser.newContext({viewport:{width,height},screen:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
    await silenceBrowserContext(context)
    const page=await context.newPage();currentPage=page;page.on('pageerror',e=>report.errors.push(e.message))
    const w=words[language],label=`${width}/${height}/${language}/${scale}`
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});await page.getByRole('button',{name:'开始',exact:true}).click();await page.locator('.studio-stage').waitFor()
    await page.evaluate(async({language,scale})=>{
      window.insQA=await import('/tests/fixtures/mobile-experience.ts');window.insQA.seedMobileExperience()
      window.insQA.useUI.getState().openStudio(undefined);window.insQA.useStudio.getState().load(undefined)
      window.insQA.useStudio.getState().set({solveEnabled:false})
      window.insQA.useUI.getState().setSettings({locale:language==='en'?'en-US':'zh-CN',fontScale:scale,guide:false,reduceMotion:true})
    },{language,scale})
    await page.waitForFunction(()=>window.insQA.useStudio.getState().doc.shapes.length===0&&window.insQA.useUI.getState().studioDesign===undefined)
    const click=locator=>touch?locator.tap():locator.click()
    if(touch)await click(page.locator('.studio-more > summary'))
    await click(page.locator('[data-guide=inscription]'))
    const pop=page.locator('.ins-pop'),input=pop.locator('.ins-input'),paletteToggle=pop.getByRole('button',{name:w['ins.palette'],exact:true})
    await input.fill('ABCDEFGHIKLM');await input.press('Enter');await click(paletteToggle)
    const layout=await bounds(page);report.layouts.push({label,...layout})
    await page.screenshot({path:path.join(out,`${width}-${language}-expanded.png`)})
    if(baseline){check('Reported overflow reproduced',layout.paletteBottom>layout.panelBottom+1||layout.panelScrollHeight>layout.panelHeight+1);await context.close();continue}
    check(label+': all content stays inside inscription background',layout.childrenContained&&layout.panelScrollHeight<=layout.panelHeight+1)
    check(label+': no horizontal overflow',layout.panelScrollWidth<=layout.panelWidth&&layout.menuScrollWidth<=layout.menuWidth)
    if(touch){
      const menu=await page.locator('.studio-more-body').boundingBox()
      check(label+': menu stays inside visible screen',menu.y>=0&&menu.y+menu.height<=height-7)
      check(label+': one outer scrolling surface',layout.menuScrollHeight>layout.menuHeight&&await pop.evaluate(el=>getComputedStyle(el).overflowY!=='auto'))
      check(label+': touch roots at least 44px',await pop.locator('.ins-pal-btn').evaluateAll(nodes=>nodes.every(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44})))
      check(label+': input at least 16px',await input.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16))
    }
    const glyph=pop.locator('.ins-pal-row button').first(),text=await input.inputValue()
    await glyph.scrollIntoViewIfNeeded();await click(glyph)
    check(label+': glyph tap appends to current text',(await input.inputValue()).length===text.length+1)
    const double=pop.getByRole('button',{name:w['ins.layout.double'],exact:true});await double.scrollIntoViewIfNeeded();await click(double)
    check(label+': layout control reachable',await page.evaluate(()=>window.insQA.useStudio.getState().doc.ins.layout==='double'))
    const range=pop.locator('input[type=range]').first();await range.scrollIntoViewIfNeeded()
    const r=await range.boundingBox()
    if(touch)await page.touchscreen.tap(r.x+r.width*.75,r.y+r.height/2);else await page.mouse.click(r.x+r.width*.75,r.y+r.height/2)
    check(label+': calibration slider reachable',await page.evaluate(()=>window.insQA.useStudio.getState().doc.ins.start>30))
    await page.screenshot({path:path.join(out,`${width}-${language}-calibration.png`)})
    await paletteToggle.scrollIntoViewIfNeeded();await click(paletteToggle)
    check(label+': palette collapses without stale overflow',await pop.locator('.ins-pal-btn').count()===0&&await pop.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight+1))
    if(touch){
      await page.evaluate(()=>{
        window.insTouchEvents=[]
        for(const type of ['pointerdown','pointerup','pointerleave','click','focusin','focusout'])document.addEventListener(type,e=>{
          const target=e.target
          if(!(target instanceof Element)||!target.closest('.studio-more'))return
          window.insTouchEvents.push({type,pointer:e.pointerType,target:target.className,text:target.textContent.slice(0,60),height:visualViewport.height,scroll:document.querySelector('.studio-more-body').scrollTop})
        },true)
      })
      await input.scrollIntoViewIfNeeded();await input.focus()
      await page.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>320});Object.defineProperty(visualViewport,'offsetTop',{configurable:true,get:()=>30});visualViewport.dispatchEvent(new Event('resize'))})
      await input.scrollIntoViewIfNeeded();await page.waitForTimeout(80)
      const menu=await page.locator('.studio-more-body').boundingBox(),field=await input.boundingBox()
      check(label+': keyboard keeps menu and input reachable',menu.y>=30&&menu.y+menu.height<=350&&field.y>=30&&field.y+field.height<=350)
      await input.fill('A'.repeat(100));await input.press('Enter')
      await click(paletteToggle);const long=await bounds(page)
      check(label+': long glyph strip remains contained',long.childrenContained&&long.panelScrollWidth<=long.panelWidth&&long.menuScrollWidth<=long.menuWidth)
      await page.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'))})
    }
    const erase=pop.getByRole('button',{name:w['ins.clear'],exact:true});await erase.scrollIntoViewIfNeeded();await click(erase)
    check(label+': erase is reachable and removes inscription',await page.evaluate(()=>!window.insQA.useStudio.getState().doc.ins))
    await context.close()
  }
  check('No unhandled browser errors',report.errors.length===0)
}catch(error){
  if(currentPage&&!currentPage.isClosed()){
    await currentPage.screenshot({path:path.join(out,'failure.png')}).catch(()=>{})
    report.failure=await currentPage.evaluate(()=>({events:window.insTouchEvents,body:document.querySelector('.studio-more-body')?.innerText})).catch(()=>({}))
  }
  throw error
}finally{await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await browser.close()}
console.log(JSON.stringify({engine,checks:report.checks.length,errors:report.errors,baseline},null,2))
