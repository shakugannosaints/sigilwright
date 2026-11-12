/** Read-only geometry conflicts and native amplifier delivery comparisons. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { endgameProfile } from './amplifier-endgame-profile.mjs'

const root=process.cwd(),out=resolve(process.argv[2]??'docs/reviews/2026-11-12/amplifier-exclusivity')
mkdirSync(out,{recursive:true})
const server=await createServer({root,configFile:false,cacheDir:'F:/temp/codex/amplifier-exclusivity-20261112/vite',
  optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom',
  esbuild:{jsx:'automatic',jsxImportSource:'react'}})
const checks=[]
const check=(name,value)=>{assert.ok(value,name);checks.push(name)}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {analyze,defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const {amplifierStructure}=await server.ssrLoadModule('/src/core/sigil/amplifier-structure.ts')
  const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {zeroFlow,layeredFlow}=await server.ssrLoadModule('/src/core/graph/types.ts')
  const {settleEconomy}=await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const {SigilVector}=await server.ssrLoadModule('/src/ui/sigil/render.tsx')
  const solve=(doc,ctx)=>analyze(doc,ctx,{namedFilter:()=>false})
  const circle=(doc,x,y,r,guide=false)=>addShape(doc,'circle',{cx:x,cy:y,r},{guide}).doc
  function orbit(doc,n,d,r,phase=0,ports=false) {
    for(let i=0;i<n;i++){
      const a=phase+i*2*Math.PI/n
      doc=circle(doc,d*Math.cos(a),d*Math.sin(a),r)
      if(ports)doc=addShape(doc,'ray',{x:(d+r)*Math.cos(a),y:(d+r)*Math.sin(a),a}).doc
    }
    return doc
  }
  const frame=(doc,r)=>circle(doc,0,0,r)
  const base=()=>orbit(emptyDoc(),6,.5,.375,0,true)
  const framed=()=>frame(frame(base(),.125),.875)
  const sparse=()=>frame(frame(orbit(emptyDoc(),6,.5,.2),.3),.9)
  const facts=(a)=>({kind:a.kind,load:a.load,weight:a.weight,capacity:a.capacity,eta:a.eta,m:a.m,T:a.T,relationTolerance:a.features.tol,
    symmetry:a.symmetry.n,junctions:a.junctions,leads:a.leads,global:a.factors.amp,
    structureWeight:a.factors.structureWeight??0,structureThroughput:a.factors.structureThroughput??0,
    laws:Object.fromEntries(a.lines.filter(l=>l.active&&l.rule.startsWith('amp.')).map(l=>[l.rule,{Q:l.value,weight:l.ampWeightShare,throughput:l.ampThroughputShare}])),
    wheels:amplifierStructure(a.features).wheels.map(w=>({n:w.n,d:w.d,r:w.r,phase:w.phase,Q:w.score,lens:w.lens,tangent:w.tangent,ports:w.ports.length,frames:w.frames.length}))})
  const context=defaultContext({capacity:60,precision:.02,symCap:30,junctionCap:77,wardTier:6})
  const cases=[]
  function add(id,label,doc,expected=[]) {
    const a=solve(doc,context),row={id,label,doc,...facts(a)}
    for(const law of expected)check(`${id}: ${law}`,law.startsWith('!')?!row.laws[law.slice(1)]:!!row.laws[law])
    cases.push(row)
    const svg=renderToStaticMarkup(React.createElement(SigilVector,{doc,analysis:a,size:440,stroke:1.25}))
      .replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" style="--gold:#e8c47a;--ley:#9bcae3;background:#11161b" ')
    writeFileSync(resolve(out,`${id}.svg`),svg)
    return row
  }
  add('petals','六瓣＋外向出口',base(),['amp.wheel','amp.petals','amp.outlets','!amp.tangent'])
  add('frames','六瓣＋最近内外框＋出口',framed(),['amp.wheel','amp.petals','amp.outlets'])
  add('guide','瓣内小圆为辅助线',circle(framed(),.5,0,.04,true),['amp.wheel','amp.petals','amp.outlets'])
  add('inside','瓣内增加一个有效小圆',circle(framed(),.5,0,.04),['!amp.wheel','!amp.petals','!amp.outlets'])
  let nested=framed()
  for(let i=0;i<6;i++)nested=circle(nested,.5*Math.cos(i*Math.PI/3),.5*Math.sin(i*Math.PI/3),.04)
  add('nested','每瓣内部再加一个小圆',nested,['amp.wheel','!amp.petals','!amp.outlets'])
  add('near-clearance','未相交但进入圆外留隙',circle(sparse(),.733,0,.03),['!amp.wheel'])
  add('outside-clearance','留出足够空隙的小圆',circle(sparse(),.742,0,.03),['amp.wheel'])
  let frameCross=sparse()
  for(let i=0;i<6;i++)frameCross=circle(frameCross,.9*Math.cos((i+.5)*Math.PI/3),.9*Math.sin((i+.5)*Math.PI/3),.04)
  add('frame-cross','额外小圆只穿过外框',frameCross,['amp.wheel'])
  const theta=Math.PI/6,h=Math.sqrt(.375**2-(.5*Math.sin(theta))**2)
  const innerJunction=.5*Math.cos(theta)-h,outerJunction=.5*Math.cos(theta)+h
  add('junction-one','六瓣＋一条穿过瓣间交点的圆',frame(framed(),outerJunction),['!amp.wheel','!amp.petals','!amp.outlets'])
  add('junction-two','六瓣＋两条穿过瓣间交点的圆',frame(frame(framed(),innerJunction),outerJunction),['!amp.wheel','!amp.petals','!amp.outlets'])
  let fill=framed()
  for(let i=0;i<12;i++)fill=frame(fill,.025+.075*i/11)
  add('hole-filling','中央留白内增加十二个同心圆',fill,['amp.wheel','amp.petals','amp.outlets'])
  let extra=framed()
  for(let i=0;i<6;i++){const a=(i+.5)*Math.PI/3;extra=addShape(extra,'ray',{x:.95*Math.cos(a),y:.95*Math.sin(a),a}).doc}
  add('extra-rays','出口之外再加六条外缘射线',extra,['amp.wheel','amp.petals','amp.outlets'])
  const missing=framed(),missingRay=missing.shapes.findLast(s=>s.prim==='ray').id
  add('missing-outlet','缺少一条出口，仅有序引出失效',{...missing,shapes:missing.shapes.filter(s=>s.id!==missingRay)},['amp.wheel','amp.petals','!amp.outlets'])
  const oblique=framed()
  add('oblique-outlets','出口仍向外但偏离径向，接点不再豁免',{...oblique,shapes:oblique.shapes.map(s=>s.prim==='ray'?{...s,p:{...s.p,a:s.p.a+.1}}:s)},['!amp.wheel','!amp.petals','!amp.outlets'])
  let inward=frame(frame(orbit(emptyDoc(),6,.5,.375),.125),.875)
  for(let i=0;i<6;i++){const a=i*Math.PI/3;inward=addShape(inward,'ray',{x:.875*Math.cos(a),y:.875*Math.sin(a),a:a+Math.PI}).doc}
  add('inward','把合规出口改为向内射线',inward,['!amp.wheel','!amp.petals','!amp.outlets'])
  const tangent=frame(frame(orbit(emptyDoc(),6,.55,.275,0,true),.275),.825)
  add('tangent','六圆环切＋内外框＋出口',tangent,['amp.wheel','amp.tangent','amp.outlets','!amp.petals'])
  const paired=(phase,innerPorts=false)=>frame(frame(orbit(orbit(emptyDoc(),6,.28,.098,0,innerPorts),6,.66,.231,phase,true),.182),.891)
  add('aligned','两层疏轮列＋仅外层引出',paired(0),['amp.wheel','amp.align','amp.outlets'])
  add('inner-ports-aligned','对齐两层同时引出，内线穿过外圆',paired(0,true),['amp.wheel','!amp.align','amp.outlets'])
  add('inner-ports-offset','半步错位两层同时引出，内线从空隙通过',paired(Math.PI/6,true),['amp.wheel','amp.align','amp.outlets'])
  const interleaved=add('interleaved-layers','圆互不侵入，但径向环带未分离',orbit(orbit(emptyDoc(),6,.4,.12),6,.6,.18,Math.PI/6),['amp.wheel','!amp.align'])
  check('interleaved circular layers both remain wheels',interleaved.wheels.length===2)
  add('six-petal-layers','六瓣合瓣强行叠两层',orbit(orbit(emptyDoc(),6,.18,.135),6,.54,.405,Math.PI/6),['!amp.align'])
  add('compact-nine-boundary','九瓣精确轨道比边界探针',orbit(orbit(emptyDoc(),9,.05,.025),9,.15,.075,Math.PI/9),['amp.wheel','amp.petals'])
  const compactNine=add('compact-nine','小尺寸容差允许九瓣完整合瓣与对位',orbit(orbit(emptyDoc(),9,.05,.02495),9,.1499,.0748001,Math.PI/9),['amp.wheel','amp.petals','amp.align'])
  check('compact ninefold layers have complete petals',compactNine.wheels.some(w=>w.lens>.999))
  add('mixed-branches','外层六瓣＋内层六圆环切',orbit(orbit(emptyDoc(),6,.096,.048),6,.576,.384,0,true),['amp.wheel','amp.petals','amp.tangent','amp.outlets'])
  let all=orbit(orbit(orbit(emptyDoc(),6,.06,.03),12,.24,.096,Math.PI/12),12,.65,.26,0,true)
  all=frame(frame(frame(all,.03),.144),.91)
  add('all-five','双层十二瓣＋内侧六圆环切，五律共存',all,['amp.wheel','amp.petals','amp.tangent','amp.align','amp.outlets'])
  const centralPaint=frame(frame(frame(framed(),.025),.055),.085)
  for(const [i,r]of [.025,.055,.085].entries())centralPaint.shapes.find(s=>s.prim==='circle'&&Math.abs(s.p.r-r)<1e-9).paint=[{from:0,to:1,color:i===2?'water':'fire',strength:1}]
  add('central-paint','中央留白中的三环染色',centralPaint,['amp.wheel','amp.petals','amp.outlets'])
  const generator=add('generator','中央加三角形，转为生成阵',addShape(framed(),'tri',{cx:0,cy:0,R:.08,rot:0}).doc,['!amp.wheel','!amp.petals','!amp.outlets'])
  check('core switches document to generator',generator.kind==='generator')
  const processing=add('processing','加工用途保留几何识别，但不结算增幅收益',{...framed(),purpose:'processing'})
  check('processing does not settle amplifier rewards',processing.kind==='processing'&&processing.m===1&&processing.T===0&&processing.structureWeight===0)
  const find=id=>cases.find(c=>c.id===id)
  check('guides preserve Q',Math.abs(find('guide').laws['amp.wheel'].Q-find('frames').laws['amp.wheel'].Q)<1e-12)
  check('empty-space filling dilutes Q without invalidation',find('hole-filling').laws['amp.wheel'].Q<find('frames').laws['amp.wheel'].Q)
  check('nested small wheel is much weaker than original',find('nested').laws['amp.wheel'].Q<find('frames').laws['amp.wheel'].Q*.01)

  // One common native input, exact load/overload and learned strength per case.
  const simple=new Game(),node={id:'audit',type:'sigil',x:0,y:0},type=R.nodes.must('sigil')
  const D=simple.state.res.mana.constructor
  const plainOutputs=a=>Object.fromEntries([1,100,10000].map(amount=>{
    const settled=type.solve(node,{in:{...zeroFlow(),fire:amount}},{stats:simple.stats,k:simple.stats.get('k'),...simple.flowUnit(),analysis:a})
    return [amount,{ratio:new D(settled.out.out.fire).div(amount).toNumber(),added:new D(settled.out.out.fire).sub(amount).toString()}]
  }))
  const controlled=[]
  for(const capacity of [24,60])for(const level of [0,1,5]){
    const ctx={...context,capacity,symCap:12,junctionCap:10,
      ruleState:id=>level===0&&id.startsWith('amp.')?'unknown':'mastered',
      tune:(key,fallback)=>/^amp\..*\.strength$/.test(key)?level/5:fallback}
    for(const id of ['frames','junction-one','junction-two','hole-filling','extra-rays','tangent','central-paint']){
      const c=find(id),a=solve(c.doc,ctx)
      controlled.push({case:id,capacity,level,...facts(a),outputs:plainOutputs(a)})
    }
  }
  const partialResearch=[]
  for(const [profile,strength]of Object.entries({old:{},'wheel-only-1':{wheel:1},'wheel-only-5':{wheel:5},'chapter2-level1':{wheel:1,petals:1,tangent:1},'chapter2-level5':{wheel:5,petals:5,tangent:5}})){
    const ctx={...context,capacity:24,symCap:12,junctionCap:10,
      ruleState:id=>id.startsWith('amp.')&&!strength[id.split('.')[1]]?'unknown':'mastered',
      tune:(key,fallback)=>/^amp\..*\.strength$/.test(key)?(strength[key.split('.')[1]]??0)/5:fallback}
    for(const id of ['frames','junction-two','tangent']){
      const a=solve(find(id).doc,ctx)
      partialResearch.push({profile,strength,case:id,...facts(a),outputs:plainOutputs(a)})
    }
  }
  const layerLimits=[]
  for(const n of [3,4,5,6,7,8,9,10,12,16,31]){
    const q=Math.min(2/4.04,(n>3?Math.sin(2*Math.PI/n):1)/1.02-.001)
    const d=.95/(1+q),doc=orbit(orbit(emptyDoc(),n,d/3,d*q/3),n,d,d*q,Math.PI/n)
    const a=solve(doc,context),w=amplifierStructure(a.features).wheels
    layerLimits.push({n,q,ratio:3,align:!!a.lines.find(l=>l.rule==='amp.align'&&l.active),maxLens:w.length?Math.max(...w.map(w=>w.lens)):0,laws:Object.keys(facts(a).laws)})
  }
  check('six-petal overlapping pair has no aligned layers',!layerLimits.find(r=>r.n===6).laws.includes('amp.petals'))
  check('tenfold full-petal layers coexist',layerLimits.find(r=>r.n===10).align&&layerLimits.find(r=>r.n===10).maxLens>.999)
  const boundary=find('compact-nine-boundary'),[inner,outer]=[...boundary.wheels].sort((a,b)=>a.d-b.d)
  const boundaryDiagnostic={ratio:outer.d/inner.d,ratioPass:outer.d/inner.d>=1.35&&outer.d/inner.d<=3,
    radialGap:outer.d-outer.r-inner.d-inner.r,radialRequirement:.04*Math.min(inner.r,outer.r)-boundary.relationTolerance,
    radialPass:outer.d-outer.r-inner.d-inner.r>=.04*Math.min(inner.r,outer.r)-boundary.relationTolerance}
  writeFileSync(resolve(out,'geometry.json'),JSON.stringify({checks,cases,controlled,partialResearch,layerLimits,boundaryDiagnostic},null,2)+'\n')
  console.log(`Geometry: ${checks.length} assertions, ${cases.length} cases, ${controlled.length} native comparisons`)

  const {game,context:endContext,summary}=await endgameProfile(server,root)
  const prior=JSON.parse(readFileSync(resolve(root,'docs/reviews/2026-10-20/amplifier-endgame/search.json'),'utf8'))
  const units=game.flowUnit(),env={stats:game.stats,k:game.stats.get('k'),...units},candidates=[]
  let maxRelativeError=0
  for(const c of prior.finalists){
    const a=solve(c.doc,endContext),economy=settleEconomy(a,endContext,undefined,true,undefined,c.doc).economy
    const analysis={...a,economy},runtime={}
    for(const objective of prior.objectives){
      const p=prior.profile.inputs[objective],input=new D(p.raw)
      const flow=layeredFlow(new Map([[p.depth,{...zeroFlow(),fire:input.div(units.unit)}]]))
      const result=type.solve(node,{in:flow},{...env,analysis}),output=units.unit.mul(result.out.out.fire)
      const error=Math.abs(output.div(c.runtime[objective].output).toNumber()-1)
      maxRelativeError=Math.max(maxRelativeError,error)
      runtime[objective]={input:input.toString(),output:output.toString(),ratio:output.div(input).toNumber(),added:output.sub(input).toString()}
    }
    candidates.push({id:c.id,family:c.p.family,stage:c.stage,parameters:c.p,...facts(a),paint:economy.paint?.amplifier,runtime,analysis})
    console.log(`Rechecked ${c.id} (${candidates.length}/${prior.finalists.length})`)
  }
  check('all archived candidates remain within the common load budget',candidates.every(c=>c.load<=endContext.capacity+1e-9&&c.kind==='amplifier'))
  check('archived native outputs match current production code',maxRelativeError<1e-9)
  const familyResults={}
  for(const family of [...new Set(candidates.map(c=>c.family))])familyResults[family]=Object.fromEntries(prior.objectives.map(o=>{
    const best=candidates.filter(c=>c.family===family).sort((a,b)=>b.runtime[o].ratio-a.runtime[o].ratio)[0]
    return [o,{id:best.id,load:best.load,m:best.m,T:best.T,ratio:best.runtime[o].ratio,laws:best.laws}]
  }))
  const endgameCases=[]
  for(const id of ['frames','junction-one','junction-two','hole-filling','extra-rays','tangent','central-paint','all-five']){
    const c=find(id),a=solve(c.doc,endContext),economy=settleEconomy(a,endContext,undefined,true,undefined,c.doc).economy,runtime={}
    for(const objective of prior.objectives){
      const p=prior.profile.inputs[objective],input=new D(p.raw),flow=layeredFlow(new Map([[p.depth,{...zeroFlow(),fire:input.div(units.unit)}]]))
      const result=type.solve(node,{in:flow},{...env,analysis:{...a,economy}}),output=units.unit.mul(result.out.out.fire)
      runtime[objective]={ratio:output.div(input).toNumber(),added:output.sub(input).toString()}
    }
    endgameCases.push({case:id,...facts(a),paint:economy.paint?.amplifier,runtime})
  }
  const chains={}
  for(const [name,pool]of Object.entries({old:candidates.filter(c=>c.family==='stack'),all:candidates})){
    let flow={...zeroFlow(),fire:new D(prior.profile.inputs.first.raw).div(units.unit)}
    const stages=[]
    for(let i=0;i<16;i++){
      const ranked=pool.map(c=>({c,result:type.solve(node,{in:flow},{...env,analysis:c.analysis})})).sort((a,b)=>new D(b.result.out.out.fire).cmp(a.result.out.out.fire))
      const best=ranked[0]
      stages.push({stage:i+1,id:best.c.id,ratio:new D(best.result.out.out.fire).div(flow.fire).toNumber()})
      flow=best.result.out.out
    }
    chains[name]={output:units.unit.mul(flow.fire).toString(),stages}
  }
  const fingerprints=Object.fromEntries(['tools/audits/amplifier-exclusivity.mjs','src/core/sigil/amplifier-structure.ts','src/core/sigil/analyze.ts','src/content/rules/amplifier.ts','src/content/rules/global.ts','src/content/economy/nodes.ts','src/core/paint/amplifier.ts'].map(file=>[file,createHash('sha256').update(readFileSync(resolve(root,file))).digest('hex')]))
  const result={baselineCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),checks,profile:summary,geometryCases:cases.length,controlledComparisons:controlled.length,
    layerLimits,partialResearch,boundaryDiagnostic,endgameCases,familyResults,archivedCandidates:candidates.map(({analysis,...rest})=>rest),maxRelativeError,
    nativeArchivedComparisons:candidates.length*prior.objectives.length,chains,chainRelative:new D(chains.all.output).div(chains.old.output).toNumber(),fingerprints}
  writeFileSync(resolve(out,'results.json'),JSON.stringify(result,null,2)+'\n')
  const zh=JSON.parse(readFileSync(resolve(root,'src/i18n/zh-CN.json'),'utf8'))
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const cards=cases.map(c=>`<article><h2>${escape(c.label)}</h2><a href="${c.id}.svg"><img src="${c.id}.svg" alt="${escape(c.label)}"></a><p>${c.kind==='amplifier'?'增幅阵':c.kind==='generator'?'生成阵':'加工阵（几何识别仍保留，增幅收益为零）'} · 负载 ${c.load.toFixed(2)}</p><p class="laws">${Object.keys(c.laws).map(id=>escape(zh[R.rules.must(id).nameKey])).join(' · ')||'无增幅构形收益'}</p><p>m ${c.m.toFixed(2)} · T ${c.T.toFixed(2)} · 轮列 Q ${(c.laws['amp.wheel']?.Q??0).toFixed(4)}</p><small>${c.id}</small></article>`).join('\n')
  writeFileSync(resolve(out,'gallery.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>增幅构形互斥核查</title><style>body{margin:0;padding:28px;background:#0b0e1a;color:#ede7d8;font:16px/1.65 system-ui}main{max-width:1400px;margin:auto}h1,h2{font-weight:500;color:#e8c47a}h2{font-size:18px;margin:0 0 12px}.intro{max-width:950px;color:#bbb}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:18px}article{min-width:0;padding:18px;border:1px solid #e8c47a33;border-radius:10px;background:#11161b}img{display:block;width:100%;height:auto}p{margin:8px 0}.laws{color:#e8c47a}small{color:#888}a{color:#9bcae3}</style><main><h1>增幅构形：共存与失效</h1><p class="intro">原生几何示例，承载 60、精度 0.02、对称上限 30、交汇上限 77、默认调谐及全部构形满级。此页 m／T 仅用于同条件几何对照，未启用铭文与染色结算；终局实际收益另见 <a href="README.md">完整报告</a>。点击图可查看 SVG。</p><section>${cards}</section></main></html>`)
  console.log(JSON.stringify({checks:checks.length,maxRelativeError,familyResults,chainRelative:result.chainRelative},null,2))
}finally{await server.close()}
