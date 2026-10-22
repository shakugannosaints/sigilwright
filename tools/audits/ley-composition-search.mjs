/** Frozen contracts; search production, then inspect actual winners. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {composition,factorsFor,packModel,SCHEMES,CONTRACTS} from './ley-composition-rules.mjs'
import {seeds,mutate,rng,attachFixed} from './ley-composition-layouts.mjs'
import {constraints} from './ley-structure-geometry.mjs'
const quick=process.argv.includes('--quick'),dir='docs/reviews/2026-10-22/ley-composition'
mkdirSync(dir,{recursive:true});mkdirSync('F:/temp/codex/ley-composition',{recursive:true})
const oldPath='docs/reviews/2026-10-22/ley-structure/search.json.gz',old=JSON.parse(gunzipSync(readFileSync(oldPath)))
const hash=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:JSON.stringify(x)).digest('hex')
const sourceHash=path=>hash(path.endsWith('.gz')?readFileSync(path):readFileSync(path,'utf8').replaceAll('\r\n','\n'))
const seed=0x22c02417,cache=new Map(),rows=new Map(),rejects={},runs=[]
let evaluations=0,geometries=0
function body(layout) {
  const key=hash([layout.sites,layout.curves,layout.spine]);if(cache.has(key))return cache.get(key)
  const model=composition(layout);geometries++
  if(!model.legal){rejects[model.error]=(rejects[model.error]??0)+1;return undefined}
  const b={key,layout,model,factors:Object.fromEntries(SCHEMES.map(s=>[s.id,factorsFor(model,s.strength)]))}
  cache.set(key,b);if(cache.size>1500)cache.delete(cache.keys().next().value);return b
}
function evaluate(b,p,scenario,scheme) {
  if(!b)return undefined;evaluations++
  const score=scenario.objective(scenario.fast(p.map(i=>b.factors[scheme][i])))
  assert.ok(Number.isFinite(score));return {b,p,score}
}
const better=(a,b)=>a&&(!b||a.score>b.score+1e-10||Math.abs(a.score-b.score)<=1e-10&&a.b.model.length<b.b.model.length-1e-8)
const actualKind=c=>c.b.model.relation.strength>1e-9?c.b.model.relation.kind:'none'
const family=c=>actualKind(c)+'/'+c.b.model.local.groups.map(g=>g.type+g.members.length).sort().join(',')
function retain(c,scenario,scheme,stage) {
  const key=c.b.key+'/'+c.p.join(',')
  if(!rows.has(key))rows.set(key,{id:'c'+(rows.size+1),...c,foundIn:[]})
  const row=rows.get(key);row.foundIn.push({scenario:scenario.id,scheme,stage});return row.id
}
function assignments(c,scenario,scheme,random,steps) {
  for(let k=0;k<steps;k++){const p=[...c.p],a=Math.floor(random()*p.length),b=Math.floor(random()*p.length);[p[a],p[b]]=[p[b],p[a]];const v=evaluate(c.b,p,scenario,scheme);if(better(v,c))c=v}
  return c
}
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-composition/vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const env=await profiles(server),scenarios=quick?env.scenarios.filter(s=>['seven-end','end-long'].includes(s.id)):env.scenarios,schemes=quick?SCHEMES.filter(s=>s.id==='medium'):SCHEMES
  for(const s of env.scenarios)for(const key of ['points','stats','sourceRates','baseAmplifier'])assert.deepEqual(s.summary[key],old.scenarios.find(o=>o.id===s.id)[key],`Changed native input ${s.id}/${key}`)
  const imports=old.candidates.map(c=>{const b=body({...c.geometry,spine:undefined});assert.ok(b);for(let i=0;i<c.permutation.length;i++)for(const k of ['gen','m','T'])assert.ok(Math.abs(b.model.local.factors[i][k]-c.settlements.quality.factors[i][k])<1e-9);return {b,p:c.permutation,oldId:c.id}})
  const pools=Object.fromEntries([7,20].map(n=>[n,seeds(n,rng(seed+n))]))
  // Attach candidate backbones to prior winners without moving their arrays.
  for(const run of old.runs.filter(r=>r.scheme==='quality')) {
    const previous=old.candidates.find(c=>c.id===run.winner)
    for(const kind of Object.keys(CONTRACTS))for(const angle of [0,Math.PI/4,Math.PI/2]) {
      const g=attachFixed(previous.geometry,kind,{angle});if(composition(g).legal)pools[g.sites.length].push(g)
    }
  }
  for(const [si,scenario]of scenarios.entries())for(const [ki,scheme]of schemes.entries()) {
    const random=rng(seed+si*7919+ki*100003),n=scenario.points.length,identity=Array.from({length:n},(_,i)=>i),start=evaluations,leaders=new Map()
    const consider=c=>{if(c&&better(c,leaders.get(family(c))))leaders.set(family(c),c)}
    const initial=[...pools[n].map(g=>evaluate(body(g),identity,scenario,scheme.id)),...imports.filter(c=>c.p.length===n).map(c=>evaluate(c.b,c.p,scenario,scheme.id))].filter(Boolean);initial.forEach(consider)
    let best=initial.reduce((a,b)=>better(b,a)?b:a)
    const previousId=old.runs.find(r=>r.scenario===scenario.id&&r.scheme==='quality').winner,prev=imports.find(c=>c.oldId===previousId)
    const previous=retain(evaluate(prev.b,prev.p,scenario,scheme.id),scenario,scheme.id,'previous'),naive=retain(best,scenario,scheme.id,'naive')
    for(const c of [...leaders.values()]) {const v=assignments(c,scenario,scheme.id,random,quick?45:220);consider(v);if(better(v,best))best=v}
    const template=retain(best,scenario,scheme.id,'assignment')
    const sorted=[...leaders.values()].sort((a,b)=>b.score-a.score),starts=sorted.slice(0,quick?3:12)
    for(const kind of ['ring','axis','layers','cells','none'])for(const c of sorted.filter(c=>actualKind(c)===kind).slice(0,quick?1:3))if(!starts.includes(c))starts.push(c)
    for(const initial of starts) {
      let current=initial;const steps=quick?75:1050
      for(let step=0;step<steps;step++) {
        let b=current.b,p=[...current.p]
        if(random()<.42){const a=Math.floor(random()*n),j=Math.floor(random()*n);[p[a],p[j]]=[p[j],p[a]]}
        else b=body(mutate(current.b.layout,current.b.model,random))
        const v=evaluate(b,p,scenario,scheme.id);if(!v)continue
        const temperature=.015*(1-step/steps)
        if(better(v,current)||random()<Math.exp((v.score-current.score)/Math.max(1e-9,temperature)))current=v
        consider(v);if(better(v,best))best=v
      }
    }
    const extreme=retain(best,scenario,scheme.id,'free-search')
    for(const kind of ['ring','axis','layers','cells','none'])for(const c of [...leaders.values()].filter(c=>actualKind(c)===kind).sort((a,b)=>b.score-a.score).slice(0,5))retain(c,scenario,scheme.id,'family-'+kind)
    runs.push({scenario:scenario.id,scheme:scheme.id,previous,naive,template,extreme,restarts:starts.length,evaluations:evaluations-start})
    console.log(`${scenario.id}/${scheme.id}: ${evaluations-start} eval, x${Math.exp(best.score).toFixed(4)}, ${actualKind(best)}, Q=${best.b.model.relation.quality.toFixed(3)}, ${best.b.model.relation.covered.length}/${n} covered`)
  }
  // Cross-rank all retained geometries; exact swaps and contour deletion can escape a seed assignment.
  for(let pass=0;pass<(quick?1:3);pass++)for(const scenario of scenarios)for(const scheme of schemes) {
    let best
    for(const row of rows.values())if(row.p.length===scenario.points.length){const v=evaluate(row.b,row.p,scenario,scheme.id);if(better(v,best))best=v}
    for(let k=0;k<(quick?2:10);k++) {
      let next=best
      for(let i=0;i<best.p.length;i++)for(let j=i+1;j<best.p.length;j++) {const p=[...best.p];[p[i],p[j]]=[p[j],p[i]];const v=evaluate(best.b,p,scenario,scheme.id);if(better(v,next))next=v}
      for(const field of ['curves','spine']) {
        const cs=field==='curves'?best.b.layout.curves:best.b.layout.spine?.curves??[]
        for(let i=0;i<cs.length;i++){const g=structuredClone(best.b.layout);g.recipe=undefined;if(field==='curves')g.curves.splice(i,1);else g.spine.curves.splice(i,1);const v=evaluate(body(g),best.p,scenario,scheme.id);if(better(v,next))next=v}
      }
      if(next===best)break;best=next
    }
    retain(best,scenario,scheme.id,'polished')
  }
  const retained=[...rows.values()];let nativeChecks=0,gameRateChecks=0,maxRelativeError=0
  const validation=[]
  for(const run of runs) {
    const scenario=scenarios.find(s=>s.id===run.scenario)
    run.ranking=retained.filter(c=>c.p.length===scenario.points.length).map(c=>({id:c.id,score:evaluate(c.b,c.p,scenario,run.scheme).score,length:c.b.model.length,kind:actualKind(c)})).sort((a,b)=>b.score-a.score||a.length-b.length)
    run.winner=run.ranking[0].id;run.score=run.ranking[0].score
    for(const r of run.ranking)r.relative=Math.exp(r.score-run.score)
    run.families=Object.fromEntries(['ring','axis','layers','cells','none'].map(kind=>[kind,run.ranking.find(r=>r.kind===kind)??null]))
    const selected=new Set([run.previous,run.winner,run.template,run.extreme,...Object.values(run.families).filter(Boolean).map(r=>r.id)])
    for(const id of selected) {
      const c=retained.find(c=>c.id===id),factors=c.p.map(i=>c.b.factors[run.scheme][i]),fast=scenario.fast(factors),native=scenario.native(factors)
      for(let i=0;i<fast.length;i++){const error=native.channels[i]===0?Math.abs(fast[i]):Math.abs(fast[i]/native.channels[i]-1);maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9)}
      nativeChecks++;validation.push({scenario:scenario.id,scheme:run.scheme,id,score:scenario.objective(native.channels),rates:Object.fromEntries(Object.entries(native.rates).map(([k,v])=>[k,v.toString()]))})
      if(id===run.winner) {
        const original=scenario.game.nodeEnv;scenario.game.nodeEnv=n=>native.env(n);scenario.game.invalidate('flow')
        for(const key of ['mana','insight','aether']) {const error=scenario.game.rate(key).div(native.rates[key]).sub(1).abs().toNumber();maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9);gameRateChecks++}
        scenario.game.nodeEnv=original;scenario.game.invalidate('flow')
      }
    }
  }
  const candidates=retained.map(c=>({id:c.id,...packModel(c.b.layout,c.b.model),permutation:c.p,foundIn:c.foundIn,sha256:c.b.key,factors:c.b.factors}))
  const sourcePaths=['tools/audits/ley-composition-rules.mjs','tools/audits/ley-composition-layouts.mjs','tools/audits/ley-composition-search.mjs','tools/audits/ley-structure-rules.mjs','tools/audits/ley-structure-geometry.mjs','tools/audits/ley-structure-layouts.mjs','tools/audits/ley-structure-profile.mjs','tools/audits/ley-diversity-geometry.mjs','tools/audits/ley-external-profile.mjs','tools/audits/amplifier-endgame-profile.mjs','src/core/economy/game.ts','src/core/graph/solve.ts','src/content/economy/nodes.ts','src/content/economy/balance.ts','src/core/sigil/analyze.ts',oldPath]
  const report={date:'2026-10-22',seed,quick,scope:'Isolated paid backbone contracts on whole array groups. One selected backbone contract per candidate; finite drawing budgets shared with local lines. Production ranking only, followed by visual review. Bounded search, fixed native investment and production wiring.',schemes:SCHEMES,contracts:CONTRACTS,constraints:{7:constraints(7),20:constraints(20)},importedCandidates:imports.length,
    evaluations,geometries,rejects,nativeChecks,gameRateChecks,maxRelativeError,seedCounts:Object.fromEntries(Object.entries(pools).map(([n,p])=>[n,p.length])),sourceHashEncoding:'Text: UTF-8 with LF; gzip inputs: original bytes',sourceHashes:Object.fromEntries(sourcePaths.map(p=>[p,sourceHash(p)])),scenarios:scenarios.map(s=>s.summary),runs,candidates,validation}
  writeFileSync(quick?'F:/temp/codex/ley-composition/quick.json.gz':`${dir}/search.json.gz`,gzipSync(JSON.stringify(report),{level:9}))
  if(!quick)writeFileSync(`${dir}/summary.json`,JSON.stringify({...report,candidates:undefined,validation:undefined,runs:runs.map(r=>({...r,ranking:undefined})),scenarios:scenarios.map(s=>({id:s.id,name:s.name,slots:s.points.length,stats:s.summary.stats}))},null,2)+'\n')
  console.log(JSON.stringify({evaluations,geometries,nativeChecks,gameRateChecks,maxRelativeError,candidates:candidates.length,rejects}))
}finally{await server.close()}
