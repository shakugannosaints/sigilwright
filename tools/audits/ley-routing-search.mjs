import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync,gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {composition,packModel} from './ley-composition-rules.mjs'
import {seeds,mutate,rng,makeLayout} from './ley-composition-layouts.mjs'
import {planFor,evaluatePlan,nativeEvaluator,DEFAULT_COST,MAINTENANCE,MODES} from './ley-routing-rules.mjs'

const quick=process.argv.includes('--quick'),dir='docs/reviews/2026-10-22/ley-routing',temp='F:/temp/codex/ley-routing'
mkdirSync(dir,{recursive:true});mkdirSync(temp,{recursive:true})
const oldPath='docs/reviews/2026-10-22/ley-composition/search.json.gz',old=JSON.parse(gunzipSync(readFileSync(oldPath)))
const seed=0x22d03119,hash=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:JSON.stringify(x)).digest('hex')
const cache=new Map(),retained=new Map(),runs=[],rejected={};let evaluations=0,geometries=0
function body(layout) {
  const key=hash([layout.sites,layout.curves,layout.spine]);if(cache.has(key))return cache.get(key)
  const model=composition(layout);geometries++
  if(!model.legal){rejected[model.error]=(rejected[model.error]??0)+1;return undefined}
  const result={key,layout,model};cache.set(key,result);if(cache.size>1200)cache.delete(cache.keys().next().value);return result
}
const objectives=(s,channels)=>{const m=s.metrics(channels);return {balanced:(Math.log(m.mana/s.baseline.mana)+Math.log(m.aether/s.baseline.aether))/2,mana:Math.log(m.mana/s.baseline.mana),aether:Math.log(m.aether/s.baseline.aether)}}
function score(b,p,s,options={}) {
  if(!b)return undefined;evaluations++
  const plan=planFor(b.layout,p,s.summary,b.model),result=evaluatePlan(plan,s.summary,options),value=objectives(s,result.channels)[s.summary.objective]
  assert.ok(Number.isFinite(value),JSON.stringify({scenario:s.id,family:b.layout.family,plan,channels:result.channels}));return {b,p,plan,score:value}
}
const better=(a,b)=>a&&(!b||a.score>b.score+1e-10||Math.abs(a.score-b.score)<1e-10&&a.plan.length<b.plan.length-1e-8)
const family=c=>c.plan.kind+'/'+c.b.model.local.groups.map(g=>g.type+g.members.length).sort().join(',')
function keep(c,scenario,stage){const key=c.b.key+'/'+c.p.join(',');if(!retained.has(key))retained.set(key,{...c,id:'r'+(retained.size+1),found:[]});const row=retained.get(key);row.found.push({scenario:scenario.id,stage});return row.id}
function assign(c,s,random,steps){for(let j=0;j<steps;j++){const p=[...c.p],a=Math.floor(random()*p.length),b=Math.floor(random()*p.length);[p[a],p[b]]=[p[b],p[a]];const v=score(c.b,p,s);if(better(v,c))c=v}return c}
const server=await createServer({configFile:false,cacheDir:temp+'/vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const env=await profiles(server),baseScenarios=env.scenarios
  for(const s of baseScenarios)for(const key of ['points','stats','sourceRates','baseAmplifier'])assert.deepEqual(s.summary[key],old.scenarios.find(o=>o.id===s.id)[key])
  const manaBase=baseScenarios.find(s=>s.id==='end-long'),mana={...manaBase,id:'end-mana',name:'二十阵 · 魔力需求',objective:'mana',summary:{...manaBase.summary,id:'end-mana',name:'二十阵 · 魔力需求',objective:'mana'}}
  const scenarios=quick?[baseScenarios.find(s=>s.id==='end-long'),mana]:[...baseScenarios,mana]
  const pools=Object.fromEntries([7,20].map(n=>[n,seeds(n,rng(seed+n))]))
  // Extra starts expose cheap global chains, field-only partitions and packed axes.
  for(const n of [7,20]) {
    for(const R of [.25,.34,.48,.58,.72,.86])for(const kind of ['ring','axis','layers','cells'])if(kind!=='layers'||n%2===0&&R>.4)pools[n].push(makeLayout(Array(n).fill(1),kind,{R,inner:.4,width:.24,height:n===20?.72:.32}))
    for(const c of old.candidates.filter(c=>c.geometry.sites.length===n)) {
      pools[n].push(c.geometry)
      if(c.relation.kind==='cells'&&c.relation.quality>0)pools[n].push({...c.geometry,curves:[],recipe:undefined})
      if(c.local.groups.some(g=>g.members.length===n)&&c.geometry.curves.length>1)for(let j=0;j<c.geometry.curves.length;j++)pools[n].push({...c.geometry,curves:c.geometry.curves.filter((_,i)=>i!==j),recipe:undefined})
    }
    // Equal-edge polygon paths: closing one edge changes series into a bus.
    for(const R of n===7?[.25,.32,.45]:[.49,.55,.65]) {
      const sites=Array.from({length:n},(_,i)=>({x:R*Math.cos(2*Math.PI*i/n),y:R*Math.sin(2*Math.PI*i/n)}))
      pools[n].push({family:'open-polygon',sites,curves:Array.from({length:n-1},(_,i)=>({type:'segment',a:i,b:i+1}))})
      pools[n].push({family:'open-arc-chain',sites,curves:Array.from({length:n-1},(_,i)=>({type:'arc',a:i,b:i+1,bulge:Math.tan(Math.PI/(2*n))}))})
    }
  }
  for(const [si,s]of scenarios.entries()) {
    const random=rng(seed+si*1009),n=s.points.length,p=Array.from({length:n},(_,i)=>i),leaders=new Map(),start=evaluations
    const consider=c=>{if(c&&better(c,leaders.get(family(c))))leaders.set(family(c),c)}
    for(const layout of pools[n])consider(score(body(layout),p,s))
    // Preserve prior optimized assignments, as well as original identity starts.
    for(const c of old.candidates.filter(c=>c.permutation.length===n))consider(score(body(c.geometry),c.permutation,s))
    let best=[...leaders.values()].reduce((a,b)=>better(b,a)?b:a),initial=keep(best,s,'initial')
    for(const c of [...leaders.values()]){const v=assign(c,s,random,quick?12:90);consider(v);if(better(v,best))best=v}
    const sorted=[...leaders.values()].sort((a,b)=>b.score-a.score),starts=sorted.slice(0,quick?3:7)
    for(const kind of Object.keys(MODES))for(const c of sorted.filter(c=>c.plan.kind===kind).slice(0,quick?1:2))if(!starts.includes(c))starts.push(c)
    for(const first of starts) {
      let current=first
      for(let j=0;j<(quick?55:520);j++) {
        let b=current.b,next=[...current.p]
        if(random()<.4){const a=Math.floor(random()*n),z=Math.floor(random()*n);[next[a],next[z]]=[next[z],next[a]]}
        else b=body(mutate(current.b.layout,current.b.model,random))
        const v=score(b,next,s);if(!v)continue
        if(better(v,current)||random()<Math.exp((v.score-current.score)/(.015*(1-j/(quick?55:520))+1e-6)))current=v
        consider(v);if(better(v,best))best=v
      }
    }
    for(const kind of Object.keys(MODES))for(const c of [...leaders.values()].filter(c=>c.plan.kind===kind).sort((a,b)=>b.score-a.score).slice(0,3))keep(c,s,'family-'+kind)
    keep(best,s,'searched');runs.push({scenario:s.id,initial,restarts:starts.length,evaluations:evaluations-start})
    console.log(`${s.id}: ${evaluations-start} evaluations, ${best.plan.kind}, x${Math.exp(best.score).toPrecision(6)}`)
  }
  // Cross-scene reranking and exact deletion/swap polish.
  for(const s of scenarios)for(let pass=0;pass<2;pass++) {
    let best
    for(const c of retained.values())if(c.p.length===s.points.length){const v=score(c.b,c.p,s);if(better(v,best))best=v}
    for(let step=0;step<(quick?1:6);step++) {
      let next=best
      for(let a=0;a<best.p.length;a++)for(let b=a+1;b<best.p.length;b++){const p=[...best.p];[p[a],p[b]]=[p[b],p[a]];const v=score(best.b,p,s);if(better(v,next))next=v}
      for(let a=0;a<best.b.layout.curves.length;a++){const layout=structuredClone(best.b.layout);layout.curves.splice(a,1);layout.recipe=undefined;const v=score(body(layout),best.p,s);if(better(v,next))next=v}
      if(next===best)break;best=next
    }
    keep(best,s,'polished')
  }
  const rows=[...retained.values()],validation=[];let nativeChecks=0,maxRelativeError=0
  for(const s of scenarios) {
    const run=runs.find(r=>r.scenario===s.id),rank=(options={})=>rows.filter(c=>c.p.length===s.points.length).map(c=>{const v=score(c.b,c.p,s,options);return{id:c.id,score:v.score,kind:v.plan.kind,length:v.plan.length}}).sort((a,b)=>b.score-a.score||a.length-b.length)
    run.ranking=rank();run.winner=run.ranking[0].id;run.score=run.ranking[0].score
    run.families=Object.fromEntries(Object.keys(MODES).map(k=>[k,run.ranking.find(r=>r.kind===k)??null]))
    run.sensitivity=[]
    for(const cost of MAINTENANCE)for(const capacity of [.01,1,100]){const ranking=rank({cost,capacity});run.sensitivity.push({cost,capacity,winner:ranking[0],families:Object.fromEntries(Object.keys(MODES).map(k=>[k,ranking.find(r=>r.kind===k)??null]))})}
    const native=await nativeEvaluator(server,s)
    const ids=new Set([run.initial,run.winner,...Object.values(run.families).filter(Boolean).map(r=>r.id),...run.sensitivity.map(r=>r.winner.id)])
    for(const id of ids) {
      const c=rows.find(c=>c.id===id),plan=planFor(c.b.layout,c.p,s.summary,c.b.model)
      for(const capacity of [.01,1,100]) {
        const fast=evaluatePlan(plan,s.summary,{capacity}),actual=native(plan,{capacity})
        for(let i=0;i<fast.channels.length;i++){const err=actual.channels[i]===0?Math.abs(fast.channels[i]):Math.abs(fast.channels[i]/actual.channels[i]-1);maxRelativeError=Math.max(maxRelativeError,err);assert.ok(err<1e-9,`${s.id}/${id}/${i}: ${err}`)}
        nativeChecks++;validation.push({scenario:s.id,id,capacity,channels:actual.channels,score:objectives(s,actual.channels)[s.summary.objective],blueprint:capacity===1?actual.blueprint:undefined})
      }
    }
    console.log(`Final ${s.id}: ${run.ranking[0].kind}, ${run.winner}, x${Math.exp(run.score).toPrecision(6)}`)
  }
  const paths=['tools/audits/ley-routing-rules.mjs','tools/audits/ley-routing-search.mjs','tools/audits/ley-composition-rules.mjs','tools/audits/ley-composition-layouts.mjs','tools/audits/ley-structure-geometry.mjs','tools/audits/ley-structure-rules.mjs','tools/audits/ley-structure-layouts.mjs','tools/audits/ley-structure-profile.mjs','tools/audits/ley-external-profile.mjs','tools/audits/amplifier-endgame-profile.mjs','src/core/graph/solve.ts','src/core/graph/types.ts','src/content/economy/nodes.ts',oldPath]
  const report={date:'2026-10-22',seed,quick,defaultCost:DEFAULT_COST,modes:MODES,scope:'Geometry-selected production DAG; fixed purchased facilities and investment. Whole arrays, original line budgets. Replaces old external scalar rewards; changes wiring. Bounded search.',evaluations,geometries,rejected,nativeChecks,maxRelativeError,seedCounts:Object.fromEntries(Object.entries(pools).map(([k,v])=>[k,v.length])),sourceHashes:Object.fromEntries(paths.map(p=>[p,hash(p.endsWith('.gz')?readFileSync(p):readFileSync(p,'utf8').replaceAll('\r\n','\n'))])),scenarios:scenarios.map(s=>s.summary),runs,candidates:rows.map(c=>({id:c.id,...packModel(c.b.layout,c.b.model),permutation:c.p,found:c.found})),validation}
  writeFileSync(quick?temp+'/quick.json.gz':dir+'/search.json.gz',gzipSync(JSON.stringify(report),{level:9}))
  if(!quick)writeFileSync(dir+'/summary.json',JSON.stringify({...report,candidates:undefined,validation:undefined,scenarios:scenarios.map(s=>({id:s.id,name:s.name,slots:s.points.length})),runs:runs.map(r=>({...r,ranking:undefined}))},null,2)+'\n')
  console.log(JSON.stringify({evaluations,geometries,nativeChecks,maxRelativeError,candidates:rows.length}))
}finally{await server.close()}
