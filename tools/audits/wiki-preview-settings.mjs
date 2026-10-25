import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5199'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-wiki-preview-settings-20261025')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const engine = process.env.WIKI_ENGINE ?? 'chromium'
const browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel:'msedge',headless:true,args:['--mute-audio'] })
const allSizes = [[1440,1000,false,'zh-CN',1],[390,844,true,'zh-CN',1],[320,568,true,'en-US',1.5],
  [844,390,true,'en-US',1],[430,932,true,'zh-CN',1.5],[820,1180,true,'en-US',1.5],[1180,820,true,'zh-CN',1]]
const sizes = engine === 'webkit' ? allSizes.slice(0,4) : allSizes
const checks=[],errors=[]
const check=(name,ok,detail)=>{assert.ok(ok,`${name}: ${JSON.stringify(detail)}`);checks.push(name)}
let currentPage
try {
  for(const [width,height,touch,locale,fontScale] of sizes){
    const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
    await silenceBrowserContext(context)
    await context.addInitScript(()=>{
      if(!localStorage.getItem('wiki-preview-fixture')){
        localStorage.setItem('sigilwright.settings.v1',JSON.stringify({sigilPreviews:false,cursorStyle:'system',numberFormat:'chinese',music:0,sfx:0,geometrySound:false,guide:false,reduceMotion:true,performanceWarnings:false}))
        localStorage.setItem('wiki-preview-fixture','1')
      }
    })
    const page=currentPage=await context.newPage()
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(base,{waitUntil:'networkidle'})
    await page.getByRole('button',{name:'开始',exact:true}).click()
    await page.locator('.studio-stage').waitFor()
    await page.evaluate(async()=>{await(await import('/src/ui/runtime.ts')).initializeSaves()})
    await page.waitForFunction(async()=>!(await import('/src/ui/runtime.ts')).saveIsBusy())
    const labels=await page.evaluate(async({locale,fontScale})=>{
      const runtime=await import('/src/ui/runtime.ts'),{Game}=await import('/src/core/economy/game.ts'),{useUI}=await import('/src/ui/store.ts')
      const wiki=await import('/src/ui/codex/wikiReference.ts'),{t}=await import('/src/i18n/index.ts'),{serialize}=await import('/src/core/save/save.ts')
      const old=useUI.getState().settings
      runtime.stopLoop();if(!runtime.replaceGame(new Game()))throw new Error('Could not install settings fixture')
      runtime.stopLoop()
      useUI.getState().setSettings({locale,fontScale,guide:false,music:0,sfx:0,geometrySound:false,reduceMotion:true,performanceWarnings:false})
      useUI.setState({modal:null,toasts:[]});useUI.getState().setView('library')
      window.previewQA={runtime,useUI,wiki,signature:()=>serialize(runtime.game.state)}
      window.previewBefore=window.previewQA.signature()
      return {oldPage:old.sigilPreviews,oldWiki:old.wikiPreviews,page:t('settings.sigilPreviews'),wiki:t('settings.wikiPreviews'),font:t('settings.fontScale'),music:t('settings.music')}
    },{locale,fontScale})
    if(width===430)await page.evaluate(()=>{document.documentElement.style.setProperty('--safe-t','24px');document.documentElement.style.setProperty('--safe-b','34px')})
    check(`${width}: old page preferences acquire an enabled independent Wiki choice`,labels.oldPage===false&&labels.oldWiki===true,labels)

    async function settings(tab='general'){
      await page.evaluate(tab=>window.previewQA.useUI.getState().setModal({kind:'settings',tab}),tab)
      await page.locator(`[data-settings-panel="${tab}"]`).waitFor()
    }
    async function category(tab){
      if(await page.locator('.set-category select').isVisible())await page.locator('.set-category select').selectOption(tab)
      else await page.locator(`[data-settings-tab="${tab}"]`).click()
      await page.locator(`[data-settings-panel="${tab}"]`).waitFor()
    }
    async function toggle(name){await page.getByRole('switch',{name,exact:true}).click()}
    async function close(){await page.keyboard.press('Escape');await page.locator('.settings-modal').waitFor({state:'detached'})}
    async function geometry(tab){
      const bounds=await page.locator('.settings-modal').evaluate(modal=>{
        const r=modal.getBoundingClientRect(),body=modal.querySelector('.set-content'),footer=modal.querySelector('.set-footer').getBoundingClientRect()
        return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,viewportWidth:innerWidth,viewportHeight:innerHeight,
          bodyWidth:body.clientWidth,bodyScroll:body.scrollWidth,bodyHeight:body.clientHeight,footerBottom:footer.bottom}
      })
      check(`${width}: ${tab} panel remains inside the visible viewport`,bounds.left>=-1&&bounds.right<=bounds.viewportWidth+1&&bounds.top>=-1&&bounds.bottom<=bounds.viewportHeight+1&&bounds.footerBottom<=bounds.bottom+1&&bounds.bodyHeight>=70,bounds)
      check(`${width}: ${tab} panel has no outer horizontal overflow`,bounds.bodyScroll<=bounds.bodyWidth+1,bounds)
      const controls=page.locator('.set-content').locator('button:visible:not(:disabled), select:visible, textarea:visible').last()
      if(await controls.count()){
        await controls.scrollIntoViewIfNeeded()
        const reachable=await controls.evaluate(el=>{const r=el.getBoundingClientRect(),b=el.closest('.set-content').getBoundingClientRect();return r.top>=b.top-1&&r.bottom<=b.bottom+1})
        check(`${width}: ${tab} final control is reachable by scrolling`,reachable)
      }
    }

    await settings()
    for(const tab of ['general','visuals','play','save','stats','about']){await category(tab);await geometry(tab)}
    await category('visuals')
    check(`${width}: old preferences are preserved in the controls`,await page.getByRole('switch',{name:labels.page,exact:true}).getAttribute('aria-checked')==='false'&&await page.getByRole('switch',{name:labels.wiki,exact:true}).getAttribute('aria-checked')==='true')
    const touchTargets=await page.getByRole('switch').evaluateAll(items=>items.every(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44}))
    check(`${width}: switches have independent 44 pixel touch targets`,touchTargets)
    if(width===1440||width===390||width===320)await page.locator('.settings-modal').screenshot({path:path.join(out,`${engine}-${width}-settings.png`)})
    if(await page.locator('.set-nav').isVisible()){
      await category('general');await page.locator('[data-settings-tab=general]').focus();await page.keyboard.press('ArrowDown')
      check(`${width}: keyboard tabs follow the visible category`,await page.locator('[data-settings-panel=visuals]').count()===1&&await page.locator('[data-settings-tab=visuals]').evaluate(el=>document.activeElement===el))
    }
    await category('visuals');await toggle(labels.wiki)
    check(`${width}: Wiki toggle preserves the page choice`,await page.evaluate(()=>!window.previewQA.useUI.getState().settings.wikiPreviews&&!window.previewQA.useUI.getState().settings.sigilPreviews))
    await toggle(labels.page)
    check(`${width}: page toggle preserves the Wiki choice`,await page.evaluate(()=>!window.previewQA.useUI.getState().settings.wikiPreviews&&window.previewQA.useUI.getState().settings.sigilPreviews))
    await close()

    await page.evaluate(()=>window.previewQA.wiki.openWiki({id:'named-reference',section:'named-named.c.rings'}))
    const rings=page.locator('.wiki-definition').filter({has:page.locator('[id="wiki-named-named.c.rings"]')})
    await rings.waitFor();check(`${width}: explicit example consent remains required`,await rings.locator('.wiki-code').count()===0)
    await rings.locator('summary').click();await rings.locator('.wiki-code').waitFor()
    check(`${width}: disabled Wiki drawings keep code available`,await rings.locator('[data-wiki-diagram]').count()===0&&await rings.locator('[data-sigil-preview=disabled]').count()>0)
    await settings('visuals');await toggle(labels.wiki);await close();await rings.locator('[data-wiki-diagram]').waitFor()
    await settings('visuals');await toggle(labels.page);await close()
    check(`${width}: global previews off retains Wiki drawings`,await rings.locator('[data-wiki-diagram] svg path').count()>0&&await page.evaluate(()=>!window.previewQA.useUI.getState().settings.sigilPreviews&&window.previewQA.useUI.getState().settings.wikiPreviews))

    await page.evaluate(()=>window.previewQA.wiki.openWiki({id:'ley-spellcraft',section:'examples'}))
    const beams=page.locator('[data-ley-example=beams]');await beams.locator('summary').click();await beams.locator('.wiki-ley-controls').waitFor()
    await beams.locator('.wiki-ley-controls button').last().click()
    await settings('visuals');await toggle(labels.wiki);await close()
    check(`${width}: Wiki choice also gates step drawing and analysis controls`,await beams.locator('.wiki-ley-controls').count()===0&&await beams.locator('[data-sigil-preview=disabled]').count()===1&&(await beams.locator('.wiki-code code').textContent()).startsWith('SWL2.'))
    await settings('visuals');await toggle(labels.wiki);await close();await beams.locator('.wiki-ley-controls').waitFor()
    check(`${width}: restoring illustrations starts a fresh step sequence`,await beams.locator('.wiki-ley-controls button').first().isDisabled())

    if(width===1440||width===390){
      await settings('visuals');await toggle(labels.wiki);await close()
      await page.evaluate(()=>window.previewQA.wiki.openWiki({id:'recommendation'}))
      await page.locator('[data-recommend-start]').click();await page.locator('[data-recommend-result]').first().waitFor({timeout:35000})
      const metrics=await page.locator('[data-recommend-result] dl').allTextContents()
      check(`${width}: recommendation drawings use the Wiki choice`,await page.locator('.recommend-preview [data-sigil-preview=disabled]').count()>0&&await page.locator('.recommend-preview svg path').count()===0)
      await settings('visuals');await toggle(labels.wiki);await close()
      check(`${width}: restoring recommendation drawings preserves native result metrics`,await page.locator('.recommend-preview svg path').count()>0&&JSON.stringify(metrics)===JSON.stringify(await page.locator('[data-recommend-result] dl').allTextContents()))
    }
    await settings('save')
    if(width===390){
      await page.locator('.set-code textarea').last().fill('keyboard reachability')
      await page.setViewportSize({width,height:440})
      await page.waitForFunction(()=>parseFloat(document.documentElement.style.getPropertyValue('--visible-height'))===innerHeight&&document.querySelector('.settings-modal').getBoundingClientRect().bottom<=innerHeight+1)
      await geometry('save after keyboard-sized resize')
      await page.setViewportSize({width,height})
    }
    check(`${width}: preferences and reading keep the game state intact`,await page.evaluate(()=>window.previewQA.signature()===window.previewBefore))
    await category('visuals');await toggle(labels.wiki);await close()
    await page.reload({waitUntil:'networkidle'})
    const restored=await page.evaluate(async()=>{const {useUI}=await import('/src/ui/store.ts');const s=useUI.getState().settings;return {wiki:s.wikiPreviews,pages:s.sigilPreviews,cursor:s.cursorStyle,number:s.numberFormat}})
    check(`${width}: reload preserves each preference separately`,restored.wiki===false&&restored.pages===false&&restored.cursor==='system'&&restored.number==='chinese',restored)
    await context.close();console.log(JSON.stringify({width,height,locale,fontScale,checks:checks.length}))
  }
  check('no uncaught browser exceptions',errors.length===0,errors)
}catch(error){
  try{await currentPage?.screenshot({path:path.join(out,engine+'-failure.png')});await writeFile(path.join(out,engine+'-failure.html'),await currentPage.content())}catch{}
  throw error
}finally{
  await writeFile(path.join(out,engine+'-results.json'),JSON.stringify({engine,realDevices:0,sizes,checks,errors},null,2))
  await browser.close()
}
console.log(JSON.stringify({engine,checks:checks.length,errors,out}))
