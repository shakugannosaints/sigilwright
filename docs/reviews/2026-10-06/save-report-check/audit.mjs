import assert from 'node:assert/strict'
import { writeFile, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const repo = 'D:/games/sigilwright'
const output = 'F:/temp/codex/sigilwright-save-report-20261006'
const { createServer } = await import(pathToFileURL(`${repo}/node_modules/vite/dist/node/index.js`).href)
const savePlugin = {name:'audit-save-transport',enforce:'pre',load(id){
  if(id.replaceAll('\\','/').endsWith('/src/ui/saveTransport.ts')) return 'export const directSaveTransport=()=>globalThis.__saveAuditTransport;export const saveTransport=directSaveTransport;'
}}
const server = await createServer({root:repo,configFile:false,cacheDir:`${output}/vite-cache`,server:{middlewareMode:true},appType:'custom',plugins:[savePlugin]})
const findings = []
const log = (name, evidence) => { findings.push({name,...evidence}); console.log(JSON.stringify(findings.at(-1))) }
function memory() {
  const values=new Map()
  let fail=false
  const attempts=[]
  return {values,attempts,getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k),setItem(k,v){attempts.push({key:k,length:v.length});if(fail)throw new DOMException('audit quota','QuotaExceededError');values.set(k,v)},block(value){fail=value}}
}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {newState,SCHEMA,ECONOMY_VERSION}=await server.ssrLoadModule('/src/core/economy/state.ts')
  const {serialize,deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {BackgroundSaves}=await server.ssrLoadModule('/src/core/save/background.ts')
  const {SavePartsBuilder,mergeSave,joinSave,journalKey,BACKEND_KEY}=await server.ssrLoadModule('/src/core/save/parts.ts')
  const {saveSlotKey}=await server.ssrLoadModule('/src/core/save/slots.ts')
  const {readSaveImages}=await server.ssrLoadModule('/src/core/save/indexed.ts')
  function transport(seed={}) {return {images:structuredClone(seed),calls:[],async send(patch){if(!patch)return structuredClone(this.images);this.calls.push(patch);this.images[patch.slot]=mergeSave(this.images[patch.slot],patch)},dispose(){}}}
  const storage=memory(), db=transport(), saves=new BackgroundSaves(storage,db), state=newState()
  state.lastSeen=1
  state.designOrder=['d1']
  state.designs.d1={id:'d1',name:'audit',rev:1,created:1,updated:1,history:[],doc:{nextSeq:1801,shapes:Array.from({length:1800},(_,i)=>({id:`s${i}`,seq:i,prim:'circle',p:{cx:(i%50)/60,cy:0,r:.05+i/40000}}))}}
  await saves.initialize(); saves.write(1,state); await saves.flush()
  const fullBytes=storage.attempts.find(a=>a.key===journalKey(1)).length
  state.lastSeen=2; saves.write(1,state)
  const increment=JSON.parse(storage.getItem(journalKey(1)))
  assert.equal(Object.keys(increment.records).length,0)
  log('journal-is-incremental',{fullCharacters:fullBytes,incrementCharacters:JSON.stringify(increment).length,changedRecords:0,rootType:typeof increment.root,topLevelLastSeen:increment.lastSeen??null,actualLastSeen:JSON.parse(increment.root).lastSeen})
  await saves.flush()
  assert.equal(storage.getItem(journalKey(1)),null)
  log('successful-save-clears-journal',{journal:null,databaseLastSeen:deserialize(joinSave(db.images[1])).lastSeen})
  const old=saves.read(1), calls=db.calls.length
  state.lastSeen=3;storage.block(true)
  assert.throws(()=>saves.write(1,state),/audit quota/)
  assert.equal(db.calls.length,calls)
  assert.equal(saves.read(1),old)
  assert.equal(state.designs.d1.doc.shapes.length,1800)
  assert.equal(storage.attempts.slice(-2).every(a=>a.key===journalKey(1)),true)
  log('quota-blocks-database-write',{attempts:2,newDatabaseCalls:0,priorSnapshotRetained:true,currentGameDataRetained:true})
  storage.block(false);saves.write(1,state)
  const retry=JSON.parse(storage.getItem(journalKey(1)))
  assert.equal('design:d1' in retry.records,true)
  await saves.flush()
  assert.equal(deserialize(joinSave(db.images[1])).lastSeen,3)
  log('cache-invalidation-retries-full-data',{retryCharacters:JSON.stringify(retry).length,unchangedDesignIncluded:true,resumed:true})
  const bad=memory();bad.setItem(saveSlotKey(2),'{broken')
  const badFirst=new BackgroundSaves(bad,transport());await badFirst.initialize()
  assert.equal(bad.getItem(BACKEND_KEY),'indexed-v1')
  const badSecond=new BackgroundSaves(bad,transport());await badSecond.initialize()
  assert.equal(badSecond.read(2),'{broken')
  assert.equal(badSecond.infos(()=>'' )[1].damaged,true)
  log('marker-does-not-skip-bad-legacy',{marker:bad.getItem(BACKEND_KEY),rawRetained:true,rereadOnSecondBoot:true,damaged:true})
  const shape=newState(),valid={...new SavePartsBuilder().capture(shape),seq:1}
  const brokenJournal=memory();brokenJournal.setItem(journalKey(2),'{broken')
  const globallyBlocked=new BackgroundSaves(brokenJournal,transport({1:valid}))
  await assert.rejects(globallyBlocked.initialize(),SyntaxError)
  log('inactive-corrupt-journal-aborts-global-initialization',{corruptSlot:2,validSlot:1,initializeRejected:true})
  const heads=[{...valid,slot:1},{...valid,slot:2}]
  const records=[{key:[2,'draft'],data:new Uint8Array([0,1,2,3])}]
  const fakeIDB={transaction(){const tx={objectStore(name){return {getAll(){const request={result:name==='slots'?heads:records};queueMicrotask(()=>request.onsuccess());return request}}}};queueMicrotask(()=>queueMicrotask(()=>tx.oncomplete()));return tx}}
  await assert.rejects(readSaveImages(fakeIDB))
  log('corrupt-compressed-record-aborts-global-read',{corruptSlot:2,validSlot:1,readRejected:true})
  globalThis.indexedDB={}
  globalThis.window={location:{reload(){}},removeEventListener(){},addEventListener(){},clearInterval(){},setInterval(){return 1}}
  async function runtimeCase(label,store,transportValue){globalThis.localStorage=store;globalThis.__saveAuditTransport=transportValue;const runtime=await server.ssrLoadModule(`/src/ui/runtime.ts?audit=${label}`);await runtime.initializeSaves();return runtime}
  const ordinary=memory();ordinary.setItem(saveSlotKey(1),'{broken')
  const ordinaryTransport=transport()
  const ordinaryRuntime=await runtimeCase('bad-legacy',ordinary,ordinaryTransport)
  assert.equal(ordinaryRuntime.canPlaySave(),false)
  assert.equal(ordinaryRuntime.saveSlotInfos()[0].damaged,true)
  assert.deepEqual(ordinaryRuntime.switchSaveSlot(2),{ok:true})
  assert.equal(ordinaryRuntime.canPlaySave(),true)
  assert.equal(ordinaryRuntime.deleteSaveSlot(1),true)
  await ordinaryRuntime.flushSaves()
  log('ordinary-damaged-save-can-recover-in-game',{initiallyPlayable:false,switchToSecondSlot:true,deleteDamagedSlot:true})
  const blockedStore=memory();blockedStore.setItem(journalKey(2),'{broken')
  const blockedRuntime=await runtimeCase('bad-journal',blockedStore,transport({1:valid}))
  assert.equal(blockedRuntime.canPlaySave(),false)
  assert.deepEqual(blockedRuntime.switchSaveSlot(3),{ok:false,reason:'storage'})
  assert.equal(blockedRuntime.deleteSaveSlot(2),false)
  assert.equal(blockedRuntime.wipeSave(),false)
  let laterNotifications=0;blockedRuntime.onSaveFailure(()=>laterNotifications++)
  assert.equal(blockedRuntime.saveNow(),false)
  log('corrupt-journal-locks-recovery-actions',{playable:false,switchBlocked:true,deleteBlocked:true,resetBlocked:true,notificationAfterLateSubscription:laterNotifications})
  const transientStore=memory(),transientTransport=transport()
  const transientRuntime=await runtimeCase('transient-quota',transientStore,transientTransport)
  assert.equal(transientRuntime.saveNow(),true);await transientRuntime.flushSaves()
  let notifications=0;transientRuntime.onSaveFailure(()=>notifications++)
  const lastSeen=transientRuntime.game.state.lastSeen;transientStore.block(true)
  assert.equal(transientRuntime.saveNow(),false)
  assert.equal(transientRuntime.game.state.lastSeen,lastSeen)
  assert.equal(notifications,1)
  assert.equal(transientRuntime.canPlaySave(),true)
  transientStore.block(false)
  assert.equal(transientRuntime.saveNow(),true);await transientRuntime.flushSaves()
  log('autosave-error-is-observable-and-can-resume',{failureEventCount:notifications,gameStillPlayable:true,retrySucceeded:true})
  await writeFile(`${output}/results.json`,JSON.stringify({schema:SCHEMA,economyVersion:ECONOMY_VERSION,findings},null,2))
} finally {await server.close();delete globalThis.localStorage;delete globalThis.indexedDB;delete globalThis.window;delete globalThis.__saveAuditTransport}
