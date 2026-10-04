import { createRoot } from 'react-dom/client'
import { Profiler, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { importDesign } from '../../src/core/save/save'
import code from './complex-player-code.txt?raw'
import { replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'

const g = new Game()
g.state.ward = 6; g.state.research = R.research.all().map(x => x.id)
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.invalidate(); replaceGame(g)
const design = importDesign(code.trim()), id = g.createDesign(design.name, design.doc)
const started = performance.now()
useStudio.getState().load(id); useStudio.getState().set({ tool: 'select', snap: true })
useUI.setState(s => ({ studioDesign: id, studioResume: true, settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
let renders: number[] = []
const summary = (a: number[]) => { const s = a.slice().sort((a,b)=>a-b); return { median: s[Math.floor(s.length/2)], p95: s[Math.floor(s.length*.95)], max: s.at(-1) } }
function Fixture() {
  const [busy, setBusy] = useState(false), [result,setResult] = useState('')
  const [load, setLoad] = useState('')
  useEffect(() => {
    const began = performance.now()
    const timer = setInterval(() => {
      if (document.querySelector('.studio-analysis')?.getAttribute('aria-busy') !== 'false') return
      setLoad(JSON.stringify({ initialAnalysisMs: performance.now() - started, mountedMs: performance.now() - began }))
      clearInterval(timer)
    }, 20)
    return () => clearInterval(timer)
  }, [])
  const reload = () => {
    useStudio.setState({ savedDoc: design.doc, savedJson: JSON.stringify(design.doc), doc: design.doc, selection: [], savedName: design.name, name: design.name })
    const began = performance.now()
    const timer = setInterval(() => {
      if (document.querySelector('.studio-analysis')?.getAttribute('aria-busy') !== 'false') return
      setLoad(JSON.stringify({ reloadAnalysisMs: performance.now() - began }))
      clearInterval(timer)
    }, 20)
  }
  const run = async (mode: 'hover' | 'drag' | 'zoom') => {
    setBusy(true); renders = []
    const svg = document.querySelector<SVGElement>('[data-studio-layer="geometry"]')!, box = svg.getBoundingClientRect()
    const x = box.left + box.width/2, y = box.top + box.height/2
    const frames: number[] = [], handlers: number[] = [], longs: number[] = []
    const observer = new PerformanceObserver(list => longs.push(...list.getEntries().map(e=>e.duration)))
    observer.observe({type:'longtask'})
    if(mode === 'drag') flushSync(()=>svg.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:x+15,clientY:y+15,pointerId:1,button:0})))
    let last = performance.now()
    for(let i=0;i<60;i++) {
      const now = await new Promise<number>(resolve=>requestAnimationFrame(resolve)); if(i) frames.push(now-last); last=now
      const start=performance.now()
      flushSync(()=>svg.dispatchEvent(mode === 'zoom'
        ? new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:x,clientY:y,deltaY:i<30?-55:55})
        : new PointerEvent('pointermove',{bubbles:true,clientX:x+15+(i%20)*2,clientY:y+15+(i%7)*2,pointerId:1,buttons:mode==='drag'?1:0})))
      handlers.push(performance.now()-start)
    }
    if(mode === 'drag') flushSync(()=>svg.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1,clientX:x+30,clientY:y+20,button:0})))
    observer.disconnect()
    setResult(JSON.stringify({ mode, shapes: design.doc.shapes.length, frames:summary(frames), handlers:summary(handlers), react:summary(renders),longs, pending:document.querySelector('.studio-analysis')?.getAttribute('aria-busy') },null,2));setBusy(false)
  }
  return <main style={{display:'flex',flexDirection:'column',height:'100vh'}}>
    <header style={{padding:8,display:'flex',gap:12}}>
      <button className="btn sm" disabled={busy} onClick={()=>void run('hover')}>测试移动与命中</button>
      <button className="btn sm" disabled={busy} onClick={()=>void run('drag')}>测试吸附拖动</button>
      <button className="btn sm" disabled={busy} onClick={()=>void run('zoom')}>测试中心缩放</button>
      <button className="btn sm" disabled={busy} onClick={reload}>重新载入原图</button>
      <pre hidden data-testid="load-result">{load}</pre>
      <details><summary>性能结果</summary><pre data-testid="result">{result}</pre></details>
    </header>
    <div style={{position:'relative',flex:1,minHeight:0}}><Profiler id="studio" onRender={(_id,_phase,time)=>renders.push(time)}><Studio/></Profiler></div><TipLayer/>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture/>)
