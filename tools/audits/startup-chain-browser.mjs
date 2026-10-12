/** Diagnostic counterfactuals only: altered pictures/cache delivery are never product behavior. */
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
const [url,input,output]=process.argv.slice(2),code=readFileSync(input,'utf8')
const modes=process.argv.slice(5).length?process.argv.slice(5):['full','blank-svg','no-geometry','no-filters']
const result={browser:'Edge',inputSha256:createHash('sha256').update(code).digest('hex'),errors:[],runs:[]}
const browser=await chromium.launch({channel:'msedge',headless:true})
mkdirSync(dirname(output),{recursive:true})
try {
 for(const mode of modes){
  console.log(JSON.stringify({mode,phase:'start'}))
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.on('pageerror',e=>result.errors.push({mode,error:e.message}))
  await page.addInitScript(mode=>{
   window.chain={events:[],tasks:[],gaps:[],images:[],workers:[]}
   const record=(name,at,ms,extra={})=>{window.chain.events.push({name,at,ms,...extra});performance.measure('chain:'+name,{start:at,duration:ms})}
   const NativeWorker=window.Worker
   window.Worker=class extends NativeWorker{
    constructor(url,options){
     const source=`const waiting=[];const hold=e=>{e.stopImmediatePropagation();waiting.push(e.data)};self.addEventListener('message',hold);const original=globalThis.postMessage.bind(globalThis);globalThis.postMessage=(data,transfer)=>{if(${JSON.stringify(mode)}==='no-geometry'&&self.name==='shell'&&data.preview?.geometry){data.__dropped=data.preview.geometry.map(r=>({id:r.id}));data.preview={...data.preview,geometry:[]};transfer=[]}original(data,transfer)};await import(${JSON.stringify(String(new URL(url,document.baseURI)))});self.removeEventListener('message',hold);for(const data of waiting)self.onmessage(new MessageEvent('message',{data}));`
     const blob=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
     super(blob,options);URL.revokeObjectURL(blob);this.role=options?.name
     window.chain.workers.push(this.role)
     this.addEventListener('message',({data})=>window.chain.events.push({name:'receive:'+this.role,at:performance.now(),seq:data.seq,partial:data.partial,cacheOnly:data.cacheOnly,timings:data.timings,error:data.error,pngBytes:data.blob?.size,results:data.results?.length,dropped:data.__dropped,displayChars:typeof data.preview==='string'?data.preview.length:data.preview?.display?.length}))
    }
    set onmessage(fn){super.onmessage=fn&&function(event){const at=performance.now();try{return fn.call(this,event)}finally{record('callback:'+this.role,at,performance.now()-at,{seq:event.data.seq,cacheOnly:event.data.cacheOnly})}}}
    get onmessage(){return super.onmessage}
    postMessage(data,...args){const at=performance.now();try{return super.postMessage(data,...args)}finally{record('send:'+this.role,at,performance.now()-at,{snapshotChars:data.snapshot?.length,bitmap:!!data.bitmap})}}
   }
   const descriptor=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
   Object.defineProperty(HTMLImageElement.prototype,'src',{...descriptor,set(value){
    if(typeof value==='string'&&value.startsWith('data:image/svg+xml')){
     const item={at:performance.now(),chars:value.length};window.chain.images.push(item)
     this.addEventListener('load',()=>{item.decodeMs=performance.now()-item.at},{once:true})
     if(mode==='blank-svg')value='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="128" height="128"/%3E'
    }descriptor.set.call(this,value)
   }})
   const factory=window.createImageBitmap
   if(factory)window.createImageBitmap=function(...args){const at=performance.now();const p=factory.apply(this,args);record('bitmap-copy-call',at,performance.now()-at);return p.then(value=>{record('bitmap-copy-ready',at,performance.now()-at);return value})}
  },mode)
  await page.goto(url);await page.waitForTimeout(1500)
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable');await cdp.send('Profiler.start')
  await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing,v8',transferMode:'ReturnAsStream'})
  await page.evaluate(({code,mode})=>{
   const {runtime,useUI,Game,importSave,R}=window.shellBenchModules
   runtime.stopLoop()
   if(mode==='no-filters'){const style=document.createElement('style');style.textContent='*{filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';document.head.append(style)}
   const begin=performance.now(),g=new Game(importSave(code));window.chain.events=[];window.chain.t0=begin
   window.chain.events.push({name:'import',at:begin,ms:performance.now()-begin})
   for(const f of R.familiars.all())g.setFamiliarEnabled(f.id,false)
   g.setAutomation({supply:false,queue:[],target:''})
   const replace=performance.now();if(!runtime.replaceGame(g))throw new Error('Replacement refused')
   window.chain.events.push({name:'replace',at:replace,ms:performance.now()-replace})
   useUI.setState(s=>({view:'blueprint',modal:null,settings:{...s.settings,guide:false,music:0,sfx:0,performanceWarnings:false,reduceMotion:true,resourceBarCollapsed:false}}))
   new PerformanceObserver(list=>window.chain.tasks.push(...list.getEntries().map(e=>({at:e.startTime,ms:e.duration})))).observe({type:'longtask'})
   let previous;const frame=t=>{if(previous!==undefined&&t-previous>40)window.chain.gaps.push({at:previous,ms:t-previous});previous=t;requestAnimationFrame(frame)};requestAnimationFrame(frame)
  },{code,mode})
  await page.waitForFunction(()=>[...document.querySelectorAll('.res-rate')].length>0&&[...document.querySelectorAll('.res-rate')].every(e=>e.textContent!=='…'),{},{timeout:120000})
  const firstRate=await page.evaluate(()=>performance.now()-window.chain.t0)
  await page.waitForTimeout(6500)
  const report=await page.evaluate(()=>{
   const {runtime,summariesFor}=window.shellBenchModules,g=runtime.game
   return {...window.chain,rates:Object.fromEntries(Object.entries(g.produce).map(([id,n])=>[id,n.toString()])),readyRows:g.state.designOrder.filter(id=>summariesFor(g).current(g,id)),pendingRows:summariesFor(g).pending(g).map(r=>r.id)}
  })
  const profile=(await cdp.send('Profiler.stop')).profile
  const completed=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));await cdp.send('Tracing.end')
  const {stream}=await completed;let trace=''
  while(true){const r=await cdp.send('IO.read',{handle:stream});trace+=r.data;if(r.eof)break}await cdp.send('IO.close',{handle:stream})
  const tracePath=output+'.'+mode+'.trace.json',profilePath=output+'.'+mode+'.profile.json'
  writeFileSync(tracePath,trace);writeFileSync(profilePath,JSON.stringify(profile))
  const events=JSON.parse(trace).traceEvents
  const thread=events.find(e=>e.name==='thread_name'&&e.args?.name==='CrRendererMain')
  const main=events.filter(e=>e.pid===thread?.pid&&e.tid===thread?.tid&&e.ph==='X')
  const top=main.filter(e=>e.dur>=40000).sort((a,b)=>b.dur-a.dur).slice(0,24).map(e=>({name:e.name,at:e.ts,ms:e.dur/1000,args:e.args}))
  const totals={};for(const e of main)totals[e.name]=(totals[e.name]??0)+(e.dur??0)/1000
  result.runs.push({mode,firstRateMs:firstRate,...report,traceSha256:createHash('sha256').update(trace).digest('hex'),profileSha256:createHash('sha256').update(JSON.stringify(profile)).digest('hex'),traceTop:top,traceTotals:totals})
  writeFileSync(output,JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({mode,firstRate,taskTotal:report.tasks.reduce((s,t)=>s+t.ms,0),maxTask:Math.max(0,...report.tasks.map(t=>t.ms)),maxGap:Math.max(0,...report.gaps.map(t=>t.ms)),top:top.slice(0,5)}))
  await page.close()
 }
 result.limits='Diagnostic single runs with Profiler and Tracing overhead, frozen supplied save. Counterfactual pictures/cache delivery are intentionally altered; no authoritative tick or correctness claim for ablations. Not a production before/after benchmark.'
 writeFileSync(output,JSON.stringify(result,null,2)+'\n')
}finally{await browser.close()}
