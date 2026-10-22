/** Reproduce: node tools/audits/ley-structure-search.mjs [--quick]
 * Frozen allocation rules, native production objective, no aesthetic ranking. */
import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {geometry,loopPath,svgCurve,constraints} from './ley-structure-geometry.mjs'
import {settle,SCHEMES,WEIGHTS,RULES} from './ley-structure-rules.mjs'
import {seeds,seven,rng,mutate} from './ley-structure-layouts.mjs'
const quick=process.argv.includes('--quick'),dir=resolve('docs/reviews/2026-10-22/ley-structure')
mkdirSync(dir,{recursive:true})
const digest=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:JSON.stringify(x)).digest('hex')
const seed=0x22a110ca,cache=new Map(),retained=new Map(),runs=[],rejects={}
let evaluations=0,geometryEvaluations=0,maxAreaError=0
const body=g=>{
  const key=digest([g.sites,g.curves]);if(cache.has(key))return cache.get(key)
  const geom=geometry(g);geometryEvaluations++
  if(!geom.legal){rejects[geom.error]=(rejects[geom.error]??0)+1;return undefined}
  maxAreaError=Math.max(maxAreaError,Math.abs(geom.totalArea-Math.PI))
  const settlements=Object.fromEntries(SCHEMES.map(s=>[s.id,settle(g,geom,s.id)])),b={key,g,geom,settlements}
  cache.set(key,b);if(cache.size>1800)cache.delete(cache.keys().next().value)
  return b
}
const better=(a,b)=>a&&(!b||a.score>b.score+1e-10||Math.abs(a.score-b.score)<=1e-10&&a.b.geom.length<b.b.geom.length-1e-9)
function evaluate(b,p,scenario,scheme){
  if(!b)return undefined
  evaluations++;const factors=p.map(i=>b.settlements[scheme].factors[i]),channels=scenario.fast(factors),score=scenario.objective(channels)
  assert.ok(Number.isFinite(score));return {b,p,score}
}
function retain(c,scenario,scheme,stage) {
  const key=`${c.b.key}/${c.p.join(',')}`
  if(!retained.has(key))retained.set(key,{id:`s${retained.size+1}`,b:c.b,p:c.p,foundIn:[]})
  const row=retained.get(key);row.foundIn.push({scenario:scenario.id,scheme,stage});return row.id
}
function optimizeAssignments(c,scenario,scheme,random,steps) {
  const n=c.p.length
  for(let k=0;k<steps;k++) {const p=[...c.p],a=Math.floor(random()*n),b=Math.floor(random()*n);[p[a],p[b]]=[p[b],p[a]];const v=evaluate(c.b,p,scenario,scheme);if(better(v,c))c=v}
  return c
}
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-structure/vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const environment=await profiles(server),scenarioList=quick?environment.scenarios.slice(0,1):environment.scenarios
  const seedArchivePath='docs/reviews/2026-10-22/ley-structure/initial-candidates.json.gz'
  const prior=JSON.parse(gunzipSync(readFileSync(seedArchivePath)))
  for(const old of prior.scenarios) {
    const current=environment.scenarios.find(s=>s.id===old.id).summary
    for(const key of ['points','stats','sourceRates','baseAmplifier'])assert.deepEqual(current[key],old[key],`Prior scenario differs: ${old.id}/${key}`)
  }
  const imported=prior.candidates.map(c=>{
    const b=body(c.geometry);assert.ok(b)
    for(const scheme of SCHEMES)for(let i=0;i<c.permutation.length;i++)for(const key of ['gen','m','T'])assert.ok(Math.abs(c.factors[scheme.id][i][key]-b.settlements[scheme.id].factors[i][key])<1e-9,'Imported geometry must reproduce the same frozen rules')
    return {b,p:c.permutation}
  })
  const pools=Object.fromEntries([7,20].map(n=>[n,seeds(n,rng(seed+n))]))
  for(const [si,scenario]of scenarioList.entries())for(const [ki,scheme]of SCHEMES.entries()) {
    const n=scenario.points.length,identity=Array.from({length:n},(_,i)=>i),random=rng(seed+si*101+ki*10007),start=evaluations,leaders=new Map()
    const consider=c=>{if(c&&better(c,leaders.get(c.b.g.family)))leaders.set(c.b.g.family,c)}
    const initial=[...pools[n].map(g=>evaluate(body(g),identity,scenario,scheme.id)),...imported.filter(c=>c.p.length===n).map(c=>evaluate(c.b,c.p,scenario,scheme.id))];initial.forEach(consider)
    const naive=initial.find(c=>c.b.g.family===(n===7?'seven-cycle':'double-ring-circle'))??initial[0]
    const naiveId=retain(naive,scenario,scheme.id,'naive')
    let best=initial.reduce((a,b)=>better(b,a)?b:a)
    for(const c of [...leaders.values()]) {
      const next=optimizeAssignments(c,scenario,scheme.id,random,quick?50:320);consider(next);if(better(next,best))best=next
    }
    const templateId=retain(best,scenario,scheme.id,'template')
    // Keep distinct starting families, including random clouds, in the actual search.
    const starts=[...leaders.values()].sort((a,b)=>b.score-a.score).slice(0,quick?4:18)
    for(const c of [...leaders.values()].filter(c=>c.b.g.family.startsWith('random-')))if(!starts.includes(c))starts.push(c)
    for(const starter of starts) {
      let c=starter
      const steps=quick?90:1150
      for(let k=0;k<steps;k++) {
        let b=c.b,p=[...c.p]
        if(random()<.48){const a=Math.floor(random()*n),j=Math.floor(random()*n);[p[a],p[j]]=[p[j],p[a]]}
        else b=body(mutate(c.b.g,c.b.geom,c.b.settlements[scheme.id],random))
        if(!b)continue
        const v=evaluate(b,p,scenario,scheme.id),temperature=.018*(1-k/steps)
        if(better(v,c)||random()<Math.exp((v.score-c.score)/Math.max(1e-9,temperature)))c=v
        consider(v);if(better(v,best))best=v
      }
    }
    const extremeId=retain(best,scenario,scheme.id,'extreme')
    for(const c of leaders.values())retain(c,scenario,scheme.id,'family')
    // The exact seven-array topology contrast stays available regardless of performance.
    if(n===7)for(const mode of ['cycle','hub','circle','arcs']) {
      const b=body(seven(mode)),c=optimizeAssignments(evaluate(b,identity,scenario,scheme.id),scenario,scheme.id,random,300)
      retain(c,scenario,scheme.id,`control-${mode}`)
    }
    runs.push({scenario:scenario.id,scheme:scheme.id,naive:naiveId,template:templateId,extreme:extremeId,evaluations:evaluations-start,restarts:starts.length})
    console.log(`${scenario.id}/${scheme.id}: ${evaluations-start} eval; x${Math.exp(best.score).toFixed(4)}; ${best.b.g.family}; ${best.b.geom.strokes} strokes; length ${best.b.geom.length.toFixed(3)}`)
  }
  // Cross-ranking removes donor-search luck. Finish by deletions and exact assignment swaps.
  const polish=[]
  for(let pass=0;pass<(quick?1:3);pass++)for(const scenario of scenarioList)for(const scheme of SCHEMES) {
    let best
    for(const c of retained.values())if(c.p.length===scenario.points.length){const v=evaluate(c.b,c.p,scenario,scheme.id);if(better(v,best))best=v}
    const before=best.score,moves=[]
    for(let k=0;k<(quick?2:14);k++) {
      let next=best,move
      for(let i=0;i<best.b.g.curves.length;i++) {
        const g={...best.b.g,curves:best.b.g.curves.filter((_,j)=>i!==j)},v=evaluate(body(g),best.p,scenario,scheme.id)
        if(better(v,next)){next=v;move={type:'delete',i}}
      }
      for(let i=0;i<best.p.length;i++)for(let j=i+1;j<best.p.length;j++) {
        const p=[...best.p];[p[i],p[j]]=[p[j],p[i]];const v=evaluate(best.b,p,scenario,scheme.id)
        if(better(v,next)){next=v;move={type:'swap',i,j}}
      }
      if(!move)break
      best=next;moves.push(move)
    }
    const id=retain(best,scenario,scheme.id,'polished');if(moves.length)polish.push({pass,scenario:scenario.id,scheme:scheme.id,id,before,after:best.score,moves})
  }
  let maxRelativeError=0,nativeChecks=0,gameRateChecks=0
  const validation=[],rows=[...retained.values()]
  for(const run of runs) {
    const scenario=scenarioList.find(s=>s.id===run.scenario)
    run.ranking=rows.filter(c=>c.p.length===scenario.points.length).map(c=>({id:c.id,score:evaluate(c.b,c.p,scenario,run.scheme).score,length:c.b.geom.length})).sort((a,b)=>b.score-a.score||a.length-b.length)
    run.winner=run.ranking[0].id;run.score=run.ranking[0].score
    for(const v of run.ranking)v.relative=Math.exp(v.score-run.score)
    const ids=new Set([run.naive,run.template,run.extreme,run.winner,...run.ranking.slice(0,7).map(v=>v.id)])
    if(scenario.points.length===7)for(const c of rows)if(c.foundIn.some(f=>f.scenario===run.scenario&&f.scheme===run.scheme&&f.stage.startsWith('control-')))ids.add(c.id)
    for(const id of ids) {
      const c=rows.find(c=>c.id===id),factors=c.p.map(i=>c.b.settlements[run.scheme].factors[i]),fast=scenario.fast(factors),native=scenario.native(factors)
      for(let i=0;i<fast.length;i++) {
        const error=native.channels[i]===0?Math.abs(fast[i]):Math.abs(fast[i]/native.channels[i]-1)
        maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9,`${run.scenario}/${run.scheme}/${id}: ${error}`)
      }
      nativeChecks++
      const metrics=scenario.metrics(fast)
      validation.push({scenario:run.scenario,scheme:run.scheme,id,manaRatio:metrics.mana/scenario.baseline.mana,aetherRatio:metrics.aether/scenario.baseline.aether,rates:Object.fromEntries(Object.entries(native.rates).map(([k,v])=>[k,v.toString()]))})
      if(id===run.winner) {
        const original=scenario.game.nodeEnv;scenario.game.nodeEnv=n=>native.env(n);scenario.game.invalidate('flow')
        for(const k of ['mana','insight','aether']) {
          const error=scenario.game.rate(k).div(native.rates[k]).sub(1).abs().toNumber();maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9);gameRateChecks++
        }
        scenario.game.nodeEnv=original;scenario.game.invalidate('flow')
      }
    }
  }
  const candidates=rows.map(c=>({id:c.id,geometry:c.b.g,permutation:c.p,foundIn:c.foundIn,geometrySha256:c.b.key,
    length:c.b.geom.length,strokes:c.b.geom.strokes,emptyCrossings:c.b.geom.emptyCrossings,
    curves:c.b.geom.curves.map(v=>({...v,path:svgCurve(v)})),
    faces:c.b.geom.faces.filter(f=>f.occupants.length).map(f=>({id:f.id,area:f.area,occupants:f.occupants,path:loopPath(f.outer)+f.holes.map(loopPath).join('')})),
    settlements:Object.fromEntries(SCHEMES.map(s=>[s.id,{...c.b.settlements[s.id],groups:c.b.settlements[s.id].groups.map(g=>({...g,links:undefined,edgeIds:undefined}))}]))}))
  const sourcePaths=['tools/audits/ley-structure-geometry.mjs','tools/audits/ley-structure-rules.mjs','tools/audits/ley-structure-layouts.mjs','tools/audits/ley-structure-profile.mjs','tools/audits/ley-structure-search.mjs','tools/audits/ley-diversity-geometry.mjs','tools/audits/ley-external-profile.mjs','tools/audits/amplifier-endgame-profile.mjs','src/core/economy/game.ts','src/core/graph/solve.ts','src/content/economy/nodes.ts','src/content/economy/balance.ts','src/core/sigil/analyze.ts']
  sourcePaths.push(seedArchivePath)
  const report={date:'2026-10-22',quick,seed,importedSeedCount:imported.length,scope:'Isolated proposed external rules. Legal nonoverlapping whole footprints; finite segments, circular arcs and full circles. The production objective and original array designs are native. Local regularity is part of the quality rules; no whole-layout beauty score, curated winner or global optimum claim.',
    constraints:{7:constraints(7),20:constraints(20)},schemes:SCHEMES,weights:WEIGHTS,rules:RULES,evaluations,geometryEvaluations,rejects,maxAreaError,nativeChecks,gameRateChecks,maxRelativeError,
    seedCounts:Object.fromEntries(Object.entries(pools).map(([k,v])=>[k,v.length])),polish,
    sourceHashes:Object.fromEntries(sourcePaths.map(p=>[p,digest(readFileSync(p))])),scenarios:scenarioList.map(s=>s.summary),runs,candidates,validation,earned:environment.earned,cheat:environment.cheat}
  writeFileSync(resolve(dir,quick?'quick.json.gz':'search.json.gz'),gzipSync(JSON.stringify(report),{level:9}))
  if(!quick)writeFileSync(resolve(dir,'summary.json'),JSON.stringify({...report,candidates:undefined,validation:undefined,earned:undefined,cheat:undefined,polish:undefined,runs:runs.map(r=>({...r,ranking:undefined})),scenarios:scenarioList.map(s=>({id:s.id,name:s.name,slots:s.points.length,generators:s.generators,depth:s.depth,lanes:s.lanes,stats:s.summary.stats}))},null,2)+'\n')
  console.log(JSON.stringify({evaluations,geometryEvaluations,nativeChecks,gameRateChecks,maxRelativeError,maxAreaError,candidates:candidates.length,rejects}))
} finally {await server.close()}
