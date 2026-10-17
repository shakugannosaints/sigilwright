/** Reconstruct actual paid checkpoint drawings; choose one native configuration
 * per currency and then freeze it for both paint counterparts. */
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {simulationLoader} from '../simulator/loader.mjs'
const origin=resolve(process.argv[2]),states=resolve(process.argv[3]),out=resolve(process.argv[4])
const labels=(process.argv.find(a=>a.startsWith('--labels='))?.slice(9)??'just-sub,chapter3-end,first-unity-funding,ward5,ward6,work2,work4,graduated').split(',')
mkdirSync(out,{recursive:true})
const bytes=readFileSync(origin),source=JSON.parse((origin.endsWith('.gz')?gunzipSync(bytes):bytes).toString())
const server=await simulationLoader({paintDetails:'summary',cacheDir:join(out,'.vite')})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const checkpoints=[]
  for(const label of labels){
    const prior=source.checkpoints.find(c=>c.label===label)
    assert(prior,'Missing paid checkpoint '+label)
    const file=join(states,label+'.txt.gz'),state=deserialize(gunzipSync(readFileSync(file)).toString()),g=new Game(state)
    const fire=state.blueprint.nodes.find(n=>/^s\d+$/.test(n.id))?.design
    const amp=state.blueprint.nodes.find(n=>n.id.startsWith('amp'))?.design
    const aether=[...source.events].reverse().find(e=>e.kind==='drawing-change'&&e.t<=prior.t&&state.designs[e.sources?.aether])?.sources.aether
    assert(fire&&amp&&aether,'Missing paid source roles '+label)
    const rates={},pairedProofs={},allocation={}
    for(const currency of ['mana','insight','aether']){
      const install=count=>{
        const nodes=[],links=[],active=[]
        const add=(id,type,design)=>{nodes.push({id,type,design,x:nodes.length*160,y:0,...(type==='sigil'?{cfg:{combined:1}}:{})});if(type==='sigil')active.push(id)}
        const wire=(from,to)=>links.push({id:'l'+links.length,from,fromPort:'out',to,toPort:'in'})
        for(let i=0;i<count;i++)add('s'+i,'sigil',currency==='aether'?aether:fire)
        let tail='s0'
        if(count>1){add('merge','merger');for(let i=0;i<count;i++)wire('s'+i,'merge');tail='merge'}
        for(let i=count;i<Math.min(g.slotsMax(),count+g.stats.get('amp.chain'));i++){add('amp'+i,'sigil',amp);wire(tail,'amp'+i);tail='amp'+i}
        if(currency!=='aether'){add('sink',currency==='mana'?'condenser':'altar');wire(tail,'sink')}
        g.setBlueprint({nodes,links})
        if(g.hasResearch('r.ley'))g.setLey({pos:Object.fromEntries(active.map((id,i)=>[id,{x:(i%3-1)*.6,y:0}])),lines:[{id:'line',a:{x:-.6,y:0},b:{x:.6,y:0}}]})
        return g.rate(currency)
      }
      let best={count:1,rate:new Decimal(-1)}
      for(let count=1;count<=g.slotsMax();count++){const rate=install(count);if(rate.gt(best.rate))best={count,rate}}
      const rate=install(best.count),independent=independentProduction(g)[currency]
      assert(calibrationRelativeError(rate,independent)<=1e-9,'Native delivery '+label+'/'+currency)
      rates[currency]=rate.toString();pairedProofs[currency]=pairedBlueprintProof(g);allocation[currency]=best.count
      pairedProofs[currency].designIds=Object.fromEntries(g.state.blueprint.nodes.flatMap((n,i)=>n.design?[[pairedProofs[currency].blueprint.nodes[i].design,n.design]]:[]))
    }
    checkpoints.push({...prior,referenceRates:prior.rates,rates,pairedProofs,allocation})
    copyFileSync(file,join(out,label+'.txt.gz'))
    console.log(JSON.stringify({label,rates,allocation}))
  }
  writeFileSync(join(out,'prepared.json'),JSON.stringify({origin,originSHA256:createHash('sha256').update(bytes).digest('hex'),
    source:'Legitimately paid ordinary campaign checkpoints; no state or future rights granted. A single configuration is selected on the colored state, then frozen for both counterparts.',
    checkpoints,costs:source.costs??{},events:source.events.filter(e=>['color-goal','paint-purchase'].includes(e.kind))},null,2)+'\n')
}finally{await server.close()}
