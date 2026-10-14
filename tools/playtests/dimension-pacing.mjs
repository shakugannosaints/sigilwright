import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'

const base=process.argv[2]??'http://127.0.0.1:5183'
const out=path.resolve(process.argv[3]??'F:/temp/codex/dimension-ui')
await mkdir(out,{recursive:true})
const scratch=path.join(out,'scratch');await mkdir(scratch,{recursive:true})
process.env.TEMP=scratch;process.env.TMP=scratch
const browser=await chromium.launch({executablePath:process.env.SIGIL_PLAYWRIGHT_BROWSER??'C:/Users/78776/AppData/Local/ms-playwright/chromium-1237/chrome-win64/chrome.exe',headless:true})
const report=[]
try {
  for(const mobile of [false,true]) {
    const context=await browser.newContext(mobile?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1440,height:960}})
    const page=await context.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
    await page.waitForFunction(()=>window.__sw&&!window.__sw.getEntryProgress(),{timeout:90000})
    await page.evaluate(async()=> {
      const resource=p=>performance.getEntriesByType('resource').find(r=>r.name.includes(p)).name
      const {deserialize}=await import(resource('/src/core/save/save.ts')),{useUI}=await import(resource('/src/ui/store.ts'))
      const template=(await import('/src/content/migrations/graduation-v1.json')).default
      const g=new window.__sw.game.constructor(deserialize(JSON.stringify(template.state)))
      for(const id of Object.keys(g.state.familiars))g.state.familiars[id]=false
      g.invalidate();await window.__sw.initializeSaves()
      for(let i=0;i<30;i++) {
        if(await window.__sw.replaceGamePersisted(g))break
        if(i===29)throw Error('save busy')
        await new Promise(r=>setTimeout(r,200))
      }
      await window.__sw.enterPreparedGame()
      window.__testUI=useUI
      useUI.getState().setSettings({reduceMotion:true,guide:false})
      useUI.getState().setModal(null);useUI.getState().setView('world')
    })
    await page.getByRole('button',{name:'收下',exact:true}).click({timeout:5000}).catch(()=>{})
    const nav=await page.locator(mobile?'.m-nav [data-guide]':'.tb-nav [data-guide]').evaluateAll(es=>es.map(e=>e.dataset.guide))
    assert.equal(nav.indexOf('nav-world'),nav.indexOf('nav-ley')+1)
    assert.ok(nav.indexOf('nav-studio')<nav.indexOf('nav-world'))
    await page.getByRole('button',{name:'进入维度提升',exact:true}).click()
    // Seed a small referenced work, then use actual saving, deployment and production.
    await page.evaluate(()=> {
      const id=window.__sw.game.createSpatialPractice('空间生产回归')
      if(!id)throw Error('no spatial fixture')
      window.__testUI.getState().openStudio(id)
    })
    await page.waitForSelector('.spatial-studio')
    await page.waitForFunction(()=>!document.querySelector('.dimension-transition'))
    assert.equal(await page.locator('.dimension-studio-guide').count(),0)
    const edit=async (first=false)=> {
      await page.evaluate(async first=> {
        const resource=p=>performance.getEntriesByType('resource').find(r=>r.name.includes(p)).name
        const {useStudio}=await import(resource('/src/ui/studio/studioStore.ts')),{updateSpatial}=await import('/src/core/spatial/ops.ts')
        window.__testStudio=useStudio
        const s=useStudio.getState(),o=s.doc.spatial.objects.filter(o=>o.kind==='planar')[first?0:1]
        s.commit(updateSpatial(s.doc,o.id,first?{scale:o.p.scale*.9}:{ry:Math.PI/2}),[o.id])
      },first)
      await page.waitForFunction(()=>{const s=window.__testStudio.getState();return s.solveReady&&!!window.__sw.game.draftAnalysis(s.doc,s.designId)})
      await page.locator('[data-guide=save]').click()
      assert.equal(await page.evaluate(()=>{const s=window.__testStudio.getState();return window.__sw.game.state.designs[s.designId]?.unresolved===true}),false)
      await page.locator('.spatial-header').getByRole('button',{name:'部署作品',exact:true}).click()
    }
    await edit()
    await page.waitForFunction(()=>window.__sw.game.state.dimensionProgress.practices.orientation!==undefined)
    assert.deepEqual(await page.evaluate(()=>window.__sw.game.state.dimensionProgress.guideDone),[])
    await page.locator('.spatial-header').getByRole('button',{name:'阵图工坊',exact:true}).click()
    await edit(true)
    await page.waitForFunction(()=> {
      const g=window.__sw.game,n=g.state.blueprint.nodes.find(n=>n.id===g.state.spatialWorld.placements[0]?.node)
      return n&&g.generatorEnabled(n)&&g.state.designs[n.design].doc.spatial.objects[0].p.scale<.6
    })
    assert.equal(await page.getByRole('button',{name:/完成入门教学|已检查供给与负载|重看教学/}).count(),0)
    await page.screenshot({path:path.join(out,(mobile?'mobile':'desktop')+'-world.png')})
    await page.evaluate(()=>window.__testUI.getState().focusCodex('r.coating.entry'))
    await page.waitForSelector('[data-guide="res-r.coating.entry"]')
    assert.equal(await page.locator('.cx-campaigns,.dimension-panel,.dimension-next').count(),0)
    for(const id of ['r.square','r.dimension.entry','r.coating.entry'])assert.equal(await page.locator(`[data-guide="res-${id}"]`).count(),1)
    assert.equal(await page.locator('.cx-projects').getByText('墨色与配色阵律',{exact:true}).count(),0)
    if(mobile)await page.locator('[data-sheet=codex] .m-sheet-tab[aria-expanded=true]').click()
    await page.waitForTimeout(400)
    await page.screenshot({path:path.join(out,(mobile?'mobile':'desktop')+'-research.png')})
    await page.evaluate(async()=> {
      const {openWiki}=await import('/src/ui/codex/wikiReference.ts');openWiki({id:'dimension'})
    })
    await page.waitForSelector('#wiki-dimension-exploration')
    assert.equal(await page.locator('#wiki-dimension-exploration').locator('..').getByText('三环串链',{exact:true}).count(),1)
    await page.locator('.wiki-toc a[href="#wiki-dimension-exploration"]').click()
    await page.screenshot({path:path.join(out,(mobile?'mobile':'desktop')+'-wiki.png')})
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)
    assert.equal(overflow,false);assert.deepEqual(errors,[])
    report.push({mobile,nav,practice:'actual production; original update retained',guideDone:[],unifiedTree:true,embeddedWiki:true,overflow,errors})
    await context.close()
  }
  await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2))
  console.log(JSON.stringify(report))
} finally {await browser.close()}
