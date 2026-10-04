import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {simulationLoader} from 'file:///D:/games/sigilwright/tools/simulator/loader.mjs'
const out='F:/temp/codex/sigilwright-v3/law-target-phase-probe'
mkdirSync(out,{recursive:true})
const hash=b=>createHash('sha256').update(b).digest('hex')
const inputs=[
 ['middle','F:/temp/codex/sigilwright-v3/training-k/v3-cadence-training-k-ward5-middle.txt','F:/temp/codex/sigilwright-v3/training-k/manual-middle-prices.json'],
 ['late','F:/temp/codex/sigilwright-v3/training-k/v3-cadence-training-k-ward5-late.txt','F:/temp/codex/sigilwright-v3/training-l/price-prefix.json'],
 ['continuation','F:/temp/codex/sigilwright-v3/training-l/v3-cadence-training-l-checkpoint.txt','F:/temp/codex/sigilwright-v3/training-l/v3-cadence-training-l-price-map.json']
]
// Capture observed bytes once. These copies are diagnostic inputs, never a new save.
for(const [label,save,prices] of inputs){copyFileSync(save,`${out}/${label}.txt`);copyFileSync(prices,`${out}/${label}-prices.json`)}
const server=await simulationLoader()
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
 const {deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
 const {Decimal}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
 const original=Game.prototype.researchCost
 let map
 Game.prototype.researchCost=function(id){
   if(!/^r\.(course|album)\./.test(id))return original.call(this,id)
   const row=map[id]?.[this.researchLevel(id)]
   if(!row)throw Error(`Missing observed price ${id}:${this.researchLevel(id)}`)
   return Object.fromEntries(Object.entries(row).map(([id,n])=>[id,new Decimal(n)]))
 }
 const economic=g=>JSON.stringify({upgrades:g.state.upgrades,research:g.state.research,researchLv:g.state.researchLv,
    time:g.state.life.playTime,res:Object.fromEntries(Object.entries(g.state.res).map(([id,n])=>[id,n.toString()]))})
 const rows=[]
 for(const [label]of inputs){
   const bytes=readFileSync(`${out}/${label}.txt`),priceBytes=readFileSync(`${out}/${label}-prices.json`)
   map=JSON.parse(priceBytes)
   const root=new Game(deserialize(bytes.toString('utf8'))),baseline=economic(root),goal=root.activeGoal()
   if(goal?.kind!=='research'||!root.researchReady(goal.id))throw Error(`No actual research goal ${label}`)
   const cost=root.researchCost(goal.id),ordinary=Object.fromEntries(Object.entries(cost).filter(([id])=>id!=='aether'))
   if(Object.keys(ordinary).length!==1)throw Error('This independent check covers one ordinary resource plus aether')
   const supply=Object.entries(root.state.supplyPlans).filter(([,p])=>root.supplyPlanValid(p))
   const peaks=Object.fromEntries(Object.keys(cost).map(id=>[id,supply.reduce((best,[,p])=>best.max(root.supplyRates(p)[id]??0),new Decimal(0))]))
   const missing=id=>cost[id].sub(root.state.res[id]??0).max(0)
   const independent=Object.fromEntries(Object.keys(cost).map(id=>[id,missing(id).eq(0)?new Decimal(0):peaks[id].gt(0)?missing(id).div(peaks[id]):new Decimal(Infinity)]))
   const phases=[]
   for(const [currency,p]of supply){
     const state=root.economicSnapshot();state.blueprint=p.blueprint;state.ley=p.ley
     const g=new Game(state),before=economic(g),rates=g.produce
     const aether=missing('aether').div(g.rate('aether').max('1e-300'))
     const regular=Object.entries(ordinary).reduce((eta,[id])=>eta.max(missing(id).div(g.rate(id).max('1e-300'))),new Decimal(0))
     const plannedA=g.goalFunding({aether:cost.aether}).eta,plannedO=g.goalFunding(ordinary).eta
     const expectedA=independent.aether,expectedO=independent[Object.keys(ordinary)[0]]
     const relative=(a,b)=>a.eq(b)?0:a.sub(b).abs().div(b.max(1)).toNumber()
     const error=Math.max(relative(plannedA,expectedA),relative(plannedO,expectedO))
     if(error>1e-8||economic(g)!==before)throw Error(`Financial or mutation mismatch ${label}/${currency}`)
     phases.push({currency,rates:Object.fromEntries(Object.entries(rates).map(([id,n])=>[id,n.toString()])),
       currentOnly:{aether:aether.toString(),ordinary:regular.toString(),target:aether.gt(regular)?'u.law.aether':'u.law.force'},
       savedPlans:{aether:plannedA.toString(),ordinary:plannedO.toString(),target:plannedA.gt(plannedO)?'u.law.aether':'u.law.force'},independentRelativeError:error})
   }
   if(economic(root)!==baseline)throw Error('Changed immutable diagnostic economics')
   rows.push({label,hours:root.state.life.playTime/3600,goal:goal.id,level:root.researchLevel(goal.id),
     cost:Object.fromEntries(Object.entries(cost).map(([id,n])=>[id,n.toString()])),
     inputSha256:hash(bytes),priceSha256:hash(priceBytes),phases,
     currentChoices:[...new Set(phases.map(p=>p.currentOnly.target))],plannedChoices:[...new Set(phases.map(p=>p.savedPlans.target))]})
   console.log(JSON.stringify({label,hours:root.state.life.playTime/3600,currentChoices:rows.at(-1).currentChoices,plannedChoices:rows.at(-1).plannedChoices}))
 }
 writeFileSync(`${out}/audit.json`,JSON.stringify({boundary:'Analytic funding choice on immutable actual training states. No currency awards, reset, clock advance or strategy purchase. Finite saved configurations only; not global optimality or campaign acceptance.',rows},null,2))
}finally{await server.close()}
