import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { importSave, exportSave } from '../../src/core/save/save'
import seed from '../../docs/reviews/2026-10-11/processing-game/formal-game-save.txt?raw'
import { initializeSaves, replaceGame, game } from '../../src/ui/runtime'
import { useUI, useTicker } from '../../src/ui/store'
import { App } from '../../src/ui/App'
import { fmt } from '../../src/core/math/format'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Real App and native nodes, seeded with the previous paid research example.
// This page uses an in-memory save store and supplies pigment for inspection.
await initializeSaves()
const g=new Game(importSave(seed))
const find=(name:string)=>g.state.designOrder.find(id=>g.state.designs[id].name===name)!
const drawings={spiral:find('优化复合旋叶'),flower:find('原双层八瓣'),mixed:find('边界调和花印')}
if(Object.values(drawings).some(id=>!id))throw Error('Missing demonstration drawings')
// These archived alternatives are purpose-selected processing examples, even
// when an unused drawing had no apparatus binding in the original save.
for(const id of Object.values(drawings))g.state.designs[id].doc={...g.state.designs[id].doc,purpose:'processing'}
const generator=find('毕业·玄生成阵')
const amplifier=g.state.blueprint.nodes.find(n=>n.id.startsWith('gp-amp-'))!.design!
if(!generator)throw Error('Missing demonstration element supply')
g.setBlueprint({nodes:[],links:[]})
const gen=g.addNode('sigil',0,240,generator,{combined:1,disabled:0})!,amp=g.addNode('sigil',310,240,amplifier,{separate:0})!
const split=g.addNode('splitter',640,250,undefined,{n:4})!,raw=g.addNode('ink-source',1000,-170)!
const fire=g.addNode('ink-dyer',1000,330,undefined,{color:0,auto:1})!,water=g.addNode('ink-dyer',1300,330,undefined,{color:2,auto:1})!
const fusion=g.addNode('fusion',1600,350,undefined,{recipe:0})!,mixer=g.addNode('ink-mixer',1910,330,undefined,{color:4,auto:1})!
for(const [from,port,to]of [[gen,'out',amp],[amp,'out',split],[split,'o1',raw],[split,'o2',fire],[split,'o3',water],[split,'o4',fusion],[fusion,'out',mixer]])
  if(!g.connect(from,port,to,'in'))throw Error(`Invalid demonstration connection: ${from}.${port} -> ${to}.in`)
for(const [node,design]of [[fire,drawings.spiral],[water,drawings.flower],[mixer,drawings.mixed]])
  if(!g.setInkProcessingDesign(node,design))throw Error('Invalid demonstration processing drawing')
for(const [id,design]of [[gen,generator],[amp,amplifier]]){const shape=g.productionShape(design);if(!shape||shape.kind==='processing')throw Error('Invalid element supply '+id)}
for(const res of Object.keys(g.state.res))if(res.startsWith('ink.'))g.state.res[res]=new Decimal(1000)
g.invalidate()
if(!replaceGame(g))throw Error('Demonstration installation failed')
useUI.setState(s=>({view:'blueprint',modal:null,settings:{...s.settings,locale:'zh-CN',fontScale:1,music:0,sfx:0,guide:false,geometrySound:false,perf:'saver',promptKindChange:false,
  panels:{...s.settings.panels,'blueprint.left':{width:256,collapsed:true},'blueprint.right':{width:300,collapsed:true}}}}))
