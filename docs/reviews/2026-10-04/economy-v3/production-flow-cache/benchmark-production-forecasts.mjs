import {simulationLoader} from 'file:///D:/games/sigilwright/tools/simulator/loader.mjs'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const hash=b=>createHash('sha256').update(b).digest('hex'),file='F:/temp/codex/sigilwright-v3/vi-entry-l/start.txt',bytes=readFileSync(file)
const server=await simulationLoader()
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game,designP}=await server.ssrLoadModule('/src/core/economy/game.ts'),{deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
 const original=Game.prototype.productionShape,tuple=r=>Object.fromEntries(Object.entries(r).map(([id,v])=>[id,v.toString()]))
 const sourceHashes=Object.fromEntries(['src/core','src/content','tools/simulator'].flatMap(root=>readdirSync(root,{recursive:true}).filter(p=>/\.(ts|mjs)$/.test(p)&&p!=='report.mjs').map(p=>`${root}/${p.replaceAll('\\','/')}`)).map(p=>[p,hash(readFileSync(p))]))
 function run(full){
  Game.prototype.productionShape=full?function(id){const a=this.analysisFor(id);return a&&{...a,quality:designP(a)}}:original
  const g=new Game(deserialize(bytes.toString('utf8'))),held=tuple(g.state.res),levels=JSON.stringify(g.state.upgrades),clock=g.state.life.playTime
  void g.produce
  const plans=Object.values(g.state.supplyPlans),ids=['u.condense','u.capacity','u.ink','u.crown.force','u.law.force']
  const rounds=[],outputs=[]
  for(let round=0;round<6;round++){
   g.invalidate();const start=performance.now()
   outputs.push([tuple(g.produce),...plans.map(p=>tuple(g.supplyRates(p))),...ids.map(id=>tuple(g.investmentRates(id)))])
   rounds.push((performance.now()-start)/1000)
  }
  if(JSON.stringify(held)!==JSON.stringify(tuple(g.state.res))||levels!==JSON.stringify(g.state.upgrades)||clock!==g.state.life.playTime)throw Error('Read-only benchmark mutated campaign')
  return{rounds,outputs,plans:plans.length,investmentCases:ids,clock}
 }
 const compact=run(false),full=run(true)
 Game.prototype.productionShape=original
 const exact=JSON.stringify(compact.outputs)===JSON.stringify(full.outputs)
 const median=r=>[...r].sort((a,b)=>a-b)[Math.floor(r.length/2)]
 const proof={boundary:'Read-only actual VI-entry repeated delivery, eight saved supply plans and five investment forecasts. Full mode deliberately routes every production lookup through full name recognition as the former flow path did. Both use current fixed logic and the same process; this is a bounded path benchmark, not a full-game speedup or a replacement for campaign regression.',file,sha256:hash(bytes),sourceHashes,exact,rounds:6,
  compact:{...compact,medianSeconds:median(compact.rounds)},full:{...full,medianSeconds:median(full.rounds)}}
 writeFileSync('F:/temp/codex/sigilwright-v3/production-forecast-benchmark.json',JSON.stringify(proof,null,2)+'\n')
 console.log(JSON.stringify({exact,compact:compact.rounds,full:full.rounds,medians:[proof.compact.medianSeconds,proof.full.medianSeconds],plans:plansCount(compact)}))
 if(!exact)process.exitCode=1
}finally{await server.close()}
function plansCount(r){return r.plans}
