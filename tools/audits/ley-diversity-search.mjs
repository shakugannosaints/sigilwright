/** Reproduce: node tools/audits/ley-diversity-search.mjs [output-directory]
 * Searches real production only. No visual score or symmetry preference in the
 * optimiser. Equality is resolved by lower drawing cost, then first discovery. */
import {createServer} from 'vite'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {gzipSync,gunzipSync} from 'node:zlib'
import {profiles} from './ley-diversity-profile.mjs'
import {geometry,cost,RADIUS,EPS,BUDGET,loopPath} from './ley-diversity-geometry.mjs'
import {LAWS,SCHEMES,lawFacts,settle} from './ley-diversity-rules.mjs'
import {seeds,template,mutate} from './ley-diversity-layouts.mjs'
const refineExisting=process.argv.includes('--refine-existing')
const dir=resolve(process.argv.slice(2).find(x=>!x.startsWith('--'))??'docs/reviews/2026-10-22/ley-diversity')
mkdirSync(dir,{recursive:true})
const rng=seed=>{let x=seed;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296}}
const digest=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:JSON.stringify(x)).digest('hex')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-diversity/search-vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
const seed=0x22dc120f,searchRng=rng(seed),pool=seeds(searchRng),identity=Array.from({length:20},(_,i)=>i)
let evaluations=0,geometryEvaluations=0,invalidAreas=0,maxAreaError=0
const bodyCache=new WeakMap(),keys=new Map(),archive=new Map(),runs=[]
function body(g) {
  if(bodyCache.has(g))return bodyCache.get(g)
  const key=JSON.stringify([g.sites,g.curves]),hash=digest(key),cached=keys.get(hash)
  if(cached){bodyCache.set(g,cached);return cached}
  const geom=geometry(g),facts=lawFacts(g,geom),settlements=Object.fromEntries(SCHEMES.map(s=>[s.id,settle(facts,geom,s.id)]))
  geometryEvaluations++;const error=Math.abs(geom.totalArea-Math.PI);maxAreaError=Math.max(maxAreaError,error)
  if(error>1e-7)invalidAreas++
  assert.ok(error<1e-7,`Arrangement area partition ${error}`)
  for(const node of geom.nodes)if(node.valid&&!node.cut) {
    assert.ok(node.face!==undefined,'Uncut usable footprint must belong to a real face')
    assert.ok(geom.faces[node.face].area>=Math.PI*(RADIUS-EPS)**2-1e-8,'Occupied face cannot be smaller than its proven interior disk')
  }
  const b={g,key:hash,geom,facts,settlements};bodyCache.set(g,b);keys.set(hash,b)
  if(keys.size>650)keys.delete(keys.keys().next().value)
  return b
}
const better=(a,b)=>!b||a.score>b.score+1e-11||(Math.abs(a.score-b.score)<=1e-11&&a.b.geom.budget<b.b.geom.budget)
const getFactors=(candidate,scheme)=>candidate.permutation.map(i=>candidate.b.settlements[scheme].factors[i])
function evaluate(b,permutation,scenario,scheme) {
  evaluations++
  const factors=permutation.map(i=>b.settlements[scheme].factors[i]),channels=scenario.fast(factors)
  const score=scenario.objective(channels)
  assert.ok(Number.isFinite(score),`${scenario.id} nonfinite score`)
  return {b,permutation,score,channels}
}
function retain(c,scenario,scheme,stage) {
  const key=`${c.b.key}/${c.permutation.join(',')}`,previous=archive.get(key)
  if(previous){previous.foundIn.push({scenario:scenario.id,scheme,stage});return previous}
  const row={id:`d${archive.size+1}`,b:c.b,permutation:[...c.permutation],foundIn:[{scenario:scenario.id,scheme,stage}]}
  archive.set(key,row);return row
}
try {
  const environment=await profiles(server),{scenarios}=environment
  let priorSearch
  if(refineExisting) {
    priorSearch=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))).toString())
    // Resume only the deterministic local finishing stage. Geometry, rules,
    // source fixtures, and template search inputs must still match exactly.
    for(const [path,hash]of Object.entries(priorSearch.sourceHashes))if(!path.endsWith('ley-diversity-search.mjs'))
      assert.equal(digest(readFileSync(path)),hash,`Cannot polish stale detector/input: ${path}`)
    for(const c of priorSearch.candidates)archive.set(`${c.geometrySha256}/${c.permutation.join(',')}`,
      {id:c.id,b:body(c.geometry),permutation:c.permutation,foundIn:c.foundIn})
    evaluations=priorSearch.evaluations;geometryEvaluations+=priorSearch.geometryEvaluations
    maxAreaError=Math.max(maxAreaError,priorSearch.areaPartition.maxAreaError)
    runs.push(...priorSearch.runs)
  } else for(const g of pool)body(g)
  if(!refineExisting)for(const [si,scenario]of scenarios.entries())for(const [ri,scheme]of SCHEMES.entries()) {
    const random=rng(seed+si*1009+ri*7001),start=evaluations,initial=pool.map(g=>evaluate(body(g),identity,scenario,scheme.id))
    const ranked=[...initial].sort((a,b)=>b.score-a.score||a.b.geom.budget-b.b.geom.budget)
    const familyLeaders=new Map()
    const consider=c=>{const old=familyLeaders.get(c.b.g.family);if(better(c,old))familyLeaders.set(c.b.g.family,c)}
    initial.forEach(consider)
    const naive=evaluate(body(template({type:'ring',R:RADIUS/Math.sin(Math.PI/20),mode:'walls',spokes:null})),identity,scenario,scheme.id)
    const naiveId=retain(naive,scenario,scheme.id,'naive').id
    let best=ranked[0]
    const starters=[...ranked.slice(0,2),...familyLeaders.values()].sort((a,b)=>b.score-a.score).slice(0,15)
    for(const starter of starters) {
      let c=starter
      for(let step=0;step<240;step++) {
        const p=[...c.permutation],i=Math.floor(random()*20),j=Math.floor(random()*20);[p[i],p[j]]=[p[j],p[i]]
        const v=evaluate(c.b,p,scenario,scheme.id)
        if(better(v,c)){c=v;consider(c);if(better(c,best))best=c}
      }
    }
    const optimizedId=retain(best,scenario,scheme.id,'optimized').id
    const restarts=[best,...familyLeaders.values()].sort((a,b)=>b.score-a.score)
    const seenBodies=new Set(),selected=[]
    for(const c of restarts)if(!seenBodies.has(c.b.key)){seenBodies.add(c.b.key);selected.push(c);if(selected.length>=12)break}
    for(const starter of selected) {
      let c=starter
      for(let step=0;step<850;step++) {
        let b=c.b,p=[...c.permutation]
        if(random()<.67){const i=Math.floor(random()*20),j=Math.floor(random()*20);[p[i],p[j]]=[p[j],p[i]]}
        else b=body(mutate(c.b.g,random))
        const v=evaluate(b,p,scenario,scheme.id),temperature=.0015*(1-step/850)
        if(better(v,c)||(temperature>0&&random()<Math.exp((v.score-c.score)/temperature)))c=v
        consider(v)
        if(better(v,best))best=v
      }
    }
    const extremeId=retain(best,scenario,scheme.id,'extreme').id
    for(const c of familyLeaders.values())retain(c,scenario,scheme.id,'family')
    runs.push({scenario:scenario.id,scheme:scheme.id,naive:naiveId,optimized:optimizedId,extreme:extremeId,
      evaluations:evaluations-start,restarts:selected.length,score:best.score})
    console.log(`${scenario.id}/${scheme.id}: ${evaluations-start} evaluations; best x${Math.exp(best.score).toFixed(3)}; ${best.b.g.family}; ${best.b.geom.budget}/18 cost; ${best.b.geom.overlaps} overlaps`)
  }
  const beforePolishEvaluations=evaluations,beforePolishGeometry=geometryEvaluations,finishing=[]
  // Exact single-boundary deletions and pairwise assignment swaps finish the
  // bounded random search. These are production/resource improvements, never
  // visual cleanup. Preserve the original stage candidates in the archive.
  for(let pass=0;pass<8;pass++) {
    let changed=false
    const donors=[...archive.values()]
    for(const scenario of scenarios)for(const scheme of SCHEMES) {
      let best
      for(const c of donors){const v=evaluate(c.b,c.permutation,scenario,scheme.id);if(better(v,best))best=v}
      const initial=best.score,initialBudget=best.b.geom.budget,moves=[]
      for(let round=0;round<40;round++) {
        let next=best,move
        for(let i=0;i<best.b.g.curves.length;i++) {
          const g={...best.b.g,curves:best.b.g.curves.filter((_,j)=>j!==i)};delete g.spec
          const v=evaluate(body(g),best.permutation,scenario,scheme.id)
          if(better(v,next)){next=v;move={type:'delete-curve',index:i}}
        }
        for(let i=0;i<20;i++)for(let j=i+1;j<20;j++) {
          const p=[...best.permutation];[p[i],p[j]]=[p[j],p[i]]
          const v=evaluate(best.b,p,scenario,scheme.id)
          if(better(v,next)){next=v;move={type:'swap-assignment',i,j}}
        }
        if(!move)break
        moves.push({...move,outputRelative:Math.exp(next.score-best.score),budget:next.b.geom.budget});best=next
      }
      if(moves.length) {
        changed=true
        const c=retain(best,scenario,scheme.id,'polished')
        finishing.push({pass,scenario:scenario.id,scheme:scheme.id,candidate:c.id,initialScore:initial,finalScore:best.score,initialBudget,finalBudget:best.b.geom.budget,moves})
      }
    }
    if(!changed)break
  }
  // Re-rank every retained geometry AND assignment in every setting. This
  // removes donor-search luck from the reported winners and near-optimal pool.
  const rows=[...archive.values()],matrix=[]
  for(const scenario of scenarios)for(const scheme of SCHEMES) {
    const ranking=rows.map(c=>({candidate:c.id,...evaluate(c.b,c.permutation,scenario,scheme.id)})).sort((a,b)=>b.score-a.score||a.b.geom.budget-b.b.geom.budget)
    const run=runs.find(r=>r.scenario===scenario.id&&r.scheme===scheme.id)
    run.crossWinner=ranking[0].candidate;run.crossScore=ranking[0].score
    run.ranking=ranking.map(c=>({candidate:c.candidate,score:c.score,ratioToBest:Math.exp(c.score-ranking[0].score)}))
    for(const c of ranking)matrix.push({scenario:scenario.id,scheme:scheme.id,candidate:c.candidate,score:c.score})
  }
  let maxRelativeError=0,nativeChecks=0,gameRateChecks=0
  const validation=[]
  for(const run of runs) {
    const scenario=scenarios.find(s=>s.id===run.scenario),ids=new Set([run.naive,run.optimized,run.extreme,run.crossWinner,...run.ranking.slice(0,6).map(r=>r.candidate)])
    for(const id of ids) {
      const c=rows.find(c=>c.id===id),factors=getFactors(c,run.scheme),fast=scenario.fast(factors),native=scenario.native(factors)
      for(let i=0;i<fast.length;i++) {
        const actual=native.channels[i],error=actual===0?Math.abs(fast[i]):Math.abs(fast[i]/actual-1)
        maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9,`${run.scenario}/${run.scheme}/${id} native mismatch ${error}`)
      }
      nativeChecks++
      const metrics=scenario.metrics(fast)
      validation.push({scenario:run.scenario,scheme:run.scheme,candidate:id,score:scenario.objective(fast),manaRatio:metrics.mana/scenario.baseline.mana,aetherRatio:metrics.aether/scenario.baseline.aether,
        rates:Object.fromEntries(Object.entries(native.rates).map(([k,v])=>[k,v.toString()]))})
      if(id===run.crossWinner) {
        const original=scenario.game.nodeEnv
        scenario.game.nodeEnv=n=>native.env(n);scenario.game.invalidate('flow')
        for(const currency of ['mana','insight','aether']) {
          const error=scenario.game.rate(currency).div(native.rates[currency]).sub(1).abs().toNumber()
          maxRelativeError=Math.max(maxRelativeError,error);assert.ok(error<1e-9);gameRateChecks++
        }
        scenario.game.nodeEnv=original;scenario.game.invalidate('flow')
      }
    }
  }
  const candidates=rows.map(c=>{
    const g=c.b.geom,facts=c.b.facts
    return {id:c.id,geometry:c.b.g,permutation:c.permutation,foundIn:c.foundIn,budget:g.budget,overlaps:g.overlaps,valid:g.valid.filter(Boolean).length,
      geometrySha256:c.b.key,
      facts:{proofs:facts.proofs,groups:facts.groups,supported:facts.supported},
      nodes:g.nodes.map(n=>({valid:n.valid,overlap:n.overlap,cut:n.cut,face:n.face,contacts:n.contacts})),
      faces:g.faces.filter(f=>f.occupants.length).map(f=>({id:f.id,area:f.area,holes:f.holes.length,occupants:f.occupants,boundaries:f.boundaries,path:loopPath(f.outer)+f.holes.map(loopPath).join('')})),
      settlements:Object.fromEntries(SCHEMES.map(s=>[s.id,{factors:c.b.settlements[s.id].factors,values:c.b.settlements[s.id].values}]))}
  })
  const sources=['tools/audits/ley-diversity-geometry.mjs','tools/audits/ley-diversity-rules.mjs','tools/audits/ley-diversity-layouts.mjs',
    'tools/audits/ley-diversity-profile.mjs','tools/audits/ley-diversity-search.mjs','src/content/economy/nodes.ts','src/core/graph/types.ts','src/core/ley/ley.ts','src/content/testing/productionPresets.ts']
  const report={date:'2026-10-22',seed,scope:'Synthetic full-strength exterior laws. Research-complete cheat gifts and an earned endgame investment profile; 20 positions, straight line costs1/full circle costs2, total18. Internal designs fixed. Real generation, capacity, following, depth attenuation, sinks and parallel depth histories. No game source/save changed. Search objective is real production, tie breaks only lower drawing cost. Bounded multi-start search, not a global optimum proof or a new paid campaign.',
    radius:RADIUS,tolerance:EPS,budget:BUDGET,laws:LAWS,schemes:SCHEMES,evaluations,geometryEvaluations,seedTemplates:pool.length,
    areaPartition:{invalidAreas,maxAreaError},nativeChecks,gameRateChecks,maxRelativeError,
    finishing:{productionEvaluations:evaluations-beforePolishEvaluations,geometryComputations:geometryEvaluations-beforePolishGeometry,passLimit:8,localMoveLimit:40,records:finishing,
      resumedFrom:priorSearch?{evaluations:priorSearch.evaluations,geometryEvaluations:priorSearch.geometryEvaluations,sourceHashes:priorSearch.sourceHashes}:undefined},
    sourceHashes:Object.fromEntries(sources.map(p=>[p,digest(readFileSync(p))])),
    cheat:environment.cheat,earned:environment.earned,scenarios:scenarios.map(s=>s.summary),runs,candidates,validation}
  writeFileSync(resolve(dir,'search.json.gz'),gzipSync(JSON.stringify(report),{level:9}))
  writeFileSync(resolve(dir,'summary.json'),JSON.stringify({...report,candidates:undefined,validation:undefined,earned:undefined,cheat:undefined,
    runs:report.runs.map(r=>({...r,ranking:undefined})),scenarios:report.scenarios.map(s=>({id:s.id,name:s.name,basis:s.basis,generators:s.generators,lanes:s.lanes,depth:s.depth,objective:s.objective,stats:s.stats}))},null,2)+'\n')
  writeFileSync(resolve(dir,'fixture.json'),JSON.stringify({designs:environment.designs},null,2)+'\n')
  console.log(JSON.stringify({evaluations,geometryEvaluations,candidates:candidates.length,nativeChecks,gameRateChecks,maxRelativeError,maxAreaError},null,2))
}finally{await server.close()}
