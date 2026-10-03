import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { importDesign } from '../../src/core/save/save'
import code from './center-zoom-code.txt?raw'
import { replaceGame, startLoop } from '../../src/ui/runtime'
import { NestedTileClient } from '../../src/ui/sigil/tile-client'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import { renderToStaticMarkup } from 'react-dom/server'
import { FadedPath } from '../../src/ui/sigil/render'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
const g = new Game()
g.state.ward = 6; g.state.research = R.research.all().map(x=>x.id)
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.invalidate(); replaceGame(g)
const design = importDesign(code), id = g.createDesign(design.name, design.doc)
useStudio.getState().load(id); useStudio.getState().set({ tool: 'select', snap: true })
useUI.setState(s=>({studioDesign:id,studioResume:false,settings:{...s.settings,reduceMotion:true,geometrySound:false,guide:false}}))
startLoop()
const summary = (xs:number[]) => { const a=xs.slice().sort((a,b)=>a-b); return {median:a[Math.floor(a.length/2)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)} }
function Fixture() {
  const [busy,setBusy] = useState(false), [result,setResult] = useState('')
  const [clicks,setClicks]=useState(0)
  const isolation = async () => {
    setBusy(true); setResult('后台压力绘图中；可点击响应探针。')
    let beats=0; const timer=setInterval(()=>beats++,25), before=g.state.life.playTime, began=performance.now()
    const client=new NestedTileClient()
    const keys=['a','b','c','d']
    const plan={roots:[{id:'root',ref:'a',c:{x:0,y:0},r:1,rot:0}],definitions:keys.map((key,i)=>({key,depth:i,extent:1,paths:i===3?[{d:'M-.5 0a.5 .5 0 1 0 1 0a.5 .5 0 1 0 -1 0',fade:null}]:[],children:i===3?[]:Array.from({length:100},(_,n)=>({id:String(n),ref:keys[i+1],c:{x:0,y:0},r:1,rot:0}))}))}
    let status='completed'
    try { await client.render({plan,view:{width:480,height:320,ox:240,oy:160,ppu:120,dpr:1},ink:'#e8c47a',opacity:.5,stroke:1},undefined,2500) }
    catch(e) {status=String(e)} finally {clearInterval(timer);client.dispose()}
    setResult(JSON.stringify({worker:status,elapsedMs:performance.now()-began,mainThreadHeartbeats:beats,gameSecondsAdvanced:g.state.life.playTime-before,probeClicks:document.querySelector('[data-testid="probe-clicks"]')?.textContent},null,2));setBusy(false)
  }
  const compare = async () => {
    setBusy(true)
    const rows=[]
    for(const zoom of [1, 2, 6, 12]) {
      const width=480, height=320, base=height*.42*zoom
      const view={x:(-width/2-8)/base,y:(-height/2-8)/base,width:(width+16)/base,height:(height+16)/base}
      const images=[]
      for(const optimized of [false,true]) {
        const svg=renderToStaticMarkup(<svg xmlns="http://www.w3.org/2000/svg" width={width} height={height}><g transform={`translate(${width/2} ${height/2}) scale(${base} ${-base})`} fill="none">{design.doc.shapes.map(s=><FadedPath key={s.id} curves={R.primitives.must(s.prim).geom(s.p).curves} viewport={optimized?view:undefined} fade={{from:1.1,span:.55}} stroke="#e8c47a" strokeWidth={1.25} vectorEffect="non-scaling-stroke"/>)}</g></svg>)
        const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})), image=new Image(), start=performance.now()
        image.src=url; await image.decode()
        const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height
        const ctx=canvas.getContext('2d')!; ctx.fillStyle='#0b0e1a'; ctx.fillRect(0,0,width,height); ctx.drawImage(image,0,0)
        images.push({pixels:ctx.getImageData(0,0,width,height).data,ms:performance.now()-start})
        URL.revokeObjectURL(url)
      }
      let maxError=0, changed=0, errorSum=0
      for(let i=0;i<images[0].pixels.length;i++) {const d=Math.abs(images[0].pixels[i]-images[1].pixels[i]);maxError=Math.max(maxError,d);errorSum+=d;if(d)changed++}
      rows.push({zoom,maxChannelError:maxError,changedChannels:changed,meanChannelError:errorSum/images[0].pixels.length,legacyRasterMs:images[0].ms,viewportRasterMs:images[1].ms})
    }
    setResult(JSON.stringify({rasterComparison:rows},null,2));setBusy(false)
  }
  const run = async (centerOnly = false) => {
    setBusy(true)
    flushSync(()=>document.querySelector<HTMLButtonElement>('button[aria-label="适应视图"]')?.click())
    const svg=document.querySelector<SVGElement>('[data-studio-layer="geometry"]')!, box=svg.getBoundingClientRect()
    const frames:number[]=[], handlers:number[]=[], longs:number[]=[], masks:number[]=[]
    const obs=new PerformanceObserver(list=>longs.push(...list.getEntries().map(x=>x.duration)))
    obs.observe({type:'longtask'})
    let last=performance.now()
    for(let i=0;i<(centerOnly ? 50 : 100);i++) {
      const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve)); if(i) frames.push(now-last); last=now
      const begin=performance.now()
      flushSync(()=>svg.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:box.left+box.width/2,clientY:box.top+box.height/2,deltaY:i<50?-60:60})))
      handlers.push(performance.now()-begin)
      masks.push(svg.querySelectorAll('mask').length)
    }
    obs.disconnect()
    setResult(JSON.stringify({frames:summary(frames),central12xFrames:summary(frames.slice(30,49)),handlers:summary(handlers),longs,central12xMasks:masks.slice(30,50),masks:svg.querySelectorAll('mask').length,paths:svg.querySelectorAll('path').length,shapes:design.doc.shapes.length},null,2))
    setBusy(false)
  }
  return <div style={{display:'flex',flexDirection:'column',height:'100vh'}}><header style={{padding:8,display:'flex',gap:12,flexWrap:'wrap'}}><button className="btn sm" disabled={busy} onClick={()=>void run()}>运行中心缩放基准</button><button className="btn sm" disabled={busy} onClick={()=>void run(true)}>放大并保持中心</button><button className="btn sm" disabled={busy} onClick={()=>void compare()}>对照射线遮罩</button><button className="btn sm" disabled={busy} onClick={()=>void isolation()}>后台隔离压力验收</button><button className="btn sm" onClick={()=>setClicks(x=>x+1)}>响应探针</button><span data-testid="probe-clicks">{clicks}</span><details><summary>性能结果</summary><pre data-testid="result">{result}</pre></details></header><div style={{position:'relative',flex:1,minHeight:0}}><Studio/></div><TipLayer/></div>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
