import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { importDesign } from '../../src/core/save/save'
import code from './dense-editor-code.txt?raw'
import { replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'

const counts = { saves: 0, jobs: 0 }
const write = localStorage.setItem.bind(localStorage)
localStorage.setItem = (key, value) => { counts.saves++; write(key, value) }
const post = Worker.prototype.postMessage
Worker.prototype.postMessage = function(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
  counts.jobs++; const send=post.bind(this); if (Array.isArray(options)) send(message, options); else send(message, options)
}
const g = new Game(); g.state.ward = 6
g.state.research = R.research.all().map(x => x.id)
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.invalidate()
const design = importDesign(code.trim())
const id = g.createDesign(design.name, design.doc)
// Large, legitimate library; no player save or storage is loaded.
for (let i = 1; i < 32; i++) g.createDesign(`压力副本 ${i}`, design.doc)
replaceGame(g); useStudio.getState().load(id)
useUI.setState(s => ({studioDesign:id,studioResume:true,settings:{...s.settings,reduceMotion:true,geometrySound:false,guide:false}}))
const summary = (values: number[]) => { const a=values.slice().sort((a,b)=>a-b); return {median:a[Math.floor(a.length/2)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)} }
function Fixture() {
  const [busy,setBusy]=useState(false),[result,setResult]=useState('')
  const run=async()=>{
    if(!document.querySelector('.ins-input')) flushSync(()=>document.querySelector<HTMLButtonElement>('[data-guide="inscription"]')?.click())
    const input=document.querySelector<HTMLInputElement>('.ins-input')
    if(!input) {setResult('先打开铭文菜单，并等待初次解析完成。');return}
    setBusy(true)
    const before={...counts},shapes=useStudio.getState().doc.shapes,frames:number[]=[],handlers:number[]=[],longs:number[]=[]
    const observer=new PerformanceObserver(list=>longs.push(...list.getEntries().map(e=>e.duration)))
    observer.observe({type:'longtask'});input.focus()
    let last=performance.now()
    for(let i=0;i<48;i++){
      const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));if(i)frames.push(now-last);last=now
      const start=performance.now()
      flushSync(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(2).slice(0,i+1));input.dispatchEvent(new Event('input',{bubbles:true}))})
      handlers.push(performance.now()-start)
    }
    const typingSaves=counts.saves-before.saves
    await new Promise(resolve=>setTimeout(resolve,350));input.blur()
    observer.disconnect()
    setResult(JSON.stringify({library:g.state.designOrder.length,shapes:shapes.length,characters:48,frames:summary(frames),handlers:summary(handlers),longs,typingSaves,totalSaves:counts.saves-before.saves,workerJobs:counts.jobs-before.jobs,sameGeometry:shapes===useStudio.getState().doc.shapes,pending:document.querySelector('.studio-analysis')?.getAttribute('aria-busy')},null,2));setBusy(false)
  }
  return <main style={{display:'flex',flexDirection:'column',height:'100vh'}}><header style={{padding:8}}><button disabled={busy} className="btn sm" onClick={()=>void run()}>测试连续铭文输入</button><details><summary>性能结果</summary><pre data-testid="result">{result}</pre></details></header><div style={{position:'relative',flex:1,minHeight:0}}><Studio/></div><TipLayer/></main>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
