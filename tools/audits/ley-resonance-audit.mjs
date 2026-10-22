import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {analyze,compile,simulate,clone,RULES} from './ley-resonance-rules.mjs'
import {point,dist,TAU,geometry} from './ley-structure-geometry.mjs'
import {rng} from './ley-resonance-layouts.mjs'
const dir='docs/reviews/2026-10-22/ley-resonance',report=JSON.parse(gunzipSync(readFileSync(dir+'/search.json.gz'))),byId=new Map(report.candidates.map(c=>[c.id,c]))
let checks=0,maxOracleError=0,maxResidual=0
const check=(x,why)=>{checks++;assert.ok(x,why)},near=(a,b,tol=1e-8)=>check(Math.abs(a-b)<tol,`${a} != ${b}`)
const frac=x=>x-Math.floor(x)

/** Independent continuous-time oracle: integrate exact fill/empty/leak ODEs
 * between pulse edges, rather than reusing the fixed-step implementation. */
function oracle(layout,scene,model=analyze(layout)) {
  const P=scene.phases,k=model.capacity.length,period=scene.period,end=period*4,start=period*2,events=new Set([0,start,end])
  const offsets=Array.from({length:scene.n},(_,i)=>(i%P)/P*period+(scene.jitter??0)*Math.sin(i*2.399)*period)
  if(scene.duty<1)for(const offset of offsets)for(let j=-2;j<7;j++)for(const edge of [j*period+offset,(j+scene.duty)*period+offset])if(edge>0&&edge<end)events.add(edge)
  const times=[...events].sort((a,b)=>a-b),members=Array.from({length:k},()=>Array.from({length:P},()=>[])),stored=Array(k).fill(0),tunes=Array.from({length:k},(_,j)=>(layout.tunes[j]??0)%P)
  for(const d of model.nodeData)members[d.cell][d.facility%P].push(d)
  let served=0,input=0,spill=0,loss=0,initial=0
  const lambda=model.rules.leak
  for(let j=0;j<times.length-1;j++) {
    const a=times[j],b=times[j+1],dt=b-a,mid=(a+b)/2,record=a>=start-1e-9
    if(Math.abs(a-start)<1e-8)initial=stored.reduce((a,b)=>a+b,0)
    for(let cell=0;cell<k;cell++)for(let p=0;p<P;p++) {
      const ids=members[cell][p],d=ids.length/scene.n,eff=ids.length?ids.reduce((s,x)=>s+x.gain,0)/ids.length*model.transmission:0
      const x=ids.reduce((s,v)=>s+(scene.duty===1||frac((mid-offsets[v.facility])/period)<scene.duty?1/(scene.n*scene.duty):0),0)
      let got=Math.min(x,d)*dt,waste=0,leaked=0
      if(p===tunes[cell]&&model.capacity[cell]>0) {
        const before=stored[cell],cap=model.capacity[cell]
        if(x>=d) {
          const excess=x-d,unbounded=lambda?before*Math.exp(-lambda*dt)+excess/lambda*(1-Math.exp(-lambda*dt)):before+excess*dt
          if(unbounded>cap&&excess>lambda*cap) {
            const fill=lambda?-Math.log((cap-excess/lambda)/(before-excess/lambda))/lambda:(cap-before)/excess
            waste=(excess-lambda*cap)*Math.max(0,dt-Math.max(0,fill))
          }
          stored[cell]=Math.min(cap,unbounded);leaked=excess*dt-(stored[cell]-before)-waste
        } else {
          const deficit=d-x,empty=lambda?Math.log1p(lambda*before/deficit)/lambda:before/deficit,take=Math.min(dt,empty)
          got+=deficit*take;stored[cell]=take<dt?0:lambda?before*Math.exp(-lambda*dt)-deficit/lambda*(1-Math.exp(-lambda*dt)):before-deficit*dt
          stored[cell]=Math.max(0,stored[cell]);leaked=before-stored[cell]-deficit*take
        }
      } else waste=Math.max(0,x-d)*dt
      if(record){input+=x*dt;served+=got*eff;spill+=waste;loss+=leaked+got*(1-eff)}
    }
  }
  const final=stored.reduce((a,b)=>a+b,0),residual=input+initial-served-spill-loss-final
  return{score:served/(end-start),input,served,spill,loss,initial,final,residual}
}
function raw(c) {return c.type==='line'?{type:'segment',a:point(c,c.lo),b:point(c,c.hi)}:c.closed?{type:'circle',x:c.x,y:c.y,r:c.r}:{type:'arc',a:point(c,c.lo),b:point(c,c.hi),bulge:Math.tan((c.hi-c.lo)/4)}}
const diagnostics={}
for(const [path,expected]of Object.entries(report.sourceHashes))check(createHash('sha256').update(readFileSync(path,'utf8').replaceAll('\r\n','\n')).digest('hex')===expected,'Source hash '+path)
for(const c of report.candidates) {
  const m=analyze(c.geometry);check(m.legal,'Candidate '+c.id);near(m.length,c.model.length);check(m.strokes===c.model.strokes,'Stroke replay');near(m.totalCapacity,c.model.totalCapacity)
  let visible=0,curved=0
  for(const [i,d]of m.nodeData.entries()) {
    if(c.geometry.leads[i].enabled===false)continue
    visible+=d.length;if(d.curve.type==='circle')curved++
    for(let j=0;j<=64;j++) {
      const p=point(d.curve,d.curve.lo+(d.curve.hi-d.curve.lo)*j/64)
      check(Math.hypot(p.x,p.y)<=1+1e-8,'Sampled curve boundary')
      check(dist(p,c.geometry.sites[i])>=m.radius-1e-7,'Lead leaves its whole array')
    }
  }
  if(c.geometry.kind!=='direct'&&!c.geometry.gap) {
    near(m.totalCapacity,RULES.capacityDensity*(c.geometry.radius**2-c.geometry.sites.length*m.radius*m.radius))
    const faces=geometry({sites:c.geometry.sites,curves:m.boundaries.map(raw)});check(faces.legal,'Independent analytic arrangement')
    const occupied=faces.faces.filter(f=>f.occupants.length&&f.area<Math.PI-1e-6)
    check(occupied.length===(c.geometry.kind==='cells'?c.geometry.cells:1),'Independent occupied cell count')
    for(const f of occupied)near(f.area,Math.PI*c.geometry.radius**2/occupied.length)
  }
  diagnostics[c.id]={visibleLeadLength:visible,curvedLeads:curved,minGap:m.minGap,centroidOffset:Math.hypot(m.centroid.x,m.centroid.y),activePorts:m.nodeData.filter(d=>d.gain>1e-8).length}
  for(const scene of report.scenes.filter(s=>s.n===m.n)) {
    const fine=simulate(c.geometry,compile(scene,{dt:.0125}),{model:m}),exact=oracle(c.geometry,scene,m)
    const error=Math.abs(fine.score-exact.score);maxOracleError=Math.max(maxOracleError,error);maxResidual=Math.max(maxResidual,Math.abs(fine.residual),Math.abs(exact.residual))
    check(error<.0003,'Continuous/fixed-step agreement');check(Math.abs(exact.residual)<1e-8,'Continuous energy conservation')
    check(fine.ledger.finalStored<=m.totalCapacity+1e-8,'Capacity bound');check(fine.score>=0&&fine.score<=1+1e-8,'Output bound')
  }
}
const scene=report.scenes.find(s=>s.id==='twenty-pulse'),winner=byId.get(report.runs.find(r=>r.scene===scene.id).winner),compiled=compile(scene,{dt:.025})
const evaluate=g=>{const m=analyze(g);check(m.legal,'Proof geometry');return{geometry:g,model:m,result:simulate(g,compiled,{model:m})}}
const clean=evaluate(winner.geometry),open=clone(winner.geometry);open.gap=.18;open.recipe=undefined
const cut={before:clean,after:evaluate(open)};check(cut.after.result.score<cut.before.result.score,'Closing a loop earns storage value')
const moved=clone(winner.geometry),dx=Math.min(.12,(1-moved.radius)*.8);moved.centre.x+=dx;moved.sites.forEach(p=>p.x+=dx);moved.recipe=undefined
const translation={before:clean,after:evaluate(moved),dx}
const centreSquare=p=>p.x*p.x+p.y*p.y
translation.expectedRatio=Math.exp(-(centreSquare(moved.centre)-centreSquare(winner.geometry.centre))/RULES.centreWidth**2)
near(translation.after.result.score/translation.before.result.score,translation.expectedRatio,1e-7)
// Duplicate drawings share physical ink; extra ink always lowers useful delivery.
const duplicate=clone(winner.geometry);duplicate.idle.push(...clean.model.boundaries.map(raw),...clean.model.nodeData.map(d=>raw(d.curve)))
const du=evaluate(duplicate);near(du.model.length,clean.model.length);near(du.result.score,clean.result.score)
const random=rng(0x22e0bad1);let dirty=clone(winner.geometry),added=0
for(let attempt=0;attempt<150;attempt++) {
  const g=clone(dirty),a=random()*TAU,b=a+Math.PI*(.65+random()*.7),R=.20+random()*.08
  g.idle.push({type:'segment',a:{x:R*Math.cos(a),y:R*Math.sin(a)},b:{x:R*Math.cos(b),y:R*Math.sin(b)}})
  if(analyze(g).legal){dirty=g;added++}
  if(added>=5)break
}
const clutter={before:clean,after:evaluate(dirty),added};check(added>0,'Clutter fixture');near(clutter.after.result.score/clean.result.score,Math.exp(-RULES.inkCost*(clutter.after.model.length-clean.model.length)))
// Distance curve includes legal compact and expanded candidates at the same radius.
const distance=[]
for(let i=0;i<=60;i++){const scale=.7+i*.01,g=clone(winner.geometry);g.sites=g.sites.map(p=>({x:g.centre.x+(p.x-g.centre.x)*scale,y:g.centre.y+(p.y-g.centre.y)*scale}));const m=analyze(g);if(m.legal)distance.push({scale,minGap:m.minGap,score:simulate(g,compiled,{model:m}).score,length:m.length})}
const compact=distance.find(d=>d.scale<.93&&d.minGap>=0);check(compact&&compact.score<clean.result.score*.6,'Compression loses useful output')
const compactLayout=clone(winner.geometry);compactLayout.sites=compactLayout.sites.map(p=>({x:compactLayout.centre.x+(p.x-compactLayout.centre.x)*compact.scale,y:compactLayout.centre.y+(p.y-compactLayout.centre.y)*compact.scale}))
const compressed={before:clean,after:evaluate(compactLayout),scale:compact.scale}
const sensitivity=[],ablations=[]
for(const scene of report.scenes) {
  const compiled=compile(scene,{dt:.05}),pool=report.candidates.filter(c=>c.geometry.sites.length===scene.n)
  const rank=(compiled,params={},mutateModel)=>pool.map(c=>{const model=analyze(c.geometry,params);if(!model.legal)return undefined;if(mutateModel)mutateModel(model);return{id:c.id,family:model.family,cells:c.geometry.cells,score:simulate(c.geometry,compiled,{model}).score}}).filter(Boolean).sort((a,b)=>b.score-a.score)
  for(const capacityDensity of [4,8,12])for(const leak of [0,.025,.1]){const rows=rank(compiled,{capacityDensity,leak});sensitivity.push({scene:scene.id,capacityDensity,leak,winner:rows[0],families:Object.fromEntries(Object.keys(report.families).map(f=>[f,rows.find(r=>r.family===f)??null]))})}
  const noStorage=rank(compiled,{},m=>{m.capacity=m.capacity.map(()=>0);m.totalCapacity=0})
  const universal=rank({...compiled,scene:{...compiled.scene,phases:1}})
  const jitterScene={...scene,jitter:.07},jitter=rank(compile(jitterScene,{dt:.025}))
  ablations.push({scene:scene.id,noStorage:noStorage[0],sameWavesOneAffinity:universal[0],jitter:jitter[0]})
}
// Deliberately swap half the phase assignments in the actual two-cell winner.
const dualScene=report.scenes.find(s=>s.id==='twenty-dual'),dual=byId.get(report.runs.find(r=>r.scene===dualScene.id).winner),mixed=clone(dual.geometry)
const dm=analyze(mixed),a=dm.nodeData.map((d,i)=>({d,i})).filter(v=>v.d.cell===0),b=dm.nodeData.map((d,i)=>({d,i})).filter(v=>v.d.cell===1)
for(let i=0;i<Math.min(a.length,b.length)/2;i++){const x=a[i].i,y=b[i].i;[mixed.order[x],mixed.order[y]]=[mixed.order[y],mixed.order[x]]}
const dc=compile(dualScene,{dt:.025}),phaseMix={scene:dualScene.id,before:{geometry:dual.geometry,model:dm,result:simulate(dual.geometry,dc,{model:dm})},after:{geometry:mixed,model:analyze(mixed),result:simulate(mixed,dc)}}
check(phaseMix.after.result.score<phaseMix.before.result.score,'Spatial phase allocation matters')
// A counterexample to whole-composition beauty: retain every radial lead length
// and sufficient clearance, but collect the seven arrays into one angular arc.
const steadyScene=report.scenes.find(s=>s.id==='seven-steady'),steady=byId.get(report.runs.find(r=>r.scene===steadyScene.id).winner),voidLayout=clone(steady.geometry)
const orbit=Math.hypot(voidLayout.sites[0].x,voidLayout.sites[0].y),step=2*Math.asin((2*steady.model.radius+RULES.clearance+.0001)/(2*orbit))
voidLayout.sites=voidLayout.sites.map((p,i)=>({x:orbit*Math.cos((i-3)*step),y:orbit*Math.sin((i-3)*step)}));voidLayout.recipe=undefined
const vm=analyze(voidLayout),sc=compile(steadyScene,{dt:.025});check(vm.legal,'Angular void fixture')
const angularVoid={scene:steadyScene.id,before:{geometry:steady.geometry,model:steady.model,result:simulate(steady.geometry,sc)},after:{geometry:voidLayout,model:vm,result:simulate(voidLayout,sc)},largestGapRadians:TAU-6*step}
near(angularVoid.before.result.score,angularVoid.after.result.score)
const result={checks,maxOracleError,maxResidual,diagnostics,cut,clutter,compressed,translation,phaseMix,angularVoid,distance,sensitivity,ablations,scope:'Independent continuous-time oracle for the normalized temporal model. Native amplifier and Game.rate behavior are outside this experiment.'}
writeFileSync(dir+'/audit.json',JSON.stringify(result,null,2)+'\n')
writeFileSync(dir+'/checks.json',JSON.stringify({checks,maxOracleError,maxResidual,candidates:report.candidates.length,clutterAdditions:added,clutterRelative:clutter.after.result.score/clean.result.score,cutRelative:cut.after.result.score/clean.result.score,compressedRelative:compressed.after.result.score/clean.result.score,phaseMixRelative:phaseMix.after.result.score/phaseMix.before.result.score,angularVoidRelative:angularVoid.after.result.score/angularVoid.before.result.score,sensitivityCases:sensitivity.length},null,2)+'\n')
console.log(JSON.stringify({checks,maxOracleError,maxResidual,clutterAdditions:added,cutRelative:cut.after.result.score/clean.result.score,compressedRelative:compressed.after.result.score/clean.result.score,phaseMixRelative:phaseMix.after.result.score/phaseMix.before.result.score}))
