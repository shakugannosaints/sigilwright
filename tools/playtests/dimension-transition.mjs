import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import path from 'node:path'
const base=process.argv[2]??'http://127.0.0.1:5184',out=path.resolve(process.argv[3]??'F:/temp/codex/dimension-transition-20261014/browser')
await mkdir(out,{recursive:true});const scratch=path.join(out,'scratch');await mkdir(scratch,{recursive:true});process.env.TEMP=scratch;process.env.TMP=scratch
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true}),report=[]
let page
async function bind(p) {
 await p.evaluate(async()=>{
  const resource=q=>performance.getEntriesByType('resource').find(r=>r.name.includes(q)).name
  window.__testUI=(await import(resource('/src/ui/store.ts'))).useUI
  window.__testStudio=(await import(resource('/src/ui/studio/studioStore.ts'))).useStudio
 })
}
async function boot({mobile=false,reduced=false,spatial=false,previews=true,hold=true}={}) {
 const context=await browser.newContext(mobile?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1280,height:800}})
 const p=page=await context.newPage(),errors=[];await p.addInitScript(hold=>{window.__holdDimensionCinema=hold},hold)
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(base,{waitUntil:'domcontentloaded',timeout:90000});await p.waitForFunction(()=>window.__sw&&!window.__sw.getEntryProgress(),{timeout:90000});await bind(p)
 await p.evaluate(async({reduced,spatial,previews})=>{
  const resource=q=>performance.getEntriesByType('resource').find(r=>r.name.includes(q)).name
  const {deserialize}=await import(resource('/src/core/save/save.ts')),template=(await import('/src/content/migrations/graduation-v1.json')).default
  const g=new window.__sw.game.constructor(deserialize(JSON.stringify(template.state)))
  for(const id of Object.keys(g.state.familiars))g.state.familiars[id]=false
  const source=g.state.designOrder.find(id=>g.state.designs[id].name.includes('炎生成'))??g.state.designOrder[0],keep=new Set([source,...g.referencedDesignKey(g.state.designs[source].doc).split(',').filter(Boolean).map(k=>k.split(':')[0])]);g.state.designs=Object.fromEntries(Object.entries(g.state.designs).filter(([id])=>keep.has(id)));g.state.designOrder=g.state.designOrder.filter(id=>keep.has(id));g.setBlueprint({...g.state.blueprint,nodes:[{id:'n1',type:'condenser',x:500,y:200},{id:'n2',type:'sigil',x:200,y:200,design:source,cfg:{combined:1}}],links:[{id:'l1',from:'n2',fromPort:'out',to:'n1',toPort:'in'}]});
  g.state.dimensionProgress.introSeen=true;delete g.state.dimensionProgress.studioArrivalSeen;delete g.state.flags['dimension.arrivalPending'];g.invalidate()
  if(spatial)g.state.studioDrafts={...g.state.studioDrafts,'3':{name:'Existing spatial draft',doc:{dimension:3,shapes:[],nextSeq:1,spatial:{objects:[{id:'v1',seq:1,kind:'point',p:{x:.1,y:.2,z:0}}],nextSeq:2,workPlane:{x:0,y:0,z:0,rx:0,ry:0,rz:0}}}}}
  assertReady:for(let i=0;i<30;i++){if(await window.__sw.replaceGamePersisted(g))break assertReady;if(i===29)throw Error('save busy');await new Promise(r=>setTimeout(r,200))}
  await window.__sw.enterPreparedGame()
  window.__testUI.getState().setSettings({reduceMotion:reduced,music:0,sfx:.7,guide:false,perf:'full',sigilPreviews:previews})
  window.__testUI.getState().setView('blueprint')
  window.__sourceId=g.state.designOrder.find(id=>g.state.designs[id].name.includes('炎生成'))??g.state.designOrder[0]
 },{reduced,spatial,previews})
 await p.getByRole('button',{name:'收下',exact:true}).click({timeout:2500}).catch(()=>{})
 // Start with a genuine unfinished planar edit, before unlocking the next campaign.
 await p.evaluate(()=>{window.__testStudio.getState().load(window.__sourceId);window.__testUI.getState().resumeStudio()})
 await p.locator('.studio-canvas').waitFor();assert.equal(await p.locator('.dimension-transition').count(),0)
 await p.evaluate(()=>{
  const s=window.__testStudio.getState(),doc=structuredClone(s.doc),shape=doc.shapes.find(s=>s.prim==='circle')??doc.shapes[0]
  if(shape){const k=typeof shape.p.r==='number'?'r':'R';shape.p[k]*=.93;s.commit(doc,[shape.id])}
  window.__planarBefore=JSON.stringify(window.__testStudio.getState().doc)
  window.__spatialBefore=window.__sw.game.state.studioDrafts?.['3']?.doc&&JSON.stringify(window.__sw.game.state.studioDrafts['3'].doc)
  window.__testUI.getState().setView('blueprint')
 })
 await p.locator('.blueprint').waitFor({timeout:15000}).catch(()=>{})
 await p.evaluate(()=>{window.__sw.game.research('r.dimension.entry');window.__testUI.getState().resumeStudio()})
 await p.waitForFunction(()=>{if(!window.__dimensionCinema)return false;window.__arrivalClock=window.__dimensionCinema;return true},undefined,{timeout:60000})
 return {p,context,errors}
}
async function hold(p,t=.8) {
 await p.evaluate(t=>{window.__dimensionCinema.pause();window.__dimensionCinema.seek(t)},t)
 assert.equal(await p.locator('.dimension-transition').innerText(),'')
 assert.equal(await p.locator('.app-root').getAttribute('inert'),'')
}
async function arrived(p,existing=false) {
 await p.locator('.dimension-transition').waitFor({state:'detached',timeout:15000})
 assert.equal(await p.evaluate(()=>window.__testStudio.getState().doc.dimension),3)
 assert.equal(await p.evaluate(()=>window.__sw.game.state.flags['dimension.arrivalPending']),undefined)
 assert.equal(await p.evaluate(()=>JSON.stringify(window.__sw.game.state.studioDrafts['2'].doc)===window.__planarBefore),true,'unfinished planar edit preserved')
 if(existing)assert.equal(await p.evaluate(()=>JSON.stringify(window.__testStudio.getState().doc)===window.__spatialBefore),true,'existing spatial draft preserved')
}
async function checkCase(name,fn,options={}) {
 if(process.env.DIMENSION_CASE&&!name.includes(process.env.DIMENSION_CASE))return
 const c=await boot(options);await fn(c.p);assert.deepEqual(c.errors,[]);report.push({scenario:name,pageErrors:c.errors});await c.context.close();console.log(name+' passed')
}
try {
 if(!process.argv.includes('--video-only')) {
 await checkCase('desktop geometry and existing dual drafts',async p=>{
  await hold(p);const initial=await p.evaluate(()=>({wallet:JSON.stringify(window.__sw.game.state.res),play:window.__sw.game.state.life.playTime}))
  await p.screenshot({path:path.join(out,'charge.png')})
  await p.evaluate(()=>window.__dimensionCinema.seek(3.7));await p.waitForTimeout(150)
  assert.equal(await p.evaluate(()=>JSON.stringify(window.__sw.game.state.res)),initial.wallet,'cinematic changes no production')
  assert.equal(await p.evaluate(()=>window.__sw.game.state.life.playTime),initial.play)
  await p.screenshot({path:path.join(out,'reveal.png')})
  await p.evaluate(()=>window.__dimensionCinema.seek(5.45));await p.screenshot({path:path.join(out,'landing.png')})
  await p.evaluate(()=>window.__dimensionCinema.finish());await arrived(p,true);await p.screenshot({path:path.join(out,'editor.png')})
  await p.evaluate(()=>window.__testUI.getState().setView('blueprint'));await p.waitForTimeout(100);await p.evaluate(()=>window.__testUI.getState().resumeStudio());await p.waitForTimeout(300)
  assert.equal(await p.locator('.dimension-transition').count(),0,'second editor visit does not replay')
 },{spatial:true})
 await checkCase('prepared six second playback',async p=>{await p.evaluate(()=>window.__dimensionCinema.play());await arrived(p);const timing=await p.evaluate(()=>({milliseconds:window.__arrivalClock.completedAt-window.__arrivalClock.startedAt,reduced:window.__arrivalClock.reduced}));assert.ok(Number.isFinite(timing.milliseconds),JSON.stringify(timing));assert.ok(timing.reduced?timing.milliseconds<8000:timing.milliseconds>=5900&&timing.milliseconds<12000,JSON.stringify(timing));report.push({scenario:'playback wall time from renderer ready',milliseconds:Math.round(timing.milliseconds),reduced:timing.reduced})})
 await checkCase('Escape during planar phase',async p=>{await hold(p);await p.keyboard.press('Escape');await arrived(p)})
 await checkCase('touch skip and mobile view',async p=>{await hold(p);await p.evaluate(()=>window.__dimensionCinema.seek(3.7));await p.screenshot({path:path.join(out,'mobile-reveal.png')});await p.touchscreen.tap(195,420);await arrived(p)},{mobile:true})
 await checkCase('reduced motion without 3D presentation jobs',async p=>{await hold(p,.3);assert.equal(await p.locator('.dimension-transition').getAttribute('data-points'),null);await p.evaluate(()=>window.__dimensionCinema.seek(1.1));await arrived(p)},{reduced:true})
 await checkCase('active editor arrival with passive previews disabled',async p=>{await hold(p);assert.ok(Number(await p.locator('.dimension-transition').getAttribute('data-points'))>0);await p.evaluate(()=>window.__dimensionCinema.finish());await arrived(p)},{previews:false})
 await checkCase('resize in both planar and spatial phases',async p=>{await hold(p,.8);await p.setViewportSize({width:800,height:600});await p.evaluate(()=>window.__dimensionCinema.seek(1));await p.evaluate(()=>window.__dimensionCinema.seek(3.7));await p.setViewportSize({width:390,height:844});await p.evaluate(()=>window.__dimensionCinema.seek(4));await p.screenshot({path:path.join(out,'resized.png')});await p.evaluate(()=>window.__dimensionCinema.finish());await arrived(p)})
 await checkCase('context loss falls back and releases editor',async p=>{await hold(p);await p.locator('.dimension-transition canvas').evaluate(c=>c.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await p.evaluate(()=>window.__dimensionCinema.seek(1.1));await arrived(p)})
 await checkCase('hiding the page finishes and restores ordinary settlement',async p=>{await hold(p);await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))});await p.locator('.dimension-transition').waitFor({state:'detached'});assert.equal(await p.evaluate(()=>window.__sw.game.state.flags['dimension.arrivalPending']),undefined);await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});await arrived(p)})
 await checkCase('save replacement cancels the old owner',async p=>{await hold(p);await p.evaluate(async()=>{const g=new window.__sw.game.constructor();await window.__sw.replaceGamePersisted(g)});await p.locator('.dimension-transition').waitFor({state:'detached'});assert.equal(await p.evaluate(()=>window.__sw.game.hasResearch('r.dimension.entry')),false);assert.equal(await p.evaluate(()=>window.__sw.game.state.flags['dimension.arrivalPending']),undefined)})
 await checkCase('refresh resumes at spatial editor without replay',async p=>{
  await hold(p);await p.evaluate(()=>window.__sw.flushSaves());const planar=await p.evaluate(()=>window.__planarBefore)
  await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.__sw&&!window.__sw.getEntryProgress());await p.evaluate(()=>window.__sw.initializeSaves());await bind(p)
  await p.getByRole('button',{name:'继续',exact:true}).click({timeout:60000});await p.waitForFunction(()=>window.__testUI.getState().modal?.kind==='offline',{timeout:20000});await p.getByRole('button',{name:'收下',exact:true}).click()
  await p.evaluate(()=>window.__testUI.getState().resumeStudio());await p.locator('.spatial-canvas').waitFor()
  assert.equal(await p.locator('.dimension-transition').count(),0);assert.equal(await p.evaluate(()=>window.__sw.game.state.flags['dimension.arrivalPending']),undefined)
  assert.equal(await p.evaluate(()=>JSON.stringify(window.__sw.game.state.studioDrafts['2'].doc)),planar)
 })
 }
 if(process.argv.includes('--video')||process.argv.includes('--video-only')) {
  const c=await boot();await hold(c.p,0);const frames=path.join(out,'frames');await mkdir(frames,{recursive:true})
  for(let i=0;i<204;i++) {
   if(i<180)await c.p.evaluate(t=>window.__dimensionCinema.seek(t),i/30)
   else if(i===180)await c.p.evaluate(()=>window.__dimensionCinema.finish())
   await c.p.screenshot({path:path.join(frames,String(i).padStart(4,'0')+'.png')})
  }
  const samples=await c.p.evaluate(async()=>{
   const resource=p=>performance.getEntriesByType('resource').find(r=>r.name.includes(p)).name,{DIMENSION_SOUND_CUES}=await import(resource('/src/ui/audio/sfx.ts'))
   const rate=32000,ctx=new OfflineAudioContext(2,Math.round(6.8*rate),rate),master=ctx.createGain(),comp=ctx.createDynamicsCompressor();master.gain.value=.7;comp.threshold.value=-18;comp.ratio.value=3;master.connect(comp).connect(ctx.destination)
   for(const [stage,start]of [['charge',0],['cross',1.2],['reveal',2.8],['land',5]])for(const n of DIMENSION_SOUND_CUES[stage]) {
    const at=start+(n.delay??0),osc=ctx.createOscillator(),env=ctx.createGain();osc.frequency.setValueAtTime(n.from,at);osc.frequency.exponentialRampToValueAtTime(n.to,at+n.duration);env.gain.setValueAtTime(.0001,at);env.gain.exponentialRampToValueAtTime(n.gain,at+.06);env.gain.exponentialRampToValueAtTime(.0001,at+n.duration);osc.connect(env).connect(master);osc.start(at);osc.stop(Math.min(6,at+n.duration+.05))
   }
   const b=await ctx.startRendering(),length=b.length,bytes=new Uint8Array(44+length*4),dv=new DataView(bytes.buffer),tag=(s,at)=>{for(let i=0;i<s.length;i++)bytes[at+i]=s.charCodeAt(i)}
   tag('RIFF',0);dv.setUint32(4,bytes.length-8,true);tag('WAVEfmt ',8);dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,2,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*4,true);dv.setUint16(32,4,true);dv.setUint16(34,16,true);tag('data',36);dv.setUint32(40,length*4,true)
   for(let i=0;i<length;i++)for(let ch=0;ch<2;ch++)dv.setInt16(44+i*4+ch*2,Math.round(Math.max(-1,Math.min(1,b.getChannelData(ch)[i]))*32767),true)
   let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s)
  })
  await writeFile(path.join(out,'sound.wav'),Buffer.from(samples,'base64'));assert.deepEqual(c.errors,[]);await c.context.close();report.push({scenario:'deterministic actual-app preview',frames:204,fps:30,seconds:6.8})
 }
 await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report))
} catch(e) {if(page){console.log(await page.evaluate(()=>({body:document.body.innerText.slice(-1000),view:window.__testUI?.getState().view,arrival:window.__sw?.game.state.dimensionProgress})));await page.screenshot({path:path.join(out,'failure.png')})}throw e}
finally{await browser.close()}
