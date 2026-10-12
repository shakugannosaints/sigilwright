import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { importSave, exportSave } from '../../src/core/save/save'
import { analyzeProcessing } from '../../src/core/ink/processing'
import type { SigilDoc } from '../../src/core/sigil/types'
import seed from '../../docs/reviews/2026-10-11/processing-game/formal-game-save.txt?raw'
import examplesData from './processingSpatial.json'
import { initializeSaves, replaceGame, game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const examples=examplesData as unknown as {id:string;name:string;route:string;doc:SigilDoc}[]
// Actual App, paid native research and native blueprint. This fixture stores
// everything in memory; opening it cannot change a player's saves.
await initializeSaves()
const g=new Game(importSave(seed)),purchases=[]
for(const id of Object.keys(g.state.res))g.state.res[id]=new Decimal(id.startsWith('ink.')?100000:'1e500')
for(const id of ['rooms','weaving','holeCorrespondence','multicentre']){
  const bill=Object.fromEntries(Object.entries(g.researchCost('r.ink.'+id)).map(([k,v])=>[k,v.toString()]))
  if(!g.research('r.ink.'+id))throw Error('Spatial study failed: '+id)
  purchases.push({id,bill})
}
const ids=Object.fromEntries(examples.map(r=>[r.id,g.createDesign(r.route+'·'+r.name,{...r.doc,purpose:'processing'})]))
const find=(name:string)=>g.state.designOrder.find(id=>g.state.designs[id].name===name)!
const generator=find('毕业·玄生成阵'),amplifier=g.state.blueprint.nodes.find(n=>n.id.startsWith('gp-amp-'))!.design!
if(!generator||!amplifier)throw Error('Missing real element supply')
g.setBlueprint({nodes:[],links:[]})
const gen=g.addNode('sigil',0,250,generator,{combined:1,disabled:0})!,amp=g.addNode('sigil',310,250,amplifier,{separate:0})!
const split=g.addNode('splitter',640,250,undefined,{n:4})!,raw=g.addNode('ink-source',1000,-180)!
const fire=g.addNode('ink-dyer',1000,330,undefined,{color:0,auto:1})!,water=g.addNode('ink-dyer',1300,330,undefined,{color:2,auto:1})!
const fusion=g.addNode('fusion',1600,330,undefined,{recipe:0})!,mixer=g.addNode('ink-mixer',1910,330,undefined,{color:4,auto:1})!
for(const [from,port,to]of [[gen,'out',amp],[amp,'out',split],[split,'o1',raw],[split,'o2',fire],[split,'o3',water],[split,'o4',fusion],[fusion,'out',mixer]])
  if(!g.connect(from,port,to,'in'))throw Error('Invalid spatial blueprint connection')
for(const [node,key]of [[fire,'旋叶编织-rich'],[water,'circle-roles'],[mixer,'多心镶嵌-scarce']])
  if(!g.setInkProcessingDesign(node,ids[key]))throw Error('Spatial drawing assignment failed')
g.invalidate();if(!replaceGame(g))throw Error('Fixture installation failed')
useUI.setState(s=>({modal:null,settings:{...s.settings,locale:'zh-CN',fontScale:1,music:0,sfx:0,guide:false,geometrySound:false,perf:'saver',promptKindChange:false}}))
function load(id:string){
  if(!ids[id])throw Error('Unknown spatial drawing')
  game.state.studioDraft=undefined
  if(!game.setInkProcessingDesign(mixer,ids[id]))throw Error('Invalid drawing assignment')
  useUI.getState().openStudio(ids[id]);useStudio.getState().set({solveEnabled:true,processingRecipe:'steam',focusShapes:undefined})
}
function showBlueprint(){
  useUI.getState().setView('blueprint')
  requestAnimationFrame(()=>setTimeout(()=>document.querySelector(`[data-id="${mixer}"]`)?.dispatchEvent(new Event('sw:search-focus',{bubbles:true})),150))
}
function setStage(stage:number){
  const studies=['rooms','weaving','holeCorrespondence','multicentre'].map(id=>'r.ink.'+id)
  game.state.research=game.state.research.filter(id=>!studies.includes(id))
  for(const id of studies)delete game.state.researchLv[id]
  for(const id of studies.slice(0,stage)){game.state.research.push(id);game.state.researchLv[id]=1}
  game.invalidate();game.bus.emit('change',undefined)
}
function setMaterials(mode:'stock'|'supply'|'scarce'){
  for(const id of ['ink.raw','ink.fire','ink.water'])game.state.res[id]=new Decimal(mode==='stock'?1000:0)
  const connected=game.state.blueprint.links.find(l=>l.from===split&&l.to===raw)
  if(mode==='scarce'&&connected)game.disconnect([connected.id])
  if(mode!=='scarce'&&!connected)game.connect(split,'o1',raw,'in')
  game.invalidate();game.bus.emit('change',undefined)
}
function report(){
  const doc=useStudio.getState().doc,a=analyzeProcessing(doc,'steam',game.ctx()),p=game.productionFor(),s=p.devices.get(mixer)!
  const read=(id:string)=>{const d=p.devices.get(id)!;return {rate:d.rate.toNumber(),capacity:d.capacity.toNumber(),E:d.processingFactor,Y:d.processingYield,feed:d.feed.toString(),limitedBy:d.limitedBy}}
  return {E:a.factor,Y:a.yield,stage:a.spatialStage,phase:a.phase,laws:a.spatial.map(l=>({id:l.id,score:l.score})),rate:s.rate.toNumber(),capacity:s.capacity.toNumber(),
    nodes:{raw:read(raw),fire:read(fire),water:read(water),mixer:read(mixer)},ctx:game.ctx().ink}
}
Object.assign(window,{inkSpatialFixture:{ui:useUI,studio:useStudio,load,showBlueprint,setStage,setMaterials,report,ids,purchases,
  nodes:{gen,amp,split,raw,fire,water,fusion,mixer},export:()=>exportSave(game.state),get game(){return game}}})
load(new URLSearchParams(location.search).get('case')??'旋叶编织-rich')
const controls=createRoot(document.getElementById('fixture-controls')!),app=createRoot(document.getElementById('root')!)
controls.render(<div className="spatial-fixture-buttons"><span className="dim">正式游戏演示 · 已提供研究资金与染色库存</span>
  {examples.map(r=><button className="btn sm" key={r.id} data-case={r.id} onClick={()=>load(r.id)}>{r.route}·{r.name}</button>)}
  <button className="btn sm" data-spatial-blueprint onClick={showBlueprint}>实际蓝图生产</button>
  <button className="btn sm" data-spatial-research onClick={()=>useUI.getState().focusCodex('r.ink.rooms')}>空间研究路线</button>
</div>);app.render(<App/> )
const style=document.createElement('style');style.textContent='body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:6px 8px;flex-shrink:0;background:var(--ink)}.spatial-fixture-buttons{display:flex;gap:6px;overflow-x:auto;align-items:center;font-size:.7rem}.spatial-fixture-buttons>*{flex:none}.spatial-fixture-buttons>.btn{font-size:.625rem}'
document.head.append(style)
if(import.meta.hot)import.meta.hot.dispose(()=>{controls.unmount();app.unmount();style.remove()})
