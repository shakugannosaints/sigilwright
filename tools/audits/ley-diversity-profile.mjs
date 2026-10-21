/** Native, isolated production scenarios. Gifts are fixed; only exterior geometry
 * and assignment of existing facilities to positions are search variables. */
import assert from 'node:assert/strict'
import {cheatProfile} from './ley-external-profile.mjs'
import {endgameProfile} from './amplifier-endgame-profile.mjs'

export async function profiles(server) {
  const cheat=await cheatProfile(server)
  const {game:earned,summary:earnedSummary}=await endgameProfile(server,process.cwd())
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {solveBlueprint}=await server.ssrLoadModule('/src/core/graph/solve.ts')
  const {generatorRates}=await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const {R,ELEMENTS,serialize,deserialize}=cheat
  const gifts=cheat.blueprint.nodes.filter(n=>n.id.startsWith('gp-source-')).filter((_,i)=>i%2===0).map(n=>n.design)
  const ampDesign=cheat.blueprint.nodes.find(n=>n.id==='gp-amp-1').design
  const definitions=[
    {id:'cheat-balanced',name:'作弊码配置 · 综合产出',basis:'cheat',generators:10,lanes:1,depth:10,objective:'balanced'},
    {id:'cheat-mana',name:'作弊码配置 · 魔力优先',basis:'cheat',generators:10,lanes:1,depth:10,objective:'mana'},
    {id:'cheat-aether',name:'作弊码配置 · 以太优先',basis:'cheat',generators:10,lanes:1,depth:10,objective:'aether'},
    {id:'end-balanced',name:'终局投资 · 综合产出',basis:'earned',generators:10,lanes:1,depth:10,objective:'balanced'},
    {id:'end-mana',name:'终局投资 · 魔力优先',basis:'earned',generators:10,lanes:1,depth:10,objective:'mana'},
    {id:'end-short',name:'终局投资 · 多源短链',basis:'earned',generators:16,lanes:1,depth:4,objective:'balanced'},
    {id:'end-parallel',name:'终局投资 · 三路并行',basis:'earned',generators:14,lanes:3,depth:2,objective:'balanced'},
    {id:'end-aether',name:'终局投资 · 以太优先',basis:'earned',generators:10,lanes:1,depth:10,objective:'aether'},
  ]
  const scenarios=[]
  for(const def of definitions) {
    const game=new Game(deserialize(serialize((def.basis==='cheat'?cheat.game:earned).state)))
    game.state.designs=structuredClone(cheat.game.state.designs)
    const nodes=[],links=[],sourceIds=[],chains=[]
    const link=(from,to)=>links.push({id:`link${links.length}`,from,fromPort:'out',to,toPort:'in'})
    for(let lane=0;lane<def.lanes;lane++)nodes.push({id:`merge${lane}`,type:'merger',x:400,y:lane*180})
    for(let i=0;i<def.generators;i++) {
      const id=`src${i}`;sourceIds.push(id)
      nodes.push({id,type:'sigil',x:0,y:i*100,design:gifts[Math.floor(i*5/def.generators)],cfg:{combined:1}})
      link(id,`merge${i%def.lanes}`)
    }
    for(let lane=0;lane<def.lanes;lane++) {
      const chain=[];let previous=`merge${lane}`
      for(let depth=0;depth<def.depth;depth++) {
        const id=`amp${lane}-${depth}`;chain.push(id)
        nodes.push({id,type:'sigil',x:600+depth*150,y:lane*180,design:ampDesign});link(previous,id);previous=id
      }
      chains.push(chain)
    }
    nodes.push({id:'audit-output',type:'merger',x:2300,y:0})
    for(let lane=0;lane<def.lanes;lane++)link(chains[lane].at(-1),'audit-output')
    const sinkNodes=cheat.blueprint.nodes.filter(n=>['gp-split','gp-mana','gp-insight'].includes(n.id)||n.id.startsWith('gp-fusion-'))
    nodes.push(...structuredClone(sinkNodes));link('audit-output','gp-split')
    links.push(...structuredClone(cheat.blueprint.links.filter(l=>l.from==='gp-split')))
    game.state.blueprint={nodes,links};game.state.ley={pos:{},lines:[]};game.invalidate()
    assert.equal(game.leyPoints().length,20)
    assert.equal(game.slotsMax(),20)
    assert.ok(def.depth<=game.stats.get('amp.chain'))
    const points=game.leyPoints(),base=new Map(nodes.map(n=>[n.id,game.nodeEnv(n)])),active=game.activeSigilNodes()
    for(const p of points) {
      const env=base.get(p.id)
      if(p.gen)env.ley=1
      else env.analysis={...env.analysis,m:env.analysis.m/(game.ley().mul[p.id]??1)}
    }
    const unit=game.flowUnit(),canonical=game.stats.getD('output.mul')
    const scales=ELEMENTS.map(e=>(e==='aether'?unit.aetherUnit:unit.unit).div(canonical))
    const sources=sourceIds.map(id=>{
      const rates=generatorRates(base.get(id))
      return {id,lane:Number(id.slice(3))%def.lanes,values:ELEMENTS.map((e,i)=>scales[i].mul(rates[e]).toNumber())}
    })
    const ordered=points.map(p=>p.id),index=new Map(ordered.map((id,i)=>[id,i]))
    const ampM=base.get(chains[0][0]).analysis.m,ampT=base.get(chains[0][0]).analysis.T*game.stats.getD('ampT.mul').toNumber()
    const follow=game.stats.get('amp.follow'),efficiency=game.stats.get('amp.efficiency'),fullDepth=game.stats.get('amp.fullDepth')
    assert.ok(Number.isFinite(ampT)&&sources.every(s=>s.values.every(Number.isFinite)))
    const coefficients=ELEMENTS.map((e,i)=>(R.resources.get(e)?.condense??1)/scales[i].toNumber())
    const metrics=f=>({mana:f.reduce((s,x,i)=>s+x*coefficients[i],0),aether:f[ELEMENTS.indexOf('aether')]})
    const fast=factors=>{
      const result=ELEMENTS.map(()=>0),lanes=Array.from({length:def.lanes},()=>ELEMENTS.map(()=>0))
      for(const s of sources)for(let e=0;e<ELEMENTS.length;e++)lanes[s.lane][e]+=s.values[e]*factors[index.get(s.id)].gen
      for(let lane=0;lane<def.lanes;lane++) {
        const input=lanes[lane]
        for(let depth=0;depth<def.depth;depth++) {
          const f=factors[index.get(chains[lane][depth])],m=ampM*f.m,T=ampT*f.T,raw=input.reduce((s,x)=>s+x,0)
          const weight=efficiency**Math.max(0,depth+1-fullDepth)
          for(let e=0;e<input.length;e++)if(input[e]>0) {
            const budget=follow>0?Math.min(input[e],T+input[e]*follow):input[e]*Math.min(1,T/raw)
            input[e]*=(1+budget/input[e]*(m-1))**weight
          }
        }
        for(let e=0;e<result.length;e++)result[e]+=input[e]
      }
      return result
    }
    const neutral=points.map(()=>({gen:1,m:1,T:1})),baseline=metrics(fast(neutral))
    const objective=f=>{
      const r=metrics(f),mana=Math.log(r.mana/baseline.mana),aether=Math.log(r.aether/baseline.aether)
      return def.objective==='mana'?mana:def.objective==='aether'?aether:(mana+aether)/2
    }
    const native=factors=>{
      const env=n=>{
        const b=base.get(n.id),i=index.get(n.id)
        if(i===undefined)return b
        const f=factors[i]
        return points[i].gen?{...b,ley:f.gen}:{...b,analysis:{...b.analysis,m:b.analysis.m*f.m,T:b.analysis.T*f.T}}
      }
      const flow=solveBlueprint(game.state.blueprint,{type:id=>R.nodes.get(id),env,active:n=>!R.nodes.get(n.type)?.usesSlot||active.has(n.id)})
      const channels=ELEMENTS.map((e,i)=>scales[i].mul(flow.nodes.get('audit-output').out.out[e]).toNumber())
      const rates={}
      for(const [currency,value]of Object.entries(flow.produce)) {
        const id=currency==='insight.aether'?'insight':currency
        rates[id]=(rates[id]??new canonical.constructor(0)).add(game.produceUnit(currency).mul(value))
      }
      return {channels,rates,flow,env}
    }
    const expected=fast(neutral),actual=native(neutral)
    for(let i=0;i<ELEMENTS.length;i++)assert.ok(actual.channels[i]===0?expected[i]===0:Math.abs(expected[i]/actual.channels[i]-1)<1e-9,`${def.id} normalization ${i}: ${expected[i]}/${actual.channels[i]}`)
    const summary={...def,slots:20,maxLines:18,sourceDesigns:sourceIds.map(id=>({id,design:nodes.find(n=>n.id===id).design})),
      points:points.map(p=>({id:p.id,gen:p.gen})),chains,blueprint:game.state.blueprint,
      stats:Object.fromEntries(['output.mul','ampT.mul','amp.chain','amp.efficiency','amp.fullDepth','amp.follow'].map(k=>[k,game.stats.getD(k).toString()])),
      sourceRates:sources,baseAmplifier:{m:ampM,T:ampT},
      nativeBaselineRates:Object.fromEntries(Object.entries(actual.rates).map(([k,v])=>[k,v.toString()]))}
    scenarios.push({...def,game,points,index,fast,native,objective,metrics,baseline,summary,neutral})
  }
  return {scenarios,cheat:cheat.summary,earned:earnedSummary,designs:cheat.game.state.designs}
}
