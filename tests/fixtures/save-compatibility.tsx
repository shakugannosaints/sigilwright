import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { serialize, unpack } from '../../src/core/save/save'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { R } from '../../src/core/registry'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import { Modals } from '../../src/ui/shell/Modals'
import { SaveSlotsPanel } from '../../src/ui/shell/SaveSlots'
import { useUI, useGameChange, useSaveSlotsChange } from '../../src/ui/store'
import { game, initializeSaves, readCompatibilitySource, activeSaveSlot, canPlaySave, saveSlotInfos } from '../../src/ui/runtime'

// Use only on the audit's dedicated localhost port. Seed a mixed unsupported save once.
if(location.hostname!=='127.0.0.1'||location.port!=='5214')throw new Error('Run this isolated fixture only on 127.0.0.1:5214')
if(!sessionStorage.getItem('sw-compatibility-seeded')){
  const g=new Game();g.createDesign('保留的二维作品',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:0}).doc)
  const raw=JSON.parse(serialize(g.state))
  raw.designs.d3={name:'封存的三维作品',doc:{dimension:3,spatial:{objects:[{id:'sphere'}]}}};raw.designOrder.push('d3')
  raw.res.mana='12345';raw.res.insight='broken';raw.research=['r.square','r.dimension.1']
  raw.named={[R.named.all()[0].id]:100,retiredNamed:123}
  const input=JSON.stringify(raw)
  localStorage.setItem('sigilwright.save.v1',input);sessionStorage.setItem('sw-compatibility-original',input)
  sessionStorage.setItem('sw-compatibility-seeded','1')
}
await initializeSaves()
useUI.getState().setSettings({guide:false,reduceMotion:true,music:0,sfx:0})
Object.assign(window,{saveCompatibilityFixture:{
  state:()=>({slot:activeSaveSlot(),canPlay:canPlaySave(),res:String(game.state.res.mana),research:game.state.research,designs:game.state.designOrder,heritage:game.state.heritage,slots:saveSlotInfos()}),
  original:()=>sessionStorage.getItem('sw-compatibility-original'),
  source:()=>readCompatibilitySource(1),
  archived:()=>unpack('SWO1.',game.state.heritage!.originals[0].encoded),
  open:async()=>useUI.getState().setModal({kind:'save-compatibility',raw:await readCompatibilitySource(1),sourceSlot:1}),
  settings:()=>useUI.getState().setModal({kind:'settings',tab:'save'}),
  recovery:()=>useUI.getState().setModal({kind:'save-recovery'}),
  language:(locale:'zh-CN'|'en-US')=>useUI.getState().setSettings({locale}),
}})
function Fixture(){
  useGameChange();useSaveSlotsChange()
  return <div className="app-root" style={{inset:0,overflow:'auto',padding:24}}><SaveSlotsPanel/><Modals/></div>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
