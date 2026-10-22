/** Replay, conservation checks, ablations and counterexample search. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {profiles} from './ley-structure-profile.mjs'
import {composition,packModel,factorsFor} from './ley-composition-rules.mjs'
import {transform,rng} from './ley-composition-layouts.mjs'
import {point,dist,TAU,curveDistance,resolveCurves} from './ley-structure-geometry.mjs'
import {planFor,evaluatePlan,nativeEvaluator,MAINTENANCE,DEFAULT_COST} from './ley-routing-rules.mjs'

const dir='docs/reviews/2026-10-22/ley-routing',report=JSON.parse(gunzipSync(readFileSync(dir+'/search.json.gz')))
const old=JSON.parse(readFileSync('docs/reviews/2026-10-22/ley-composition/audit.json','utf8')),random=rng(0x22d05222)
const oldReport=JSON.parse(gunzipSync(readFileSync('docs/reviews/2026-10-22/ley-composition/search.json.gz')))
let checks=0,nativeChecks=0,maxRelativeError=0
const check=(x,label)=>{checks++;assert.ok(x,label)}
const near=(a,b,tol=1e-8)=>check(Math.abs(a-b)<=tol*Math.max(1e-100,Math.abs(a),Math.abs(b)),`${a} != ${b}`)
const channels=(a,b)=>{for(let i=0;i<a.length;i++)near(a[i],b[i])}
for(const [path,expected]of Object.entries(report.sourceHashes))check(createHash('sha256').update(path.endsWith('.gz')?readFileSync(path):readFileSync(path,'utf8').replaceAll('\r\n','\n')).digest('hex')===expected,'source '+path)
const byId=new Map(report.candidates.map(c=>[c.id,c])),models=new Map()
function diagnostics(layout,model) {
  const n=layout.sites.length,r=model.geom.config.radius,centre={x:layout.sites.reduce((a,p)=>a+p.x,0)/n,y:layout.sites.reduce((a,p)=>a+p.y,0)/n}
  const visible=curves=>curves.reduce((sum,c)=>{const len=(c.hi-c.lo)*(c.type==='circle'?c.r:1),steps=Math.ceil(len/.003);let count=0;for(let i=0;i<steps;i++){const p=point(c,c.lo+(i+.5)/steps*(c.hi-c.lo));if(layout.sites.every(q=>dist(p,q)>r))count++}return sum+len*count/Math.max(1,steps)},0)
  return {centroidOffset:Math.hypot(centre.x,centre.y),localVisibleLength:visible(model.geom.curves),spineVisibleLength:visible(model.spine),minimumGap:Math.min(...layout.sites.flatMap((p,i)=>layout.sites.slice(i+1).map(q=>dist(p,q)-2*r))),emptyCrossings:model.geom.emptyCrossings}
}
const geometryDiagnostics={}
for(const c of report.candidates) {
  const m=composition(c.geometry);models.set(c.id,m);check(m.legal,c.id);near(m.length,c.length);check(m.strokes===c.strokes,c.id+' strokes')
  check(JSON.stringify(m.relation)===JSON.stringify(c.relation),c.id+' relation replay')
  for(const p of c.geometry.sites)for(let a=0;a<24;a++){const t=TAU*a/24;check(Math.hypot(p.x+m.geom.config.radius*Math.cos(t),p.y+m.geom.config.radius*Math.sin(t))<=1+1e-8,c.id+' full footprint')}
  const s=report.scenarios.find(s=>s.points.length===c.permutation.length),plan=planFor(c.geometry,c.permutation,s,m),ids=plan.routes.flatMap(r=>r.stages.flatMap(s=>[...s.sources,...s.amps]))
  check(new Set(ids).size===s.points.length&&ids.length===s.points.length,'Each facility participates exactly once')
  const neutralPlan=structuredClone(plan);for(const r of neutralPlan.routes)for(const stage of r.stages)stage.quality=1
  const neutralSummary={...s,baseAmplifier:{...s.baseAmplifier,m:1}},total=s.sourceRates.reduce((sum,s)=>sum.map((x,i)=>x+s.values[i]),s.sourceRates[0].values.map(()=>0))
  channels(evaluatePlan(neutralPlan,neutralSummary,{cost:0}).channels,total)
  const dup={...c.geometry,curves:[...c.geometry.curves,...c.geometry.curves],spine:c.geometry.spine?{...c.geometry.spine,curves:[...c.geometry.spine.curves,...c.geometry.spine.curves]}:undefined},dm=composition(dup)
  check(dm.legal,'Duplicate line legality');near(dm.length,m.length);channels(evaluatePlan(plan,s).channels,evaluatePlan(planFor(dup,c.permutation,s,dm),s).channels)
  const rotated=transform(c.geometry,.731),rm=composition(rotated);check(rm.legal,'Rotation legality')
  channels(evaluatePlan(plan,s).channels,evaluatePlan(planFor(rotated,c.permutation,s,rm),s).channels)
  geometryDiagnostics[c.id]=diagnostics(c.geometry,m)
}
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-routing/audit-vite',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const env=await profiles(server),s=env.scenarios.find(s=>s.id==='end-long'),native=await nativeEvaluator(server,s)
  const get=(layout,p,options={})=>{
    const model=composition(layout);check(model.legal,'Proof geometry');const plan=planFor(layout,p,s.summary,model),fast=evaluatePlan(plan,s.summary,options),actual=native(plan,options);nativeChecks++
    for(let i=0;i<fast.channels.length;i++){const err=actual.channels[i]===0?Math.abs(fast.channels[i]):Math.abs(fast.channels[i]/actual.channels[i]-1);maxRelativeError=Math.max(maxRelativeError,err);check(err<1e-9,'Native proof agreement')}
    return {...packModel(layout,model),permutation:p,plan,channels:actual.channels,metrics:s.metrics(actual.channels),factor:Math.exp(s.objective(actual.channels)),diagnostics:diagnostics(layout,model)}
  }
  // Previously exact equal-output clutter: fixed existing rule, change only ink cost.
  const clutter=old.clutter,before=composition(clutter.before.geometry),after=composition(clutter.after.geometry)
  const fa=clutter.permutation.map(i=>factorsFor(before,1)[i]),fb=clutter.permutation.map(i=>factorsFor(after,1)[i])
  const a=s.native(fa).channels,b=s.native(fb).channels;nativeChecks+=2;channels(a,b)
  const costs=MAINTENANCE.map(cost=>({cost,deltaLength:after.length-before.length,relative:Math.exp(-cost*(after.length-before.length))}))
  const oldClutter={scenario:s.id,permutation:clutter.permutation,additions:clutter.additions,before:clutter.before,after:clutter.after,costs}
  // Repeat the counterexample under the new flow semantics as well.
  const newClutter={before:get(clutter.before.geometry,clutter.permutation),after:get(clutter.after.geometry,clutter.permutation)}
  channels(newClutter.after.channels,newClutter.before.channels.map(x=>x*Math.exp(-DEFAULT_COST*(after.length-before.length))))
  // A one-gap ring is a real serial chain. Closing it creates a parallel bus.
  const n=20,R=.49,sites=Array.from({length:n},(_,i)=>({x:R*Math.cos(TAU*i/n),y:R*Math.sin(TAU*i/n)})),p=Array.from({length:n},(_,i)=>i)
  const open={family:'one-gap-ring',sites,curves:Array.from({length:n-1},(_,i)=>({type:'arc',a:i,b:i+1,bulge:Math.tan(Math.PI/(2*n))}))}
  const closed={...open,family:'closed-ring',curves:[...open.curves,{type:'arc',a:n-1,b:0,bulge:Math.tan(Math.PI/(2*n))}]}
  const oneGap={before:get(closed,p),after:get(open,p)}
  check(oneGap.before.local.groups[0].type==='cycle'&&oneGap.after.local.groups[0].type==='chain','Opening one edge changes the functional operator')
  // Split and redraw invariance on analytic arcs.
  const c=resolveCurves(open)[0]
  // Use <= pi arc pieces, respecting the production primitive's bulge bound.
  const split={...open,curves:Array.from({length:8},(_,i)=>({type:'arc',a:point(c,c.lo+(c.hi-c.lo)*i/8),b:point(c,c.lo+(c.hi-c.lo)*(i+1)/8),bulge:Math.tan((c.hi-c.lo)/32)}))}
  const sm=composition(split);check(sm.legal,'Split arcs legal');near(sm.length,oneGap.after.length);channels(evaluatePlan(planFor(split,p,s.summary,sm),s.summary).channels,oneGap.after.channels)
  // Actual winner: add isolated ink while requiring the productive plan to match.
  const winner=byId.get(report.runs.find(r=>r.scenario===s.id).winner),wm=models.get(winner.id),wp=planFor(winner.geometry,winner.permutation,s.summary,wm)
  const mean={x:winner.geometry.sites.reduce((sum,p)=>sum+p.x,0)/20,y:winner.geometry.sites.reduce((sum,p)=>sum+p.y,0)/20}
  const centredLayout=transform(winner.geometry,0,-mean.x,-mean.y),translation={before:get(centredLayout,winner.permutation),after:get(winner.geometry,winner.permutation)}
  channels(translation.before.channels,translation.after.channels)
  const planKey=p=>JSON.stringify({kind:p.kind,routes:p.routes,quality:p.quality,coverage:p.coverage})
  let dirty=structuredClone(winner.geometry),dm=wm,added=0,attempts=0
  for(let step=0;step<16;step++) {
    let selected
    for(let j=0;j<35;j++) {
      const theta=random()*TAU,phi=theta+Math.PI*(.5+random()),ra=.12+random()*.13,rb=.12+random()*.13
      const line={type:'segment',a:{x:ra*Math.cos(theta),y:ra*Math.sin(theta)},b:{x:rb*Math.cos(phi),y:rb*Math.sin(phi)}}
      const rc=resolveCurves({sites:dirty.sites,curves:[line]})[0]
      if(dirty.sites.some(p=>curveDistance(rc,p)<wm.geom.config.radius+.005))continue
      const g=structuredClone(dirty);g.curves.push(line);g.recipe=undefined;const m=composition(g);attempts++
      if(!m.legal||planKey(planFor(g,winner.permutation,s.summary,m))!==planKey(wp))continue
      if(!selected||m.geom.emptyCrossings>selected.m.geom.emptyCrossings)selected={g,m}
    }
    if(!selected)break;dirty=selected.g;dm=selected.m;added++
  }
  const winnerClutter={before:get(winner.geometry,winner.permutation),after:get(dirty,winner.permutation),added,attempts}
  check(added>0,'Found same-route clutter');const expected=Math.exp(-DEFAULT_COST*(dm.length-wm.length))
  channels(winnerClutter.after.channels,winnerClutter.before.channels.map(x=>x*expected));winnerClutter.relative=expected
  // Search output is genuine production ranking, with separate family comparison.
  for(const run of report.runs){check(run.ranking.every((r,i)=>i===0||r.score<=run.ranking[i-1].score+1e-9),'Ranking monotonic');check(run.winner===run.ranking[0].id,'Actual winner displayed')}
  const ablations=report.runs.map(run=>{const c=byId.get(run.winner),summary=report.scenarios.find(s=>s.id===run.scenario),plan=planFor(c.geometry,c.permutation,summary,models.get(c.id));return{scenario:run.scenario,winner:c.id,kind:plan.kind,length:plan.length,delivery:Math.exp(-DEFAULT_COST*plan.length),routes:plan.routes,withoutCost:evaluatePlan(plan,summary,{cost:0}).channels,withCost:evaluatePlan(plan,summary).channels}})
  // Factorial ablation: identical finite pool, original vs functional rules,
  // each with and without upkeep. Candidate assignment remains fixed in this replay.
  const pool=[...oldReport.candidates,...report.candidates].map(c=>({...c,model:composition(c.geometry)})),factorial=[]
  for(const scenario of env.scenarios) {
    const nativeFlow=await nativeEvaluator(server,scenario),row={scenario:scenario.id,pool:pool.filter(c=>c.permutation.length===scenario.points.length).length,cases:[]}
    for(const semantic of ['previous','routing'])for(const cost of [0,DEFAULT_COST]) {
      let best
      for(const c of pool.filter(c=>c.permutation.length===scenario.points.length)) {
        const f=c.permutation.map(i=>factorsFor(c.model,1)[i]),plan=planFor(c.geometry,c.permutation,scenario.summary,c.model)
        const values=semantic==='previous'?scenario.fast(f).map(x=>x*Math.exp(-cost*c.length)):evaluatePlan(plan,scenario.summary,{cost}).channels
        const score=scenario.objective(values)
        if(!best||score>best.score+1e-10||Math.abs(score-best.score)<=1e-10&&c.length<best.c.length)best={c,f,plan,values,score}
      }
      const actual=semantic==='previous'?scenario.native(best.f).channels.map(x=>x*Math.exp(-cost*best.c.length)):nativeFlow(best.plan,{cost}).channels;nativeChecks++;channels(best.values,actual)
      for(let i=0;i<actual.length;i++){const error=actual[i]===0?Math.abs(best.values[i]):Math.abs(best.values[i]/actual[i]-1);maxRelativeError=Math.max(maxRelativeError,error);check(error<1e-9,'Native factorial agreement')}
      row.cases.push({semantic,cost,candidate:best.c.id,kind:best.plan.kind,groups:best.c.local.groups.map(g=>({type:g.type,count:g.members.length})),length:best.c.length,factor:Math.exp(best.score),score:best.score})
    }
    factorial.push(row)
  }
  const result={checks,nativeChecks,maxRelativeError,geometryDiagnostics,oldClutter,newClutter,oneGap,winnerClutter,translation,ablations,factorial,searchBounds:'Checks and native replay certify this finite candidate pool and these counterexamples. They do not certify a global optimum or player aesthetic preference.'}
  writeFileSync(dir+'/audit.json',JSON.stringify(result,null,2)+'\n')
  writeFileSync(dir+'/checks.json',JSON.stringify({checks,nativeChecks,maxRelativeError,candidates:report.candidates.length,sourceHashes:Object.keys(report.sourceHashes).length,clutterAdditions:added,clutterRelative:expected,oneGapRelative:oneGap.after.factor/oneGap.before.factor},null,2)+'\n')
  console.log(JSON.stringify({checks,nativeChecks,maxRelativeError,clutterAdditions:added,clutterRelative:expected,oneGapRelative:oneGap.after.factor/oneGap.before.factor,oldClutter:costs}))
}finally{await server.close()}
