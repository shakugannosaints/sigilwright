import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { readDesignShare } from '../../src/core/save/designPackage'
import { game, replaceGame, initializeSaves } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import { importDesignInBackground } from '../../src/ui/studio/designImport'
import { installDeviceWatch } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import code from './player-pan.swdp.txt?raw'
const g = new Game(), id = g.createDesign('复现起点', addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc)
const events: unknown[] = []
let root: string | undefined
Object.assign(window,{panReview:{get game(){return game},useUI,useStudio,events,get root(){return root}}})
async function importPan() {
  const share=readDesignShare(code)
  events.push(['import-start',performance.now()])
  const bundle='bundle' in share?share.bundle:share
  const result=await importDesignInBackground(game,bundle,new AbortController().signal,p=>events.push([p,performance.now()]))
  root=result.roots[0];events.push(['import-done',performance.now()])
  useUI.getState().openStudio(root)
}
function Fixture() {
  return <main style={{height:'100dvh',display:'flex',flexDirection:'column'}}>
  <button className="btn" style={{flex:'none'}} onClick={()=>{void importPan().catch(e=>events.push(['error',String(e)]))}}>导入并打开玩家磐</button>
  <button className="btn" style={{flex:'none'}} onClick={()=>{if(root){game.addNode('sigil',0,0,root);useUI.getState().setView('blueprint')}}}>放入蓝图</button>
  <button className="btn" style={{flex:'none'}} onClick={()=>{if(root)useUI.getState().openStudio(root)}}>返回磐工坊</button>
  <div style={{flex:1,minHeight:0,position:'relative'}}><App/></div>
</main>
}
async function start(){await initializeSaves();
replaceGame(g)
useUI.setState(s=>({view:'studio',studioDesign:id,settings:{...s.settings,guide:false,music:0,sfx:0,reduceMotion:true}}))
useStudio.getState().load(id); installDeviceWatch()
createRoot(document.getElementById('root')!).render(<Fixture/> )
}
void start()
