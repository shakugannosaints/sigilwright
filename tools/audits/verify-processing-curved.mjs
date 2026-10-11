import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const base=process.argv[2]??'http://127.0.0.1:3022',inlinePreview=process.argv[3]
const out=resolve('docs/reviews/2026-10-11/processing-curved'),temp='F:/temp/codex/sigilwright-processing-curved/browser'
mkdirSync(temp,{recursive:true});process.env.TEMP=temp;process.env.TMP=temp
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
const errors=[],checks=[],inline=[]
try{
  const page=await browser.newPage({viewport:{width:1280,height:950}})
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'/docs/reviews/2026-10-11/processing-curved/gallery.html',{waitUntil:'networkidle'})
  const groups=await page.locator('[data-route]').evaluateAll(bs=>bs.map(b=>b.dataset.route))
  for(const width of [1280,360,320]){
    await page.setViewportSize({width,height:950})
    for(const route of groups){
      await page.getByRole('button',{name:route,exact:true}).click()
      const state=await page.evaluate(()=>{
        const name=document.getElementById('route-name').textContent,rows=window.__curvedResults.filter(r=>r.route===name),articles=[...document.querySelectorAll('#drawings article')]
        return {route:name,width:innerWidth,scroll:document.documentElement.scrollWidth,count:articles.length,expected:rows.length,correct:articles.every((a,i)=>a.querySelectorAll('path').length===rows[i].drawing.paths.length&&a.querySelector('.metrics').textContent.includes(rows[i].E.toFixed(3))&&a.querySelector('.metrics').textContent.includes(rows[i].Y.toFixed(3))),fit:articles.every(a=>{const b=a.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+.5}),geometry:articles.every(a=>[...a.querySelectorAll('path')].every(p=>{const b=p.getBBox();return b.x>=-1.04&&b.y>=-1.04&&b.x+b.width<=1.04&&b.y+b.height<=1.04}))}
      })
      assert.equal(state.route,route);assert.equal(state.count,state.expected);assert.ok(state.correct&&state.fit&&state.geometry);assert.ok(state.scroll<=state.width+1)
      checks.push({width,route,designs:state.count,overflow:false,geometry:true})
      if(width===1280&&['弧叶','弧带','复合弧叶','边界对应','弧叶调和','成熟家族'].includes(route))await page.screenshot({path:resolve(out,`${route}.png`),fullPage:true})
      if(width===360&&route==='弧叶界映')await page.screenshot({path:resolve(out,'界映-mobile.png'),fullPage:true})
    }
    await page.locator('summary').click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.locator('summary').click()
  }
  if(inlinePreview){
    for(const theme of ['light','dark'])for(const width of [780,360,320]){
      await page.setViewportSize({width,height:1100});await page.emulateMedia({colorScheme:theme})
      await page.goto(pathToFileURL(resolve(inlinePreview)).href,{waitUntil:'load'})
      const frame=page.frames().find(f=>f!==page.mainFrame());assert.ok(frame)
      const select=frame.locator('#processing-curved-experiment [data-route]'),routes=await select.locator('option').allTextContents()
      for(const route of routes){
        await select.selectOption({label:route})
        const count=+(await frame.locator('[data-index]').textContent()).split('/')[1].trim()
        for(let index=0;index<count;index++){
          if(index)await frame.locator('[data-next]').click()
          await page.waitForTimeout(15)
          const state=await frame.evaluate(()=>{
            const root=document.getElementById('processing-curved-experiment'),svg=root.querySelector('[data-drawing]'),box=svg.getBoundingClientRect(),labels=[...root.querySelectorAll('button,select,figcaption,[data-speed],[data-yield],[data-detail]')]
            return {name:root.querySelector('[data-name]').textContent,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,fit:labels.every(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+1}),geometry:[...svg.querySelectorAll('path,.ward')].every(p=>{const b=p.getBoundingClientRect();return b.left>=box.left-.5&&b.right<=box.right+.5&&b.top>=box.top-.5&&b.bottom<=box.bottom+.5})}
          })
          assert.ok(!state.overflow&&state.fit&&state.geometry,JSON.stringify({theme,width,route,index,state}));inline.push({theme,width,route,index,name:state.name,overflow:false,geometry:true})
        }
      }
      if(width===780){await select.selectOption({label:'弧叶'});for(let i=0;i<3;i++)await frame.locator('[data-next]').click();await page.screenshot({path:resolve(out,`inline-${theme}.png`),fullPage:true})}
    }
  }
  assert.deepEqual(errors,[])
  writeFileSync(resolve(out,'browser.json'),JSON.stringify({browser:'Installed Edge, headless',checks,inline,errors},null,2)+'\n')
  console.log('Verified',checks.length,'gallery states and',inline.length,'inline states; errors',errors.length)
}finally{await browser.close()}
