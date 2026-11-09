// Isolated native startup UI: desktop/mobile, bilingual, slow/failure/ready states.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'
const base=process.argv[2]??'http://127.0.0.1:3224'
const out=path.resolve(process.argv[3]??'F:/temp/codex/startup-presentation')
await mkdir(out,{recursive:true});process.env.TEMP=process.env.TMP=process.env.TMPDIR=out
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
const report={browser:browser.version(),checks:[],errors:[],layouts:[]}
const check=(name,value)=>{assert.ok(value,name);report.checks.push(name);console.log('PASS '+name)}
try{
  for(const [w,h,locale,fontScale] of [[1440,900,'zh-CN',1],[390,844,'zh-CN',1],[320,568,'en-US',1.5],[844,390,'en-US',1.5],[820,1180,'zh-CN',1.5]]){
    const context=await browser.newContext({viewport:{width:w,height:h},hasTouch:w<1000,isMobile:w<1000,reducedMotion:'reduce'})
    await silenceBrowserContext(context)
    await context.addInitScript(({locale,fontScale})=>localStorage.setItem('sigilwright.settings.v1',JSON.stringify({locale,fontScale,reduceMotion:true})),{locale,fontScale})
    const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message))
    // A real unfinished resource request, never a fabricated percent or timer.
    let release
    const gate=new Promise(resolve=>{release=resolve})
    await page.route('**/assets/mount-boot-fixture.js*',async route=>{await gate;await route.fulfill({contentType:'text/javascript',body:'export const loaded=true'})})
    await page.goto(`${base}/tests/fixtures/startup-progress.html`,{waitUntil:'domcontentloaded'})
    await page.locator('.startup-meter').waitFor();await page.waitForTimeout(1200)
    const label=`${w}/${h}/${locale}/${fontScale}`
    const bounds=await page.locator('#startup-status').evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,scrollHeight:el.scrollHeight}))
    report.layouts.push({label,...bounds})
    check(label+': no horizontal overflow',bounds.scrollWidth<=bounds.width+1)
    const meterBounds=await page.locator('.startup-meter').boundingBox(),metricBounds=await page.locator('.startup-metrics').boundingBox()
    check(label+': progress is visible without scrolling',meterBounds.y>=0&&meterBounds.y+meterBounds.height<=h)
    check(label+': resource count is visible without scrolling',metricBounds.y>=0&&metricBounds.y+metricBounds.height<=h)
    check(label+': phase meter uses real completed-stage count',await page.locator('.startup-meter').getAttribute('aria-valuenow')==='0')
    check(label+': no invented percent label',!/%/.test(await page.locator('.startup-copy').innerText()))
    await page.screenshot({path:path.join(out,`${w}-loading.png`),fullPage:true})
    const diagnostic=page.getByRole('button',{name:locale==='zh-CN'?'下载诊断详情':'Download diagnostic details',exact:true})
    await diagnostic.scrollIntoViewIfNeeded()
    const downloaded=page.waitForEvent('download');await diagnostic.click()
    const file=await downloaded;const saved=path.join(out,`${w}-diagnostic.json`);await file.saveAs(saved)
    const {readFile}=await import('node:fs/promises');const data=JSON.parse(await readFile(saved,'utf8'))
    check(label+': pending main module included in diagnostic',data.startup.assets.some(a=>a.url.endsWith('mount-boot-fixture.js')&&a.state==='pending'))
    check(label+': private URL query excluded',!JSON.stringify(data).includes('private=fixture'))
    check(label+': browser environment included',!!data.startup.environment.viewport&&!!data.startup.environment.apis)
    if(w===1440){
      await context.setOffline(true)
      const offlineFile=page.waitForEvent('download');await diagnostic.click()
      const f=await offlineFile,p=path.join(out,'offline-diagnostic.json');await f.saveAs(p)
      const offline=JSON.parse(await readFile(p,'utf8'))
      check('offline waiting: diagnostic is still downloadable',offline.status==='loading')
      check('offline waiting: actual online state is recorded',offline.startup.environment.online===false)
      await context.setOffline(false)
    }
    await page.evaluate(()=>window.startupFixture.attach())
    check(label+': meter follows requested interface stage',await page.locator('.startup-meter').getAttribute('aria-valuenow')==='3')
    await page.screenshot({path:path.join(out,`${w}-initializing.png`),fullPage:true})
    release();await page.evaluate(()=>window.startupFixture.guard.ready())
    check(label+': mounted interface releases loading surface',await page.locator('#startup-status').evaluate(el=>el.hidden))
    await page.evaluate(()=>window.startupFixture.fail())
    await page.locator('#startup-status[role="alert"]').waitFor()
    check(label+': real failure stops runtime and exposes recovery',await page.evaluate(()=>document.body.dataset.stopped==='1'))
    check(label+': destructive controls remain collapsed',!await page.locator('.startup-advanced').evaluate(el=>el.open))
    const warnBounds=await page.locator('#startup-status').evaluate(el=>({w:el.clientWidth,sw:el.scrollWidth}))
    check(label+': failure screen fits width',warnBounds.sw<=warnBounds.w+1)
    await page.locator('#startup-status').evaluate(el=>{el.scrollTop=0})
    await page.screenshot({path:path.join(out,`${w}-failure.png`),fullPage:true})
    if(w===1440){
      await page.evaluate(()=>{HTMLAnchorElement.prototype.click=function(){throw new Error('Fixture download denied')}})
      await page.getByRole('button',{name:'下载诊断详情',exact:true}).click()
      check('download denied: manual copy remains available',await page.locator('.startup-report').evaluate(el=>el.open)&&await page.locator('.startup-report textarea').inputValue()!=='')
    }
    await context.close()
  }
  {
    const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'})
    await silenceBrowserContext(context)
    const page=await context.newPage()
    await page.route('**/src/main.ts*',route=>route.abort())
    await page.goto(base,{waitUntil:'domcontentloaded'})
    check('entry script unavailable: styled native fallback stays visible',await page.locator('.startup-initial').isVisible())
    check('entry script unavailable: reload remains reachable',await page.locator('.startup-initial a').isVisible())
    await page.screenshot({path:path.join(out,'390-native-fallback.png')})
    await context.close()
  }
  check('no unhandled browser errors',report.errors.length===0)
}finally{await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');await browser.close()}
