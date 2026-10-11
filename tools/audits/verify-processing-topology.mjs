import { chromium } from 'playwright'
import { mkdirSync,writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const base=process.argv[2]??'http://127.0.0.1:3021'
const out=resolve('docs/reviews/2026-10-11/processing-topology')
const temp='F:/temp/codex/sigilwright-processing-topology/browser'
mkdirSync(temp,{recursive:true});process.env.TEMP=temp;process.env.TMP=temp
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
const errors=[],checks=[]
try{
  const page=await browser.newPage({viewport:{width:1280,height:950}})
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(base+'/docs/reviews/2026-10-11/processing-topology/gallery.html',{waitUntil:'networkidle'})
  const groups=await page.locator('[data-route]').evaluateAll(bs=>bs.map(b=>b.dataset.route))
  for(const width of [1280,360,320]){
    await page.setViewportSize({width,height:950})
    for(const route of groups){
      await page.getByRole('button',{name:route,exact:true}).click()
      assert.equal(await page.locator('#route-name').textContent(),route)
      const state=await page.evaluate(()=>{
        const route=document.getElementById('route-name').textContent,rows=window.__topologyResults.rows.filter(r=>r.route===route),articles=[...document.querySelectorAll('#drawings article')]
        return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,count:articles.length,expected:rows.length,
          correct:articles.every((a,i)=>a.querySelectorAll('.ghost').length===rows[i].circles.length&&a.querySelector('.metrics').textContent.includes(rows[i].E.toFixed(3))&&a.querySelector('.metrics').textContent.includes(rows[i].Y.toFixed(3))),
          fit:articles.every(a=>{const b=a.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+.5})}
      })
      assert.equal(state.count,state.expected);assert.ok(state.correct&&state.fit);assert.ok(state.scroll<=state.width+1)
      checks.push({width,route,designs:state.count,overflow:false})
      if(width===1280&&['环列','复合','分支','综合色'].includes(route))await page.screenshot({path:resolve(out,`${route}.png`),fullPage:true})
      if(width===360&&route==='界映')await page.screenshot({path:resolve(out,'界映-mobile.png'),fullPage:true})
    }
    await page.locator('summary').click()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'Expanded metrics must fit')
    await page.locator('summary').click()
  }
  assert.deepEqual(errors,[])
  writeFileSync(resolve(out,'browser.json'),JSON.stringify({browser:'Installed Edge, headless',checks,errors},null,2)+'\n')
  console.log('Verified',checks.length,'route/viewport combinations, expanded metrics and 5 representative screenshots')
}finally{await browser.close()}
