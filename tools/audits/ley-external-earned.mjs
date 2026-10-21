/** Re-rank the retained geometry pool with actual paid endgame investments. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {endgameProfile} from './amplifier-endgame-profile.mjs'
const dir=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-external')
const report=JSON.parse(readFileSync(resolve(dir,'search.json'),'utf8'))
const fixture=JSON.parse(readFileSync(resolve(dir,'fixture.json'),'utf8'))
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-external/earned-vite',
  optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {game,summary}=await endgameProfile(server,process.cwd())
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {BAL}=await server.ssrLoadModule('/src/content/economy/balance.ts')
  const {solveBlueprint}=await server.ssrLoadModule('/src/core/graph/solve.ts')
  game.state.designs=fixture.designs
  game.state.blueprint=fixture.blueprint
  // Geometry and trial factors stay exactly the same. Only paid investments and
  // reset history come from the earned checkpoint; all ley names are collected
  // as in the primary cheat fixture so the per-node structural factors match.
  for(const n of R.leyNamed.all())game.state.flags[`ley.${n.id}`]=1
  game.state.ley={pos:Object.fromEntries(fixture.points.map(p=>[p.id,{x:p.x,y:p.y}])),lines:[]}
  game.invalidate()
  assert.equal(game.slotsMax(),20)
  assert.equal(game.leyCtx().maxLines,18)
  assert.equal(game.leyCtx().tol,report.profile.oldTolerance)
  for(const[k,v]of Object.entries(report.profile.oldTuning))assert.ok(Math.abs(game.leyCtx().tune(k,BAL.ch5.rules[k.split('.')[1]])-v)<1e-10)
  const blueprint=game.state.blueprint,active=game.activeSigilNodes()
  const base=new Map(blueprint.nodes.map(n=>[n.id,game.nodeEnv(n)]))
  const points=game.leyPoints()
  assert.deepEqual(points.map(p=>[p.id,p.gen]),fixture.points.map(p=>[p.id,p.gen]))
  function environment(n,c){
    const b=base.get(n.id),p=points.find(p=>p.id===n.id)
    if(!p)return b
    const f=report.profiles.find(p=>p.id===c.profile).external?c.external.factors[p.id]:{gen:1,m:1,T:1}
    return p.gen?{...b,ley:c.oldMultipliers[p.id]*f.gen}:{...b,analysis:{...b.analysis,m:b.analysis.m*c.oldMultipliers[p.id]*f.m,T:b.analysis.T*f.T}}
  }
  function measure(c){
    const flow=solveBlueprint(blueprint,{type:id=>R.nodes.get(id),env:n=>environment(n,c),active:n=>!R.nodes.get(n.type)?.usesSlot||active.has(n.id)})
    const rates={}
    for(const[k,v]of Object.entries(flow.produce)){
      const id=k==='insight.aether'?'insight':k
      rates[id]=(rates[id]??new game.state.res.mana.constructor(0)).add(game.produceUnit(k).mul(v))
    }
    return rates
  }
  const baseline=measure(report.finalists.find(c=>c.id===report.winners['existing/naive']))
  const candidates=report.finalists.map(c=>{
    const rates=measure(c),mana=rates.mana.div(baseline.mana).toNumber(),aether=rates.aether.div(baseline.aether).toNumber()
    return{id:c.id,profile:c.profile,family:c.family,manaRatio:mana,aetherRatio:aether,balancedRatio:Math.sqrt(mana*aether),
      faceNodes:c.external.faceNodes,overlaps:c.external.overlaps,rates:Object.fromEntries(Object.entries(rates).map(([k,v])=>[k,v.toString()]))}
  })
  const winners=[]
  for(const p of report.profiles)for(const objective of['balanced','mana','aether']){
    const key=`${objective}Ratio`,best=candidates.filter(c=>c.profile===p.id).sort((a,b)=>b[key]-a[key])[0]
    winners.push({...best,objective})
  }
  // Validate the winners again through actual Game.rate and its flow cache,
  // after injecting only the trial per-node environment into this isolated game.
  let maxRelativeError=0
  for(const w of winners.filter(w=>w.objective==='balanced')){
    const c=report.finalists.find(c=>c.id===w.id)
    game.nodeEnv=n=>environment(n,c)
    game.invalidate('flow')
    for(const k of['mana','insight','aether']){
      const err=game.rate(k).div(w.rates[k]).sub(1).abs().toNumber()
      maxRelativeError=Math.max(maxRelativeError,err);assert.ok(err<1e-9)
    }
  }
  const result={scope:'Retained-pool native re-ranking, not a new geometry search or a paid playthrough. Same 20 cheat designs/roles and same fixed blueprint. All current research/bounded upgrades from the previous earned endgame fixture; actual paid unlimited upgrade levels and reset history retained. All ley names collected to match the primary trial.',
    source:summary.source,sourceSha256:summary.sourceSha256,upgrades:summary.upgrades,
    stats:Object.fromEntries(['output.mul','ampT.mul','fire.mul','earth.mul','water.mul','wind.mul','aether.mul','amp.follow','amp.chain','k'].map(k=>[k,game.stats.getD(k).toString()])),
    baseline:Object.fromEntries(Object.entries(baseline).map(([k,v])=>[k,v.toString()])),
    evaluatedCandidates:candidates.length,gameRateCrossChecks:15,maxRelativeError,winners,candidates}
  writeFileSync(resolve(dir,'earned.json'),JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({evaluatedCandidates:result.evaluatedCandidates,gameRateCrossChecks:15,maxRelativeError,
    winners:winners.filter(w=>w.objective==='balanced').map(({rates,...w})=>w)},null,2))
}finally{await server.close()}
