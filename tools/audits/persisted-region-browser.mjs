import {createServer} from 'vite'
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import assert from 'node:assert/strict'
const [url,input,output,modes]=process.argv.slice(2),fixedNow=Date.now()
const server=await createServer({appType:'custom',server:{middlewareMode:true,ws:false,hmr:false,watch:null}})
let raw
try {
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{R}=await server.ssrLoadModule('/src/core/registry/index.ts')
 const {serialize,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
 const g=new Game(importSave(readFileSync(input,'utf8')))
 for(const f of R.familiars.all())g.setFamiliarEnabled(f.id,false)
 g.setAutomation({supply:false,queue:[],target:''});g.state.lastSeen=fixedNow;raw=serialize(g.state)
}finally{await server.close()}
const browser=await chromium.launch({channel:'msedge',headless:true}),context=await browser.newContext({viewport:{width:1280,height:800}})
const result={browser:'Edge',runs:[],limits:'Same isolated browser context/origin, new page and new workers per run; only disposable geometry DB retained. Player save copied and reset each run, Date.now frozen, automation/familiars disabled, no long offline settlement. No player storage touched.'}
try {
 await context.addInitScript(now=>{
  Date.now=()=>now;window.regionWorkers=[];window.regionTasks=[]
  new PerformanceObserver(list=>window.regionTasks.push(...list.getEntries().map(e=>({at:e.startTime,ms:e.duration})))).observe({type:'longtask'})
  const Native=window.Worker
  window.Worker=class extends Native{constructor(url,options){super(url,options);this.role=options?.name;this.addEventListener('message',({data})=>window.regionWorkers.push({role:this.role,at:performance.now(),id:data.id,timings:data.timings,error:data.error}))}}
 },fixedNow)
 for(const mode of modes?.split(',')??['cold','warm','wrong-version','corrupt']) {
  const page=await context.newPage(),run={mode,errors:[]};page.on('pageerror',e=>run.errors.push(e.message))
  // The production fixture's directory index has no game script. Clearing the
  // test save database here cannot race live game connections from a closed page.
  await page.goto(new URL('/',url).href)
  await page.evaluate(async({raw,mode})=>{
   await new Promise((resolve,reject)=>{const q=indexedDB.deleteDatabase('sigilwright.saves.v1');q.onsuccess=resolve;q.onerror=()=>reject(q.error);q.onblocked=()=>reject(new Error('Test save DB blocked'))})
   localStorage.clear();localStorage.setItem('sigilwright.save.v1',raw)
   if(['wrong-version','corrupt','curve-wrong-version','curve-corrupt'].includes(mode))await new Promise((resolve,reject)=>{
    const q=indexedDB.open('sigilwright.geometry-cache.v1',1)
    q.onsuccess=()=>{const db=q.result,tx=db.transaction('facts','readwrite'),key=mode.startsWith('curve-')?'curves':'physical',r=tx.objectStore('facts').get(key)
     r.onsuccess=()=>{if(!r.result){reject(new Error('Missing persisted cache'));return}const row=r.result;if(mode.endsWith('wrong-version'))row.version='old solver';else row.text=row.text.slice(0,-8)+'damaged';tx.objectStore('facts').put(row,key)}
     tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>{db.close();reject(tx.error)}};q.onerror=()=>reject(q.error)
   })
  },{raw,mode})
  const start=performance.now();await page.goto(url)
  await page.waitForFunction(()=>window.shellBenchModules&&!window.shellBenchModules.runtime.saveIsBusy()&&window.shellBenchModules.runtime.game.state.designOrder.length>0,{},{timeout:120000})
  run.titleLoadedMs=performance.now()-start
  run.entry=await page.evaluate(async()=>{
   const {runtime,useUI}=window.shellBenchModules;runtime.stopLoop()
   useUI.setState(s=>({modal:null,settings:{...s.settings,guide:false,music:0,sfx:0,reduceMotion:true,resourceBarCollapsed:false}}))
   const start=performance.now(),ok=await runtime.enterPreparedGame()
   if(!ok)throw new Error('Entry failed')
   const preparedMs=performance.now()-start
   useUI.setState({view:'blueprint',modal:null});return {preparedMs,at:performance.now()}
  })
  await page.waitForFunction(()=>[...document.querySelectorAll('.res-rate')].length&&[...document.querySelectorAll('.res-rate')].every(e=>e.textContent!=='…'),{},{timeout:120000})
  run.displayAfterEntryMs=await page.evaluate(at=>performance.now()-at,run.entry.at)
  run.persisted=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const q=indexedDB.open('sigilwright.geometry-cache.v1',1)
   q.onsuccess=()=>{const db=q.result,r=db.transaction('facts').objectStore('facts').get('physical');r.onsuccess=()=>{db.close();const row=r.result;resolve(row?{version:row.version,bytes:row.text.length*2,entries:JSON.parse(row.text).map(r=>({bytes:r.bytes,solveMs:r.solveMs}))}:null)};r.onerror=()=>{db.close();reject(r.error)}};q.onerror=()=>reject(q.error)
  }))
  await page.waitForTimeout(1500)
  Object.assign(run,await page.evaluate(()=>{const g=window.shellBenchModules.runtime.game;return {workers:window.regionWorkers,longTasks:window.regionTasks,rates:Object.fromEntries(Object.entries(g.produce).map(([id,n])=>[id,n.toString()])),wallet:Object.fromEntries(Object.entries(g.state.res).map(([id,n])=>[id,n.toString()])),curves:g.curveScoreSnapshot(),reforge:g.reforgeGain().toString()}}))
  assert.deepEqual(run.errors,[])
  if(result.runs.length)for(const key of ['rates','wallet','curves','reforge'])assert.deepEqual(run[key],result.runs[0][key],`${mode} ${key}`)
  result.runs.push(run);console.log(JSON.stringify({mode,title:run.titleLoadedMs,entry:run.entry.preparedMs,display:run.displayAfterEntryMs,stages:run.workers.filter(r=>r.role==='saveLoad'&&r.timings)}))
  await page.close()
 }
 result.sameRatesWalletCurvesReforge=true
 mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n')
}finally{await browser.close()}
