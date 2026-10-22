import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {analyze,bestAllocation,scenarioFrom,RULES,KINDS,clone} from './ley-relations-rules.mjs'
import {seeds,mutate,rng} from './ley-relations-layouts.mjs'
const quick=process.argv.includes('--quick'),dir='docs/reviews/2026-10-22/ley-relations',temp='F:/temp/codex/ley-relations',seed=0x22f00571
mkdirSync(dir,{recursive:true});mkdirSync(temp,{recursive:true})
const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex'),cache=new Map(),retained=new Map(),runs=[],rejects={}
const schemes=[{id:'relations',name:'仅关系成立',quality:false},{id:'ordered',name:'关系与局部秩序',quality:true}]
let evaluations=0,geometries=0,allocations=0,overflow=0
function body(g){const key=hash([g.sites,g.curves]);if(cache.has(key))return cache.get(key);geometries++;const model=analyze(g);if(!model.legal){rejects[model.error]=(rejects[model.error]??0)+1;return undefined}const b={key,geometry:g,model};cache.set(key,b);if(cache.size>900)cache.delete(cache.keys().next().value);return b}
function evaluate(b,p,s,options){if(!b)return;evaluations++;const result=bestAllocation(b.model,p,s,options);allocations+=result.sets;if(!result.complete){overflow++;return}return{b,p,result,score:result.score}}
const better=(a,b)=>a&&(!b||a.score>b.score+1e-10||Math.abs(a.score-b.score)<1e-10&&a.b.model.length<b.b.model.length-1e-9)
const signature=c=>{const selected=c.result.groups.filter(g=>c.result.selected.includes(g.id));return [...new Set(selected.map(g=>g.kind))].sort().join('+')||'none'}
function keep(c,scene,scheme,stage){const key=c.b.key+'/'+c.p.join(',');if(!retained.has(key))retained.set(key,{id:'r'+(retained.size+1),b:c.b,p:c.p,found:[]});const r=retained.get(key);r.found.push({scene,scheme,stage});return r.id}
const server=await createServer({configFile:false,cacheDir:temp+'/vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  const env=await profiles(server),scenarios=quick?env.scenarios.filter(s=>['seven-end','end-short'].includes(s.id)):env.scenarios,summaries=[]
  for(const s of scenarios){
    const count=s.summary.sourceRates[0].values.length,metricCoefficients=Array.from({length:count},(_,i)=>s.metrics(Array.from({length:count},(_,j)=>i===j?1:0)).mana),aetherIndex=Array.from({length:count},(_,i)=>s.metrics(Array.from({length:count},(_,j)=>i===j?1:0)).aether).findIndex(v=>v>0)
    summaries.push({...s.summary,metricCoefficients,aetherIndex})
  }
  const pools=Object.fromEntries(scenarios.map((s,i)=>[s.id,seeds(s,rng(seed+i))]))
  for(const [si,s]of scenarios.entries())for(const [ki,scheme]of schemes.entries()){
    const random=rng(seed+si*7919+ki*104729),start=evaluations,leaders=new Map(),forms=new Map(),consider=c=>{if(!c)return;const family=c.b.geometry.family;if(better(c,leaders.get(family)))leaders.set(family,c);if(better(c,forms.get(signature(c))))forms.set(signature(c),c)}
    for(const v of pools[s.id])consider(evaluate(body(v.geometry),v.permutation,s,scheme))
    let best=[...leaders.values()].reduce((a,b)=>better(b,a)?b:a)
    const initial=keep(best,s.id,scheme.id,'initial')
    // Array identities can move independently of the already valid geometry.
    for(const first of [...leaders.values()]){
      let current=first
      for(let j=0;j<(quick?80:340);j++){
        const p=[...current.p],a=Math.floor(random()*p.length),b=Math.floor(random()*p.length);[p[a],p[b]]=[p[b],p[a]];const v=evaluate(current.b,p,s,scheme)
        if(v&&(better(v,current)||random()<Math.exp((v.score-current.score)/.008)))current=v
        consider(v);if(better(v,best))best=v
      }
    }
    const starts=[...leaders.values()]
    for(const first of starts){
      let current=first;const steps=quick?80:650
      for(let j=0;j<steps;j++){
        const p=[...current.p];let b=current.b
        if(random()<.48){const a=Math.floor(random()*p.length),k=Math.floor(random()*p.length);[p[a],p[k]]=[p[k],p[a]]}else b=body(mutate(current.b.geometry,random))
        const v=evaluate(b,p,s,scheme);if(!v)continue
        if(better(v,current)||random()<Math.exp((v.score-current.score)/Math.max(1e-9,.012*(1-j/steps))))current=v
        consider(v);if(better(v,best))best=v
      }
    }
    for(const c of leaders.values())keep(c,s.id,scheme.id,'family')
    for(const c of forms.values())keep(c,s.id,scheme.id,'cooperation')
    keep(best,s.id,scheme.id,'search');runs.push({scene:s.id,scheme:scheme.id,initial,evaluations:evaluations-start,restarts:starts.length})
    console.log(`${s.id}/${scheme.id}: x${Math.exp(best.score).toFixed(4)}, ${signature(best)}, ${evaluations-start} candidates`)
  }
  for(const s of scenarios)for(const scheme of schemes){
    let best;for(const r of retained.values())if(r.p.length===s.points.length){const v=evaluate(r.b,r.p,s,scheme);if(better(v,best))best=v}
    for(let pass=0;pass<(quick?1:5);pass++){
      let next=best
      for(let i=0;i<best.p.length;i++)for(let j=i+1;j<best.p.length;j++){const p=[...best.p];[p[i],p[j]]=[p[j],p[i]];const v=evaluate(best.b,p,s,scheme);if(better(v,next))next=v}
      for(let i=0;i<best.b.geometry.curves.length;i++){const g=clone(best.b.geometry);g.curves.splice(i,1);const v=evaluate(body(g),best.p,s,scheme);if(better(v,next))next=v}
      if(next===best)break;best=next
    }
    keep(best,s.id,scheme.id,'polished')
  }
  const candidates=[...retained.values()].map(c=>({id:c.id,geometry:c.b.geometry,model:c.b.model,permutation:c.p,found:c.found})),validation=[]
  let nativeChecks=0,gameRateChecks=0,maxRelativeError=0,browserChecks=0
  for(const run of runs){
    const s=scenarios.find(s=>s.id===run.scene),scheme=schemes.find(k=>k.id===run.scheme),browser=scenarioFrom(summaries.find(v=>v.id===s.id))
    run.ranking=[]
    for(const c of candidates.filter(c=>c.permutation.length===s.points.length)){
      const result=bestAllocation(c.model,c.permutation,s,scheme),replica=bestAllocation(c.model,c.permutation,browser,scheme)
      assert.ok(result.complete&&replica.complete);assert.ok(Math.abs(result.score-replica.score)<1e-9);browserChecks++
      const active=result.groups.filter(g=>result.selected.includes(g.id)),kinds=[...new Set(active.map(g=>g.kind))].sort().join('+')||'none'
      run.ranking.push({id:c.id,score:result.score,length:c.model.length,kinds,selected:result.selected,coverage:active.reduce((n,g)=>n+g.members.length,0)})
    }
    run.ranking.sort((a,b)=>Math.abs(b.score-a.score)>1e-10?b.score-a.score:a.length-b.length);run.winner=run.ranking[0].id;run.score=run.ranking[0].score
    run.forms=Object.fromEntries([...new Set(run.ranking.map(c=>c.kinds))].map(k=>[k,run.ranking.find(c=>c.kinds===k)]))
    const ids=new Set([run.winner,run.initial,...Object.values(run.forms).map(r=>r.id)])
    for(const id of ids){
      const c=candidates.find(v=>v.id===id),result=bestAllocation(c.model,c.permutation,s,scheme),actual=s.native(result.factors),fast=s.fast(result.factors)
      for(let i=0;i<fast.length;i++){const error=actual.channels[i]===0?Math.abs(fast[i]):Math.abs(fast[i]/actual.channels[i]-1);maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9)}nativeChecks++
      const delivered=actual.channels.map(x=>x*result.delivery);assert.ok(Math.abs(s.objective(delivered)-result.score)<1e-9)
      validation.push({scene:s.id,scheme:scheme.id,id,score:result.score,delivery:result.delivery,rates:Object.fromEntries(Object.entries(actual.rates).map(([k,v])=>[k,v.mul(result.delivery).toString()]))})
      if(id===run.winner){const old=s.game.nodeEnv;s.game.nodeEnv=n=>actual.env(n);s.game.invalidate('flow');for(const currency of ['mana','insight','aether']){const error=s.game.rate(currency).mul(result.delivery).div(actual.rates[currency].mul(result.delivery)).sub(1).abs().toNumber();maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9);gameRateChecks++}s.game.nodeEnv=old;s.game.invalidate('flow')}
    }
    console.log(`Final ${run.scene}/${run.scheme}: ${run.winner}, ${run.ranking[0].kinds}, x${Math.exp(run.score).toFixed(4)}`)
  }
  const paths=['tools/audits/ley-relations-rules.mjs','tools/audits/ley-relations-layouts.mjs','tools/audits/ley-relations-search.mjs','tools/audits/ley-structure-geometry.mjs','tools/audits/ley-diversity-geometry.mjs','tools/audits/ley-structure-profile.mjs','tools/audits/ley-external-profile.mjs','tools/audits/amplifier-endgame-profile.mjs','src/core/economy/game.ts','src/core/graph/solve.ts','src/content/economy/nodes.ts','src/core/ley/ley.ts','src/content/rules/structure.ts','src/core/sigil/amplifier-structure.ts']
  const report={date:'2026-10-22',seed,quick,rules:RULES,kinds:KINDS,schemes,scope:'Whole-array role-aware geometric cooperation, with fixed native blueprints and investments. Independent experiment; intuition needs human recognition observations. Fixed coefficients; no whole-composition beauty objective.',evaluations,geometries,allocations,overflow,rejects,nativeChecks,gameRateChecks,browserChecks,maxRelativeError,seedCounts:Object.fromEntries(Object.entries(pools).map(([id,p])=>[id,p.length])),sourceHashes:Object.fromEntries(paths.map(p=>[p,hash(readFileSync(p,'utf8').replaceAll('\r\n','\n'))])),scenarios:summaries,candidates,runs,validation}
  writeFileSync(quick?temp+'/quick.json.gz':dir+'/search.json.gz',gzipSync(JSON.stringify(report),{level:9}))
  if(!quick)writeFileSync(dir+'/summary.json',JSON.stringify({...report,candidates:undefined,validation:undefined,runs:runs.map(r=>({...r,ranking:undefined})),scenarios:summaries.map(s=>({id:s.id,name:s.name,generators:s.generators,lanes:s.lanes,depth:s.depth,stats:s.stats}))},null,2)+'\n')
  console.log(JSON.stringify({evaluations,geometries,allocations,overflow,nativeChecks,gameRateChecks,browserChecks,maxRelativeError,candidates:candidates.length}))
}finally{await server.close()}
