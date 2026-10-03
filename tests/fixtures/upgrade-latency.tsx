import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import '../../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { importDesign } from '../../src/core/save/save'
import code from './center-zoom-code.txt?raw'
import { replaceGame, startLoop } from '../../src/ui/runtime'
import { Library, Upgrades } from '../../src/ui/blueprint/panels'
import { useTicker, useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'

const g=new Game(), doc=importDesign(code).doc
g.state.ward=4; g.state.research=R.research.all().filter(r=>(r.tier??1)<=4).map(r=>r.id)
g.state.stars.push('s2.gate'); g.state.life.reforges=1
for(const r of R.rules.all()) g.state.rules[r.id]='mastered'
for(const f of R.familiars.all()) g.state.familiars[f.id]=false
for(let i=0;i<80;i++) g.createDesign(`法阵 ${i+1}`,doc)
g.addNode('sigil',0,0,g.state.designOrder[0])
g.state.run.manaTotal=new Decimal('1e30'); g.state.res.mana=new Decimal('1e100')
replaceGame(g); useUI.setState(s=>({settings:{...s.settings,guide:false,geometrySound:false,sfx:0,music:0,buyQty:1}})); startLoop()
function Fixture() {
  useTicker(4)
  const [results,setResults]=useState<object[]>([]), [clicks,setClicks]=useState(0)
  const run=(name:string,act:()=>unknown)=>{
    const before=g.state.life.playTime,t=performance.now(); let success:unknown
    flushSync(()=>{success=act()})
    const ms=performance.now()-t
    setResults(xs=>[...xs,{name,ms,success:String(success),clockBefore:before,clockAfter:g.state.life.playTime}])
  }
  return <><header style={{padding:16,display:'flex',gap:14,alignItems:'center'}}>
    <button onClick={()=>run('ascend',()=>{const gain=g.ascend();g.state.res.mana=new Decimal('1e100');return gain})}>升阶</button>
    <button onClick={()=>run('ink',()=>g.buyUpgradeN('u.ink',1))}>购买墨力</button>
    <button onClick={()=>run('capacity',()=>g.buyUpgradeN('u.capacity',1))}>购买容量</button>
    <button onClick={()=>setClicks(n=>n+1)}>响应探针</button><span data-testid="probe">{clicks}</span>
    <span data-testid="clock">{g.state.life.playTime.toFixed(2)}</span>
    <pre data-testid="results">{JSON.stringify(results)}</pre>
  </header><div style={{display:'grid',gridTemplateColumns:'360px 420px',height:'80vh',gap:20,padding:16}}>
    <Library onPlace={()=>{}}/><Upgrades/>
  </div></>
}
createRoot(document.getElementById('root')!).render(<Fixture/> )
