import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir,writeFile } from 'node:fs/promises'
import path from 'node:path'
const base=process.argv[2]??'http://127.0.0.1:5189',out=path.resolve(process.argv[3]??'docs/reviews/2026-10-13/dimension-v2')
await mkdir(out,{recursive:true});const scratch='F:/temp/codex/dimension-v2/browser';await mkdir(scratch,{recursive:true});process.env.TEMP=scratch;process.env.TMP=scratch
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const report={scope:'Headless Edge with software WebGL; touch is CDP simulation, not a physical phone or hardware FPS measurement.',cases:[]}
const state=page=>page.evaluate(()=>{const s=dimensionFixture.studio.getState();return {doc:JSON.stringify(s.doc),undo:s.undo.length,editor:s.spatialEditor,planarView:s.planarView}})
const camera=async(page)=>JSON.parse(await page.locator('[data-spatial-canvas] canvas').getAttribute('data-camera'))
const jobs=page=>page.evaluate(()=>dimensionJobs.filter(j=>['analysis','economy','library'].includes(j.role)).length)
const ready=page=>page.waitForFunction(()=>dimensionFixture.studio.getState().solveReady,{timeout:30000})
function anchoredPoint(cam,box,x,y,up,aspect=box.width/box.height){
  const [pos,target,zoom]=cam,sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>a.map(v=>v/Math.hypot(...a))
  const forward=unit(sub(target,pos)),right=unit(cross(forward,up)),vertical=cross(right,forward),sx=(2*(x-box.x)/box.width-1)*1.4*aspect/zoom,sy=(1-2*(y-box.y)/box.height)*1.4/zoom
  return target.map((v,i)=>v+right[i]*sx+vertical[i]*sy)
}
try{
  for(const mobile of [false,true]){
    const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      window.dimensionJobs=[];window.dimensionMessageDelay=0
      const Native=Worker
      window.Worker=class extends Native{
        constructor(url,options){super(url,options);this.auditRole=options?.name;this.addEventListener('message',e=>{if(!e.auditDelayed&&dimensionMessageDelay){e.stopImmediatePropagation();const delay=dimensionMessageDelay;setTimeout(()=>{const copy=new MessageEvent('message',{data:e.data});Object.defineProperty(copy,'auditDelayed',{value:true});this.dispatchEvent(copy)},delay)}},true)}
        postMessage(data,...args){dimensionJobs.push({role:data?.role??this.auditRole,id:data?.id});return super.postMessage(data,...args)}
      }
    })
    await page.goto(`${base}/tests/fixtures/dimension.html`);await ready(page);await page.waitForTimeout(400)
    const canvas=page.locator('[data-spatial-canvas] canvas'),box=await canvas.boundingBox(),cx=box.x+box.width*.5,cy=box.y+box.height*.5
    if(!mobile){
      const before=await state(page),count=await jobs(page),cam=await camera(page)
      await page.mouse.move(cx,cy);await page.mouse.down({button:'middle'});await page.mouse.move(cx+60,cy+30,{steps:8});await page.mouse.up({button:'middle'})
      await page.waitForTimeout(30);assert.notDeepEqual(await camera(page),cam)
      await page.keyboard.down('Shift');await page.mouse.down({button:'middle'});await page.mouse.move(cx+100,cy+40,{steps:6});await page.mouse.up({button:'middle'});await page.keyboard.up('Shift')
      await page.waitForTimeout(30);const pan=await camera(page);assert.notDeepEqual(pan[1],cam[1])
      await page.keyboard.down('Control');await page.mouse.down({button:'middle'});await page.mouse.move(cx+100,cy-40,{steps:6});await page.mouse.up({button:'middle'});await page.keyboard.up('Control')
      await page.waitForTimeout(30);assert.notEqual((await camera(page))[2],pan[2])
      await page.mouse.move(box.x+box.width*.68,box.y+box.height*.41)
      const x=box.x+box.width*.68,y=box.y+box.height*.41,pre=await camera(page),up=(await state(page)).editor.camera.up,aspect=await canvas.evaluate(el=>el.parentElement.clientWidth/el.parentElement.clientHeight),anchor=anchoredPoint(pre,box,x,y,up,aspect)
      await page.mouse.wheel(0,-90);await page.waitForTimeout(100)
      const after=anchoredPoint(await camera(page),box,x,y,up,aspect);const pixelDrift=Math.hypot(...after.map((v,i)=>v-anchor[i]))*pre[2]*box.height/2.8;assert.ok(pixelDrift<.5,`wheel anchor drift ${pixelDrift}px`)
      assert.equal((await state(page)).doc,before.doc);assert.equal((await state(page)).undo,before.undo);assert.equal(await jobs(page),count)
      await page.evaluate(()=>dimensionFixture.studio.getState().select(['v2']));await canvas.focus()
      for(const [key,text]of [['g','x0.02'],['r','z90'],['s','1.1']]){const n=(await state(page)).undo;await page.keyboard.press(key);await page.keyboard.type(text);await page.keyboard.press('Enter');assert.equal((await state(page)).undo,n+1)}
      const completed=await state(page);await page.keyboard.press('g');await page.keyboard.type('y0.04');await page.keyboard.press('Escape');assert.equal((await state(page)).doc,completed.doc);assert.equal((await state(page)).undo,completed.undo)
      await page.getByRole('button',{name:'撤销',exact:true}).click();await page.getByRole('button',{name:'重做',exact:true}).click();assert.equal((await state(page)).doc,completed.doc)
      await page.screenshot({path:path.join(out,'desktop-controls.png')})
      const spatial=await state(page),savedCam=await camera(page)
      await page.getByRole('button',{name:'切换到二维',exact:true}).click()
      await page.evaluate(async()=>{const {addShape}=await import('/src/core/sigil/ops.ts');const s=dimensionFixture.studio.getState();s.commit(addShape(s.doc,'tri',{cx:0,cy:0,R:.3,rot:0}).doc);s.set({name:'二维草稿'});s.setTool('circle')})
      const flat=page.locator('.studio-canvas'),fb=await flat.boundingBox();await page.mouse.move(fb.x+fb.width*.6,fb.y+fb.height*.4);const pv=(await state(page)).planarView
      await page.mouse.wheel(0,-90);await page.waitForTimeout(100);const zoomed=(await state(page)).planarView;assert.ok(zoomed.zoom>pv.zoom)
      const planar=await state(page);await page.getByRole('button',{name:'切换到三维',exact:true}).click();await page.waitForTimeout(100)
      assert.equal((await state(page)).doc,spatial.doc);const restoredCam=await camera(page);assert.ok(restoredCam.flat(2).every((v,i)=>Math.abs(v-savedCam.flat(2)[i])<1e-8))
      await page.getByRole('button',{name:'切换到二维',exact:true}).click();assert.equal((await state(page)).doc,planar.doc);assert.deepEqual((await state(page)).planarView,zoomed)
      await page.getByRole('button',{name:'切换到三维',exact:true}).click();await ready(page)
      // Deliver an old result after the newer document has already been accepted.
      await page.evaluate(async()=>{dimensionMessageDelay=450;const {updateSpatial}=await import('/src/core/spatial/ops.ts');const s=dimensionFixture.studio.getState();s.commit(updateSpatial(s.doc,'v1',{r:.31}))})
      await page.waitForTimeout(160)
      await page.evaluate(async()=>{dimensionMessageDelay=0;const {updateSpatial}=await import('/src/core/spatial/ops.ts');const s=dimensionFixture.studio.getState();s.commit(updateSpatial(s.doc,'v1',{r:.32}))})
      await ready(page);await page.waitForTimeout(550)
      assert.equal(await page.evaluate(()=>{const s=dimensionFixture.studio.getState();return dimensionFixture.game().draftAnalysis(s.doc,s.designId).spatial.spheres[0].r}),.32)
      await page.evaluate(()=>{const g=dimensionFixture.game();g.state.research=g.state.research.filter(id=>!id.startsWith('r.dimension.')).concat(['r.dimension.entry','r.dimension.spheres']);g.invalidate()})
      await page.waitForTimeout(150);const locked=await state(page)
      const command=page.getByLabel('空间绘图命令');await command.fill('circle x=0 y=0 z=0 r=0.1 rx=45');await command.press('Enter')
      assert.equal((await state(page)).doc,locked.doc);assert.match(await page.locator('.spatial-error').innerText(),/自由定面/)
      await page.getByRole('button',{name:'空间圆',exact:true}).hover();await page.waitForTimeout(450);assert.match(await page.getByRole('tooltip').innerText(),/同心等径|空间圆/)
      await page.screenshot({path:path.join(out,'locked-plane-tooltip.png')})
      report.cases.push({desktop:true,navigationLeavesGeometry:true,pointerCenteredZoom:true,modalTransformsAndUndo:true,independentDraftsAndCameras:true,staleWorkerIgnored:true,commandPermission:true,conceptTooltip:true})
    }else{
      const cdp=await context.newCDPSession(page),touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})
      await page.getByLabel('视图',{exact:true}).selectOption('plane');await page.getByRole('button',{name:'球域',exact:true}).click()
      const n=await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.length),p={x:box.x+box.width*.45,y:box.y+box.height*.3,id:1},q={...p,x:p.x+20}
      await touch('touchStart',[p]);await touch('touchMove',[q]);await touch('touchEnd');await page.waitForFunction(n=>dimensionFixture.studio.getState().doc.spatial.objects.length===n+1,n)
      await touch('touchStart',[p]);await touch('touchMove',[q]);await touch('touchCancel');assert.equal(await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.length),n+1)
      await touch('touchStart',[p]);await touch('touchMove',[q]);const p2={x:p.x+70,y:p.y+25,id:2};await touch('touchStart',[q,p2]);await touch('touchMove',[{...q,x:q.x+10},{...p2,x:p2.x+15}]);await touch('touchEnd')
      assert.equal(await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.length),n+1)
      await page.getByRole('button',{name:'观察',exact:true}).click();await touch('touchStart',[p]);await touch('touchMove',[q]);await touch('touchEnd');assert.equal(await page.evaluate(()=>dimensionFixture.studio.getState().doc.spatial.objects.length),n+1)
      await page.screenshot({path:path.join(out,'mobile-drawing.png')});await page.getByRole('button',{name:'解析',exact:true}).click();await ready(page);await page.screenshot({path:path.join(out,'mobile-analysis.png')})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
      report.cases.push({simulatedTouch:true,positiveDrawing:true,cancelDoesNotDraw:true,multitouchDoesNotDraw:true,observeDoesNotDraw:true,narrowLayout:true})
    }
    // Passive previews stop, the active canvas and explicit mixed-dimension export remain available.
    await page.getByRole('button',{name:'重置夹具',exact:true}).click();await ready(page)
    await page.evaluate(()=>dimensionFixture.ui.setState(s=>({settings:{...s.settings,sigilPreviews:false}})))
    const startJobs=await page.evaluate(()=>dimensionJobs.length);await page.getByRole('button',{name:'蓝图',exact:true}).click();await page.waitForTimeout(350)
    assert.ok(await page.locator('[data-sigil-preview="disabled"]').count()>0)
    assert.equal(await page.evaluate(start=>dimensionJobs.slice(start).filter(j=>j.role==='library').length,startJobs),0)
    await page.screenshot({path:path.join(out,mobile?'mobile-previews-off.png':'desktop-previews-off.png')})
    await page.getByRole('button',{name:'阵图工坊',exact:true}).click();await page.locator('[data-spatial-canvas] canvas').waitFor()
    const exported=await page.evaluate(async()=>{const {captureShare}=await import('/src/ui/share/source.ts'),{artworkSvg}=await import('/src/ui/share/export.tsx'),{shareStyle}=await import('/src/ui/share/presentation.tsx');const g=dimensionFixture.game(),s=dimensionFixture.studio.getState(),before=g.economicForDoc(s.doc,s.designId).output.fireEarthWater.toString(),source=captureShare(g.state,{designId:s.designId}),svg=artworkSvg(source.art,640,shareStyle('sigil'));return {unchanged:before===g.economicForDoc(s.doc,s.designId).output.fireEarthWater.toString(),svg:svg.includes('<path'),deps:source.bundle.designs.length}})
    assert.equal(exported.unchanged,true);assert.equal(exported.svg,true);assert.equal(exported.deps,4)
    report.cases.push({mobile,passivePreviewsOff:true,activeCanvasRetained:true,explicitExport:true,productionUnchanged:true})
    assert.deepEqual(errors,[]);await context.close()
  }
  const showcase=await browser.newContext({viewport:{width:1440,height:1000}}),page=await showcase.newPage()
  await page.goto(`${base}/tests/fixtures/dimension.html`);await ready(page)
  await page.evaluate(async()=>{
    const {addSpatial}=await import('/src/core/spatial/ops.ts'),{emptySpatialDoc}=await import('/src/core/spatial/types.ts')
    let doc=emptySpatialDoc()
    const kinds=['tetrahedron','cube','icosahedron'],coefficients=[.1,.08,.06]
    for(let i=0;i<3;i++){
      const p={x:(i-1)*.3,y:0,z:0}
      doc=addSpatial(doc,'sphere',{...p,r:.25})
      doc=addSpatial(doc,'circle',{...p,r:.25,rx:i===1?Math.PI/2:0,ry:0,rz:0})
      doc=addSpatial(doc,'solid',{...p,r:.03*Math.cbrt(.1/coefficients[i]),rx:0,ry:0,rz:0},{solid:kinds[i]})
    }
    const id=dimensionFixture.game().createDesign('连通三环',doc);dimensionFixture.studio.getState().load(id)
  })
  await ready(page)
  const linked=await page.evaluate(()=>{const s=dimensionFixture.studio.getState(),a=dimensionFixture.game().draftAnalysis(s.doc,s.designId);return {complete:a.spatial.complete,fusions:a.spatial.fusions.map(f=>({product:f.product,route:f.route,stability:f.stability,links:f.links.length}))}})
  assert.equal(linked.complete,true);assert.deepEqual(linked.fusions,[{product:'fireEarthWater',route:'linked',stability:1,links:2}])
  await page.screenshot({path:path.join(out,'linked-rings.png')})
  await page.getByRole('button',{name:'English',exact:true}).click();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(150)
  assert.ok(await page.locator('.spatial-inspector').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await page.screenshot({path:path.join(out,'linked-rings-en.png')})
  report.cases.push({fixedThreeRingExample:linked});await showcase.close()
  await writeFile(path.join(out,'browser.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report))
} finally {await browser.close()}
