import { chromium } from 'playwright'
import { mkdir,writeFile } from 'node:fs/promises'
import path from 'node:path'
const base=process.argv[2]??'http://127.0.0.1:5187',out=process.argv[3]??`F:/temp/codex/dimension-browser-${Date.now()}`
await mkdir(out,{recursive:true});process.env.TEMP=out;process.env.TMP=out
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=swiftshader']})
const results=[]
try {
  for(const mobile of [false,true]) {
    const context=await browser.newContext(mobile?{viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true}:{viewport:{width:1440,height:1000}})
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{window.dimensionWorkerCalls=0;const send=Worker.prototype.postMessage;Worker.prototype.postMessage=function(...args){dimensionWorkerCalls++;return send.apply(this,args)}})
    await page.goto(`${base}/tests/fixtures/dimension.html`)
    await page.waitForFunction(()=>window.dimensionFixture?.studio.getState().solveReady===true,{timeout:30000})
    const before=await page.evaluate(()=>{const s=dimensionFixture.studio.getState(),g=dimensionFixture.game(),a=g.draftAnalysis(s.doc,s.designId);return {objects:s.doc.spatial.objects.length,fusions:a.spatial.fusions.map(f=>({product:f.product,angle:f.angle})),ready:s.solveReady}})
    if(before.fusions.length!==1||before.fusions[0].product!=='fireEarthWater')throw new Error(`unexpected fusion ${JSON.stringify(before)}`)
    await page.screenshot({path:path.join(out,mobile?'mobile-initial.png':'desktop-initial.png')})
    const camera=page.getByLabel('视图',{exact:true});await camera.selectOption('front')
    const command=page.getByLabel('空间绘图命令');await command.fill('sphere x=-0.45 y=-0.2 z=0 r=0.12');await command.press('Enter')
    await page.waitForFunction(()=>dimensionFixture.studio.getState().doc.spatial.objects.length===7)
    await page.getByRole('button',{name:'复制图元',exact:true}).click()
    await page.waitForFunction(()=>dimensionFixture.studio.getState().doc.spatial.objects.length===8)
    await page.getByRole('button',{name:'撤销',exact:true}).click()
    await page.waitForFunction(()=>dimensionFixture.studio.getState().doc.spatial.objects.length===7)
    await page.getByRole('button',{name:'重做',exact:true}).click()
    await page.waitForFunction(()=>dimensionFixture.studio.getState().doc.spatial.objects.length===8)

    if(mobile)await page.getByRole('button',{name:'图元',exact:true}).click()
    await page.evaluate(()=>dimensionFixture.studio.getState().select([]))
    await page.getByLabel('选择图元 #7',{exact:true}).check();await page.getByLabel('选择图元 #8',{exact:true}).check()
    if(mobile)await page.getByRole('button',{name:'工具',exact:true}).click()
    await page.getByRole('button',{name:'两球交圆',exact:true}).click()
    await page.waitForFunction(()=>dimensionFixture.studio.getState().doc.spatial.objects.length===9)
    if(mobile)await page.getByRole('button',{name:'图元',exact:true}).click()
    await page.getByRole('button',{name:'#7 球域',exact:true}).click()
    if(mobile)await page.getByRole('button',{name:'工具',exact:true}).click()
    if(process.argv.includes('--debug'))await page.evaluate(()=>{
      window.dimensionInputLog=[]
      for(const type of ['focus','blur','input','keydown','keyup'])document.addEventListener(type,e=>{if(e.target?.getAttribute?.('aria-label')==='#7 x')dimensionInputLog.push({type,key:e.key,value:e.target.value})},true)
      dimensionFixture.studio.subscribe(s=>dimensionInputLog.push({type:'store',x:s.doc.spatial?.objects[6]?.p.x,selected:s.selection}))
    })
    await page.getByLabel('#7 x',{exact:true}).fill('-0.46');await page.getByLabel('#7 x',{exact:true}).press('Enter')
    if(process.argv.includes('--debug'))console.log(await page.evaluate(()=>({mobile:navigator.maxTouchPoints,logs:dimensionInputLog,input:document.querySelector('[aria-label="#7 x"]')?.value,objects:dimensionFixture.studio.getState().doc.spatial.objects.slice(-3)})))
    await page.waitForFunction(()=>Math.abs(dimensionFixture.studio.getState().doc.spatial.objects[6].p.x+.46)<1e-8)
    const bound=await page.evaluate(async()=>{const {resolveSpatial}=await import('/src/core/spatial/ops.ts');return resolveSpatial(dimensionFixture.studio.getState().doc).objects[8].p.x})
    if(Math.abs(bound+.43)>1e-8)throw new Error('bound circle failed to follow source: '+bound+' '+JSON.stringify(await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.slice(-3))))
    await page.waitForFunction(()=>dimensionFixture.studio.getState().solveReady===true)
    await page.locator('[data-guide="save"]').click()
    await page.waitForFunction(()=>{const s=dimensionFixture.studio.getState();return dimensionFixture.game().state.designs[s.designId].doc.spatial.objects.length===9})
    await page.getByRole('button',{name:'观察',exact:true}).click()
    const canvas=page.locator('[data-spatial-canvas] canvas'),box=await canvas.boundingBox()
    const cameraRequests=await page.evaluate(()=>dimensionWorkerCalls)
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*.7,box.y+box.height*.4,{steps:12});await page.mouse.up()
    await page.waitForTimeout(120)
    if(await page.evaluate(()=>dimensionWorkerCalls)!==cameraRequests)throw new Error('camera operation started computation')
    if(mobile) {
      const cdp=await context.newCDPSession(page),touch=async(type,x=0,y=0)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1}]})
      await touch('touchStart',box.x+box.width*.5,box.y+box.height*.5);await touch('touchMove',box.x+box.width*.6,box.y+box.height*.42);await touch('touchEnd')
      if(await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.length)!==9)throw new Error('observing touch drew geometry')
      await page.getByRole('button',{name:'绘图',exact:true}).click();await camera.selectOption('front');await page.getByRole('button',{name:'球域',exact:true}).click()
      await touch('touchStart',box.x+box.width*.48,box.y+box.height*.3);await touch('touchMove',box.x+box.width*.53,box.y+box.height*.3);await touch('touchEnd')
      await page.waitForFunction(()=>dimensionFixture.studio.getState().doc.spatial.objects.length===10)
      await touch('touchStart',box.x+box.width*.48,box.y+box.height*.3);await touch('touchMove',box.x+box.width*.52,box.y+box.height*.3);await touch('touchCancel')
      if(await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.length)!==10)throw new Error('cancelled touch committed a drawing')
    }
    await page.screenshot({path:path.join(out,mobile?'mobile-edited.png':'desktop-edited.png')})
    await page.getByRole('button',{name:'English',exact:true}).click()
    await page.screenshot({path:path.join(out,mobile?'mobile-english.png':'desktop-english.png')})
    const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,canvas:document.querySelector('[data-spatial-canvas]').getBoundingClientRect().toJSON(),text:document.body.textContent.includes('Spatial Workshop')}))
    const archive=await page.evaluate(async()=>{
      const {Game}=await import('/src/core/economy/game.ts'),{serialize,deserialize}=await import('/src/core/save/save.ts'),{updateShape,addShape}=await import('/src/core/sigil/ops.ts')
      const original=dimensionFixture.game(),id=original.state.designOrder.find(id=>original.state.designs[id].name==='磐面'),raw=JSON.parse(serialize(original.state));raw.schema=13;raw.flags['ink.0']=1
      const g=new Game(deserialize(JSON.stringify(raw)));if(!dimensionFixture.replace(g))throw Error('fixture state replacement blocked');dimensionFixture.ui.getState().openStudio(id);dimensionFixture.studio.getState().load(id)
      const before=dimensionFixture.studio.getState().doc,shape=before.shapes[0],changed=updateShape(before,shape.id,{...shape.p,R:.24})
      dimensionFixture.studio.getState().commit(changed)
      const locked=dimensionFixture.studio.getState().doc.shapes[0].p.R===shape.p.R
      dimensionFixture.studio.getState().live(changed,true)
      const liveLocked=dimensionFixture.studio.getState().doc.shapes[0].p.R===shape.p.R
      const added=addShape(before,'tri',{cx:.4,cy:0,R:.1,rot:0}).doc;dimensionFixture.studio.getState().commit(added)
      return {locked,liveLocked,initialToolAllowed:dimensionFixture.studio.getState().doc.shapes.length===2,productionHeld:g.productionShape(id)===undefined,diagnostic:{id,prim:shape.prim,unlocked:g.isUnlocked('prim',shape.prim),migrated:g.state.flags['dimension.migrated'],research:g.state.research,liveOwner:dimensionFixture.game()===g,beforeR:shape.p.R,afterR:dimensionFixture.studio.getState().doc.shapes[0].p.R}}
    })
    if(!archive.locked||!archive.liveLocked||!archive.initialToolAllowed||!archive.productionHeld)throw new Error('archived edit permissions failed: '+JSON.stringify(archive))
    results.push({mobile,before,layout,archive,errors})
    if(errors.length||layout.scroll>layout.width+2||layout.canvas.height<180)throw new Error(JSON.stringify(results.at(-1)))
    await context.close()
  }
}finally{await browser.close();await writeFile(path.join(out,'browser.json'),JSON.stringify(results,null,2))}
console.log(JSON.stringify({out,results},null,2))
