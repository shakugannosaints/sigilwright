import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {strFromU8,unzlibSync} from 'fflate'
import assert from 'node:assert/strict'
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
 for(const mode of ['normal','worker-denied','backup-denied','backup-write-denied','crypto-unavailable','all-backups-denied','corrupt-record']) {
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
  if(mode==='corrupt-record')await page.evaluate(async key=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('sigilwright.saves.v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
    await new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put({key,data:new Uint8Array([0,1,2,3])});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
    db.close()
  },backup.database.records[0].key)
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
  if(mode==='corrupt-record') {
    const dialog=page.getByRole('dialog',{name:'存档恢复与反馈'})
    await dialog.waitFor();assert.match(await dialog.innerText(),/609375590/)
    assert.equal(await dialog.getByRole('button',{name:'下载迁移前旧档',exact:true}).count(),0)
    assert.equal(result.canPlay,false)
    result.noExternalBypassForCorruption=true
  }
  if(mode==='all-backups-denied'&&result.status.phase==='blocked'&&await page.evaluate(async()=>{const r=await import('/src/ui/runtime.ts');return r.migrationBackupToDownload()!==undefined})) {
    const dialog=page.getByRole('dialog',{name:'存档恢复与反馈'})
    await dialog.waitFor()
    assert.match(await dialog.innerText(),/609375590/)
    const proceed=dialog.getByRole('button',{name:'已备份，继续载入',exact:true})
    assert.equal(await proceed.isDisabled(),true)
    const expected=await page.evaluate(async()=>{const r=await import('/src/ui/runtime.ts');return r.migrationBackupToDownload()})
    // A download error must leave the player blocked, with copyable text and support steps.
    await page.evaluate(()=>{window.diagnosticAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){throw new Error('diagnostic download denied')}})
    await dialog.getByRole('button',{name:'下载迁移前旧档',exact:true}).click()
    assert.match(await dialog.innerText(),/未能发起备份下载/)
    assert.equal(await proceed.isDisabled(),true)
    assert.match(await dialog.getByRole('textbox').inputValue(),/^SW1\./)
    await page.screenshot({path:join(output,'download-denied.png')})
    await page.evaluate(()=>{HTMLAnchorElement.prototype.click=window.diagnosticAnchorClick})
    const rawDownload=page.waitForEvent('download')
    await dialog.getByRole('button',{name:'备份原始数据',exact:true}).click()
    const rawFile=await rawDownload,rawPath=join(output,'diagnostic-download.json')
    await rawFile.saveAs(rawPath)
    assert.equal(JSON.parse(readFileSync(rawPath,'utf8')).diagnostics.status.phase,'blocked')
    const downloadEvent=page.waitForEvent('download')
    await dialog.getByRole('button',{name:'下载迁移前旧档',exact:true}).click()
    const file=await downloadEvent,filePath=join(output,'external-original.txt')
    await file.saveAs(filePath)
    assert.equal(strFromU8(unzlibSync(Buffer.from(readFileSync(filePath,'utf8').trim().slice(4),'base64url'))),expected)
    assert.equal(await proceed.isDisabled(),true)
    await dialog.getByRole('checkbox').check()
    assert.equal(await proceed.isEnabled(),true)
    await proceed.click()
    await page.waitForFunction(async()=>{const r=await import('/src/ui/runtime.ts');return r.canPlaySave()&&!r.saveIsBusy()})
    await dialog.waitFor({state:'hidden'})
    result.externalRecovery=await page.evaluate(async()=>{const r=await import('/src/ui/runtime.ts');return {canPlay:r.canPlaySave(),ward:r.game.state.ward,designs:r.game.state.designOrder.length}})
    const normal=results.find(row=>row.mode==='normal')
    assert.deepEqual(result.externalRecovery,{canPlay:true,ward:normal.ward,designs:normal.designs})
    await page.reload()
    await dialog.waitFor()
    assert.equal(await dialog.getByRole('checkbox').isChecked(),false)
    assert.equal(await dialog.getByRole('button',{name:'已备份，继续载入',exact:true}).isDisabled(),true)
    result.externalConsentClearedOnReload=true
    await page.setViewportSize({width:390,height:844})
    assert.equal(await dialog.locator('.modal-body').evaluate(el=>el.scrollWidth<=el.clientWidth),true)
    await page.screenshot({path:join(output,'recovery-mobile.png')})
    await page.evaluate(async()=>{const {setLocale}=await import('/src/i18n/index.ts');setLocale('en-US')})
    await page.getByRole('dialog',{name:'Save recovery and support'}).waitFor()
    await page.screenshot({path:join(output,'recovery-mobile-en.png')})
  }
  results.push(result);console.log(JSON.stringify(result))
  await context.close()
 }
} finally {await browser.close();writeFileSync(join(output,'browser.json'),JSON.stringify(results,null,2))}
