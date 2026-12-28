import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange,useUI } from '../../src/ui/store'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { LeyMap } from '../../src/ui/ley/LeyMap'
import { Modals } from '../../src/ui/shell/Modals'
import { ContextMenuHost } from '../../src/ui/kit/ContextMenu'
import { ShellDisplayProvider } from '../../src/ui/shell/ShellDisplay'
import { Toasts } from '../../src/ui/shell/Toasts'
import { useDevice,installDeviceWatch } from '../../src/ui/kit/device'
import '@xyflow/react/dist/base.css'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/mobile.css'

const g=new Game();g.state.ward=5;g.state.research.push('r.ley','r.splitter','r.merger');g.invalidate()
const a=g.createDesign('Original',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc)
const b=g.createDesign('Replacement',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:0}).doc)
const c=g.createDesign('Third',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.7,rot:0}).doc)
const source=g.addNode('sigil',150,120,a,{combined:1})!,middle=g.addNode('splitter',480,120)!,sink=g.state.blueprint.nodes[0].id
g.moveNode(sink,810,120)
g.connect(source,'out',middle,'in');g.connect(middle,'o1',sink,'in')
g.setLey({pos:{[source]:{x:.2,y:.3}},lines:[{id:'one',a:{x:-.5,y:0},b:{x:.5,y:0}},{id:'two',a:{x:0,y:-.5},b:{x:0,y:.5}}]})
g.state.seen.push('help.ley.tools');replaceGame(g)
useUI.setState(s=>({view:'blueprint',settings:{...s.settings,guide:false,reduceMotion:true,music:0,sfx:0}}))
Object.assign(window,{replacementFixture:{a,b,c,source,middle,sink}})
function Fixture(){
  useGameChange();const view=useUI(s=>s.view),mobile=useDevice(s=>s.mobile)
  useEffect(()=>installDeviceWatch(),[])
  return <ShellDisplayProvider><div className={`app-root ${mobile?'is-mobile':''}`} style={{inset:0}}>
    {view==='ley'?<LeyMap/>:<Blueprint/>}<ContextMenuHost/><Toasts/><Modals/>
    <output hidden>{game.state.blueprint.nodes.length}</output>
  </div></ShellDisplayProvider>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
