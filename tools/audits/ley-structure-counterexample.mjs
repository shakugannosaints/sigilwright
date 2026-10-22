/** A constructive equal-production counterexample to whole-composition guidance. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {geometry,svgCurve,dist} from './ley-structure-geometry.mjs'
import {settle} from './ley-structure-rules.mjs'
import {seeds,rng} from './ley-structure-layouts.mjs'
const random=rng(0x2281ff02),base=seeds(20,random).find(s=>s.family==='modules-5-hub-0')
const baseModel=geometry(base),baseSettlement=settle(base,baseModel),centres=[{x:-.48,y:.45},{x:-.57,y:-.15},{x:-.1,y:.65},{x:-.08,y:.10},{x:-.12,y:-.48}]
let displaced,model,attempts=0
while(attempts++<4000) {
  const g=structuredClone(base)
  for(const [j,group]of baseSettlement.groups.entries()) {
    const origin=base.sites[group.hub],theta=random()*Math.PI*2
    for(const i of group.members) {
      const p=base.sites[i],x=p.x-origin.x,y=p.y-origin.y
      g.sites[i]={x:centres[j].x+x*Math.cos(theta)-y*Math.sin(theta),y:centres[j].y+x*Math.sin(theta)+y*Math.cos(theta)}
    }
  }
  model=geometry(g)
  if(model.legal&&model.emptyCrossings===0){displaced=g;break}
}
assert.ok(displaced,'Counterexample must use legally placed whole footprints')
displaced.family='equal-production-displaced'
const after=settle(displaced,model)
assert.equal(after.groups.length,5)
let maxFactorError=0
for(let i=0;i<20;i++)for(const k of ['gen','m','T']) {
  const error=Math.abs(baseSettlement.factors[i][k]-after.factors[i][k]);maxFactorError=Math.max(maxFactorError,error);assert.ok(error<1e-10)
}
assert.ok(Math.abs(baseModel.length-model.length)<1e-10)
const search=JSON.parse(gunzipSync(readFileSync('docs/reviews/2026-10-22/ley-structure/search.json.gz')))
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-structure/counter-vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const environment=await profiles(server),results=[];let nativeChecks=0,maxRelativeError=0
  for(const scenario of environment.scenarios.filter(s=>s.points.length===20)) {
    let p=Array.from({length:20},(_,i)=>i),score=scenario.objective(scenario.fast(p.map(i=>baseSettlement.factors[i])))
    for(let pass=0;pass<8;pass++) {
      let move
      for(let i=0;i<20;i++)for(let j=i+1;j<20;j++) {
        const q=[...p];[q[i],q[j]]=[q[j],q[i]];const value=scenario.objective(scenario.fast(q.map(k=>baseSettlement.factors[k])))
        if(value>score+1e-10){move=q;score=value}
      }
      if(!move)break;p=move
    }
    const a=scenario.native(p.map(i=>baseSettlement.factors[i])),b=scenario.native(p.map(i=>after.factors[i]));nativeChecks+=2
    for(let i=0;i<a.channels.length;i++) {
      const error=a.channels[i]===0?Math.abs(b.channels[i]):Math.abs(b.channels[i]/a.channels[i]-1)
      assert.ok(error<1e-9);maxRelativeError=Math.max(maxRelativeError,error)
    }
    const run=search.runs.find(r=>r.scenario===scenario.id&&r.scheme==='quality')
    results.push({scenario:scenario.id,permutation:p,factor:Math.exp(scenario.objective(a.channels)),relativeToSearchWinner:Math.exp(scenario.objective(a.channels)-run.score),ratesA:Object.fromEntries(Object.entries(a.rates).map(([k,v])=>[k,v.toString()])),ratesB:Object.fromEntries(Object.entries(b.rates).map(([k,v])=>[k,v.toString()]))})
  }
  const pack=(g,model,s)=>({geometry:g,length:model.length,strokes:model.strokes,emptyCrossings:model.emptyCrossings,curves:model.curves.map(c=>({...c,path:svgCurve(c)})),settlements:{quality:{...s,groups:s.groups.map(g=>({...g,links:undefined,edgeIds:undefined}))}}})
  const centroid=g=>({x:g.sites.reduce((s,p)=>s+p.x,0)/20,y:g.sites.reduce((s,p)=>s+p.y,0)/20})
  const report={scope:'Constructive counterexample, not a search winner selection. Five intact three-arm hubs are translated and rotated to crowd the left side. All node factors, exact total line length, and native resource production remain equal.',attempts,maxFactorError,maxRelativeError,nativeChecks,results,
    centroid:{before:centroid(base),after:centroid(displaced)},before:pack(base,baseModel,baseSettlement),after:pack(displaced,model,after)}
  writeFileSync('docs/reviews/2026-10-22/ley-structure/counterexample.json',JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({attempts,maxFactorError,maxRelativeError,nativeChecks,results:results.map(r=>({scenario:r.scenario,factor:r.factor,relative:r.relativeToSearchWinner})),centroid:report.centroid}))
}finally{await server.close()}
