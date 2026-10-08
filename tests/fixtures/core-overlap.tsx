import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { R } from '../../src/core/registry'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { setLocale } from '../../src/i18n'
import { importDesignPackage } from '../../src/core/save/designPackage'
import spokes from '../fixtures/spokes-player-code.txt?raw'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

game.state.ward=6
game.state.research=R.research.all().map(r=>r.id)
game.state.rules=Object.fromEntries(R.rules.all().map(r=>[r.id,'mastered']))
game.state.upgrades['u.capacity']=200
game.invalidate()
useUI.setState(s=>({view:'studio',settings:{...s.settings,reduceMotion:true,geometrySound:false,guide:false}}))
installDeviceWatch()
function triangles(n: number, spread=false): SigilDoc {
  let doc=emptyDoc()
  for(let i=0;i<n;i++) doc=addShape(doc,'tri',{cx:spread?(i%4-1.5)*.35:0,cy:spread?(Math.floor(i/4)-.5)*.35:0,
    R:spread?.08:.7-i*.06,rot:0}).doc
  return doc
}
const seven=game.createDesign('七核免税',triangles(7)), eight=game.createDesign('八核重叠',triangles(8))
const dispersed=game.createDesign('分散布局',triangles(8,true))
const wind=game.importDesignBundle(importDesignPackage(spokes)).roots[0]
let parent=emptyDoc()
for(let i=0;i<8;i++) parent=addShape(parent,'sub',{did:+eight.slice(1),cx:0,cy:0,r:.7-i*.06,rot:0}).doc
const nested=game.createDesign('子阵逐层重叠',parent)
const load=(id:string)=>{
  game.state.studioDraft=undefined
  useStudio.getState().load(id)
  useStudio.setState({solveEnabled:true})
  useUI.setState({studioDesign:id,studioResume:true})
}
load(eight)
const harness={ load, ids:{seven,eight,dispersed,wind,nested}, report:()=>{
  const id=useStudio.getState().designId!, a=game.analysisFor(id)!, detail=game.inspectEconomicDoc(game.state.designs[id].doc,id)!
  return {id,quality:a.total,economy:detail.economy.total.toString(),overlap:detail.inspection.nodes[0].overlap,
    focus:useStudio.getState().focusShapes,ready:useStudio.getState().solveReady}
}}
;(window as unknown as {overlapHarness:typeof harness}).overlapHarness=harness
function Toolbar(){const [english,setEnglish]=useState(false);return <header style={{padding:8,display:'flex',gap:8,flexWrap:'wrap'}}>
  {Object.entries({七核:seven,八核:eight,分散:dispersed,岚阵:wind,子阵:nested}).map(([name,id])=><button className="btn sm" key={id} onClick={()=>load(id)}>{name}</button>)}
  <button className="btn sm" onClick={()=>{setLocale(english?'zh-CN':'en-US');setEnglish(!english)}}>切换语言</button>
</header>}
const root=createRoot(document.getElementById('root')!)
root.render(<main style={{display:'flex',flexDirection:'column',height:'100dvh'}}><Toolbar />
  <div style={{position:'relative',flex:1,minHeight:0}}><Studio /></div><TipLayer /><nav className="m-nav">工坊 · 重叠验收</nav>
</main>)
if(import.meta.hot) import.meta.hot.dispose(()=>root.unmount())
