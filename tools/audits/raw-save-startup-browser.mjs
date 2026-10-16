import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
// node tools/audits/raw-save-startup-browser.mjs <local-vite-url> <raw-backup.json> <output-directory>
// Fresh, disposable browser contexts only; never uses the player's browser profile.
const [url,input,out]=process.argv.slice(2)
if(!url||!input||!out)throw new Error('Expected local Vite URL, raw backup JSON, and output directory')
const origin=new URL(url).origin,output=resolve(out)
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))throw new Error('Use a local Vite server')
const backup=JSON.parse(readFileSync(input,'utf8'))
if(backup.format!=='sigilwright-raw-save-v1'||!backup.database?.available||!backup.database.head||!Array.isArray(backup.database.records))throw new Error('Expected a raw save backup with database records')
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
const results=[]
try {
 for(const mode of ['normal','worker-denied','backup-denied','backup-write-denied','crypto-unavailable','all-backups-denied']) {
  const context=await browser.newContext({viewport:{width:1280,height:800}})
  const page=await context.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('**/__diagnose_seed',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated save diagnostic</title>'}))
  await page.goto(`${origin}/__diagnose_seed`)
  await page.evaluate(async backup=>{
   // Seed the original database bytes only after leaving the fixture page.
   window.stop()
   for(const [k,v] of Object.entries(backup.storage))if(v!==null)localStorage.setItem(k,v)
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('sigilwright.saves.v1',1);r.onupgradeneeded=()=>{for(const name of ['slots','records'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:name==='slots'?'slot':'key'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
   await new Promise((resolve,reject)=>{const tx=db.transaction(['slots','records'],'readwrite');tx.objectStore('slots').clear();tx.objectStore('records').clear();tx.objectStore('slots').put(backup.database.head);for(const record of backup.database.records)tx.objectStore('records').put({key:record.key,data:Uint8Array.from(atob(record.data),c=>c.charCodeAt(0))});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
   db.close()
  },backup)
  if(mode==='worker-denied')await page.addInitScript(()=>{window.Worker=class{constructor(){throw new Error('diagnostic Worker denied')}}})
  if(mode==='backup-denied'||mode==='all-backups-denied')await page.addInitScript(()=>{const native=indexedDB.open.bind(indexedDB);indexedDB.open=(name,...rest)=>{if(name==='sigilwright.retired-stage-backups.v1')throw new DOMException('diagnostic migration backup denied','UnknownError');return native(name,...rest)}})
  if(mode==='backup-write-denied')await page.addInitScript(()=>{const native=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){if(this.name==='sigilwright.retired-stage-backups.v1'&&args[1]==='readwrite')throw new DOMException('diagnostic migration backup write denied','QuotaExceededError');return native.apply(this,args)}})
  if(mode==='crypto-unavailable')await page.addInitScript(()=>{Object.defineProperty(crypto,'subtle',{value:undefined})})
  if(mode==='all-backups-denied')await page.addInitScript(()=>{const native=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='sigilwright.retired-stage-backup.v1')throw new DOMException('diagnostic local backup quota','QuotaExceededError');return native.call(this,key,value)}})
  const start=performance.now()
  await page.goto(origin)
  await page.waitForSelector('.ts-go',{timeout:60000})
  await page.evaluate(async()=>{const r=await import('/src/ui/runtime.ts');await r.initializeSaves()})
  const result=await page.evaluate(async backup=>{
   const r=await import('/src/ui/runtime.ts'),{unpack}=await import('/src/core/save/save.ts'),{joinSave}=await import('/src/core/save/parts.ts'),{decodeSaveBytes}=await import('/src/core/save/limits.ts')
   const raw=joinSave({...backup.database.head,records:Object.fromEntries(backup.database.records.map(record=>[record.key[1],new TextDecoder().decode(decodeSaveBytes(Uint8Array.from(atob(record.data),c=>c.charCodeAt(0))))]))})
   const local=localStorage.getItem('sigilwright.retired-stage-backup.v1'),snapshot=await r.rawSaveBackup(backup.slot)
   const unchanged=JSON.stringify(snapshot.database.head)===JSON.stringify(backup.database.head)&&snapshot.database.records.length===backup.database.records.length&&backup.database.records.every(record=>snapshot.database.records.some(actual=>JSON.stringify(actual.key)===JSON.stringify(record.key)&&actual.data===record.data))
   return {status:r.saveStatus(),canPlay:r.canPlaySave(),ward:r.game.state.ward,designs:r.game.state.designOrder.length,infos:r.saveSlotInfos(),button:document.querySelector('.ts-go')?.textContent,disabled:document.querySelector('.ts-go')?.disabled,localBackupMatchesOriginal:!!local&&unpack('SW1.',local)===raw,databaseUnchanged:unchanged,diagnostics:snapshot.diagnostics}
  },backup)
  result.mode=mode;result.ms=performance.now()-start;result.errors=errors
  await page.waitForTimeout(2200)
  await page.screenshot({path:join(output,`${mode}.png`)})
  results.push(result);console.log(JSON.stringify(result))
  await context.close()
 }
} finally {await browser.close();writeFileSync(join(output,'browser.json'),JSON.stringify(results,null,2))}
