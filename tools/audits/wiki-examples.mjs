import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5197'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-wiki-examples-20261025')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const engine = process.env.WIKI_ENGINE ?? 'chromium'
const browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const sizes = engine === 'webkit' ? [[390,844,true,'zh-CN',1],[320,568,true,'en-US',1.5]] : [
  [1440,1000,false,'zh-CN',1],[390,844,true,'zh-CN',1],[320,568,true,'en-US',1.5],
  [430,932,true,'zh-CN',1.5],[844,390,true,'en-US',1],[820,1180,true,'en-US',1.5],[1180,820,true,'zh-CN',1],
]
const checks=[],errors=[]
let currentPage
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name)}
try {
  for(const [width,height,touch,locale,fontScale] of sizes){
    const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
    await silenceBrowserContext(context)
    await context.addInitScript(()=>{
      window.wikiCopied='';window.wikiCopyDenied=false
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>{
        if(window.wikiCopyDenied)return Promise.reject(new Error('fixture clipboard denied'))
        window.wikiCopied=value;return Promise.resolve()
      }}})
    })
    const page=await context.newPage()
    currentPage=page
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(base,{waitUntil:'networkidle'})
    await page.getByRole('button',{name:'开始',exact:true}).click()
    await page.locator('.studio-stage').waitFor()
    await page.evaluate(async()=>{const r=await import('/src/ui/runtime.ts');await r.initializeSaves()})
    await page.waitForFunction(async()=>!(await import('/src/ui/runtime.ts')).saveIsBusy())
    await page.evaluate(async({locale,fontScale})=>{
      const runtime=await import('/src/ui/runtime.ts'),{Game}=await import('/src/core/economy/game.ts'),{R}=await import('/src/core/registry/index.ts')
      const {useUI}=await import('/src/ui/store.ts'),wiki=await import('/src/ui/codex/wikiReference.ts')
      runtime.stopLoop()
      const g=new Game();g.state.ward=6;g.state.flags.ending=1
      g.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
      for(const r of R.rules.all())g.state.rules[r.id]='mastered'
      g.state.leyDiscoveries.desargues=1;g.invalidate()
      if(!runtime.replaceGame(g))throw new Error('Could not install wiki fixture')
      runtime.stopLoop()
      useUI.getState().setSettings({locale,fontScale,guide:false,reduceMotion:true,performanceWarnings:false,music:0,sfx:0,geometrySound:false})
      useUI.setState({modal:null,toasts:[]});useUI.getState().setView('library')
      window.wikiQA={runtime,useUI,wiki,samples:0}
      for(const n of R.named.all())if(n.sample){const sample=n.sample;n.sample=()=>{window.wikiQA.samples++;return sample()}}
      window.wikiSignature=()=>{
        const s=runtime.game.state
        return JSON.stringify([s.res,s.designs,s.blueprint,s.ley,s.rules,s.research,s.stars,s.named,s.namedDiscoveries,s.leyDiscoveries,s.flags,s.life])
      }
      window.wikiBefore=window.wikiSignature()
      useUI.getState().focusCodex('named.c.rings')
    },{locale,fontScale})
    await page.locator('[data-wiki-named="named.c.rings"]').click()
    await page.locator('[id="wiki-named-named.c.rings"]').waitFor()
    await page.waitForFunction(()=>document.activeElement?.id==='wiki-named-named.c.rings')
    check(`${width}: Atlas opens the exact curio entry`,true)
    check(`${width}: named article initially mounts text only`,await page.locator('#calculation-named-reference .wiki-example-figures,#calculation-named-reference .wiki-code').count()===0)
    check(`${width}: hidden examples do not construct native samples`,await page.evaluate(()=>window.wikiQA.samples===0))
    const rings=page.locator('.wiki-definition').filter({has:page.locator('[id="wiki-named-named.c.rings"]')})
    await rings.locator('.wiki-example-reveal>summary').click()
    await rings.locator('.wiki-example-figures').waitFor()
    check(`${width}: one confirmation mounts the curio drawing and code`,await rings.locator('[data-wiki-diagram]').count()>0&&await rings.locator('.wiki-code').count()>0)
    await rings.locator('.wiki-code button').first().click()
    check(`${width}: full console code copies`,await rings.locator('.wiki-code code').first().textContent()===await page.evaluate(()=>window.wikiCopied))
    await rings.locator('.wiki-example-reveal>summary').click()
    await rings.locator('.wiki-code').first().waitFor({state:'detached'})
    check(`${width}: collapse unmounts drawing and copy controls`,await rings.locator('.wiki-example-figures,.wiki-code').count()===0)
    await page.evaluate(()=>window.wikiQA.useUI.getState().setView('ley'))
    const drawer=page.locator('[data-sheet=ley] .m-sheet-tab').first()
    if(await drawer.isVisible()&&await drawer.getAttribute('aria-expanded')==='false')await drawer.click()
    const leyNamed=page.locator('[data-observed-ley-named=desargues]')
    if(!touch){
      await leyNamed.hover();await page.locator('.tip-reference-link').last().click()
    }else{
      await leyNamed.click();await page.locator('[data-wiki-ley-named=desargues]').click()
    }
    await page.waitForFunction(()=>document.activeElement?.id==='wiki-ley-named-desargues')
    const desargues=page.locator('.wiki-definition').filter({has:page.locator('#wiki-ley-named-desargues')})
    check(`${width}: ley hint or touch Atlas route opens exact configuration`,true)
    check(`${width}: ley article initially mounts text only`,await page.locator('#calculation-ley .wiki-code,#calculation-ley .wiki-example-figures').count()===0)
    if(width===390||width===1440)await page.screenshot({path:path.join(out,`${engine}-${width}-text-only.png`)})
    await desargues.locator('.wiki-example-reveal>summary').click()
    await desargues.locator('.wiki-code').last().waitFor()
    await desargues.locator('[data-wiki-ley-share] .wiki-code button').click()
    const native=await page.evaluate(async()=>{
      const {importLeyLines}=await import('/src/core/ley/share.ts'),{analyzeLey}=await import('/src/core/ley/ley.ts')
      const {referenceExamples}=await import('/src/ui/codex/referenceExamples.ts'),{R}=await import('/src/core/registry/index.ts')
      const lines=importLeyLines(window.wikiCopied),e=referenceExamples().find(e=>e.leyNamed==='desargues')
      const analysis=analyzeLey(e.ley.points,lines,{tol:.001,maxLines:24,tune:(_k,f)=>f},R.leyRules.all(),R.leyNamed.all())
      return {prefix:window.wikiCopied.startsWith('SWL1.'),lines:lines.length,valid:analysis.named.includes('desargues')}
    })
    check(`${width}: shared strokes reproduce the native Desargues predicate`,native.prefix&&native.lines===10&&native.valid)
    const summary=await desargues.locator('.wiki-example-reveal>summary').boundingBox()
    check(`${width}: confirmation touch height`,!!summary&&summary.height>=44)
    const bounds=await page.locator('.wiki-reader').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}))
    check(`${width}: expanded content preserves reading width`,bounds.scroll<=bounds.width+1)
    if(width===390||width===320||width===1440){await desargues.locator('.wiki-example-figures').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,`${engine}-${width}-revealed.png`)})}
    await desargues.locator('.wiki-example-reveal>summary').click()
    await desargues.locator('.wiki-code').first().waitFor({state:'detached'})
    const term=desargues.locator('[data-glossary-term="leyNamed.desargues"]').first()
    await term.focus();await page.keyboard.press('Enter')
    await page.waitForFunction(()=>document.activeElement?.id==='wiki-ley-named-desargues')
    check(`${width}: named term keyboard link retains the exact destination`,await desargues.locator('.wiki-code').count()===0)
    await page.evaluate(()=>window.wikiQA.wiki.openWiki({id:'console-loop'}))
    await page.locator('#calculation-console-loop').waitFor()
    check(`${width}: existing console examples start hidden`,await page.locator('.wiki-code').count()===0)
    await page.locator('.wiki-example-reveal>summary').first().click()
    await page.locator('.wiki-code code').first().waitFor()
    await page.evaluate(()=>{window.wikiCopyDenied=true})
    await page.locator('.wiki-code button').first().click()
    await page.locator('.wiki-copy-status').first().waitFor()
    check(`${width}: clipboard denial selects the complete code`,await page.locator('.wiki-code pre').first().evaluate(el=>window.getSelection()?.toString()===el.textContent))
    await page.evaluate(()=>{window.wikiCopyDenied=false;window.wikiQA.wiki.openWiki({id:'ley-spellcraft',section:'examples'})})
    await page.locator('[data-ley-example=beams]').waitFor()
    check(`${width}: step examples wait for confirmation`,await page.locator('[data-ley-example] svg,[data-ley-example] .wiki-code').count()===0)
    const beams=page.locator('[data-ley-example=beams]')
    await beams.locator('.wiki-example-reveal>summary').click()
    await beams.locator('svg[role=img]').waitFor()
    await beams.locator('.wiki-ley-controls button').last().click()
    check(`${width}: confirmed step example has controls and SWL2 code`,(await beams.locator('.wiki-ley-controls span').innerText()).includes('1')&&(await beams.locator('.wiki-code code').innerText()).startsWith('SWL2.'))
    await page.evaluate(()=>window.wikiQA.wiki.openWiki({id:'named-reference',section:'named-named.c.rings'}))
    await page.locator('#calculation-named-reference').waitFor()
    check(`${width}: returning to an article resets example consent`,await page.locator('#calculation-named-reference .wiki-code,#calculation-named-reference .wiki-example-figures').count()===0)
    check(`${width}: reading and copying preserve game progression`,await page.evaluate(()=>window.wikiSignature()===window.wikiBefore))
    await context.close()
    console.log(JSON.stringify({width,height,locale,fontScale,checks:checks.length}))
  }
  check('no uncaught browser exceptions',errors.length===0)
}catch(error){
  try{await currentPage?.screenshot({path:path.join(out,engine+'-failure.png')});await writeFile(path.join(out,engine+'-failure.html'),await currentPage.content())}catch{}
  throw error
}finally{
  await writeFile(path.join(out,engine+'-results.json'),JSON.stringify({engine,realDevices:0,sizes,checks,errors},null,2))
  await browser.close()
}
console.log(JSON.stringify({engine,checks:checks.length,errors,out}))
