/** Native bitmap generation + visual artifact verification in a fresh context.
 * Start the project Vite server first; no live player storage is used. */
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const base=process.env.LEY_AUDIT_URL??'http://127.0.0.1:4189',dir=resolve('docs/reviews/2026-10-22/ley-external')
const url='/docs/reviews/2026-10-22/ley-external/'
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  const context=await browser.newContext({viewport:{width:1440,height:1100},deviceScaleFactor:1})
  const page=await context.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.goto(base+'/tools/audits/ley-external-harness.html')
  await page.waitForFunction(()=>!!window.makeLeyAuditThumbs)
  const images=await page.evaluate(url=>window.makeLeyAuditThumbs(url),url+'fixture.json')
  const thumbs={}
  mkdirSync(resolve(dir,'thumbnails'),{recursive:true})
  for(const im of images){const file=`thumbnails/${im.id}.png`;writeFileSync(resolve(dir,file),Buffer.from(im.href.split(',')[1],'base64'));thumbs[im.id]={file,href:im.href,pixels:im.pixels}}
  writeFileSync(resolve(dir,'thumbnails.json'),JSON.stringify(thumbs,null,2)+'\n')
  const generated=spawnSync(process.execPath,['tools/audits/ley-external-gallery.mjs'],{stdio:'pipe',encoding:'utf8'})
  assert.equal(generated.status,0,generated.stderr)
  await page.goto(base+url+'gallery.html')
  await page.locator('#stages .card').last().waitFor()
  await page.screenshot({path:resolve(dir,'overview.png'),fullPage:false})
  await page.locator('#overview').screenshot({path:resolve(dir,'comparison-rules.png')})
  const report=JSON.parse(readFileSync(resolve(dir,'search.json'),'utf8'))
  for(const p of report.profiles){
    await page.locator('#profile').selectOption(p.id)
    assert.equal(await page.locator('#stages .card').count(),3)
    assert.equal(await page.locator('#stages .card').last().getAttribute('data-id'),report.winners[p.id+'/extreme'])
    await page.locator('#profile').scrollIntoViewIfNeeded()
    await page.locator('#stages').screenshot({path:resolve(dir,`comparison-${p.id}.png`)})
    // Verify each selectable family has an intact plot and matching exports.
    const ids=await page.locator('#family option').evaluateAll(options=>options.map(o=>o.value))
    for(const id of ids){
      await page.locator('#family').selectOption(id)
      assert.equal(await page.locator('#family-card svg .node').count(),20)
      assert.ok(existsSync(resolve(dir,'layouts',`${id}.svg`)))
      assert.ok(existsSync(resolve(dir,'layouts',`${id}.json`)))
      const c=report.finalists.find(c=>c.id===id)
      if(p.id==='shared'&&['triangular-faces','ring','square-mixed'].includes(c.family))
        await page.locator('#family-card').screenshot({path:resolve(dir,`family-shared-${c.family}.png`)})
    }
  }
  await page.locator('#profile').selectOption('shared')
  await page.locator('#labels').check();await page.locator('#relations').check()
  await page.locator('#stages').screenshot({path:resolve(dir,'comparison-shared-relations.png')})
  await page.locator('#labels').uncheck();await page.locator('#relations').uncheck()
  await page.setViewportSize({width:390,height:844});await page.goto(base+url+'gallery.html')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'mobile overflow')
  await page.screenshot({path:resolve(dir,'mobile.png')})
  assert.equal(errors.length,0,errors.join('\n'))
  const result={browser:'Microsoft Edge / Playwright',nativeThumbnailCount:images.length,
    rulesets:report.profiles.length,stageCards:report.profiles.length*3,errors,
    mobileWidth:390,livePlayerStorage:'Separate browser context; no real save was accessed.'}
  writeFileSync(resolve(dir,'browser.json'),JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify(result))
  await context.close()
}finally{await browser.close()}
