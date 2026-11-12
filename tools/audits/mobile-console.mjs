/** Isolated mobile command input, viewport/keyboard and execution regression. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {chromium,webkit} from 'playwright'
import {silenceBrowserContext} from '../../scripts/browser-test-audio.mjs'
const base=process.argv[2]??'http://127.0.0.1:3224',out=path.resolve(process.argv[3]??'F:/temp/codex/mobile-console-20261112')
const engine=process.env.MOBILE_ENGINE??'chromium'
await mkdir(out,{recursive:true});process.env.TEMP=process.env.TMP=process.env.TMPDIR=out
const words={zh:JSON.parse(await readFile('src/i18n/zh-CN.json','utf8')),en:JSON.parse(await readFile('src/i18n/en-US.json','utf8'))}
const browser=engine==='webkit'?await webkit.launch({headless:true}):await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
const report={engine,browser:browser.version(),checks:[],errors:[],layouts:[]}
let currentPage
const check=(name,value)=>{assert.ok(value,name);report.checks.push(name)}
const count=page=>page.evaluate(()=>window.consoleQA.useStudio.getState().doc.shapes.length)
const waitCount=async(page,n)=>{await page.waitForFunction(n=>window.consoleQA.useStudio.getState().doc.shapes.length===n,n)}
async function setup(width,height,language='zh',scale=1,touch=true){
  const context=await browser.newContext({viewport:{width,height},screen:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
  await silenceBrowserContext(context)
  const page=await context.newPage();currentPage=page;page.on('pageerror',e=>report.errors.push(e.message))
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.getByRole('button',{name:'开始',exact:true}).click();await page.locator('.studio-stage').waitFor()
  await page.evaluate(async({language,scale})=>{
    window.consoleQA=await import('/tests/fixtures/mobile-experience.ts')
    window.consoleQA.seedMobileExperience()
    window.consoleQA.useUI.getState().openStudio(undefined)
    window.consoleQA.useStudio.getState().load(undefined)
    window.consoleQA.useStudio.getState().set({solveEnabled:false})
    window.consoleQA.useUI.getState().setSettings({locale:language==='en'?'en-US':'zh-CN',fontScale:scale,guide:false,reduceMotion:true})
  },{language,scale})
  await page.waitForFunction(()=>window.consoleQA.useStudio.getState().doc.shapes.length===0&&window.consoleQA.useUI.getState().studioDesign===undefined)
  return {context,page,w:words[language]}
}
async function open(page){await page.locator('.studio-more > summary').tap();await page.locator('[data-studio-action=commands]').tap();await page.locator('.mobile-command-dialog[open]').waitFor()}
try {
  for(const [width,height,language,scale]of [[320,568,'zh',1],[390,844,'zh',1.5],[430,932,'en',1],[844,390,'zh',1],[820,1180,'en',1.5],[320,568,'en',1.5]]){
    const {context,page,w}=await setup(width,height,language,scale),label=`${width}/${height}/${language}/${scale}`
    check(label+': mobile editor enabled',await page.locator('html').evaluate(el=>el.classList.contains('is-mobile')))
    await page.locator('.studio-more > summary').tap()
    check(label+': named menu entry reachable',await page.locator('[data-studio-action=commands]').isVisible())
    await page.locator('[data-studio-action=commands]').tap()
    const dialog=page.locator('.mobile-command-dialog'),field=dialog.getByRole('textbox'),run=dialog.getByRole('button',{name:w['studio.cmd.run'],exact:true})
    await dialog.waitFor({state:'visible'})
    check(label+': menu closes when editor opens',!await page.locator('.studio-more').evaluate(el=>el.open))
    const layout=await dialog.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,font:getComputedStyle(el.querySelector('textarea')).fontSize}))
    report.layouts.push({label,...layout})
    check(label+': no horizontal overflow',layout.scroll<=layout.width&&layout.width<=width)
    check(label+': panel fits visible screen',layout.top>=0&&layout.bottom<=height)
    check(label+': input at least 16px',parseFloat(layout.font)>=16)
    check(label+': opens without focusing the keyboard',await dialog.evaluate(el=>document.activeElement===el))
    check(label+': controls have 44px touch targets',await dialog.evaluate(el=>[...el.querySelectorAll('button,select')].filter(n=>n.getClientRects().length).every(n=>{const r=n.getBoundingClientRect();return r.width>=44&&r.height>=44})))
    await field.fill('circle r=0.2');await field.press('Enter')
    check(label+': mobile Enter adds a line',await field.inputValue()==='circle r=0.2\n'&&await count(page)===0)
    await field.fill('circle r=0.2\ntri r=0.3')
    await field.evaluate(el=>el.setSelectionRange(el.value.indexOf('tri'),el.value.length))
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=> 'circle r=0.4'}}))
    await dialog.getByRole('button',{name:w['wiki.ui.paste'],exact:true}).tap()
    await page.waitForFunction(()=>document.querySelector('.mobile-command-input').value==='circle r=0.2\ncircle r=0.4',null,{timeout:3000})
    check(label+': paste replaces selected text',await field.inputValue()==='circle r=0.2\ncircle r=0.4')
    await page.screenshot({path:path.join(out,`${width}-${language}-editor.png`)})
    await run.tap();await waitCount(page,2)
    check(label+': batch commits exactly two commands',await field.inputValue()==='')
    await field.fill('circle r=0.3\ninvalid_command\ncircle r=0.5');await run.tap();await waitCount(page,3)
    check(label+': error retains failed and following input',(await field.inputValue()).startsWith('invalid_command')&&(await dialog.locator('[role=status]').innerText()).length>0)
    await field.fill('circle r=0.55')
    await dialog.getByRole('button',{name:w['studio.cmd.selectAll'],exact:true}).tap()
    check(label+': select all keeps native text selection',await field.evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length))
    await field.press('Control+Enter');await waitCount(page,4)
    check(label+': external keyboard executes with Ctrl Enter',await field.inputValue()==='')
    await dialog.getByRole('combobox',{name:w['studio.cmd.history'],exact:true}).selectOption('0')
    check(label+': touch history restores input without execution',await field.inputValue()==='circle r=0.55'&&await count(page)===4)
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>{throw new Error('Fixture clipboard denied')}}}))
    await dialog.getByRole('button',{name:w['wiki.ui.paste'],exact:true}).tap()
    check(label+': denied clipboard keeps text and manual paste help',await field.inputValue()==='circle r=0.55'&&(await dialog.locator('[role=status]').innerText())===w['studio.cmd.pasteFailed'])
    await dialog.locator('.mobile-command-head').getByRole('button',{name:w['common.close'],exact:true}).tap()
    await open(page)
    check(label+': close and reopen preserves draft',await field.inputValue()==='circle r=0.55')
    await field.focus()
    await page.evaluate(()=>{
      const v=visualViewport,keys=['height','offsetTop']
      window.restoreConsoleViewport=()=>{for(const k of keys)delete v[k];document.documentElement.style.removeProperty('--safe-t');document.documentElement.style.removeProperty('--safe-b');v.dispatchEvent(new Event('resize'))}
      Object.defineProperty(v,'height',{configurable:true,get:()=>260});Object.defineProperty(v,'offsetTop',{configurable:true,get:()=>30})
      document.documentElement.style.setProperty('--safe-t','18px');document.documentElement.style.setProperty('--safe-b','12px');v.dispatchEvent(new Event('resize'))
    })
    await page.waitForTimeout(100)
    const keyBounds=await run.boundingBox(),panel=await dialog.boundingBox()
    check(label+': keyboard offset and safe areas respected',panel.y>=48&&panel.y+panel.height<=278)
    check(label+': Run stays above keyboard',keyBounds.y>=30&&keyBounds.y+keyBounds.height<=290)
    await field.scrollIntoViewIfNeeded()
    const input=await field.boundingBox()
    check(label+': active input remains reachable',input.y>=30&&input.y+input.height<=290)
    await page.screenshot({path:path.join(out,`${width}-${language}-keyboard.png`)})
    await page.evaluate(()=>window.restoreConsoleViewport())
    await field.fill('cir');await field.focus()
    await dialog.locator('.mobile-command-suggestions > summary').tap()
    const suggestion=dialog.locator('.cmd-sug-row').first(),completion=await suggestion.locator('.mono').innerText()
    await suggestion.tap()
    await page.waitForFunction(expected=>{const el=document.querySelector('.mobile-command-input');return el.value===expected&&document.activeElement===el},completion)
    check(label+': touch completion updates focused editor',await field.inputValue()===completion&&await field.evaluate(el=>document.activeElement===el))
    await field.fill('circle r=0.55');await field.press('ArrowUp')
    check(label+': mobile arrows preserve normal editing',await field.inputValue()==='circle r=0.55')
    if(width===390){
      await page.evaluate(()=>{window.originalConsoleTimeout=window.setTimeout;window.setTimeout=(fn,ms,...args)=>window.originalConsoleTimeout(fn,ms===0?500:ms,...args)})
      await field.fill('for i=0..99 { circle r=0.1+i*0.001 }');await run.tap()
      await dialog.getByRole('button',{name:w['studio.cmd.cancel'],exact:true}).tap()
      await page.waitForFunction(()=>!document.querySelector('.mobile-command-input').readOnly)
      check('Stop: uncommitted loop fully rolled back',await count(page)===4&&(await field.inputValue()).startsWith('for '))
      await run.tap();await dialog.locator('.mobile-command-head').getByRole('button',{name:w['common.close'],exact:true}).tap()
      await page.waitForTimeout(650);await open(page)
      check('Close: stops pending loop and retains script',await count(page)===4&&(await field.inputValue()).startsWith('for '))
      await run.tap();await field.press('Escape')
      await page.waitForTimeout(650);await open(page)
      check('Escape while running: cancels loop and keeps script',await count(page)===4&&(await field.inputValue()).startsWith('for '))
      await run.tap()
      await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))})
      await page.waitForFunction(()=>!document.querySelector('.mobile-command-input').readOnly)
      check('Background: stops pending loop without committing',await count(page)===4&&(await field.inputValue()).startsWith('for '))
      await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))})
      await page.evaluate(()=>{window.setTimeout=window.originalConsoleTimeout})
      await field.fill('circle r=0.65')
      await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:()=>new Promise(resolve=>{window.finishConsolePaste=resolve})}}))
      await dialog.getByRole('button',{name:w['wiki.ui.paste'],exact:true}).tap()
      await dialog.locator('.mobile-command-head').getByRole('button',{name:w['common.close'],exact:true}).tap()
      await page.evaluate(()=>window.finishConsolePaste('late clipboard result'));await open(page)
      check('Late clipboard: closed panel ignores result',await field.inputValue()==='circle r=0.65')
      await dialog.getByRole('button',{name:w['studio.cmd.tutorial'],exact:true}).tap()
      await page.waitForFunction(()=>window.consoleQA.useUI.getState().view==='library')
      await page.locator('.m-nav [data-guide=nav-studio]').tap();await page.locator('.studio-stage').waitFor();await open(page)
      check('Tutorial: draft survives leaving and returning to studio',await field.inputValue()==='circle r=0.65')
      await page.setViewportSize({width:844,height:390})
      check('Rotation: draft remains editable',await field.inputValue()==='circle r=0.65'&&await field.isEditable())
      await field.press('Escape')
      check('Escape: returns focus to visible menu',await page.locator('.studio-more > summary').evaluate(el=>document.activeElement===el))
      await page.evaluate(()=>{HTMLDialogElement.prototype.showModal=undefined})
      await open(page)
      check('Dialog fallback: editor opens without showModal',await field.inputValue()==='circle r=0.65'&&await page.locator('.mobile-command-back.legacy').isVisible())
    }
    await context.close()
  }
  {
    const {context,page}=await setup(1440,900,'zh',1,false),field=page.locator('.cmdbar textarea')
    await field.waitFor({state:'visible'});await field.fill('circle r=0.2');await field.press('Enter');await waitCount(page,1)
    check('Desktop: Enter still executes',await field.inputValue()==='')
    await field.fill('circle r=0.3');await field.press('Shift+Enter')
    check('Desktop: Shift Enter still adds a line',await field.inputValue()==='circle r=0.3\n')
    await context.close()
  }
  check('No unhandled browser errors',report.errors.length===0)
}catch(error){
  if(currentPage&&!currentPage.isClosed()){
    await currentPage.screenshot({path:path.join(out,'failure.png')}).catch(()=>{})
    report.failure=await currentPage.evaluate(()=>({input:document.querySelector('.mobile-command-input')?.value,shapes:window.consoleQA?.useStudio.getState().doc.shapes.length,body:document.body.innerText.slice(-1800)})).catch(()=>({}))
  }
  throw error
}finally{await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await browser.close()}
console.log(JSON.stringify({checks:report.checks.length,errors:report.errors,engine},null,2))
