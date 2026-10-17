import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { paintContext } from '../../src/core/paint/progression'
import { PAINT_STARS, type PaintSky } from '../../src/core/paint/stars'
import { deserialize, serialize } from '../../src/core/save/save'
import { applyReset } from '../../src/core/economy/reset'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Stars } from '../../src/ui/stars/Stars'
import { Studio } from '../../src/ui/studio/Studio'
import { Calculations } from '../../src/ui/codex/Calculations'
import { openWiki } from '../../src/ui/codex/wikiReference'
import { ShellDisplayProvider } from '../../src/ui/shell/ShellDisplay'
import { ContextMenuHost } from '../../src/ui/kit/ContextMenu'
import { Modals } from '../../src/ui/shell/Modals'
import { Toasts } from '../../src/ui/shell/Toasts'
import { useDevice, installDeviceWatch } from '../../src/ui/kit/device'
import type { Locale } from '../../src/i18n'
import { setSfxVolume } from '../../src/ui/audio/sfx'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const g=new Game();g.state.ward=6;g.state.life.reforges=1;g.state.life.ascensions=1;g.state.life.unities=1
for(const f of ['ending','ability.subWorks2','album.3.3','album.5.3'])g.state.flags[f]=1
g.state.research=R.research.all().filter(r=>!r.retired&&!r.disabled&&!r.id.startsWith('r.coating.')).map(r=>r.id)
for(const r of R.resources.all())g.state.res[r.id]=new Decimal(10000)
g.state.res.stardust=g.starCost('s.paintDust.entry').mul(2)
for(const r of R.rules.all())if(!r.id.startsWith('paint.'))g.state.rules[r.id]='mastered'
const design=g.createDesign('Color practice',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc)
replaceGame(g);useStudio.getState().load(design)
useUI.setState(s=>({view:'stars',starSky:'I',settings:{...s.settings,guide:false,reduceMotion:true,music:0,sfx:0}}))
setSfxVolume(.4)
Object.assign(window,{paintStarsFixture:{
  state:()=>({entryCost:String(game.starCost('s.paintDust.entry')),paint:paintContext(game.state),stars:game.state.stars,res:Object.fromEntries(['stardust','crown','seal'].map(k=>[k,String(game.state.res[k])]))}),
  // Runtime autosave timestamps are independent of chart, sound and Worker actions.
  snapshot:()=>serialize({...game.state,lastSeen:0}),
  clearToasts:()=>useUI.setState({toasts:[]}),
  stage:(sky:PaintSky)=>{for(const cur of ['stardust','crown','seal'])game.state.res[cur]=R.stars.all().filter(st=>game.starCurrency(st.id)===cur).reduce((n,st)=>n.add(game.starCost(st.id)),new Decimal(0)).mul(2);for(let pass=0;pass<20;pass++)for(const s of PAINT_STARS.filter(s=>s.sky===sky))if(game.starReady(s.id))game.lightStar(s.id);game.bus.emit('change',undefined)},
  chart:(sky:PaintSky)=>useUI.setState({view:'stars',starSky:sky,starFocus:undefined}),
  studio:()=>{useUI.getState().setView('studio');useStudio.getState().setTool('paint')},
  wiki:()=>{useUI.getState().setView('codex');openWiki({id:'coating'})},
  reload:()=>replaceGame(new Game(deserialize(serialize(game.state)))),
  reset:()=>{for(const layer of ['reforge','ascend','unity'] as const)applyReset(game.state,game.stats,layer);game.invalidate();game.bus.emit('change',undefined)},
  locale:(locale:Locale)=>useUI.getState().setSettings({locale}),
  fontScale:(fontScale:number)=>{useUI.getState().setSettings({fontScale});document.documentElement.style.setProperty('--font-scale',String(fontScale))},
}})
function Fixture(){
  useGameChange();const view=useUI(s=>s.view),mobile=useDevice(s=>s.mobile)
  useEffect(()=>installDeviceWatch(),[])
  return <ShellDisplayProvider enabled={false}><div className={`app-root ${mobile?'is-mobile':''}`} style={{inset:0}}>
    {view==='stars'?<Stars/>:view==='studio'?<Studio/>:<Calculations/>}<ContextMenuHost/><Toasts/><Modals/>
  </div></ShellDisplayProvider>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
