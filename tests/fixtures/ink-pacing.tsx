import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { shapePaths } from '../../src/core/ink/paths'
import { INK_IDS } from '../../src/core/ink/types'
import { fmtQuality } from '../../src/core/math/format'
import examplesData from './processingSpatial.json'
import { initializeSaves, replaceGame, game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Diagnostic research permissions, zero pigment inventory, in-memory saves.
// Trial submissions use the actual Game and Worker; formal saves still pay.
await initializeSaves()
const g=new Game()
g.state.flags['ink.0']=1;g.state.ward=6
g.state.inkWorld={version:1,enteredAt:0,sourceId:'d0',sourceDoc:emptyDoc(),usage:{capacity:355,precision:.00001,symCap:24,junctionCap:40,ward:6,subDepth:10}}
g.state.research=R.research.all().filter(r=>!r.disabled).map(r=>r.id)
g.state.familiars=Object.fromEntries(R.familiars.all().map(f=>[f.id,false]))
for(const r of R.rules.all())g.state.rules[r.id]='mastered'
g.invalidate();if(!replaceGame(g))throw Error('Pacing fixture installation failed')
useUI.setState(s=>({view:'studio',modal:null,settings:{...s.settings,locale:'zh-CN',fontScale:1,music:0,sfx:0,guide:false,geometrySound:false,perf:'saver',promptKindChange:false}}))
const examples=examplesData as unknown as {id:string;name:string;doc:SigilDoc}[]
let selected='circle-roles',trialId='t.ink.yield'
function load(trial=trialId,example=selected){
  const def=R.trials.must(trial),source=examples.find(r=>r.id===example)!
  if(!source||!def.processing)throw Error('Missing processing trial example')
  trialId=trial;selected=example
  const held=source.doc.shapes.reduce((n,s)=>n+(s.ink??[]).reduce((n,b)=>n+INK_IDS.reduce((n,id)=>n+(b.amounts[id]??0),0),0),0)
  const lengths=source.doc.shapes.map(s=>shapePaths(s)[0]?.total??0),length=lengths.reduce((n,x)=>n+x,0)
  const budget=def.processing.pigmentBudget
  const doc={...source.doc,shapes:source.doc.shapes.map((s,i)=>held>0?{...s,ink:s.ink?.map(b=>({...b,amounts:Object.fromEntries(Object.entries(b.amounts).map(([id,n])=>[id,n!*budget/held]))}))}
    :{...s,ink:lengths[i]>0?[{from:0,to:Math.min(1,budget*def.processing!.ink.coverage/length),amounts:{steam:budget*lengths[i]/length}}]:undefined})}
  game.state.studioDraft=undefined
  useStudio.getState().set({doc,name:source.name,designId:undefined,savedDoc:undefined,savedJson:'',savedName:'',trial,
    undo:[],redo:[],selection:[],processingRecipe:def.processing.recipes[0],focusShapes:undefined,solveEnabled:true,tool:'select'})
  useUI.getState().setView('studio')
}
function report(){const st=useStudio.getState();return game.trialCheck(st.trial!,st.doc)}
function Controls(){return <div className="pacing-controls">
  <span className="dim">真实试炼界面 · 演示研究权限 · 墨水库存为零</span>
  {['yield','speed','compound'].map((id,i)=><button className="btn sm" key={id} data-pacing-trial={id} onClick={()=>load('t.ink.'+id)}>{['节墨炼域','疾炼','复合制墨'][i]}</button>)}
  {['circle-roles','phase-0','phase-0.5','旋叶编织-rich','多心镶嵌-scarce'].map((id,i)=><button className="btn sm" key={id} data-pacing-drawing={id} onClick={()=>load(trialId,id)}>{['圆花','同相','反相','旋叶编织','多心复合'][i]}</button>)}
  <button className="btn sm" data-pacing-codex onClick={()=>useUI.getState().setView('codex')}>查看阵律典</button>
</div>}
Object.assign(window,{inkPacingFixture:{load,report,scoreText:()=>`${fmtQuality(report()!.score)} /min`,ui:useUI,studio:useStudio,get game(){return game}}})
load()
const controls=createRoot(document.getElementById('fixture-controls')!),app=createRoot(document.getElementById('root')!)
controls.render(<Controls/>);app.render(<App/> )
const style=document.createElement('style')
style.textContent='body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}.pacing-controls{padding:6px;flex-shrink:0;display:flex;gap:6px;align-items:center;overflow-x:auto;white-space:nowrap;font-size:.7rem}.pacing-controls>*{flex:none}'
document.head.append(style)
if(import.meta.hot)import.meta.hot.dispose(()=>{controls.unmount();app.unmount();style.remove()})