function focus(id?:string){
  if(id)document.querySelector(`[data-id="${id}"]`)?.dispatchEvent(new Event('sw:search-focus',{bubbles:true}))
  else document.querySelector('.react-flow__controls-fitview')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))
}
function setDrawing(kind:'builtin'|'spiral'|'flower'){
  game.setInkProcessingDesign(fire,kind==='builtin'?undefined:drawings[kind])
}
function materials(mode:'ample'|'supply'|'natural'){
  const link=game.state.blueprint.links.find(l=>l.from===split&&l.to===raw)
  if(mode!=='natural'){
    if(!link&&!game.connect(split,'o1',raw,'in'))throw Error('Raw feed restoration failed')
  }else if(link)game.disconnect([link.id])
  if(mode==='ample'){
    for(const res of Object.keys(game.state.res))if(res.startsWith('ink.'))game.state.res[res]=new Decimal(1000)
  }else{
    // The unfed container retains its real 0.01/min natural production.
    game.state.res['ink.raw']=new Decimal(0)
    game.state.res['ink.fire']=new Decimal(0);game.state.res['ink.water']=new Decimal(0)
  }
  game.invalidate();game.bus.emit('change',undefined)
}
function report(){
  const p=game.productionFor(),read=(id:string)=>{const s=p.devices.get(id)!;return {E:s.processingFactor??1,Y:s.processingYield??1,feed:s.feed.toString(),capacity:s.capacity.mul(60).toNumber(),rate:s.rate.mul(60).toNumber(),limitedBy:s.limitedBy??null}}
  return {raw:read(raw),fire:read(fire),water:read(water),steam:read(mixer),net:Object.fromEntries(['ink.raw','ink.fire','ink.water','ink.steam'].map(id=>[id,p.rates[id]?.mul(60).toNumber()??0]))}
}
function Controls(){
  useTicker(3)
  const r=report(),nf=useUI(s=>s.settings.numberFormat)
  return <div className="ink-blueprint-controls">
    <div className="demo-row"><span className="dim">真实生产蓝图 · 已提供研究与演示库存</span>
      <button className="btn sm" data-demo-focus="overview" onClick={()=>focus()}>总览</button>
      {[[raw,'原墨'],[fire,'炎墨'],[water,'潮墨'],[mixer,'汽墨']].map(([id,name])=><button className="btn sm" key={id} data-demo-focus={name} onClick={()=>focus(id)}>{name}装置</button>)}
      <button className="btn sm" onClick={()=>useUI.getState().setView('blueprint')}>返回蓝图</button>
    </div>
    <div className="demo-row"><span>炎墨加工阵：</span>
      {(['builtin','spiral','flower']as const).map((kind,i)=><button className="btn sm" key={kind} data-demo-drawing={kind} onClick={()=>setDrawing(kind)}>{['内置加工','复合旋叶','双层圆花'][i]}</button>)}
      <button className="btn sm" data-demo-materials="ample" onClick={()=>materials('ample')}>库存充足</button>
      <button className="btn sm" data-demo-materials="supply" onClick={()=>materials('supply')}>库存归零，保留供给</button>
      <button className="btn sm" data-demo-materials="natural" onClick={()=>materials('natural')}>原墨只靠自然补给</button>
      <span className="mono" data-demo-ledger>原墨 {fmt(r.raw.rate,nf,true)}/min（库存净变化 {fmt(r.net['ink.raw'],nf,true)}/min）；炎墨 {fmt(r.fire.rate,nf,true)}/min（E {fmt(r.fire.E,nf,true)}、Y {fmt(r.fire.Y,nf,true)}）；汽墨 {fmt(r.steam.rate,nf,true)}/min</span>
    </div>
    <div className="dim demo-row">实线传输元素；原墨与彩墨进入全局库存，装置从库存取用。保存的染色加工阵可同时供多台装置调用。</div>
  </div>
}
Object.assign(window,{inkProductionFixture:{ui:useUI,focus,setDrawing,materials,report,ids:{gen,amp,split,raw,fire,water,fusion,mixer},drawings,export:()=>exportSave(game.state),get game(){return game}}})
const controls=createRoot(document.getElementById('fixture-controls')!),app=createRoot(document.getElementById('root')!)
controls.render(<Controls/>);app.render(<App/> )
const style=document.createElement('style')
style.textContent='body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:6px 8px;flex-shrink:0;background:var(--ink)}.demo-row{display:flex;gap:6px;overflow-x:auto;align-items:center;font-size:.75rem;margin-bottom:4px}.demo-row>*{flex:none}.demo-row>.btn{font-size:.6875rem}'
document.head.append(style)
const framing=setTimeout(()=>focus(innerWidth<1400?fire:undefined),1000)
if(import.meta.hot)import.meta.hot.dispose(()=>{clearTimeout(framing);controls.unmount();app.unmount();style.remove()})
