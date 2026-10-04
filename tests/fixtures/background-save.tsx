import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../src/content'
import Decimal from 'break_eternity.js'
import { newState } from '../../src/core/economy/state'
import { deserialize, importDesign, serialize } from '../../src/core/save/save'
import { BackgroundSaves, type SaveTransport } from '../../src/core/save/background'
import { journalKey, SavePartsBuilder, type SavePatch } from '../../src/core/save/parts'
import { saveSlotKey } from '../../src/core/save/slots'
import { saveTransport } from '../../src/ui/saveTransport'
import { openSaveDatabase, writeSavePatch } from '../../src/core/save/indexed'
import code from './dense-editor-code.txt?raw'

const summary=(a:number[])=>{a.sort((x,y)=>x-y);return{median:a[Math.floor(a.length/2)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}}
function Fixture(){
  const [busy,setBusy]=useState(false),[result,setResult]=useState('')
  const run=async()=>{
    setBusy(true)
    const transports:SaveTransport[]=[]
    const fresh=()=>{const t=saveTransport();transports.push(t);return t}
    try {
      const state=newState(),doc=importDesign(code.trim()).doc
      for(let i=1;i<=32;i++){const id=`d${i}`;state.designOrder.push(id);state.designs[id]={id,name:`阵图 ${i}`,doc,rev:1,history:[],created:1,updated:1}}
      // Dedicated test origin only. Reset through a durable service transaction.
      const storage={getItem:(k:string)=>localStorage.getItem(k),setItem:(k:string,v:string)=>localStorage.setItem(k,v),removeItem:(k:string)=>localStorage.removeItem(k)}
      const initial=fresh(),service=new BackgroundSaves(storage,initial)
      await service.initialize();await service.replace(1,state)
      const full=serialize(state),baseline:number[]=[],optimized:number[]=[],baseFrames:number[]=[],newFrames:number[]=[]
      let last=performance.now()
      for(let i=0;i<24;i++){
        const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));if(i)baseFrames.push(now-last);last=now
        const t=performance.now();storage.setItem(saveSlotKey(1),serialize(state));baseline.push(performance.now()-t)
      }
      // Remove only the benchmark's legacy duplicate after its durable replacement exists.
      storage.removeItem(saveSlotKey(1));service.prime(1,state)
      last=performance.now()
      for(let i=0;i<24;i++){
        const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));if(i)newFrames.push(now-last);last=now
        state.res.mana=new Decimal(i+1)
        const t=performance.now();service.write(1,state);optimized.push(performance.now()-t)
      }
      await service.flush()
      const reload=new BackgroundSaves(storage,fresh());await reload.initialize()
      const restored=deserialize(reload.read(1)!)
      // Simulated abrupt shutdown: journal is durable while transport never received the patch.
      let release:(()=>void)|undefined
      const blocked:SaveTransport={dispose:()=>{},send:patch=>patch?new Promise(resolve=>{release=()=>{void initial.send(patch).then(resolve)}}):initial.send()}
      const interrupted=new BackgroundSaves(storage,blocked);await interrupted.initialize();interrupted.prime(1,state)
      state.studioDraft={name:'关闭前最新草稿',doc:{...doc,ins:{text:'ABC'}}}
      interrupted.write(1,state)
      const journalBytes=storage.getItem(journalKey(1))!.length
      const recovered=new BackgroundSaves(storage,fresh());await recovered.initialize()
      const recovery=deserialize(recovered.read(1)!)
      release!();await interrupted.flush()
      // Directly deliver an obsolete full snapshot: the real DB transaction must refuse it.
      const stale:SavePatch={...new SavePartsBuilder().capture(newState()),slot:1,seq:1}
      await initial.send(stale)
      const final=new BackgroundSaves(storage,fresh());await final.initialize()
      const connection=await openSaveDatabase()
      const aborting={transaction:(stores:string[],mode:IDBTransactionMode)=>{const tx=connection.transaction(stores,mode);queueMicrotask(()=>tx.abort());return tx}} as unknown as IDBDatabase
      let transactionAborted=false
      try {await writeSavePatch(aborting,{...stale,seq:Date.now()*1024+100})}catch{transactionAborted=true}
      connection.close()
      const afterAbort=new BackgroundSaves(storage,fresh());await afterAbort.initialize()
      const abortPreserved=deserialize(afterAbort.read(1)!).studioDraft?.name==='关闭前最新草稿'
      final.write(2,newState());await final.flush();final.remove(2);await final.flush()
      const deleted=new BackgroundSaves(storage,fresh());await deleted.initialize()
      setResult(JSON.stringify({designs:32,shapesPerDesign:doc.shapes.length,fullCharacters:full.length,baselineMs:summary(baseline),optimizedMs:summary(optimized),baselineFrames:summary(baseFrames),optimizedFrames:summary(newFrames),savedMana:restored.res.mana.toString(),restoredDesigns:restored.designOrder.length,journalCharacters:journalBytes,recoveredText:recovery.studioDraft?.doc.ins?.text,lateOldTaskPreserved:deserialize(final.read(1)!).studioDraft?.name==='关闭前最新草稿',transactionAborted,abortPreserved,deletedSlot2:deleted.read(2)===null,journalCleared:storage.getItem(journalKey(1))===null},null,2))
    }catch(error){setResult(String(error))}finally{for(const t of transports)t.dispose();setBusy(false)}
  }
  return <main><h1>后台保存验收</h1><p>32 份 755 图元阵图；真实 Worker、IndexedDB 和 localStorage。仅在独立测试端口运行。</p><button disabled={busy} onClick={()=>void run()}>比较保存并验证恢复</button><pre data-testid="result">{result}</pre></main>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
