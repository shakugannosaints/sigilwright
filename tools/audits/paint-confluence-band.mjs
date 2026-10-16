// Isolated pre-graduation production comparisons and real editor interactions.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright'

const base=process.argv[2]??'http://127.0.0.1:5191',output=process.argv[3]??'F:/temp/codex/sigilwright-confluence-band-20261016'
mkdirSync(output,{recursive:true});const scratch=join(output,'browser-temp');mkdirSync(scratch,{recursive:true});process.env.TMP=scratch;process.env.TEMP=scratch
const browser=await chromium.launch({channel:'msedge',headless:true}),context=await browser.newContext({viewport:{width:1440,height:1000},locale:'zh-CN'}),page=await context.newPage(),errors=[]
page.setDefaultTimeout(25000);page.on('pageerror',e=>errors.push(e.message))
const capture=async name=>{for(let i=0;i<10&&await page.locator('.toast-x:visible').count();i++)await page.locator('.toast-x:visible').first().click();await page.screenshot({path:join(output,name+'.png')})}
const ready=async()=>{await page.waitForFunction(()=>window.bandStudy.useStudio.getState().solveReady===true);await page.locator('[data-paint-analysis]').waitFor();await page.waitForTimeout(200)}
const point=async(x,y)=>page.locator('[data-studio-layer="geometry"] > g').first().evaluate((el,{x,y})=>{const p=new DOMPoint(x,y).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}},{x,y})
try{
 await page.goto(base+'/tests/fixtures/font-size.html');await page.locator('[data-guide="nav-library"]').waitFor()
 await page.evaluate(async()=>{
  const [runtime,{Game},{R},ops,drawing,areas,bands,rings,examples,{useUI},{useStudio},metrics,wiki,i18n]=await Promise.all([
   import('/src/ui/runtime.ts'),import('/src/core/economy/game.ts'),import('/src/core/registry/index.ts'),import('/src/core/sigil/ops.ts'),
   import('/src/core/paint/drawing.ts'),import('/src/core/paint/areas.ts'),import('/src/core/paint/confluence.ts'),import('/src/core/paint/ring.ts'),import('/src/ui/codex/referenceExamples.ts'),
   import('/src/ui/store.ts'),import('/src/ui/studio/studioStore.ts'),import('/src/ui/studio/metrics.ts'),import('/src/ui/codex/wikiReference.ts'),import('/src/i18n/index.ts')])
  runtime.stopLoop();const g=new Game();g.state.ward=6;g.state.flags.started=1;g.state.life.precisionBest=.02;g.state.upgrades['u.capacity']=30
  for(const r of R.research.all())if(!r.campaign&&!r.retired){g.state.research.push(r.id);if(r.id.startsWith('r.coating.')&&r.levels)g.state.researchLv[r.id]=r.levels}
  for(const r of R.rules.all())if((r.tier??1)<=6)g.state.rules[r.id]='mastered'
  g.invalidate();if(!runtime.replaceGame(g))throw new Error('Could not replace isolated fixture')
  useUI.setState(s=>({view:'studio',modal:null,studioDesign:undefined,studioResume:false,studioNonce:s.studioNonce+1,settings:{...s.settings,locale:'zh-CN',music:0,sfx:0,guide:false,reduceMotion:true,performanceWarnings:false}}))
  useStudio.getState().load(undefined)
  const a=window.bandStudy={g,...ops,...drawing,...areas,...bands,...rings,...examples,...metrics,...wiki,...i18n,useUI,useStudio,docs:{}}
  a.example=id=>a.exampleDrawing(a.referenceExamples().find(e=>e.id===id)).doc
  a.result=d=>{const geo=g.analyzeDoc(d),e=g.economicForDoc(d),p=e.paint;if(!p.complete||p.regionsComplete===false)throw new Error('Incomplete coloring');const input={...geo,economy:e};return {total:a.designRate(input,g).toString(),rates:Object.fromEntries(Object.entries(a.designRates(input,g)).filter(([,v])=>v.gt(0)).map(([k,v])=>[k,v.toString()])),used:p.used,dilution:p.dilution,source:p.source,fusion:p.fusion,lines:p.lines.filter(l=>l.law==='fusionRegion'||l.law==='boundary')}}
  const plain=d=>({...d,areaPaint:undefined,paint:undefined,shapes:d.shapes.map(s=>({...s,paint:undefined}))})
  const simple=plain(a.example('paint-fusionRegion'))
  a.docs.simple={raw:simple,full:a.example('paint-fusionRegion'),band:a.example('paint-fusion-band'),boundaryFull:a.example('paint-boundary'),boundaryBand:a.example('paint-boundary-band')}
  const fill=(d,p,c)=>{const faces=a.paintFaces(d),f=a.faceAt(faces,p);if(!f)throw new Error('Missing region');return a.fillArea(d,a.regionFill(faces,f),c)}
  let raw={shapes:[],nextSeq:1};const groups=[]
  for(const r of [.78,.85])raw=a.addShape(raw,'circle',{cx:0,cy:0,r}).doc
  for(const rot of [Math.PI/2,-Math.PI/2])raw=a.addShape(raw,'tri',{cx:0,cy:0,R:.18,rot}).doc
  for(let i=0;i<4;i++){
   const t=i*Math.PI/2,c={x:.5*Math.cos(t),y:.5*Math.sin(t)},u={x:-Math.sin(t),y:Math.cos(t)},ids=[]
   for(const sign of [1,-1]){raw=a.addShape(raw,'circle',{cx:c.x+sign*u.x*.09,cy:c.y+sign*u.y*.09,r:.18}).doc;ids.push(raw.shapes.at(-1).id)}
   raw=a.addShape(raw,'tri',{cx:c.x+u.x*.16,cy:c.y+u.y*.16,R:.04,rot:t+Math.PI/2}).doc;ids.push(raw.shapes.at(-1).id)
   raw=a.addShape(raw,'square',{cx:c.x-u.x*.16,cy:c.y-u.y*.16,R:.04,rot:t+Math.PI/4}).doc;ids.push(raw.shapes.at(-1).id)
   groups.push({t,c,u,ids})
  }
  const decorated=style=>{
   let d=raw
   for(const {t,c,u,ids}of groups){
    for(const [id,color]of [[ids[2],'fire'],[ids[3],'earth']])d=a.editStroke(d,[id],[{from:0,to:1}],color)
    for(const [sign,color]of [[1,'fire'],[-1,'earth']])d=fill(d,{x:c.x+sign*u.x*.22,y:c.y+sign*u.y*.22},color)
    const mod=n=>((n%1)+1)%1
    for(const [id,center,color]of [[ids[0],t/(2*Math.PI)-.25,'earth'],[ids[1],t/(2*Math.PI)+.25,'fire']]){
     const lo=mod(center-1/6),hi=lo+1/3,ranges=hi>1?[{from:lo,to:1},{from:0,to:hi-1}]:[{from:lo,to:hi}]
     d=a.editStroke(d,[id],ranges,color)
    }
    if(style==='full')d=fill(d,c,'magma')
    else{const b=a.confluenceBandAt(d,c,.2);if(!b)throw new Error('Missing multi-lens band');d=a.fillArea(d,b.loops,'magma')}
   }
   d=a.editStroke(d,['s3','s4'],[{from:0,to:1}],'fire')
   const geo=g.analyzeDoc(d)
   for(const {core,value}of geo.cores)if(value>0&&Math.hypot(core.center.x,core.center.y)>.4){
    const w=a.sourceWindow(core,{x:0,y:0}),t=(w.from+w.to)*Math.PI,b=a.ringSectionAt(geo,d,{x:.815*Math.cos(t),y:.815*Math.sin(t)});if(b)d=a.fillArea(d,b.loops,core.element)
   }
   return d
  }
  a.docs.multiple={raw,full:decorated('full'),band:decorated('band')}
  a.details=Object.fromEntries(Object.entries(a.docs).map(([name,docs])=>[name,Object.fromEntries(Object.entries(docs).map(([style,d])=>[style,a.result(d)]))]))
 })
 await page.locator('[data-studio-layer="geometry"]').waitFor()
 const details=await page.evaluate(()=>window.bandStudy.details)
 const near=(x,y)=>assert.ok(Math.abs(Number(x)/Number(y)-1)<1e-7,`Different actual rates: ${x} vs ${y}`)
 for(const name of ['simple','multiple']){
  near(details[name].full.total,details[name].band.total);near(details[name].full.rates.magma,details[name].band.rates.magma);near(details[name].full.used,details[name].band.used)
 }
 near(details.simple.boundaryFull.total,details.simple.boundaryBand.total)
 for(const name of ['simple','multiple'])for(const style of ['full','band']){
  await page.evaluate(({name,style})=>{const a=window.bandStudy;a.useStudio.getState().load(undefined);a.useStudio.getState().set({name:(name==='simple'?'交融 · ':'四组交融 · ')+(style==='full'?'完整填色':'产物色环带'),solveEnabled:true});a.useStudio.getState().commit(a.docs[name][style],[])},{name,style})
  await page.locator('#studio-coating-tab').click();await ready();await capture(name+'-'+style)
 }
 // Actual bucket, width control, hover, one-step undo/redo, erasure and save.
 await page.evaluate(()=>{const a=window.bandStudy;a.useStudio.getState().load(undefined);a.useStudio.getState().set({name:'交融环带操作验证',solveEnabled:true});a.useStudio.getState().commit(a.docs.simple.raw,[])})
 await page.locator('[data-tool="paint"]').click();await page.locator('[data-paint-fill-range="confluence"]').click();await page.locator('[data-paint-color="magma"]').click()
 await page.getByRole('spinbutton',{name:'环带宽度 (%)',exact:true}).fill('20')
 const target=await point(0,0),before=await page.evaluate(()=>window.bandStudy.result(window.bandStudy.useStudio.getState().doc))
 await page.mouse.move(target.x,target.y);await capture('band-hover');await page.mouse.click(target.x,target.y)
 await page.locator('#studio-coating-tab').click();await ready()
 const after=await page.evaluate(()=>window.bandStudy.result(window.bandStudy.useStudio.getState().doc))
 near(after.total,details.simple.band.total);assert.ok(Number(after.total)>Number(before.total))
 await capture('band-tool');await page.locator('[data-studio-action="undo"]').click();near((await page.evaluate(()=>window.bandStudy.result(window.bandStudy.useStudio.getState().doc))).total,before.total)
 await page.locator('[data-studio-action="redo"]').click();near((await page.evaluate(()=>window.bandStudy.result(window.bandStudy.useStudio.getState().doc))).total,after.total)
 await page.locator('[data-paint-tool="erase"]').click();await page.mouse.click(target.x,target.y);near((await page.evaluate(()=>window.bandStudy.result(window.bandStudy.useStudio.getState().doc))).total,before.total)
 await page.locator('[data-studio-action="undo"]').click();await page.locator('[data-paint-draw]').click();await ready();await page.locator('[data-guide="save"]').click()
 const saved=await page.evaluate(()=>{
  const a=window.bandStudy,g=a.g,id=a.useStudio.getState().designId,d=g.state.designs[id].doc,r=a.result(d),node=g.addNode('sigil',200,200,id)
  if(!node)throw new Error('Could not add blueprint instance')
  return {id,node,total:r.total,rates:r.rates,blueprint:Object.fromEntries(Object.entries(g.produce).filter(([k,v])=>k in r.rates&&v.gt(0)).map(([k,v])=>[k,v.toString()]))}
 })
 near(saved.total,after.total);for(const [e,value]of Object.entries(saved.rates))near(saved.blueprint[e],value)
 await page.locator('#studio-coating-tab').click();await ready();await page.locator('.paint-law-group').filter({hasText:'交融区域'}).locator('summary').click();await capture('band-details')
 assert.ok((await page.locator('[data-paint-analysis]').innerText()).includes('环带评分 100%'))
 await page.locator('[data-tool="paint"]').click();await page.evaluate(()=>window.bandStudy.setLocale('en-US'));await capture('tool-english')
 await page.evaluate(()=>window.bandStudy.setLocale('zh-CN'))
 await page.evaluate(()=>window.bandStudy.openWiki({id:'coating',section:'law-fusionRegion'}));await page.locator('[data-wiki-example="paint-fusion-band"]').scrollIntoViewIfNeeded();await capture('wiki-band')
 assert.ok((await page.locator('.wiki-article').innerText()).includes('取较高项'))
 await page.evaluate(()=>window.bandStudy.setLocale('en-US'));await capture('wiki-english');assert.ok((await page.locator('.wiki-article').innerText()).includes('range=confluence'))
 await page.setViewportSize({width:390,height:844})
 await page.evaluate(id=>{const a=window.bandStudy;a.setLocale('zh-CN');a.useUI.setState(s=>({view:'studio',studioDesign:id,studioResume:false,studioNonce:s.studioNonce+1}));a.useStudio.getState().set({tool:'paint',planarPaint:{...a.defaultPaintEditor(),fillRange:'confluence',color:'magma'}})},saved.id)
 await page.locator('[data-paint-fill-range="confluence"]').waitFor();await page.waitForFunction(()=>window.bandStudy.useStudio.getState().solveReady===true);await page.waitForTimeout(200);await capture('mobile-band')
 const share=await page.evaluate(async()=>{const a=window.bandStudy,p=await import('/src/core/save/designPackage.ts'),out={};for(const name of ['simple','multiple']){const bundle=p.buildDesignPackage({designs:{d1:{name,doc:a.docs[name].band}}},['d1'],name,'design'),code=p.exportDesignPackage(bundle);if(JSON.stringify(p.importDesignPackage(code))!==JSON.stringify(bundle))throw new Error('Share changed '+name);out[name]=code}return out})
 for(const [name,code]of Object.entries(share))writeFileSync(join(output,name+'.txt'),code+'\n')
 assert.deepEqual(errors,[])
 writeFileSync(join(output,'report.json'),JSON.stringify({details,native:{before,after,saved},errors},null,2)+'\n')
 console.log(JSON.stringify({output,details:Object.fromEntries(Object.entries(details).map(([name,v])=>[name,Object.fromEntries(Object.entries(v).map(([style,r])=>[style,{total:r.total,magma:r.rates.magma,used:r.used}]))])),saved,errors},null,2))
}catch(e){await capture('failure').catch(()=>{});writeFileSync(join(output,'failure.json'),JSON.stringify({message:e.message,errors,text:await page.locator('body').innerText().catch(()=>'' )},null,2)+'\n');throw e}
finally{await context.close();await browser.close()}
