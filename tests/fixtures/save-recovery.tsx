import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { SavePartsBuilder,journalKey } from '../../src/core/save/parts'
import { openSaveDatabase,writeSavePatch } from '../../src/core/save/indexed'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Faults affect only this owned fixture origin; use a fresh server port for each case.
const scenario=new URLSearchParams(location.search).get('case')??'inactive-journal'
let quota=false,hold=false,writeFailed=false,readFailed=scenario==='database-unavailable'
const acknowledgements:Array<()=>void>=[]
const nativeSet=Storage.prototype.setItem,nativeTransaction=IDBDatabase.prototype.transaction,nativeOpen=indexedDB.open.bind(indexedDB),NativeWorker=Worker
Storage.prototype.setItem=function(key,value){if(quota&&key.startsWith('sigilwright.save.journal.'))throw new DOMException('fixture quota','QuotaExceededError');nativeSet.call(this,key,value)}
IDBDatabase.prototype.transaction=function(...args:Parameters<IDBDatabase['transaction']>){if(writeFailed&&args[1]==='readwrite')throw new DOMException('fixture database unavailable','UnknownError');return nativeTransaction.apply(this,args)}
indexedDB.open=(...args)=>{if(readFailed)throw new DOMException('fixture database unavailable','UnknownError');return nativeOpen(...args)}
window.Worker=class extends NativeWorker {
  private saveWorker:boolean
  constructor(url:string|URL,options?:WorkerOptions) {
    const isSave=String(url).includes('save.worker')
    if(isSave&&readFailed)throw new Error('fixture worker unavailable')
    super(url,options);this.saveWorker=isSave
    if(isSave) {
      let receive:Worker['onmessage']=null
      const descriptor=Object.getOwnPropertyDescriptor(NativeWorker.prototype,'onmessage')!
      Object.defineProperty(this,'onmessage',{get:()=>receive,set:callback=>{
        receive=callback
        descriptor.set!.call(this,(event:MessageEvent)=>{
          const deliver=()=>receive?.call(this,event)
          if(hold)acknowledgements.push(deliver);else deliver()
        })
      }})
    }
  }
  postMessage(message:unknown,transfer:Transferable[]):void
  postMessage(message:unknown,options?:StructuredSerializeOptions):void
  postMessage(message:unknown,options?:StructuredSerializeOptions|Transferable[]):void {
    if(this.saveWorker&&writeFailed)throw new Error('fixture worker write failed')
    if(Array.isArray(options))super.postMessage(message,options)
    else super.postMessage(message,options)
  }
}

async function boot() {
  // Seed before importing the runtime, including the database-unavailable fixture.
  if(!localStorage.getItem('sw-recovery-fixture-seeded')) {
    const blocked=readFailed;readFailed=false
    const db=await openSaveDatabase()
    let firstDesign=''
    for(const id of [1,2,3] as const) {
      const g=new Game();g.state.flags.started=1;g.state.res.mana=new Decimal(id*111)
      const design=g.createDesign(`验收阵图 ${id}`,addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.7,rot:0}).doc)
      if(id===1)firstDesign=design
      await writeSavePatch(db,{...new SavePartsBuilder().capture(g.state),slot:id,seq:Date.now()*1024+id})
    }
    if(scenario==='active-record') {
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction('records','readwrite')
        tx.objectStore('records').put({key:[1,'design:'+firstDesign],data:new Uint8Array([0,1,2,3])})
        tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error)
      })
    }
    db.close()
    if(scenario==='inactive-journal')localStorage.setItem(journalKey(2),'{broken')
    if(scenario==='active-journal')localStorage.setItem(journalKey(1),'{broken')
    localStorage.setItem('sw-recovery-fixture-seeded','1');readFailed=blocked
  }
  const runtime=await import('../../src/ui/runtime')
  const {App}=await import('../../src/ui/App')
  await runtime.initializeSaves()
  function Panel() {
    const [result,setResult]=useState(''),[hidden,setHidden]=useState(false)
    const report=()=>setResult(JSON.stringify({active:runtime.activeSaveSlot(),playable:runtime.canPlaySave(),status:runtime.saveStatus(),mana:runtime.game.state.res.mana.toString(),lastSeen:runtime.game.state.lastSeen,slots:runtime.saveSlotInfos().map(s=>({id:s.id,exists:s.exists,damaged:s.damaged,designs:s.designs})),journal1:localStorage.getItem(journalKey(1)),journal2:localStorage.getItem(journalKey(2)),held:acknowledgements.length},null,2))
    return <><App/>{!hidden&&<aside style={{position:'fixed',bottom:10,left:10,zIndex:9999,background:'#0b0e1a',color:'#e8c47a',width:250,padding:8,maxHeight:'40vh',overflow:'auto',fontSize:11}}>
      <button className="btn sm" onClick={report}>读取验收状态</button>
      <button className="btn sm" onClick={()=>{quota=true;hold=true;runtime.game.state.res.mana=new Decimal(999);runtime.saveNow();report()}}>阻止日志并等待确认</button>
      <button className="btn sm" onClick={async()=>{hold=false;acknowledgements.splice(0).forEach(deliver=>deliver());await runtime.flushSaves();report()}}>释放数据库确认</button>
      <button className="btn sm" onClick={async()=>{quota=true;writeFailed=true;runtime.game.state.res.mana=new Decimal(1234);runtime.saveNow();try {await runtime.flushSaves()} catch { /* Expected fault. */ }report()}}>阻止两种写入</button>
      <button className="btn sm" onClick={()=>{quota=false;writeFailed=false;readFailed=false;report()}}>恢复存储访问</button>
      <button className="btn sm" onClick={async()=>{setResult(JSON.stringify(await runtime.rawSaveBackup(scenario==='inactive-journal'?2:1),null,2))}}>读取原始备份</button>
      <button className="btn sm" onClick={()=>window.location.reload()}>重新载入验收页</button>
      <button className="btn sm" onClick={()=>setHidden(true)}>收起验收面板</button>
      <pre data-testid="save-fixture-result" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{result}</pre>
    </aside>}</>
  }
  createRoot(document.getElementById('root')!).render(<Panel/> )
}
void boot()
