import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { newState } from '../../src/core/economy/state'
import { serialize, deserialize } from '../../src/core/save/save'
import { saveSlotKey } from '../../src/core/save/slots'
import { BACKEND_KEY } from '../../src/core/save/parts'
import { BackgroundSaves } from '../../src/core/save/background'
import { saveTransport } from '../../src/ui/saveTransport'
import { game, initializeSaves, activeSaveSlot, saveSlotInfos, switchSaveSlot, replaceGame, replaceGamePersisted, deleteSaveSlot, flushSaves, saveNow } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const seed=(mana:number,speedrun=false)=>{
  const g=new Game(newState(Date.now(),speedrun?'speedrun':'normal'))
  g.state.res.mana=new Decimal(mana);g.state.flags.started=1
  const doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.7,rot:0}).doc
  g.createDesign('启动阵图',doc);g.state.studioDraft={name:'启动草稿',doc:{...doc,ins:{text:'ABC'}}}
  return g
}
if(!localStorage.getItem(BACKEND_KEY))for(const id of [1,2,3] as const)localStorage.setItem(saveSlotKey(id),serialize(seed(id*111,id===3).state))

function Fixture(){
  const [result,setResult]=useState(''),[busy,setBusy]=useState(false)
  const run=async()=>{
    setBusy(true)
    try {
      const source=activeSaveSlot(),loadedDraft=game.state.studioDraft?.doc.ins?.text
      const switched=switchSaveSlot(2);game.state.res.mana=new Decimal(2222)
      useStudio.getState().live({...useStudio.getState().doc,ins:{text:'XYZ'}},true)
      saveNow();await flushSaves()
      const back=switchSaveSlot(1)
      const imported=seed(9999),pending=replaceGamePersisted(imported)
      const transitionBlocked=!switchSaveSlot(3).ok&&!deleteSaveSlot(2)&&!replaceGame(seed(0))
      const importSaved=await pending;await flushSaves()
      const t=saveTransport(),reader=new BackgroundSaves(localStorage,t);await reader.initialize()
      const slot1=deserialize(reader.read(1)!),slot2=deserialize(reader.read(2)!),slot3=deserialize(reader.read(3)!)
      t.dispose()
      setResult(JSON.stringify({source,loadedDraft,switched:switched.ok,back:back.ok,transitionBlocked,importSaved,active:activeSaveSlot(),importedMana:slot1.res.mana.toString(),slot2Mana:slot2.res.mana.toString(),slot2Draft:slot2.studioDraft?.doc.ins?.text,slot3Speedrun:!!slot3.speedrun,slotInfos:saveSlotInfos().map(s=>({id:s.id,exists:s.exists,damaged:s.damaged,speedrun:!!s.speedrun})),legacyRemoved:[1,2,3].every(id=>localStorage.getItem(saveSlotKey(id as 1|2|3))===null)},null,2))
    }catch(error){setResult(String(error))}finally{setBusy(false)}
  }
  return <><App/><aside style={{position:'fixed',top:8,left:8,zIndex:9999,padding:8,maxHeight:'60vh',overflow:'auto',background:'#0b0e1a',color:'#e8c47a'}}><button disabled={busy} className="btn sm" onClick={()=>void run()}>验证槽位与持久导入</button><button className="btn sm" onClick={()=>window.location.reload()}>重载页面验证启动</button><div data-testid="boot">{JSON.stringify({active:activeSaveSlot(),mana:game.state.res.mana.toString(),draft:game.state.studioDraft?.doc.ins?.text})}</div><pre data-testid="result">{result}</pre></aside></>
}
void initializeSaves().then(()=>createRoot(document.getElementById('root')!).render(<Fixture/> ))
