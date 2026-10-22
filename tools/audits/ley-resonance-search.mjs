import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {SCENES,RULES,FAMILIES,analyze,compile,simulate,clone} from './ley-resonance-rules.mjs'
import {seeds,mutate,rng} from './ley-resonance-layouts.mjs'
const dir='docs/reviews/2026-10-22/ley-resonance',quick=process.argv.includes('--quick'),seed=0x22e04107
mkdirSync(dir,{recursive:true});mkdirSync('F:/temp/codex/ley-resonance',{recursive:true})
const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex'),records=new Map(),runs=[],rejects={}
let evaluations=0,geometries=0,maxResidual=0
const cache=new Map()
function body(layout) {const key=hash(layout);if(cache.has(key))return cache.get(key);geometries++;const model=analyze(layout);if(!model.legal){rejects[model.error]=(rejects[model.error]??0)+1;return undefined}const b={key,layout,model};cache.set(key,b);if(cache.size>1600)cache.delete(cache.keys().next().value);return b}
function score(b,compiled) {if(!b)return undefined;evaluations++;const v=simulate(b.layout,compiled,{model:b.model});maxResidual=Math.max(maxResidual,Math.abs(v.residual));assert.ok(Math.abs(v.residual)<1e-8&&v.score<=1+1e-8);return{b,score:v.score}}
const better=(a,b)=>a&&(!b||a.score>b.score+1e-10||Math.abs(a.score-b.score)<1e-10&&a.b.model.length<b.b.model.length-1e-8)
const category=c=>c.b.model.family+(c.b.layout.kind==='cells'?c.b.layout.cells:'')
function keep(c,scene,stage){if(!records.has(c.b.key))records.set(c.b.key,{id:'e'+(records.size+1),...c.b,found:[]});const r=records.get(c.b.key);r.found.push({scene,stage});return r.id}
const pools=Object.fromEntries([7,20].map(n=>[n,seeds(n,rng(seed+n))]))
for(const [i,scene]of SCENES.entries()) {
  const random=rng(seed+i*7919),compiled=compile(scene),leaders=new Map(),start=evaluations,consider=c=>{if(c&&better(c,leaders.get(category(c))))leaders.set(category(c),c)}
  for(const layout of pools[scene.n])consider(score(body(layout),compiled))
  let best=[...leaders.values()].reduce((a,b)=>better(b,a)?b:a),initial=keep(best,scene.id,'initial')
  // Distinct operator families keep independent restarts; no aesthetic tie-break.
  const starts=[...leaders.values()]
  for(const first of starts)for(let restart=0;restart<(quick?1:2);restart++) {
    let current=first
    for(let j=0;j<(quick?50:700);j++) {
      const v=score(body(mutate(current.b.layout,random)),compiled);if(!v)continue
      if(better(v,current)||random()<Math.exp((v.score-current.score)/(.0015*(1-j/(quick?50:700))+1e-8)))current=v
      consider(v);if(better(v,best))best=v
    }
  }
  for(const c of leaders.values())keep(c,scene.id,'family')
  keep(best,scene.id,'search');runs.push({scene:scene.id,initial,evaluations:evaluations-start,restarts:starts.length*(quick?1:2)})
  console.log(`${scene.id}: ${(100*best.score).toFixed(2)}%, ${category(best)}, ${evaluations-start} evaluations`)
}
// Compare every retained geometry in every compatible scenario, then refine
// field radius, common scale, node positions, tuning and identity swaps.
for(const scene of SCENES) {
  const compiled=compile(scene);let best
  for(const r of records.values())if(r.layout.sites.length===scene.n){const v=score(r,compiled);if(better(v,best))best=v}
  for(let pass=0;pass<(quick?1:3);pass++) {
    let next=best
    for(const factor of [.99,.997,1.003,1.01]){const g=clone(best.b.layout);g.recipe=undefined;g.sites=g.sites.map(p=>({x:g.centre.x+(p.x-g.centre.x)*factor,y:g.centre.y+(p.y-g.centre.y)*factor}));const v=score(body(g),compiled);if(better(v,next))next=v}
    for(const dr of [-.01,-.003,.003,.01]){const g=clone(best.b.layout);g.radius+=dr;g.recipe=undefined;const v=score(body(g),compiled);if(better(v,next))next=v}
    for(let a=0;a<scene.n;a++)for(let b=a+1;b<scene.n;b++){const g=clone(best.b.layout);[g.order[a],g.order[b]]=[g.order[b],g.order[a]];const v=score(body(g),compiled);if(better(v,next))next=v}
    for(let i=0;i<best.b.layout.idle.length;i++){const g=clone(best.b.layout);g.idle.splice(i,1);const v=score(body(g),compiled);if(better(v,next))next=v}
    if(next===best)break;best=next
  }
  keep(best,scene.id,'polished')
}
let maxDtDifference=0
const candidates=[...records.values()].map(r=>({id:r.id,geometry:r.layout,model:r.model,found:r.found}))
for(const run of runs) {
  const scene=SCENES.find(s=>s.id===run.scene),fine=compile(scene,{dt:.025}),coarse=compile(scene),rows=[]
  for(const c of candidates.filter(c=>c.geometry.sites.length===scene.n)) {
    const v=simulate(c.geometry,fine,{model:c.model}),a=simulate(c.geometry,coarse,{model:c.model});evaluations+=2
    maxDtDifference=Math.max(maxDtDifference,Math.abs(v.score-a.score));maxResidual=Math.max(maxResidual,Math.abs(v.residual))
    rows.push({id:c.id,score:v.score,family:c.model.family,cells:c.geometry.kind==='cells'?c.geometry.cells:0,length:c.model.length,minService:v.minService})
  }
  rows.sort((a,b)=>Math.abs(b.score-a.score)>1e-10?b.score-a.score:a.length-b.length)
  run.ranking=rows;run.winner=rows[0].id;run.score=rows[0].score;run.families=Object.fromEntries(Object.keys(FAMILIES).map(f=>[f,rows.find(r=>r.family===f)??null]))
  const c=candidates.find(c=>c.id===run.winner);run.trace=simulate(c.geometry,fine,{model:c.model,trace:true})
  console.log(`Final ${scene.id}: ${(100*run.score).toFixed(3)}%, ${rows[0].family}${rows[0].cells||''}, ${run.winner}`)
}
const sourcePaths=['tools/audits/ley-resonance-rules.mjs','tools/audits/ley-resonance-layouts.mjs','tools/audits/ley-resonance-search.mjs','tools/audits/ley-structure-geometry.mjs','tools/audits/ley-diversity-geometry.mjs','tools/audits/ley-structure-layouts.mjs']
const report={date:'2026-10-22',seed,quick,scope:'Equal whole-array loads under explicitly hypothetical ambient energy pulses. Direct feed, finite single-tuning reservoirs, and partitioned reservoirs. Existing native amplifier multiplication and game saves are outside this model.',rules:RULES,scenes:SCENES,families:FAMILIES,evaluations,geometries,rejects,maxResidual,maxDtDifference,seedCounts:Object.fromEntries(Object.entries(pools).map(([n,p])=>[n,p.length])),sourceHashes:Object.fromEntries(sourcePaths.map(p=>[p,hash(readFileSync(p,'utf8').replaceAll('\r\n','\n'))])),runs,candidates}
writeFileSync(quick?'F:/temp/codex/ley-resonance/quick.json.gz':dir+'/search.json.gz',gzipSync(JSON.stringify(report),{level:9}))
if(!quick)writeFileSync(dir+'/summary.json',JSON.stringify({...report,candidates:undefined,runs:runs.map(r=>({...r,trace:undefined,ranking:undefined}))},null,2)+'\n')
console.log(JSON.stringify({evaluations,geometries,candidates:candidates.length,maxResidual,maxDtDifference}))
