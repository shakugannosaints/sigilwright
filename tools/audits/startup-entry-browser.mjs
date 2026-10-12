import { createServer } from 'vite'
import { chromium } from 'playwright'
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
const [url,input,output]=process.argv.slice(2)
const server=await createServer({appType:'custom',server:{middlewareMode:true,ws:false,hmr:false,watch:null}})
let raw
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{R}=await server.ssrLoadModule('/src/core/registry/index.ts')
 const {serialize,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
 const g=new Game(importSave(readFileSync(input,'utf8')))
 for(const f of R.familiars.all())g.setFamiliarEnabled(f.id,false)
 g.setAutomation({supply:false,queue:[],target:''});g.state.lastSeen=Date.now();raw=serialize(g.state)
}finally{await server.close()}
const browser=await chromium.launch({channel:'msedge',headless:true}),result={browser:'Edge',errors:[]}
try{
 const page=await browser.newPage({viewport:{width:1280,height:800}})
 page.on('pageerror',e=>result.errors.push(e.message))
 await page.addInitScript(raw=>{
  localStorage.setItem('sigilwright.save.v1',raw);window.entryWorkers=[];window.entryTasks=[]
  new PerformanceObserver(list=>window.entryTasks.push(...list.getEntries().map(e=>({at:e.startTime,ms:e.duration})))).observe({type:'longtask'})
  const NativeWorker=window.Worker
  window.Worker=class extends NativeWorker{constructor(url,options){super(url,options);this.role=options?.name;this.addEventListener('message',({data})=>window.entryWorkers.push({role:this.role,at:performance.now(),request:false,timings:data.timings,progress:!!data.progress,error:data.error}))}
   postMessage(data,...args){window.entryWorkers.push({role:this.role,at:performance.now(),request:true,kind:data.kind,bytes:data.snapshot?.length??data.raw?.length});return super.postMessage(data,...args)}}
 },raw)
 const start=performance.now();await page.goto(url)
 await page.waitForFunction(()=>window.shellBenchModules&&!window.shellBenchModules.runtime.saveIsBusy()&&window.shellBenchModules.runtime.game.state.designOrder.length>0,{},{timeout:120000})
 result.titleLoadedMs=performance.now()-start
 result.entry=await page.evaluate(async()=>{
  const {runtime,useUI}=window.shellBenchModules;runtime.stopLoop()
  useUI.setState(s=>({modal:null,settings:{...s.settings,guide:false,music:0,sfx:0,reduceMotion:true,resourceBarCollapsed:false}}))
  const start=performance.now(),ok=await runtime.enterPreparedGame(),preparedMs=performance.now()-start
  if(!ok)throw new Error('Entry failed')
  const cached=runtime.game.productionCacheEntries().length
  useUI.setState({view:'blueprint',modal:null});return {preparedMs,cachedProductionRows:cached,at:performance.now()}
 })
 await page.waitForFunction(()=>[...document.querySelectorAll('.res-rate')].length&&[...document.querySelectorAll('.res-rate')].every(e=>e.textContent!=='…'),{},{timeout:120000})
 result.displayAfterEntryMs=await page.evaluate(at=>performance.now()-at,result.entry.at)
 await page.waitForTimeout(2000)
 Object.assign(result,await page.evaluate(()=>({workers:window.entryWorkers,longTasks:window.entryTasks})))
 result.limits='One isolated browser startup through legacy localStorage migration, real entry API and display preparation. Save copy has refreshed lastSeen, disabled familiars and automation; not an eight-hour offline or network-throttled scenario.'
 mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({title:result.titleLoadedMs,entry:result.entry,display:result.displayAfterEntryMs,errors:result.errors}))
}finally{await browser.close()}
