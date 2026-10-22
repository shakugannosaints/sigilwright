/** Independent diagnostics and explicit attempts to break the composition guidance. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {composition,factorsFor,packModel,SCHEMES,CONTRACTS} from './ley-composition-rules.mjs'
import {attachFixed,transform,rng} from './ley-composition-layouts.mjs'
import {point,dist,resolveCurves,curveDistance,TAU} from './ley-structure-geometry.mjs'
const dir='docs/reviews/2026-10-22/ley-composition',report=JSON.parse(gunzipSync(readFileSync(`${dir}/search.json.gz`)))
const old=JSON.parse(readFileSync('docs/reviews/2026-10-22/ley-structure/counterexample.json','utf8'))
const candidate=id=>report.candidates.find(c=>c.id===id),random=rng(0x22c01e55)
function diagnostics(layout,model) {
  const n=layout.sites.length,centre={x:layout.sites.reduce((s,p)=>s+p.x,0)/n,y:layout.sites.reduce((s,p)=>s+p.y,0)/n},r=model.geom.config.radius
  const visible=curves=>curves.reduce((sum,c)=>{
    const length=(c.hi-c.lo)*(c.type==='circle'?c.r:1),steps=Math.max(3,Math.ceil(length/.003));let count=0
    for(let i=0;i<steps;i++){const p=point(c,c.lo+(i+.5)/steps*(c.hi-c.lo));if(layout.sites.every(q=>dist(p,q)>r))count++}
    return sum+length*count/steps
  },0)
  return {centroid:centre,centroidOffset:Math.hypot(centre.x,centre.y),extent:Math.max(...layout.sites.map(p=>Math.hypot(p.x,p.y)+r)),localVisibleLength:visible(model.geom.curves),spineVisibleLength:visible(model.spine),unusedLocalLength:model.local.unusedLength,localEmptyCrossings:model.geom.emptyCrossings}
}
function clutter(input) {
  let layout=structuredClone(input),model=composition(layout),additions=0,attempts=0
  const initial=factorsFor(model),equal=m=>factorsFor(m).every((f,i)=>['gen','m','T'].every(k=>Math.abs(f[k]-initial[i][k])<1e-9))
  for(let step=0;step<16;step++) {
    let best,bestModel
    for(let trial=0;trial<35;trial++) {
      const angle=random()*TAU,other=angle+Math.PI*(.45+random()*1.1),ra=.16+random()*.07,rb=.16+random()*.07
      const curve={type:'segment',a:{x:ra*Math.cos(angle),y:ra*Math.sin(angle)},b:{x:rb*Math.cos(other),y:rb*Math.sin(other)}}
      const c=resolveCurves({sites:layout.sites,curves:[curve]})[0]
      if(layout.sites.some(p=>curveDistance(c,p)<model.geom.config.radius+.005))continue
      const g=structuredClone(layout);g.recipe=undefined;g.curves.push(curve);attempts++
      const m=composition(g);if(!m.legal||!equal(m))continue
      if(!bestModel||m.geom.emptyCrossings>bestModel.geom.emptyCrossings){best=g;bestModel=m}
    }
    if(!best)break;layout=best;model=bestModel;additions++
  }
  assert.ok(additions>0&&equal(model))
  return {layout,model,additions,attempts}
}
const modelCache=new Map(),modelOf=c=>{if(!modelCache.has(c.id))modelCache.set(c.id,composition(c.geometry));return modelCache.get(c.id)}
const geometryDiagnostics=Object.fromEntries(report.candidates.map(c=>[c.id,diagnostics(c.geometry,modelOf(c))]))
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-composition/audit-vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const environment=await profiles(server),scenarios=environment.scenarios;let nativeChecks=0,maxRelativeError=0
  const native=(s,m,p,strength)=>{
    const factors=p.map(i=>factorsFor(m,strength)[i]),fast=s.fast(factors),actual=s.native(factors);nativeChecks++
    for(let i=0;i<fast.length;i++){const e=actual.channels[i]===0?Math.abs(fast[i]):Math.abs(fast[i]/actual.channels[i]-1);maxRelativeError=Math.max(maxRelativeError,e);assert.ok(e<1e-9)}
    return {factor:Math.exp(s.objective(actual.channels)),channels:actual.channels,rates:Object.fromEntries(Object.entries(actual.rates).map(([k,v])=>[k,v.toString()]))}
  }
  const before=attachFixed(old.before.geometry,'ring',{R:.53}),after=attachFixed(old.after.geometry,'ring',{R:.53}),bm=composition(before),am=composition(after)
  const proofResults=[],retrofits=[]
  const options=[]
  // Both diagrams may choose new backbone lines while their array positions stay fixed.
  for(const original of [old.before.geometry,old.after.geometry]) {
    const proposals=[{...original,spine:undefined}]
    for(const kind of Object.keys(CONTRACTS))for(const angle of [0,Math.PI/8,Math.PI/4,Math.PI/2,3*Math.PI/4])for(const radius of [.45,.53,.60,.68,.76,.84])for(const count of kind==='cells'?[3,4,5,6]:[0]) {
      for(const centre of [{x:0,y:0},{x:-.2,y:.08}])proposals.push(attachFixed(original,kind,{angle,R:radius,count,centre}))
    }
    options.push(proposals.map(g=>({g,m:composition(g)})).filter(c=>c.m.legal))
  }
  for(const s of scenarios.filter(s=>s.points.length===20)) {
    const p=old.results.find(r=>r.scenario===s.id).permutation,a=native(s,bm,p,1),b=native(s,am,p,1)
    const localA=s.fast(p.map(i=>factorsFor(bm,0)[i])),localB=s.fast(p.map(i=>factorsFor(am,0)[i]))
    assert.deepEqual(localA,localB)
    proofResults.push({scenario:s.id,permutation:p,before:a,after:b,afterRelative:b.factor/a.factor,localFactor:Math.exp(s.objective(localA))})
    const best=options.map(pool=>pool.map(c=>({...c,score:s.objective(s.fast(p.map(i=>factorsFor(c.m,1)[i])))})).sort((a,b)=>b.score-a.score||a.m.length-b.m.length)[0])
    const actual=best.map(c=>native(s,c.m,p,1))
    retrofits.push({scenario:s.id,permutation:p,counts:options.map(p=>p.length),before:{...packModel(best[0].g,best[0].m),native:actual[0]},after:{...packModel(best[1].g,best[1].m),native:actual[1]},afterRelative:actual[1].factor/actual[0].factor})
  }
  const control=candidate(report.runs.find(r=>r.scenario==='end-long'&&r.scheme==='medium').winner),dirty=clutter(control.geometry),scenario=scenarios.find(s=>s.id==='end-long')
  const a=native(scenario,modelOf(control),control.permutation,1),b=native(scenario,dirty.model,control.permutation,1)
  let maxClutterError=0
  for(let i=0;i<a.channels.length;i++){const e=a.channels[i]===0?Math.abs(b.channels[i]):Math.abs(b.channels[i]/a.channels[i]-1);maxClutterError=Math.max(maxClutterError,e);assert.ok(e<1e-9)}
  const clutterResult={scenario:scenario.id,permutation:control.permutation,additions:dirty.additions,attempts:dirty.attempts,maxRelativeError:maxClutterError,
    before:{...packModel(control.geometry,modelOf(control)),native:a,diagnostics:geometryDiagnostics[control.id]},after:{...packModel(dirty.layout,dirty.model),native:b,diagnostics:diagnostics(dirty.layout,dirty.model)}}
  const ablations=[],transformTests=[]
  for(const s of scenarios) {
    const run=report.runs.find(r=>r.scenario===s.id&&r.scheme==='medium'),c=candidate(run.winner),model=modelOf(c),local=native(s,model,c.permutation,0)
    ablations.push({scenario:s.id,id:c.id,withBackbone:Math.exp(run.score),localOnly:local.factor,incrementRatio:Math.exp(run.score)/local.factor})
    const trials=[]
    for(const dx of [-.12,-.06,0,.06,.12])for(const dy of [-.12,-.06,0,.06,.12])if(dx||dy) {
      const g=transform(c.geometry,0,dx,dy),m=composition(g);if(!m.legal)continue
      const score=s.objective(s.fast(c.permutation.map(i=>factorsFor(m)[i])))
      trials.push({dx,dy,quality:m.relation.quality,relative:Math.exp(score-run.score)})
    }
    transformTests.push({scenario:s.id,id:c.id,trials})
  }
  const result={date:'2026-10-22',nativeChecks,maxRelativeError,geometryDiagnostics,ablations,transformTests,
    oldCounterexample:{before:packModel(before,bm),after:packModel(after,am),results:proofResults,retrofits},clutter:clutterResult,
    scope:'Diagnostic visibility sampling is independent of reward ranking. The exact earlier counterexample is replayed with the same paid ring and with fixed-site alternative backbones. A separate adversarial search adds unclaimed local lines while retaining equal native production; these are not substituted for production-search winners.'}
  writeFileSync(`${dir}/audit.json`,JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({nativeChecks,maxRelativeError,proof:proofResults.map(r=>({scenario:r.scenario,before:r.before.factor,after:r.after.factor,relative:r.afterRelative})),retrofits:retrofits.map(r=>({scenario:r.scenario,before:r.before.relation.kind,after:r.after.relation.kind,relative:r.afterRelative})),clutter:{additions:dirty.additions,maxClutterError,before:a.factor,after:b.factor,strokes:dirty.model.strokes,length:dirty.model.length,crossings:dirty.model.geom.emptyCrossings}}))
}finally{await server.close()}
