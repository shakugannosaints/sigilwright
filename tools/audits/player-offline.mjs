// Isolated player-save replay: <Vite URL> <save file> <output directory> <skip|skip-after|full|solve|open> [offline seconds]
import { chromium } from 'playwright'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
const base=process.argv[2]??'http://127.0.0.1:3216', source=process.argv[3], output=resolve(process.argv[4]??'F:/temp/codex/player-offline'),mode=process.argv[5]??'skip'
if(!source||!['skip','skip-after','full','solve','open'].includes(mode))throw new Error('Pass the player save file and skip/skip-after/full/solve/open explicitly')
mkdirSync(output,{recursive:true})
const code=readFileSync(source,'utf8'),browser=await chromium.launch({channel:'msedge',headless:true})
const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[]
page.on('pageerror',e=>errors.push(e.message))
await page.route('**/__offline-player-save.txt',route=>route.fulfill({body:code,contentType:'text/plain'}))
let result
try {
 const interval=process.argv[6]?`&offlineSeconds=${encodeURIComponent(process.argv[6])}`:''
 await page.goto(`${base}/tests/fixtures/save-startup-performance.html?case=player${interval}`)
 await page.waitForFunction(()=>window.__sw?.canPlaySave()&&window.__sw.game.state.designOrder.length>1,{},{timeout:30000})
 const before=await page.evaluate(()=>({lastSeen:window.__sw.game.state.lastSeen,unresolved:window.__sw.game.state.designOrder.filter(id=>!window.__sw.game.designReady(id)),designs:window.__sw.game.state.designOrder.length,
   research:[...window.__sw.game.state.research],researchLevels:{...window.__sw.game.state.researchLv},upgrades:{...window.__sw.game.state.upgrades},context:window.__sw.game.geometryContextKey()}))
 const start=performance.now()
 await page.locator('.ts-go').click()
 if(mode==='skip-after')await page.waitForFunction(()=>window.__sw.getEntryProgress()?.phase==='offline'&&window.__sw.getEntryProgress().done>0,{},{timeout:90000})
 if(mode!=='full')await page.getByRole('button',{name:'跳过逐步结算',exact:true}).click()
 await page.waitForFunction(()=>window.__sw.getEntryProgress()?.phase==='error'||!window.__sw.getEntryProgress()&&window.__sw.canPlaySave()&&document.querySelector('.app-root.view-blueprint'),{},{timeout:300000})
 const entryMs=performance.now()-start
 const snapshot=await page.evaluate(async()=>{
   const {summariesFor}=await import('/src/ui/blueprint/librarySummaries.ts')
   return {phase:window.__sw.getEntryProgress(),status:window.__sw.saveStatus(),view:document.querySelector('.app-root').className,
   pending:window.__sw.game.state.offlineProgress,unresolved:window.__sw.game.state.designOrder.filter(id=>!window.__sw.game.designReady(id)),
   warm:window.__sw.game.productionCacheEntries().map(row=>({id:row.id,summary:!!summariesFor(window.__sw.game).current(window.__sw.game,row.id)})),
   research:[...window.__sw.game.state.research],researchLevels:{...window.__sw.game.state.researchLv},upgrades:{...window.__sw.game.state.upgrades},context:window.__sw.game.geometryContextKey(),
   data:JSON.parse(document.querySelector('[data-testid="startup-probe"]').textContent)}
 })
 await page.screenshot({path:resolve(output,`${mode}-entry.png`)})
 result={mode,sourceSHA256:createHash('sha256').update(code.trim()).digest('hex'),entryMs,before,snapshot,errors}
 writeFileSync(resolve(output,`${mode}-browser.json`),JSON.stringify(result,null,2))
 console.log(JSON.stringify({mode,entryMs,phase:snapshot.phase,status:snapshot.status.phase,view:snapshot.view,unresolved:snapshot.unresolved,workers:snapshot.data.workers,errors}))
 if(snapshot.phase)throw new Error(snapshot.phase.detail??'Entry failed')
 // Live automation can legitimately replace the handed-off context before this
 // asynchronous snapshot. Cache transfer itself is checked by the core audit.
 if(snapshot.pending)throw new Error('Offline interval remains pending')
 await page.getByRole('button',{name:'收下',exact:true}).click()
 const names=await page.evaluate(()=>({ready:window.__sw.game.state.designs.d906.name,paused:window.__sw.game.state.designs.d930.name}))
 const readyRow=page.locator('.lib-item').filter({has:page.getByText(names.ready,{exact:true})})
 await readyRow.waitFor({state:'attached'})
 const readyText=await readyRow.locator('.lib-sub').innerText()
 if(readyText.includes('…')||readyText.includes('尚未'))throw new Error('Deployed drawing has no completed row')
 const beforePlacement=await page.evaluate(()=>({nodes:window.__sw.game.state.blueprint.nodes.length,slots:window.__sw.game.slotsUsed(),max:window.__sw.game.slotsMax()}))
 await page.locator('.lib-item').filter({has:page.getByText(names.paused,{exact:true})}).locator('.lib-acts button').first().click()
 const staged=await page.evaluate(()=>({nodes:window.__sw.game.state.blueprint.nodes.length,slots:window.__sw.game.slotsUsed(),last:window.__sw.game.state.blueprint.nodes.at(-1)}))
 if(staged.nodes!==beforePlacement.nodes+1||staged.slots!==beforePlacement.slots||staged.last.cfg?.solveHeld!==1)throw new Error('Paused drawing cannot be staged inertly')
 console.log(JSON.stringify({placement:{before:beforePlacement,after:staged},readyText}))
 const solves=[]
 if(mode==='solve'||mode==='open') {
   // Check the actual editor under normal live production, in dependency order.
   for(const id of mode==='open'?['d920']:['d920','d929','d930']) {
     const cdp=mode==='open'?await context.newCDPSession(page):undefined
     if(cdp){await cdp.send('Profiler.enable');await cdp.send('Profiler.start')}
     const name=await page.evaluate(id=>window.__sw.game.state.designs[id].name,id)
     const opened=performance.now()
     await page.locator('.lib-item').filter({has:page.getByText(name,{exact:true})}).locator('.lib-acts button').nth(1).click({timeout:120000})
     await page.waitForFunction(()=>document.querySelector('.app-root.view-studio'),{},{timeout:120000})
     console.log(JSON.stringify({editorOpened:id,ms:performance.now()-opened}))
     if(cdp) {
       const {profile}=await cdp.send('Profiler.stop')
       writeFileSync(resolve(output,`${mode}-${id}.cpuprofile`),JSON.stringify(profile))
       console.log(JSON.stringify({hot:profile.nodes.filter(n=>n.hitCount).sort((a,b)=>b.hitCount-a.hitCount).slice(0,15).map(n=>({name:n.callFrame.functionName,url:n.callFrame.url,line:n.callFrame.lineNumber+1,samples:n.hitCount}))}))
       await cdp.detach();break
     }
     const toggle=page.getByRole('switch',{name:'解算',exact:true})
     await toggle.waitFor({state:'visible'})
     if(await toggle.getAttribute('aria-checked')!=='false')throw new Error('Saved paused switch was not restored')
     const t=performance.now();console.log(JSON.stringify({manualSolve:'start',id}))
     await toggle.click()
     await page.waitForFunction(id=>!window.__sw.game.state.designs[id].unresolved,id,{timeout:180000})
     const row={id,ms:performance.now()-t};solves.push(row);console.log(JSON.stringify({manualSolve:'done',...row}))
     await page.locator('[data-guide="nav-blueprint"]').click()
     await page.waitForFunction(()=>document.querySelector('.app-root.view-blueprint'))
   }
   const unready=await page.evaluate(()=>window.__sw.game.state.designOrder.filter(id=>!window.__sw.game.designReady(id)))
   if(mode==='solve'&&unready.length)throw new Error(`Unsolved after real editor results: ${unready}`)
 }
 result={...result,readyText,placement:{before:beforePlacement,after:staged},solves,
   final:await page.evaluate(()=>JSON.parse(document.querySelector('[data-testid="startup-probe"]').textContent))}
 writeFileSync(resolve(output,`${mode}-browser.json`),JSON.stringify(result,null,2))
} catch(error) {
 const failure={mode,error:String(error),errors,body:(await page.locator('body').innerText()).slice(0,1800),
   data:await page.evaluate(()=>JSON.parse(document.querySelector('[data-testid="startup-probe"]').textContent))}
 await page.screenshot({path:resolve(output,`${mode}-failure.png`)})
 writeFileSync(resolve(output,`${mode}-failure.json`),JSON.stringify(failure,null,2));console.log(JSON.stringify(failure));throw error
} finally {await browser.close()}
