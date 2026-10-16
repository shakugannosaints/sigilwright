import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Isolated browser storage; never reads the player's browser profile.
const base=process.argv[2]||'http://127.0.0.1:5190'
const output=process.argv[3]||'F:/temp/codex/sigilwright-planar-paint-20261016'
mkdirSync(output,{recursive:true})
const scratch=join(output,'browser-temp');mkdirSync(scratch,{recursive:true})
process.env.TMP=scratch;process.env.TEMP=scratch
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(existsSync(edge)?edge:undefined)})
const results=[],errors=[]
async function exercise(viewport,mobile=false,scaled=false){
 const name=mobile?(viewport.height<600?'small-mobile':'mobile'):scaled?'scaled-desktop':'desktop'
 const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,locale:'zh-CN'})
 const page=await context.newPage();page.setDefaultTimeout(15000)
 page.on('pageerror',e=>errors.push({name,error:e.message}))
 const capture=async label=>{
  for(let n=0;n<8&&await page.locator('.toast-x:visible').count();n++)await page.locator('.toast-x:visible').first().click()
  await page.screenshot({path:join(output,`${name}-${label}.png`)})
  writeFileSync(join(output,`${name}-${label}.yml`),await page.locator('body').ariaSnapshot())
 }
 const world=(x,y=0)=>page.locator('[data-studio-layer="geometry"] > g').first().evaluate((el,p)=>{
  const q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());return {x:q.x,y:q.y}
 },{x,y})
 const layout=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 const click=async(x,y=0)=>{await layout();const p=await world(x,y);await page.mouse.click(p.x,p.y)}
 const ready=async()=>{await layout();await page.waitForFunction(()=>window.paintAudit.useStudio.getState().paintStatus==='ready');await layout()}
 const colors=points=>page.evaluate(points=>points.map(([x,y])=>window.paintAudit.areaColorAt(window.paintAudit.useStudio.getState().doc,{x,y})?.color??null),points)
 const color=async e=>{const swatch=page.locator(`[data-paint-color="${e}"]`);await swatch.scrollIntoViewIfNeeded();await swatch.click()}
 const enter=async()=>{await page.locator('[data-tool="paint"]').click();await ready();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))}
 try{
  await page.addInitScript(()=>localStorage.setItem('sigilwright.settings.v1',JSON.stringify({locale:'zh-CN',music:0,sfx:0,guide:false,reduceMotion:true,geometrySound:false,performanceWarnings:false})))
  await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForSelector('button')
  await page.evaluate(async()=>{
   const [{Game},{replaceGame,stopLoop,initializeSaves},{useUI},{useStudio},ops,types,areas,drawing,save,i18n]=await Promise.all([
    import('/src/core/economy/game.ts'),import('/src/ui/runtime.ts'),import('/src/ui/store.ts'),import('/src/ui/studio/studioStore.ts'),import('/src/core/sigil/ops.ts'),import('/src/core/sigil/types.ts'),import('/src/core/paint/areas.ts'),import('/src/core/paint/drawing.ts'),import('/src/core/save/save.ts'),import('/src/i18n/index.ts'),
   ])
   await initializeSaves();stopLoop();const g=new Game();g.state.ward=4;g.state.research=['r.sub','r.sub.cycle','r.arc'];g.state.flags.started=1;g.invalidate();replaceGame(g)
   useUI.setState(s=>({view:'studio',modal:null,studioDesign:undefined,studioResume:false,studioNonce:s.studioNonce+1,settings:{...s.settings,music:0,sfx:0,guide:false,reduceMotion:true,geometrySound:false,performanceWarnings:false}}))
   useStudio.getState().load(undefined)
   window.paintAudit={g,useUI,useStudio,...ops,...types,...areas,...drawing,...save,...i18n}
  })
  await page.locator('[data-studio-layer="geometry"]').waitFor()
  if(scaled)await page.evaluate(()=>window.paintAudit.useUI.getState().setSettings({uiScale:1.25,fontScale:1.15}))
  await page.evaluate(()=>{
   const a=window.paintAudit;let d=a.emptyDoc();d=a.addShape(d,'circle',{cx:-.25,cy:0,r:.5}).doc;d=a.addShape(d,'circle',{cx:.25,cy:0,r:.5}).doc
   a.useStudio.getState().set({name:'二维染色试绘',solveEnabled:false});a.useStudio.getState().commit(d,[])
  })
  await enter()
  const panel=await page.locator('[data-paint-toolbar]').boundingBox()
  assert.ok(panel&&panel.x>=0&&panel.y>=0&&panel.x+panel.width<=viewport.width+1&&panel.y+panel.height<=viewport.height+1,JSON.stringify(panel))
  const center=await world(0)
  assert.ok(!mobile||center.y<panel.y-4,'mobile drawing center is covered by coloring toolbar')
  assert.ok(mobile||center.x>panel.x+panel.width+4,'desktop drawing center is covered by coloring toolbar')
  await color('fire');await click(-.5)
  await color('water');await click(0)
  await color('wind');await click(.5)
  assert.deepEqual(await colors([[-.5,0],[0,0],[.5,0]]),['fire','water','wind'])
  await capture('regions')
  const undo=await page.evaluate(()=>window.paintAudit.useStudio.getState().undo.length)
  await color('earth');const a=await world(-.5),b=await world(.5)
  await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:30});await page.mouse.up()
  assert.deepEqual(await colors([[-.5,0],[0,0],[.5,0]]),['earth','earth','earth'])
  assert.equal(await page.evaluate(()=>window.paintAudit.useStudio.getState().undo.length),undo+1)
  await page.keyboard.press('Control+z');assert.deepEqual(await colors([[-.5,0],[0,0],[.5,0]]),['fire','water','wind'])
  await page.keyboard.press('Control+Shift+z');assert.deepEqual(await colors([[-.5,0],[0,0],[.5,0]]),['earth','earth','earth'])
  await page.keyboard.press('Control+z')
  await page.locator('[data-paint-tool="erase"]').click();await click(0)
  assert.deepEqual(await colors([[-.5,0],[0,0],[.5,0]]),['fire',null,'wind'])
  await page.locator('[data-paint-tool="picker"]').click();await click(-.5)
  assert.equal(await page.evaluate(()=>window.paintAudit.useStudio.getState().planarPaint.color),'fire')
  await page.keyboard.down('Alt');await click(.5);await page.keyboard.up('Alt')
  assert.equal(await page.evaluate(()=>window.paintAudit.useStudio.getState().planarPaint.color),'wind')
  await page.locator('[data-paint-tool="stroke"]').click();await color('water')
  await click(-.25+.5*Math.cos(1),.5*Math.sin(1))
  assert.ok(await page.evaluate(()=>window.paintAudit.useStudio.getState().doc.shapes[0].paint?.length))
  await page.locator('[data-paint-range="range"]').click();await color('fire')
  const before=await page.evaluate(()=>window.paintAudit.useStudio.getState().undo.length)
  const p=await world(-.25+.5*Math.cos(-.3),.5*Math.sin(-.3));await page.mouse.move(p.x,p.y);await page.mouse.down()
  for(let i=1;i<=30;i++){const a=-.3+i*.02,q=await world(-.25+.5*Math.cos(a),.5*Math.sin(a));await page.mouse.move(q.x,q.y)}
  await page.mouse.up()
  const bands=await page.evaluate(()=>window.paintAudit.useStudio.getState().doc.shapes[0].paint)
  assert.ok(bands.some(b=>b.color==='fire'&&b.from===0));assert.ok(bands.some(b=>b.color==='fire'&&b.to===1))
  assert.equal(await page.evaluate(()=>window.paintAudit.useStudio.getState().undo.length),before+1)
  await capture('stroke-range')
  const original=await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc))
  const start=await world(-.25,.5),end=await world(-.75,0)
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});await page.keyboard.press('Escape');await page.mouse.up()
  assert.equal(await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc)),original)
  await page.mouse.move(end.x+2,end.y+2);assert.equal(await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc)),original)
  if(mobile){
   await page.locator('[data-paint-tool="fill"]').click();await ready()
   const original=await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc)),q=await world(0)
   const session=await context.newCDPSession(page)
   await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:q.x,y:q.y,id:1}]})
   await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:q.x,y:q.y,id:1},{x:q.x+25,y:q.y+20,id:2}]})
   await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:q.x-10,y:q.y-10,id:1},{x:q.x+40,y:q.y+30,id:2}]})
   await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
   assert.equal(await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc)),original)
  }
  await page.evaluate(()=>{
   const a=window.paintAudit;let d=a.emptyDoc();d=a.addShape(d,'circle',{cx:-.4,cy:0,r:.18}).doc;d=a.addShape(d,'circle',{cx:.4,cy:0,r:.18}).doc
   const s=a.useStudio.getState();s.commit(d,[]);s.set({planarPaint:{...a.defaultPaintEditor(),rotations:2},planarView:{zoom:1,px:0,py:0}})
  })
  await page.locator('[data-paint-tool="fill"]').click();await ready();await color('fire');await click(-.4)
  assert.deepEqual(await colors([[-.4,0],[.4,0]]),['fire','fire'])
  await capture('symmetry')
  await page.keyboard.press('Control+z');assert.deepEqual(await colors([[-.4,0],[.4,0]]),[null,null])
  await page.evaluate(()=>window.paintAudit.setLocale('en-US'))
  assert.match(await page.locator('[data-paint-toolbar]').innerText(),/Coloring/)
  await capture('english')
  await page.evaluate(()=>{const a=window.paintAudit;a.setLocale('zh-CN');a.useStudio.getState().select(['s1'])})
  if(mobile)await page.locator('.paint-mobile-options').click()
  await page.locator('.paint-editor-details summary').click()
  await color('water')
  const labels=await page.evaluate(()=>[window.paintAudit.t('coating.from'),window.paintAudit.t('coating.to')])
  await page.getByRole('spinbutton',{name:labels[0],exact:true}).fill('80')
  await page.getByRole('spinbutton',{name:labels[1],exact:true}).fill('20')
  await page.getByRole('button',{name:'应用到所选图元（1）',exact:true}).click()
  assert.deepEqual(await page.evaluate(()=>window.paintAudit.useStudio.getState().doc.shapes[0].paint.map(b=>[b.from,b.to,b.color])),[[0,.2,'water'],[.8,1,'water']])
  await color('wind');await page.getByRole('combobox',{name:'替换墨色',exact:true}).selectOption('water')
  await page.getByRole('button',{name:'替换本阵同色',exact:true}).click()
  assert.ok(await page.evaluate(()=>window.paintAudit.useStudio.getState().doc.shapes[0].paint.every(b=>b.color==='wind')))
  await page.getByLabel('仅涂选区',{exact:true}).check()
  if(mobile)await page.locator('.paint-mobile-options').click()
  else await page.locator('.paint-editor-details summary').click()
  await page.locator('[data-paint-tool="stroke"]').click();await page.locator('[data-paint-range="whole"]').click()
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const selectedOnly=await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc))
  await click(.58)
  assert.equal(await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc)),selectedOnly)

  const ids=await page.evaluate(()=>{
   const a=window.paintAudit;let leaf=a.addShape(a.emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:Math.PI/2}).doc
   const g=a.paintFaces(leaf);leaf=a.fillArea(leaf,a.regionFill(g,a.faceAt(g,{x:0,y:0})),'fire')
   const child=a.g.createDesign('共享子阵',leaf),body=a.addShape(a.emptyDoc(),'sub',{cx:0,cy:0,r:.5,did:Number(child.slice(1)),rot:0}).doc
   const parent=a.g.createDesign('染色母阵',body,undefined,true)
   a.useStudio.getState().load(parent);a.useStudio.getState().set({solveEnabled:false});a.useStudio.getState().setTool('paint')
   a.useUI.setState(s=>({studioDesign:parent,studioResume:false,studioNonce:s.studioNonce+1}))
   return {child,parent}
  })
  await ready();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  await click(0)
  assert.match(await page.locator('.paint-child-edit').innerText(),/共享子阵/)
  assert.match(await page.locator('.paint-child-edit').innerText(),/保存会同步所有引用/)
  await capture('child-scope')
  await page.getByRole('button',{name:'打开子阵编辑',exact:true}).click()
  await page.waitForFunction(id=>window.paintAudit.useStudio.getState().designId===id&&window.paintAudit.useStudio.getState().tool==='paint',ids.child)
  await ready();await page.evaluate(()=>{window.paintAudit.useStudio.getState().set({solveEnabled:false})})
  await color('water');await click(0)
  await page.locator('[data-guide="save"]').click()
  assert.equal(await page.evaluate(id=>window.paintAudit.areaColorAt(window.paintAudit.g.state.designs[id].doc,{x:0,y:0})?.color,ids.child),'water')
  await page.locator('.paint-return').click()
  await page.waitForFunction(id=>window.paintAudit.useStudio.getState().designId===id&&window.paintAudit.useStudio.getState().tool==='paint',ids.parent)
  await page.locator('[data-studio-layer="geometry"] defs [data-area-overlay] path[fill="#72A9E4"]').first().waitFor({state:'attached'})
  await ready()
  await capture('child-return')
  const savedDoc=await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc))
  await page.locator('.paint-mode-head').getByRole('button',{name:'?',exact:true}).click()
  await page.getByRole('heading',{name:/二维染色工具$/}).first().waitFor()
  assert.equal(await page.locator('[data-wiki-diagram="paint-region"] [data-area-overlay] path[data-fill]').count(),3)
  await capture('wiki')
  await page.locator('[data-wiki-example="paint-region"]').scrollIntoViewIfNeeded();await capture('wiki-example')
  await page.getByRole('button',{name:'阵图工坊',exact:true}).click()
  await page.locator('[data-paint-toolbar]').waitFor()
  assert.equal(await page.evaluate(()=>JSON.stringify(window.paintAudit.useStudio.getState().doc)),savedDoc)
  if(!mobile){
   await page.evaluate(async()=>{const runtime=await import('/src/ui/runtime.ts');runtime.saveNow();await runtime.flushSaves()})
   await page.reload({waitUntil:'domcontentloaded'})
   await page.waitForSelector('button')
   await page.evaluate(async()=>{const runtime=await import('/src/ui/runtime.ts');await runtime.initializeSaves();await runtime.enterPreparedGame();const {useUI}=await import('/src/ui/store.ts');useUI.getState().resumeStudio()})
   await page.locator('[data-paint-toolbar]').waitFor()
   const restored=await page.evaluate(async()=>{const [{useStudio},{game},{areaColorAt}]=await Promise.all([import('/src/ui/studio/studioStore.ts'),import('/src/ui/runtime.ts'),import('/src/core/paint/areas.ts')]);return {doc:JSON.stringify(useStudio.getState().doc),color:areaColorAt(game.state.designs[useStudio.getState().doc.shapes[0].p.did?'d'+useStudio.getState().doc.shapes[0].p.did:''].doc,{x:0,y:0})?.color}})
   assert.equal(restored.doc,savedDoc);assert.equal(restored.color,'water')
   await capture('restored')
  }
  results.push({name,viewport,checks:['region fills','drag one undo','erase','picker and Alt picker','stroke section','wrapped drag range','Escape rollback','symmetry batch','bilingual UI','precise batch ranges','replace local color','selection scope','shared child edit and return','wiki example and retained draft',...(mobile?['pinch rollback','unobstructed paint viewport']:['native save and reload'])]})
 }catch(error){await capture('failure');throw error}finally{await context.close()}
}
async function workerColors(){
 const context=await browser.newContext(),page=await context.newPage()
 try{
  await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForSelector('button')
  const result=await page.evaluate(async()=>{
   const [{NestedTileClient},{packNestedPaint},{buildNestedDrawing},ops,types,areas]=await Promise.all([
    import('/src/ui/sigil/tile-client.ts'),import('/src/ui/sigil/render.tsx'),import('/src/ui/sigil/nested.ts'),import('/src/core/sigil/ops.ts'),import('/src/core/sigil/types.ts'),import('/src/core/paint/areas.ts'),
   ])
   const fill=(doc,color)=>{const g=areas.paintFaces(doc);return areas.fillArea(doc,areas.regionFill(g,areas.faceAt(g,{x:0,y:0})),color)}
   let child=ops.addShape(types.emptyDoc(),'circle',{cx:0,cy:0,r:.9}).doc;child=fill(child,'fire')
   child=ops.addShape(child,'circle',{cx:0,cy:0,r:.3}).doc;child=fill(child,undefined)
   const parent=ops.addShape(fill(types.emptyDoc(),'water'),'sub',{cx:0,cy:0,r:.8,rot:0,did:1}).doc
   const root=ops.addShape(types.emptyDoc(),'sub',{cx:0,cy:0,r:1,rot:0,did:2}).doc
   const plan=packNestedPaint(buildNestedDrawing(root.shapes,id=>id==='d1'?child:id==='d2'?parent:undefined))
   const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d'),client=new NestedTileClient()
   try{
    const stats=await client.paint({plan,view:{width:256,height:256,ox:128,oy:128,ppu:110,dpr:1},ink:'#e8c47a',opacity:1,stroke:1},(tile,bitmap)=>ctx.drawImage(bitmap,tile.x,tile.y),new AbortController().signal)
    return {center:[...ctx.getImageData(128,128,1,1).data],ring:[...ctx.getImageData(172,128,1,1).data],stats,image:canvas.toDataURL('image/png')}
   }finally{client.dispose()}
  })
  assert.ok(Math.abs(result.center[0]-114)<=2&&Math.abs(result.center[2]-228)<=2&&Math.abs(result.center[3]-82)<=2,JSON.stringify(result.center))
  assert.ok(result.ring[0]>result.center[0]+20&&result.ring[2]<result.center[2]-30,JSON.stringify(result.ring))
  writeFileSync(join(output,'nested-worker-colors.png'),Buffer.from(result.image.split(',')[1],'base64'))
  delete result.image;results.push({name:'nested-worker-colors',checks:['shared vector/worker scene','child erase retains parent color'],...result})
 }finally{await context.close()}
}
try{
 await exercise({width:1440,height:1000})
 await exercise({width:390,height:844},true)
 await exercise({width:320,height:568},true)
 await exercise({width:900,height:600},false,true)
 await workerColors()
 assert.deepEqual(errors,[])
 writeFileSync(join(output,'report.json'),JSON.stringify({results,errors},null,2))
 console.log(JSON.stringify({results,errors,output},null,2))
}finally{await browser.close()}
