/** Third isolated experiment: geometry chooses a conservative production DAG.
 * Each facility belongs to one route. Ink incurs continuous delivery loss.
 * The existing local gen/m/T rewards are intentionally replaced in this arm. */
import assert from 'node:assert/strict'
import {composition} from './ley-composition-rules.mjs'

export const MODES={ring:'环线均流',axis:'主轴串联',cells:'分区独立',layers:'内外接力',none:'局部汇流组'}
export const MAINTENANCE=[0,.06,.12,.24]
export const DEFAULT_COST=.12
const add=(a,b)=>a.map((x,i)=>x+b[i])
const sum=(xs,n)=>xs.reduce(add,Array(n).fill(0))
const scale=(a,x)=>a.map(v=>v*x)

export function planFor(layout,permutation,summary,model=composition(layout)) {
  if(!model.legal)return undefined
  const n=summary.points.length,at=Array(n)
  assert.equal(permutation.length,n)
  assert.equal(new Set(permutation).size,n)
  permutation.forEach((site,i)=>{assert.ok(site>=0&&site<n);at[site]=summary.points[i].id})
  const gens=new Set(summary.points.filter(p=>p.gen).map(p=>p.id))
  const make=(members,quality=1)=>({sources:members.map(i=>at[i]).filter(id=>gens.has(id)),amps:members.map(i=>at[i]).filter(id=>!gens.has(id)),quality})
  const r=model.relation,covered=new Set(r.quality>0?r.unitIds:[]),routes=[]
  // Field coherence scales delivered output; it never copies or refreshes flow.
  const q=.2+.8*r.quality
  let kind=covered.size?r.kind:'none'
  if(kind==='ring')routes.push({mode:'parallel',stages:[make(r.covered,q)],label:'整环均流'})
  if(kind==='axis')routes.push({mode:'serial',stages:[make(r.covered,q)],label:'主轴汇集'})
  if(kind==='cells')for(const f of r.faces)routes.push({mode:'serial',stages:[make(f.members,q)],label:'分区 '+f.id})
  if(kind==='layers')for(const [inner,outer]of r.pairs)routes.push({mode:'serial',stages:[{...make(model.units[outer].members,q),parallel:model.units[outer].type!=='chain'},{...make(model.units[inner].members),parallel:model.units[inner].type!=='chain'}],label:`外 ${outer} → 内 ${inner}`})
  for(const u of model.units)if(!covered.has(u.id)) {
    const group=model.local.groups.find(g=>g.members.length===u.members.length&&g.members.every(i=>u.members.includes(i)))
    routes.push({mode:group?.type==='chain'?'serial':'parallel',stages:[make(u.members,group?.effectiveQuality??1)],label:'局部组 '+u.id})
  }
  const ids=routes.flatMap(r=>r.stages.flatMap(s=>[...s.sources,...s.amps]))
  assert.equal(ids.length,n);assert.equal(new Set(ids).size,n)
  return {kind,length:model.length,strokes:model.strokes,routes,quality:r.quality,coverage:r.coverage}
}

/** Independent numeric oracle, with explicit depth cohorts at late source joins. */
export function evaluatePlan(plan,summary,{cost=DEFAULT_COST,capacity=1}={}) {
  const size=summary.sourceRates[0].values.length,source=new Map(summary.sourceRates.map(s=>[s.id,s.values]))
  const m=summary.baseAmplifier.m,T=summary.baseAmplifier.T*capacity
  const follow=+summary.stats['amp.follow'],efficiency=+summary.stats['amp.efficiency'],full=+summary.stats['amp.fullDepth'],limit=+summary.stats['amp.chain']
  const amplify=input=>{
    const eligible=sum([...input].filter(([d])=>d<limit).map(([,f])=>f),size),raw=eligible.reduce((a,b)=>a+b,0)
    const mult=eligible.map(x=>x>0?1+(follow>0?Math.min(x,T+x*follow):x*Math.min(1,T/raw))/x*(m-1):1)
    const out=new Map()
    for(const [d,f]of input){const k=d<limit?d+1:d,w=efficiency**Math.max(0,d+1-full),v=d<limit?f.map((x,i)=>x*mult[i]**w):f;out.set(k,add(out.get(k)??Array(size).fill(0),v))}
    return out
  }
  const output=Array(size).fill(0),routeOutputs=[]
  for(const route of plan.routes) {
    let flow=new Map(),quality=1
    for(const stage of route.stages) {
      quality*=stage.quality
      const added=sum(stage.sources.map(id=>source.get(id)),size)
      flow.set(0,add(flow.get(0)??Array(size).fill(0),added))
      if((route.mode==='parallel'||stage.parallel)&&stage.amps.length) {
        const part=new Map([...flow].map(([d,f])=>[d,scale(f,1/stage.amps.length)]))
        flow=new Map([...amplify(part)].map(([d,f])=>[d,scale(f,stage.amps.length)]))
      } else for(const _ of stage.amps)flow=amplify(flow)
    }
    const delivered=scale(sum([...flow.values()],size),quality*Math.exp(-cost*plan.length))
    for(let i=0;i<size;i++)output[i]+=delivered[i]
    routeOutputs.push({label:route.label,channels:delivered,depths:[...flow.keys()].filter(d=>flow.get(d).some(x=>x>0))})
  }
  return {channels:output,routeOutputs,transmission:Math.exp(-cost*plan.length)}
}

