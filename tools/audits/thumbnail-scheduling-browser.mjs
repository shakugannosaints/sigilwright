import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync,writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
const [origin='http://127.0.0.1:5197',output='F:/temp/codex/thumbnail-browser.json']=process.argv.slice(2)
const browser=await chromium.launch({channel:'msedge',headless:true}),report={checks:[],errors:[],warnings:[]}
try {
 const page=await browser.newPage({viewport:{width:800,height:600}})
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning')report.warnings.push(m.text())})
 await page.addInitScript(()=>{
  window.rasters=0;const blob=HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob=function(cb,...args){window.rasters++;return blob.call(this,value=>setTimeout(()=>cb(value),150),...args)}
 })
 await page.goto(origin+'/tests/fixtures/thumbnail-scheduling.html')
 await page.waitForFunction(()=>window.rasters>0)
 await page.getByRole('button',{name:'隐藏重复预览',exact:true}).click()
 await page.waitForFunction(()=>document.querySelector('[data-tile="second"] svg')?.dataset.thumbReady==='true')
 const initial=await page.evaluate(()=>({rasters:window.rasters,bottom:document.querySelector('[data-tile="bottom"] svg').dataset.thumbReady,
  href:document.querySelector('[data-tile="second"] image').getAttribute('href')}))
 assert.equal(initial.rasters,2,'one shared nested layer and one shared composed thumbnail')
 assert.equal(initial.bottom,'false');report.checks.push({scenario:'shared-job-survives-hidden-consumer',rasters:initial.rasters,offscreenDeferred:true})
 const deep=await page.evaluate(async()=>{
  const {nestedBitmaps}=await import('/src/ui/sigil/bitmap.tsx'),{buildNestedDrawing}=await import('/src/ui/sigil/nested.ts')
  const {addShape}=await import('/src/core/sigil/ops.ts'),{emptyDoc}=await import('/src/core/sigil/types.ts')
  const root=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.7,rot:0,did:1}).doc
  const middle=addShape(emptyDoc(),'sub',{cx:0,cy:0,r:.7,rot:0,did:2}).doc
  const leaf=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:0}).doc
  const plan=buildNestedDrawing(root.shapes,id=>id==='d1'?middle:id==='d2'?leaf:undefined),colors=new Map([['--ink','#e8c47a']])
  const abort=new AbortController(),first=nestedBitmaps(plan,colors,{ppu:40,version:'deep',signal:abort.signal})
  const cancelled=first.then(()=>'',e=>e.name),second=nestedBitmaps(plan,colors,{ppu:40,version:'deep'})
  await new Promise(resolve=>setTimeout(resolve,20));abort.abort()
  const layers=await second
  return {cancelled:await cancelled,survivor:layers[0].bitmap.href.startsWith('data:image/png')}
 })
 assert.equal(deep.cancelled,'AbortError');assert.equal(deep.survivor,true);report.checks.push({scenario:'shared-descendant-cancellation',...deep})
 await page.getByRole('button',{name:'修改引用图稿',exact:true}).click()
 const retained=await page.locator('[data-tile="second"] image').getAttribute('href')
 assert.equal(retained,initial.href,'retain completed image while updating')
 await page.waitForFunction(old=>document.querySelector('[data-tile="second"] image').getAttribute('href')!==old,initial.href)
 report.checks.push({scenario:'reference-edit',lastImageRetained:true,newImage:true})
 await page.locator('[data-tile="bottom"]').scrollIntoViewIfNeeded()
 await page.waitForFunction(()=>document.querySelector('[data-tile="bottom"] svg').dataset.thumbReady==='true')
 report.checks.push({scenario:'scroll-into-view',ready:true})
 // Portable PNG transport and cancellation remain available without observers.
 const fallback=await browser.newPage({viewport:{width:800,height:600}})
 fallback.on('pageerror',e=>report.errors.push(e.message))
 await fallback.addInitScript(()=>{window.IntersectionObserver=undefined})
 await fallback.goto(origin+'/tests/fixtures/thumbnail-scheduling.html')
 await fallback.waitForFunction(()=>{const images=[...document.querySelectorAll('[data-thumb-ready]')];return images.length===3&&images.every(x=>x.dataset.thumbReady==='true')})
 report.checks.push({scenario:'observer-unavailable',ready:true})
 const pixels=await fallback.evaluate(async()=>{
  const {rasterSvg}=await import('/src/ui/sigil/bitmap.tsx')
  const b=await rasterSvg('<svg width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" fill="#ff0000"/></svg>',32,new Map())
  const im=new Image();im.src=b.href;await im.decode();const c=document.createElement('canvas');c.width=c.height=32
  const ctx=c.getContext('2d');ctx.drawImage(im,0,0);const data=ctx.getImageData(0,0,32,32).data
  return {png:b.href.startsWith('data:image/png'),exact:[...data].every((v,i)=>v===[255,0,0,255][i%4])}
 })
 assert.equal(pixels.png,true);assert.equal(pixels.exact,true);report.checks.push({scenario:'png-pixel-contract',...pixels})
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[])
 mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report))
} finally {await browser.close()}
