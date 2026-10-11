import {chromium} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const base=process.argv[2]??'http://127.0.0.1:3022',inlinePreview=process.argv[3]
const out=resolve('docs/reviews/2026-10-11/processing-combinations'),temp='F:/temp/codex/sigilwright-processing-combinations/browser'
const rows=JSON.parse(readFileSync(resolve(out,'results.json'),'utf8')).rows
mkdirSync(temp,{recursive:true});process.env.TEMP=temp;process.env.TMP=temp
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
const errors=[],checks=[],galleryFeed=[],inline=[],inlineFeed=[]
try{
  const page=await browser.newPage({viewport:{width:1280,height:950}})
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'/docs/reviews/2026-10-11/processing-combinations/gallery.html',{waitUntil:'networkidle'})
  const groups=await page.locator('#routes [data-route]').evaluateAll(bs=>bs.map(b=>b.dataset.route))
  assert.equal(groups.length,9)
  for(const width of [1280,360,320]){
    await page.setViewportSize({width,height:950})
    for(const route of groups){
      await page.getByRole('button',{name:route,exact:true}).click()
      const state=await page.evaluate(()=>{
        const name=document.getElementById('route-name').textContent,rows=window.__combinationResults.filter(r=>r.route===name),articles=[...document.querySelectorAll('#drawings article')]
        return {route:name,width:innerWidth,scroll:document.documentElement.scrollWidth,count:articles.length,expected:rows.length,correct:articles.every((a,i)=>a.querySelectorAll('path').length===rows[i].drawing.paths.length&&a.querySelector('.metrics').textContent.includes(rows[i].E.toFixed(3))&&a.querySelector('.metrics').textContent.includes(rows[i].Y.toFixed(3))),fit:articles.every(a=>{const b=a.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+.5}),geometry:articles.every(a=>[...a.querySelectorAll('path')].every(p=>{const b=p.getBBox();return b.x>=-1.04&&b.y>=-1.04&&b.x+b.width<=1.04&&b.y+b.height<=1.04}))}
      })
      assert.equal(state.route,route);assert.equal(state.count,state.expected);assert.ok(state.correct&&state.fit&&state.geometry);assert.ok(state.scroll<=state.width+1)
      checks.push({width,route,designs:state.count,overflow:false,geometry:true})
      for(const feed of [.25,.5,1,2,10]){
        await page.locator('#feed').selectOption(String(feed))
        const values=await page.locator('#drawings .rate').allTextContents(),expected=rows.filter(r=>r.route===route).map(r=>Math.min(r.E,feed*r.Y).toFixed(3))
        assert.ok(values.every((v,i)=>v.includes(expected[i])));galleryFeed.push({width,route,feed})
      }
      await page.locator('#feed').selectOption('0.5')
      await page.locator('#drawings .receipt').evaluateAll(ds=>ds.forEach(d=>d.open=true))
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
      await page.locator('#drawings .receipt').evaluateAll(ds=>ds.forEach(d=>d.open=false))
      if(width===1280&&['八瓣复合','圆叶混编','双环编织','多孔复合','多层环域','界映配色'].includes(route))await page.screenshot({path:resolve(out,`${route}.png`),fullPage:true})
      if(width===360&&route==='圆叶混编')await page.screenshot({path:resolve(out,'组合-mobile.png'),fullPage:true})
    }
    await page.locator('main > details').evaluate(d=>d.open=true)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    await page.locator('main > details').evaluate(d=>d.open=false)
  }
  if(inlinePreview){
    for(const theme of ['light','dark'])for(const width of [780,360,320]){
      await page.setViewportSize({width,height:1100});await page.emulateMedia({colorScheme:theme})
      await page.goto(pathToFileURL(resolve(inlinePreview)).href,{waitUntil:'load'})
      const frame=page.frames().find(f=>f!==page.mainFrame());assert.ok(frame)
      const select=frame.locator('#processing-combinations-experiment [data-route]'),routes=await select.locator('option').allTextContents()
      for(const route of routes){
        await select.selectOption({label:route})
        const count=+(await frame.locator('[data-index]').textContent()).split('/')[1].trim()
        for(let index=0;index<count;index++){
          if(index)await frame.locator('[data-next]').click()
          await page.waitForTimeout(15)
          const state=await frame.evaluate(()=>{
            const root=document.getElementById('processing-combinations-experiment'),svg=root.querySelector('[data-drawing]'),box=svg.getBoundingClientRect(),labels=[...root.querySelectorAll('button,select,figcaption,[data-speed],[data-yield],[data-output],[data-detail]')]
            return {name:root.querySelector('[data-name]').textContent,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,fit:labels.every(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+1}),geometry:[...svg.querySelectorAll('path,.ward')].every(p=>{const b=p.getBoundingClientRect();return b.left>=box.left-.5&&b.right<=box.right+.5&&b.top>=box.top-.5&&b.bottom<=box.bottom+.5})}
          })
          const row=rows.find(r=>r.name===state.name);assert.ok(row)
          assert.ok(!state.overflow&&state.fit&&state.geometry,JSON.stringify({theme,width,route,index,state}));inline.push({theme,width,route,index,name:state.name,overflow:false,geometry:true})
          for(const feed of [.25,.5,1,2,10]){
            await frame.locator('[data-feed]').selectOption(String(feed))
            const value=await frame.locator('[data-output]').textContent()
            assert.ok(value.includes(Math.min(row.E,feed*row.Y).toFixed(3)));inlineFeed.push({theme,width,name:state.name,feed})
          }
        }
      }
      if(width===780){await select.selectOption({label:'圆叶混编'});for(let i=0;i<5;i++)await frame.locator('[data-next]').click();await frame.locator('[data-feed]').selectOption('0.5');await page.screenshot({path:resolve(out,`inline-${theme}.png`),fullPage:true})}
    }
  }
  assert.deepEqual(errors,[])
  writeFileSync(resolve(out,'browser.json'),JSON.stringify({browser:'Installed Edge, headless',checks,galleryFeed,inline,inlineFeed,errors},null,2)+'\n')
  console.log('Verified',checks.length,'gallery states,',galleryFeed.length,'gallery feed states,',inline.length,'inline states and',inlineFeed.length,'inline feed states; errors',errors.length)
}finally{await browser.close()}