/** Native replay uses real sigil, merger, split-flow and depth-history operations.
 * Audit-only split/delivery adapters are passed to solveBlueprint, not registered. */
export async function nativeEvaluator(server,scenario) {
  const {solveBlueprint}=await server.ssrLoadModule('/src/core/graph/solve.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {ELEMENTS}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {scaleFlow,zeroFlow,addFlow}=await server.ssrLoadModule('/src/core/graph/types.ts')
  const base=scenario.native(scenario.neutral),original=scenario.summary.blueprint
  const canonical=scenario.game.stats.getD('output.mul'),unit=scenario.game.flowUnit()
  const scales=ELEMENTS.map(e=>(e==='aether'?unit.aetherUnit:unit.unit).div(canonical))
  return (plan,{cost=DEFAULT_COST,capacity=1}={})=>{
    const nodes=structuredClone(original.nodes.filter(n=>scenario.index.has(n.id))),links=[]
    const connect=(from,to,port='out')=>links.push({id:'r'+links.length,from,fromPort:port,to,toPort:'in'})
    const virtual=(type,cfg={})=>{const id='route-'+nodes.length;nodes.push({id,type,x:0,y:0,cfg});return id}
    const output=virtual('merger'),audit=virtual('audit-delivery',{factor:Math.exp(-cost*plan.length)})
    connect(output,audit)
    for(const route of plan.routes) {
      let previous,quality=1
      for(const stage of route.stages) {
        const merge=virtual('merger');if(previous)connect(previous,merge)
        for(const id of stage.sources)connect(id,merge)
        quality*=stage.quality;previous=merge
        if((route.mode==='parallel'||stage.parallel)&&stage.amps.length) {
          const split=virtual('audit-split',{count:stage.amps.length}),join=virtual('merger');connect(merge,split)
          stage.amps.forEach((id,i)=>{connect(split,id,'p'+i);connect(id,join)});previous=join
        } else for(const id of stage.amps){connect(previous,id);previous=id}
      }
      const gate=virtual('audit-delivery',{factor:quality});connect(previous,gate);connect(gate,output)
    }
    const custom={
      'audit-split':{ports:n=>[{id:'in',dir:'in'},...Array.from({length:n.cfg.count},(_,i)=>({id:'p'+i,dir:'out'}))],solve:(n,input)=>({out:Object.fromEntries(Array.from({length:n.cfg.count},(_,i)=>['p'+i,scaleFlow(Object.values(input).reduce(addFlow,zeroFlow()),1/n.cfg.count)])),produce:{},info:{}})},
      'audit-delivery':{ports:()=>[{id:'in',dir:'in'},{id:'out',dir:'out'}],solve:(n,input)=>({out:{out:scaleFlow(Object.values(input).reduce(addFlow,zeroFlow()),n.cfg.factor)},produce:{},info:{}})},
    }
    const baseEnv=base.env(original.nodes.find(n=>n.type==='merger'))
    const env=n=>{
      if(!scenario.index.has(n.id))return baseEnv
      const e=base.env(n)
      return scenario.points[scenario.index.get(n.id)].gen?e:{...e,analysis:{...e.analysis,T:e.analysis.T*capacity}}
    }
    const blueprint={nodes,links},flow=solveBlueprint(blueprint,{type:id=>custom[id]??R.nodes.get(id),env,active:()=>true})
    assert.equal(flow.nodes.size,nodes.length,'Every node is evaluated; production DAG has no cycle')
    assert.equal(new Set(links.map(l=>l.from+'/'+l.fromPort)).size,links.length,'Every output port has one consumer')
    const channels=ELEMENTS.map((e,i)=>scales[i].mul(flow.nodes.get(audit).out.out[e]).toNumber())
    return {channels,blueprint,routeNodeCount:nodes.length}
  }
}
