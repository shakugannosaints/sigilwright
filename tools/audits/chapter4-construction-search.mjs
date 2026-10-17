/** Bounded legal drawing search at a real unpaid Chapter IV research bill.
 * node tools/audits/chapter4-construction-search.mjs INPUT OUTPUT RESEARCH_ID */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {simulationLoader} from '../simulator/loader.mjs'

const input=resolve(process.argv[2]),out=resolve(process.argv[3]),target=process.argv[4]??'r.sub.depth3'
mkdirSync(out,{recursive:true})
const server=await simulationLoader({paintDetails:'summary',cacheDir:join(out,'.vite')})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize,serialize,exportSave,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {goldenStack,circleAmp}=await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const {emptyDoc,ELEMENTS}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const {physicalGenerator,amplify,independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const {pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
  const bytes=readFileSync(input),state=deserialize((input.endsWith('.gz')?gunzipSync(bytes):bytes).toString()),g=new Game(state)
  assert.equal(state.ward,4);assert(!g.hasResearch(target));assert(g.researchReady(target))
  assert(!g.hasResearch('r.sub.depth3'));assert(!g.hasResearch('r.ley'));assert(!g.hasResearch('r.sub.full'))
  const snapshot=()=>JSON.stringify({res:state.res,research:state.research,researchHistory:state.researchHistory,
    researchLv:state.researchLv,stars:state.stars,starHistory:state.starHistory,starCosts:state.starCosts,
    upgrades:state.upgrades,rules:state.rules,flags:state.flags,techniques:state.techniques,
    life:{...state.life,designsSaved:undefined},prestige:state.prestige,ward:state.ward,album:state.album,modifiers:g.modifiers()})
  const paid=snapshot(),baselineSource=state.blueprint.nodes.find(n=>/^s\d+$/.test(n.id)).design
  const baselineAmp=state.blueprint.nodes.find(n=>n.id.startsWith('amp')).design
  const originalLey=structuredClone(state.ley)
  const bill=g.researchCost(target).aether,stock=state.res.aether,need=bill.sub(stock).max(0)
  const baselineRate=g.rate('aether'),slots=g.slotsMax(),chain=Math.floor(g.stats.get('amp.chain'))
  const length=Math.min(36,Math.floor(g.stats.get('ins.slots'))),capacity=g.stats.get('capacity')
  const rows=[],sourceRows=[],ampRows=[]
  const put=(d,prim,p)=>addShape(d,prim,p).doc
  const inscribe=(d,kind,bal=0)=>{
    const word=(a,b,c,n)=>n>=3?a+b.repeat(n-2)+c:''
    const a=kind==='amp'?['T','U','W']:kind==='balance'?['X','Y','Z']:['Q','R','S']
    const text=[word(...a,length-bal),word('X','Y','Z',bal)].filter(Boolean).join(' ')
    return text?{...d,ins:{text}}:d
  }
  const save=(name,doc)=>{
    for(const s of doc.shapes)assert(g.isUnlocked('prim',s.prim),'Unpaid drawing tool '+s.prim)
    const id=g.createDesign(name,doc),a=g.analysisFor(id),shape=g.productionShape(id)
    assert(g.designReady(id))
    return {id,name,load:a.load,capacity:a.capacity,eta:a.eta,m:shape.m,T:shape.T,kind:shape.kind,
      output:shape.economy.output.aether,shape,shapes:doc.shapes.length}
  }
  const source=(name,doc,parameters)=>{
    const row=save(name,inscribe(doc,parameters.inscription??'aether'))
    assert(ELEMENTS.filter(e=>e!=='aether').every(e=>new Decimal(row.shape.economy.output[e]??0).eq(0)),'Source must have one physical channel')
    row.parameters=parameters;row.depth=parameters.depth??0
    if(row.output.gt(0)){sourceRows.push(row);rows.push({...row,shape:undefined,output:row.output.toString()})}
    return row
  }
  const beam=(pool,limit=6)=>{
    const sorted=[...pool].sort((a,b)=>a.load-b.load),front=[]
    let best=new Decimal(-1)
    for(const r of sorted)if(r.output.gt(best)){front.push(r);best=r.output}
    return front.length<=limit?front:Array.from({length:limit},(_,i)=>front[Math.round(i*(front.length-1)/(limit-1))])
  }
  for(const depth of [1,2,3,4,5])for(const ratio of [.5,(Math.sqrt(5)-1)/2,Math.SQRT1_2,.8])for(const rays of [0,5,10,20]){
    source('玄核 '+[depth,ratio,rays].join('/'),goldenStack(depth,ratio,true,rays,Math.max(.025,g.ctx().precision)),{depth:0,goldenDepth:depth,ratio,rays})
  }
  let previous=beam(sourceRows)
  console.log(JSON.stringify({phase:'leaves',tested:sourceRows.length,beam:previous.length,best:sourceRows.reduce((a,b)=>a.output.gt(b.output)?a:b).output.toString()}))
  for(let depth=1;depth<=Math.min(2,g.economicSubDepth());depth++){
    const layer=[]
    for(const child of previous)for(const refs of [2,4,6,8,12,16,24])for(const radius of [.3,.45,.6,.8,.95])for(const frame of ['plain','harmonic']){
      let doc=frame==='harmonic'?goldenStack(1,(Math.sqrt(5)-1)/2,true,0):put(put(emptyDoc(),'pent',{cx:0,cy:0,R:.475,rot:Math.PI/2}),'circle',{cx:0,cy:0,r:.475})
      for(let i=0;i<refs;i++)doc=put(doc,'sub',{did:Number(child.id.slice(1)),cx:0,cy:0,r:radius,rot:i*2*Math.PI/(5*refs)})
      for(let i=0;i<10;i++)doc=put(doc,'ray',{x:0,y:0,a:Math.PI/2+i*Math.PI/5})
      layer.push(source('玄供给 '+[depth,refs,radius,frame,child.id].join('/'),doc,{depth,refs,radius,frame,child:child.id}))
    }
    previous=beam(layer.filter(r=>r.output.gt(0)))
    console.log(JSON.stringify({phase:'reference-layer',depth,tested:layer.length,beam:previous.length,best:layer.reduce((a,b)=>a.output.gt(b.output)?a:b).output.toString()}))
  }
  previous=beam(sourceRows.filter(r=>r.depth===0),4)
  for(let depth=1;depth<=Math.min(2,g.economicSubDepth());depth++){
    const layer=[]
    for(const child of previous)for(const refs of [1,2,4,6])for(const radius of [.6,.8,.95])for(const partners of [1,4])for(const rays of [10,20,40])for(const inscription of ['aether','balance']){
      let doc=emptyDoc()
      for(const ratio of [2,(1+Math.sqrt(5))/2,Math.SQRT2,Math.sqrt(3)].slice(0,partners)){
        const R=radius/ratio
        doc=put(doc,'pent',{cx:0,cy:0,R,rot:Math.PI/2})
        for(const r of [R,R*Math.cos(Math.PI/5)])doc=put(doc,'circle',{cx:0,cy:0,r})
      }
      for(let i=0;i<refs;i++)doc=put(doc,'sub',{did:Number(child.id.slice(1)),cx:0,cy:0,r:radius,rot:i*2*Math.PI/(5*refs)})
      for(let i=0;i<rays;i++)doc=put(doc,'ray',{x:0,y:0,a:Math.PI/2+i*2*Math.PI/rays})
      layer.push(source('和声玄供给 '+[depth,refs,radius,partners,rays,inscription,child.id].join('/'),doc,{depth,refs,radius,partners,rays,inscription,child:child.id,frame:'matched-harmony'}))
    }
    previous=beam(layer.filter(r=>r.output.gt(0)),4)
    console.log(JSON.stringify({phase:'matched-harmony-layer',depth,tested:layer.length,best:layer.reduce((a,b)=>a.output.gt(b.output)?a:b).output.toString()}))
  }
  const bestSource=sourceRows.reduce((a,b)=>a.output.gt(b.output)?a:b)
  const originalSource=g.productionShape(baselineSource),originalAmp=g.productionShape(baselineAmp)
  const score=(source,amp)=>{
    let best={rate:new Decimal(-1)}
    const one=physicalGenerator(g,source)
    for(let count=1;count<=slots;count++){
      let f=Object.fromEntries(ELEMENTS.map(e=>[e,one[e].mul(count)]))
      const amps=Math.min(chain,slots-count)
      for(let i=0;i<amps;i++)f=amplify(g,f,amp).flow
      if(f.aether.gt(best.rate))best={rate:f.aether,count,amplifiers:amps}
    }
    return best
  }
  function amplifierCandidate(doc,parameters){
    const row=save('增幅 '+JSON.stringify(parameters),doc)
    if(row.kind!=='amplifier')return
    const result=score(bestSource.shape,row.shape)
    row.parameters=parameters;ampRows.push({...row,...result});rows.push({...row,shape:undefined,output:row.output.toString(),rate:result.rate.toString(),count:result.count,amplifiers:result.amplifiers})
  }
  for(const circles of new Set([8,16,32,64,96,128,Math.floor(capacity)]))for(const rays of [0,4,8,12,24,36])for(const balance of [0,3,6]){
    if(balance>length-3)continue
    amplifierCandidate(inscribe(circleAmp(circles,rays),'amp',balance),{family:'concentric',circles,rays,balance})
  }
  // Each small circle's centre lies on the actual large ring. The anchor
  // discount competes with real intersections and the current symmetry cap.
  for(const symmetry of [12,24,36,48])for(const layers of [4,8,12,16])for(const balance of [0,6]){
    const R=.8,minimum=Math.max(.0125,g.ctx().precision),maximum=.75*R*Math.sin(Math.PI/symmetry)
    if(maximum<minimum)continue
    let doc=put(emptyDoc(),'circle',{cx:0,cy:0,r:R})
    for(let i=0;i<symmetry;i++)for(let j=0;j<layers;j++)doc=put(doc,'circle',{
      cx:R*Math.cos(i*2*Math.PI/symmetry),cy:R*Math.sin(i*2*Math.PI/symmetry),r:minimum+(maximum-minimum)*j/Math.max(1,layers-1),
    })
    amplifierCandidate(inscribe(doc,'amp',balance),{family:'anchored-rosette',symmetry,layers,minimum,maximum,balance})
  }
  const bestAmp=ampRows.reduce((a,b)=>a.rate.gt(b.rate)?a:b)
  function install(source,amp,plan){
    const nodes=[],links=[]
    for(let i=0;i<plan.count;i++)nodes.push({id:'s'+i,type:'sigil',design:source,x:i*140,y:0,cfg:{combined:1}})
    let tail='s0'
    if(plan.count>1){nodes.push({id:'merge',type:'merger',x:slots*140,y:0});for(let i=0;i<plan.count;i++)links.push({id:'slink'+i,from:'s'+i,fromPort:'out',to:'merge',toPort:'in'});tail='merge'}
    for(let i=0;i<plan.amplifiers;i++){const id='amp'+i;nodes.push({id,type:'sigil',design:amp,x:(slots+i+1)*140,y:0});links.push({id:'alink'+i,from:tail,fromPort:'out',to:id,toPort:'in'});tail=id}
    g.setBlueprint({nodes,links});g.setLey(originalLey)
  }
  const comparisons=[]
  const cases=[['baseline',baselineSource,baselineAmp,originalSource,originalAmp],['source-only',bestSource.id,baselineAmp,bestSource.shape,originalAmp],['amplifier-only',baselineSource,bestAmp.id,originalSource,bestAmp.shape],['both',bestSource.id,bestAmp.id,bestSource.shape,bestAmp.shape]]
  for(const [name,sourceId,ampId,sourceShape,ampShape]of cases){
    const plan=score(sourceShape,ampShape);install(sourceId,ampId,plan)
    const actual=g.rate('aether'),independent=independentProduction(g).aether
    assert(calibrationRelativeError(actual,plan.rate)<=1e-9);assert(calibrationRelativeError(actual,independent)<=1e-9)
    assert.equal(sha(snapshot()),sha(paid),'Search changed paid state beyond its drawing-save counter')
    const row={name,source:sourceId,amp:ampId,generators:plan.count,amplifiers:plan.amplifiers,rate:actual.toString(),factor:actual.div(baselineRate).toString(),seconds:need.div(actual).toNumber(),proof:pairedBlueprintProof(g)}
    comparisons.push(row)
    const code=exportSave(state),restored=new Game(importSave(code))
    assert.equal(pairedBlueprintProof(restored).hash,row.proof.hash)
    assert(calibrationRelativeError(restored.rate('aether'),actual)<=1e-9)
    writeFileSync(join(out,name+'.txt'),code+'\n')
    writeFileSync(join(out,name+'.txt.gz'),gzipSync(serialize(state)))
    console.log(JSON.stringify({phase:'comparison',...row,proof:row.proof.hash}))
  }
  // Perform the winning wait and payment through Game, including natural time
  // advancement, without assigning the target's resource or research receipt.
  const winner=comparisons.find(r=>r.name==='both'),beforeTime=state.life.playTime
  assert(!g.hasResearch(target));g.tick(winner.seconds*(1+1e-9))
  assert(g.research(target),'Winning geometry must actually fund its bill')
  assert.equal(g.economicSubDepth(),target==='r.sub.depth3'?3:2)
  const paidResult={seconds:state.life.playTime-beforeTime,purchased:g.hasResearch(target),resourceAfter:state.res.aether.toString()}
  writeFileSync(join(out,'paid.txt.gz'),gzipSync(serialize(state)))
  writeFileSync(join(out,'paid.txt'),exportSave(state)+'\n')
  const result={input,inputSHA256:sha(bytes),target,bill:bill.toString(),stock:stock.toString(),baselineRate:baselineRate.toString(),baselineSeconds:need.div(baselineRate).toNumber(),
    constraints:{ward:4,depthBefore:2,slots,chain,capacity,inscriptionSlots:length,ley:false,fullTransfer:false,paidStateSHA256:sha(paid)},
    search:{sourceCandidates:sourceRows.length,amplifierCandidates:ampRows.length,sourceBeam:6,harmonicBeam:4,sourceDepthLimit:2,leafRays:[0,5,10,20],references:[1,2,4,6,8,12,16,24],radii:[.3,.45,.6,.8,.95],matchedHarmonicPartners:[1,4],frameRays:[10,20,40],frameInscriptions:['aether','balance'],amplifierFamilies:['concentric','anchored-rosette']},
    bestSource:{id:bestSource.id,parameters:bestSource.parameters,output:bestSource.output.toString(),load:bestSource.load,capacity:bestSource.capacity,eta:bestSource.eta},
    bestAmp:{id:bestAmp.id,parameters:bestAmp.parameters,m:bestAmp.m,T:bestAmp.T,load:bestAmp.load,capacity:bestAmp.capacity,eta:bestAmp.eta},
    comparisons,paidResult,candidates:rows,boundary:'A bounded editable family, not a global optimum. Same actual paid Chapter IV state for all constructions. No resource, research, rule discovery or investment grants; no ley map, third depth, cycles or later coloring. Reference load and transport are settled natively. The optimized wait and purchase use Game.tick and Game.research.'}
  writeFileSync(join(out,'result.json'),JSON.stringify(result,null,2)+'\n')
}finally{await server.close()}
