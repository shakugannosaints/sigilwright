import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { executeTestCode } from '../../src/content/testing/cheats'
import reference from '../../docs/reviews/2026-10-10/graduation-unity/results.json'
import exampleData from './processingMethods.json'
import type { SigilDoc } from '../../src/core/sigil/types'
import { analyzeProcessing } from '../../src/core/ink/processing'
import { exportSave } from '../../src/core/save/save'
import { game, initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
const examples=exampleData as unknown as {id:string;name:string;recipe:'fire'|'steam';doc:SigilDoc;E:number;Y:number}[]

// This dedicated localhost origin holds demonstration saves only. It uses the
// real App, drawing worker, research purchases, blueprints and ink transactions.
await initializeSaves()
const g=new Game()
executeTestCode(g,'whosyourdaddy')
const checkpoint=reference.rows.at(-1)!.beforeUnity
g.state.upgrades={...checkpoint.upgrades};g.state.life.sealTotal=new Decimal(checkpoint.lifetimeSeals)
const source=g.state.designOrder.find(id=>g.productionShape(id)?.kind==='generator')!
g.state.flags.started=1;g.state.flags.ending=1;g.state.flags['ink.0']=1;g.state.ward=6
g.state.inkWorld={version:1,enteredAt:0,sourceId:source,sourceDoc:g.state.designs[source].doc,
  usage:{capacity:355,precision:.00001,symCap:20,junctionCap:20,ward:6,subDepth:10}}
g.state.familiars=Object.fromEntries(R.familiars.all().map(f=>[f.id,false]))
// Diagnostic grants cover today's research bill; this is not a pacing replay.
for(const id of Object.keys(g.state.res))g.state.res[id]=new Decimal(id.startsWith('ink.')?'1e8':'1e500')
g.invalidate()
const route=['foundation','fire','earth','water','wind','extraction','efficiency','power','production','mixer','similar','opposite',
  'processing','domains','coordination','contour','closed','junctions','envelope','hierarchy','arrays','correspondence']
const purchases=[]
for(const id of route){
  const study=R.research.get('r.ink.'+id)!
  for(let i=0;i<(study.levels??1);i++){
    const bill=Object.fromEntries(Object.entries(g.researchCost(study.id)).map(([key,value])=>[key,value.toString()]))
    if(!g.research(study.id))throw Error('Demo research failed: '+study.id)
    purchases.push({id:study.id,bill})
  }
}
const ids=Object.fromEntries(examples.map(row=>[row.id,g.createDesign(row.name,{...row.doc,purpose:'processing'})]))
const last=g.state.blueprint.nodes.filter(n=>n.id.startsWith('gp-amp-')).at(-1)!
g.removeNodes(g.state.blueprint.nodes.filter(n=>n.id.startsWith('gp-')&&n.type!=='sigil'&&n.id!=='gp-merge').map(n=>n.id))
const split=g.addNode('splitter',1900,50)!,fusion=g.addNode('fusion',2250,600)!,dyer=g.addNode('ink-dyer',2320,0)!,mixer=g.addNode('ink-mixer',2670,600)!,raw=g.addNode('ink-source',2320,1150)!
g.setNodeCfg(split,{n:3});g.setNodeCfg(fusion,{recipe:0});g.setNodeCfg(dyer,{color:0,auto:1});g.setNodeCfg(mixer,{color:4,auto:0})
for(const [from,port,to] of [[last.id,'out',split],[split,'o1',dyer],[split,'o2',fusion],[fusion,'out',mixer],[split,'o3',raw]])
  if(!g.connect(from,port,to,'in'))throw Error('Demo element feed failed')
if(!replaceGame(g))throw Error('Demo install failed')
useUI.setState(s=>({modal:null,settings:{...s.settings,music:0,sfx:0,guide:false,geometrySound:false,perf:'saver',promptKindChange:false}}))
function load(id:string){
  const row=examples.find(r=>r.id===id)!
  game.state.studioDraft=undefined
  const secondary=row.recipe==='steam',node=secondary?mixer:dyer
  game.setNodeCfg(dyer,{auto:secondary?0:1});game.setNodeCfg(mixer,{auto:secondary?1:0})
  // The generator control is intentionally rejected by real assignment logic.
  if(row.id!=='partition-core'&&!game.setInkProcessingDesign(node,ids[id]))throw Error('Demo assignment failed: '+id)
  useUI.getState().openStudio(ids[id]);useStudio.getState().set({solveEnabled:true,processingRecipe:secondary?'steam':undefined})
}
const foundation=['domains','coordination','envelope','hierarchy','correspondence'],methods=['contour','closed','junctions','arrays']
function setStage(stage:number,methodStage:number){
  const enabled=new Set([...foundation.slice(0,stage-1),...methods.slice(0,methodStage)].map(id=>'r.ink.'+id))
  game.state.research=game.state.research.filter(id=>!foundation.concat(methods).includes(id.slice(6))||enabled.has(id))
  for(const id of enabled)if(!game.state.research.includes(id))game.state.research.push(id)
  game.invalidate();game.bus.emit('change',undefined)
}
function report(){
  const s=useStudio.getState(),row=examples.find(r=>ids[r.id]===s.designId)!,a=analyzeProcessing(s.doc,row.recipe as 'fire'|'steam',game.ctx()),status=game.productionFor().devices.get(row.recipe==='steam'?mixer:dyer)!
  return {id:row.id,kind:a.kind,E:a.factor,Y:a.yield,stage:a.stage,methods:a.methodStage,capacity:status.capacity.mul(60).toNumber(),rate:status.rate.mul(60).toNumber(),feed:status.feed.toString()}
}
function showProduction(){
  const row=examples.find(r=>ids[r.id]===useStudio.getState().designId),node=row?.recipe==='steam'?mixer:dyer
  useUI.getState().setView('blueprint')
  // React Flow measures node cards after the view mounts. Focus after those
  // measurements, using the same native event as the game's search locator.
  requestAnimationFrame(()=>setTimeout(()=>document.querySelector(`[data-id="${node}"]`)?.dispatchEvent(new Event('sw:search-focus',{bubbles:true})),120))
}
Object.assign(window,{inkMethodsFixture:{ui:useUI,studio:useStudio,load,setStage,report,ids,dyer,mixer,purchases,export:()=>exportSave(game.state),get game(){return game}}})
const initial=new URLSearchParams(location.search).get('case')??'search-105';load(ids[initial]?initial:'search-105')
const controls=createRoot(document.getElementById('fixture-controls')!),app=createRoot(document.getElementById('root')!)
controls.render(<div className="fixture-buttons"><span className="dim">正式结算演示 · 已提供研究资金</span>
  {examples.map(row=><button className="btn sm" key={row.id} data-case={row.id} onClick={()=>load(row.id)}>{row.name}</button>)}
  <button className="btn sm" data-demo-blueprint onClick={showProduction}>实际生产</button>
  <button className="btn sm" data-demo-research onClick={()=>useUI.getState().focusCodex('r.ink.contour')}>研究路线</button>
</div>);app.render(<App/>)
const style=document.createElement('style')
style.textContent='body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:6px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;overflow-x:auto;align-items:center}.fixture-buttons>*{flex:none}.fixture-buttons>.btn{font-size:.625rem}'
document.head.append(style)
if(import.meta.hot)import.meta.hot.dispose(()=>{controls.unmount();app.unmount();style.remove()})
