import '../../src/content'
import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { emptySpatialDoc } from '../../src/core/spatial/types'
import { addSpatial } from '../../src/core/spatial/ops'
import { game,replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { Codex } from '../../src/ui/codex/Codex'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { installLongPress } from '../../src/ui/kit/touch'
import { ELEMENT_COLORS } from '../../src/core/elements'
import { setLocale } from '../../src/i18n'
import { useState } from 'react'
import Decimal from 'break_eternity.js'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'

installDeviceWatch();installLongPress()
for(const [id,color]of Object.entries(ELEMENT_COLORS))document.documentElement.style.setProperty(`--${id}`,R.resources.get(id)?.color??color)
useUI.setState(s=>({settings:{...s.settings,guide:false,reduceMotion:true,geometrySound:false}}))
function seed() {
  const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.flags.started=1
  g.state.research=R.research.all().filter(r=>!r.disabled).map(r=>r.id)
  for(const r of R.research.all())if(r.id.startsWith('r.coating.')&&r.levels)g.state.researchLv[r.id]=1
  for(const r of R.rules.all())g.state.rules[r.id]='mastered'
  for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e240')
  g.invalidate()
  const fire=g.createDesign('炎面',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.18,rot:0}).doc)
  const earth=g.createDesign('磐面',addShape(emptyDoc(),'square',{cx:0,cy:0,R:.18,rot:0}).doc)
  const water=g.createDesign('潮面',addShape(emptyDoc(),'hex',{cx:0,cy:0,R:.18,rot:0}).doc)
  let doc=emptySpatialDoc()
  for(const [i,c]of [{x:.3,y:0,z:0},{x:0,y:.3,z:0},{x:0,y:0,z:.3}].entries()) {
    doc=addSpatial(doc,'sphere',{...c,r:.3})
    doc=addSpatial(doc,'planar',{...c,rx:i===1?Math.PI/2:0,ry:i===2?Math.PI/2:0,rz:0,scale:.1,did:Number([fire,earth,water][i].slice(1))})
  }
  const id=g.createDesign('三元空间法阵',doc)
  replaceGame(g);useUI.getState().openStudio(id);useStudio.getState().load(id)
  return id
}
seed()
function Fixture() {
  const [page,setPage]=useState('studio')
  return <div style={{height:'100dvh',display:'flex',flexDirection:'column'}}>
    <div style={{display:'flex',gap:8,padding:6}}><button onClick={()=>{seed();setPage('studio')}}>重置夹具</button><button onClick={()=>setPage('studio')}>阵图工坊</button><button onClick={()=>setPage('blueprint')}>蓝图</button><button onClick={()=>setPage('codex')}>研究</button><button onClick={()=>setLocale('zh-CN')}>中文</button><button onClick={()=>setLocale('en-US')}>English</button></div>
    <div style={{flex:1,minHeight:0,position:'relative',overflow:'hidden',display:'flex',flexDirection:'column'}}>{page==='studio'?<Studio/>:page==='blueprint'?<Blueprint/>:<Codex/>}</div><Modals/><TipLayer/>
  </div>
}
Object.assign(window,{dimensionFixture:{game:()=>game,replace:replaceGame,studio:useStudio,ui:useUI,seed}})
createRoot(document.getElementById('root')!).render(<Fixture/> )
