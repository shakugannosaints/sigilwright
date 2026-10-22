import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {analyze,bestAllocation,scenarioFrom,groups,axis,clone,TAU,dist,point,RULES} from './ley-relations-rules.mjs'
import {guardFixture,axisFixture,weaveFixture,polar,rng} from './ley-relations-layouts.mjs'
const dir='docs/reviews/2026-10-22/ley-relations',data=JSON.parse(gunzipSync(readFileSync(dir+'/search.json.gz'))),byId=new Map(data.candidates.map(c=>[c.id,c])),sceneId='seven-end',s=scenarioFrom(data.scenarios.find(s=>s.id===sceneId)),options={quality:true}
let checks=0,bruteChecks=0,maxError=0
const check=(v,why)=>{checks++;assert.ok(v,why)},near=(a,b,tol=1e-8)=>{maxError=Math.max(maxError,Math.abs(a-b));check(Math.abs(a-b)<tol,`${a} != ${b}`)}
for(const [p,sha]of Object.entries(data.sourceHashes))check(createHash('sha256').update(readFileSync(p,'utf8').replaceAll('\r\n','\n')).digest('hex')===sha,'Source hash '+p)
const evaluate=c=>{const model=analyze(c.geometry);check(model.legal,'Legal proof '+c.geometry.family);return{geometry:c.geometry,permutation:c.permutation,model,result:bestAllocation(model,c.permutation,s,options)}}
const small=guardFixture();for(let i=0;i<6;i++)small.geometry.sites[i]=polar(.31,TAU*i/6);small.geometry.curves[0].r=.31
const standard=evaluate(small),wrongRole=clone(small);[wrongRole.permutation[0],wrongRole.permutation[6]]=[wrongRole.permutation[6],wrongRole.permutation[0]]
const open=clone(small),span=(TAU-.20)/6;open.geometry.curves=Array.from({length:6},(_,i)=>({type:'arc',a:polar(.31,.1+i*span),b:polar(.31,.1+(i+1)*span),bulge:Math.tan(span/4)}))
const split=clone(small);split.geometry.curves=Array.from({length:4},(_,i)=>({type:'arc',a:polar(.31,TAU*i/4),b:polar(.31,TAU*(i+1)/4),bulge:Math.tan(Math.PI/8)}))
const interior=clone(small);interior.geometry.curves.push({type:'segment',a:{x:-.06,y:.17},b:{x:.06,y:.17}})
const shortTails=clone(small);shortTails.geometry.curves=[{type:'circle',x:0,y:0,r:.46},...Array.from({length:6},(_,i)=>({type:'arc',a:polar(.46,TAU*i/6),b:polar(.415,TAU*i/6),bulge:.35}))]
const minimal=axisFixture(true),offAxis=clone(minimal);offAxis.geometry.sites[1].y=.07
const wrongAxis=clone(minimal);[wrongAxis.permutation[0],wrongAxis.permutation[6]]=[wrongAxis.permutation[6],wrongAxis.permutation[0]]
const woven=weaveFixture(),tangent=clone(woven);tangent.geometry.curves[0].x=-.31;tangent.geometry.curves[1].x=.31
const shallow=clone(woven);shallow.geometry.curves[0].x=-.305;shallow.geometry.curves[1].x=.305
const emptyLens=clone(woven);[emptyLens.geometry.sites[6],emptyLens.geometry.sites[4]]=[emptyLens.geometry.sites[4],emptyLens.geometry.sites[6]]
const contained=clone(woven);contained.geometry.curves=[{type:'circle',x:0,y:0,r:.38},{type:'circle',x:.08,y:0,r:.22}]
const fixtures=[
  ['axis',minimal,'axis',true,true,'这条贯穿界环的直线上，有至少三座阵图的中心吗？','生成阵位于两端，增幅阵处于中间。'],
  ['axis-offset',offAxis,'axis',false,false,'这条贯穿界环的直线上，有至少三座阵图的中心吗？','右侧生成阵离开轴线，线上剩下两座完整阵图。'],
  ['axis-role',wrongAxis,'axis',true,false,'这条贯穿界环的直线上，有至少三座阵图的中心吗？','共轴仍成立；增幅阵位于端部，失去两侧生成阵的共同支撑。'],
  ['guard',small,'guard',true,true,'外围轮廓是否完整闭合，并围住中央阵图？','六座生成阵的中心落在边界，中央增幅阵完整处于内部。'],
  ['guard-role',wrongRole,'guard',true,false,'外围轮廓是否完整闭合，并围住中央阵图？','轮廓与位置保持相同；中央变为生成阵，外围有一座增幅阵。'],
  ['open',open,'guard',false,false,'外围轮廓是否完整闭合，并围住中央阵图？','右侧存在真实缺口，围合条件缺失。'],
  ['split',split,'guard',true,true,'四段首尾相接的圆弧是否形成完整围合？','四段圆弧组成同一个物理圆，接缝保持连续。'],
  ['interior',interior,'guard',true,true,'加上内部短线后，外围的完整围合还成立吗？','完整外轮廓保持。额外内线单独计费，围合资格仍成立。'],
  ['tails',shortTails,'guard',true,false,'外圈是否形成完整围合？','外圈闭合；生成阵中心位于圈内，短尾线接到边缘，属于另一种位置关系。'],
  ['weave',woven,'weave',true,true,'两个完整轮廓是否横交，且各自保留独有内部？','两侧独有区放生成阵，公共内部放增幅阵。'],
  ['tangent',tangent,'weave',false,false,'两个完整轮廓是否横交，且各自保留独有内部？','两个圆只在一点相切，共同内部面积为零。'],
  ['shallow',shallow,'weave',true,false,'两个完整轮廓是否横交，且各自保留独有内部？','轮廓确实横交，但公共区域容纳不下完整增幅阵。'],
  ['lens-role',emptyLens,'weave',true,false,'两个完整轮廓是否横交，且各自保留独有内部？','中央变为生成阵，增幅阵位于区域外；交织几何保留。'],
  ['contained',contained,'weave',false,false,'两个完整轮廓是否横交，且各自保留独有内部？','小圆位于大圆内部，属于包含关系。'],
]
const quiz=fixtures.map(([id,c,target,geometric,eligible,question,explanation])=>{
  const proof=evaluate(c),m=proof.model,detected=target==='axis'?m.facts.axes>0:target==='guard'?m.facts.enclosures>0:m.facts.woven>0,active=proof.result.groups.some(g=>g.kind===target)
  check(detected===geometric,id+' geometric expectation');check(active===eligible,id+' cooperation expectation')
  return{id,target,geometric,eligible,question,explanation,...proof}
})
near(quiz.find(c=>c.id==='split').model.length,standard.model.length);near(quiz.find(c=>c.id==='split').result.score,standard.result.score)
near(quiz.find(c=>c.id==='interior').result.score-standard.result.score,-RULES.inkCost*(quiz.find(c=>c.id==='interior').model.length-standard.model.length))
check(JSON.stringify(quiz.find(c=>c.id==='guard-role').model.facts)===JSON.stringify(standard.model.facts),'Role swap preserves geometric facts')
const duplicate=clone(small);duplicate.geometry.curves.push(clone(duplicate.geometry.curves[0]));const duplicated=evaluate(duplicate);near(duplicated.model.length,standard.model.length);near(duplicated.result.score,standard.result.score)
// Exact allocation replay using an independent bit-mask exhaustive solver.
for(const run of data.runs){
  const c=byId.get(run.winner),sc=scenarioFrom(data.scenarios.find(s=>s.id===run.scene)),scheme=data.schemes.find(s=>s.id===run.scheme),m=analyze(c.geometry),answer=bestAllocation(m,c.permutation,sc,scheme)
  near(answer.score,run.score);check(answer.complete,'Complete selection');check(answer.groups.length<18,'Small enough independent exhaustive case')
  let best=-Infinity;for(let mask=0;mask<2**answer.groups.length;mask++){
    const ids=new Set(),factors=Array.from({length:m.n},()=>({gen:1,m:1,T:1}));let valid=true
    for(let i=0;i<answer.groups.length;i++)if(mask&(1<<i)){const group=answer.groups[i];for(const f of group.factors){if(ids.has(f.site)){valid=false;break}ids.add(f.site);factors[f.site]={gen:f.gen,m:f.m,T:f.T}}if(!valid)break}
    if(valid){const score=sc.objective(sc.fast(c.permutation.map(i=>factors[i])).map(x=>x*answer.delivery));best=Math.max(best,score)}
  }
  near(best,answer.score);bruteChecks++
}
// Native current ley adjudication verifies the inherited full-axis convention.
let nativeAxisChecks=0
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-relations/vite-audit',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  const {buildLeyModel}=await server.ssrLoadModule('/src/core/ley/ley.ts')
  for(const q of quiz.filter(q=>q.target==='axis')){
    const points=q.geometry.sites.map((p,i)=>({...p,id:String(i),gen:q.result.genBySite[i]})),lines=q.model.curves.filter(c=>c.type==='line').map(c=>({id:c.id,a:point(c,c.lo),b:point(c,c.hi)})),native=buildLeyModel(points,lines,{tol:RULES.tolerance,maxLines:24})
    check(native.active.length===q.model.facts.axes,'Native co-axis adjudication');nativeAxisChecks++
  }
}finally{await server.close()}
// Same-scoring placement counterexample uses the actual seven-array winner.
const run=data.runs.find(r=>r.scene===sceneId&&r.scheme==='ordered'),winner=byId.get(run.winner),centre={x:winner.geometry.sites.reduce((a,p)=>a+p.x,0)/7,y:winner.geometry.sites.reduce((a,p)=>a+p.y,0)/7}
function translate(input,dx,dy){const g=clone(input);g.sites.forEach(p=>{p.x+=dx;p.y+=dy});g.curves.forEach(c=>{if(c.type==='circle'){c.x+=dx;c.y+=dy}else{c.a.x+=dx;c.a.y+=dy;c.b.x+=dx;c.b.y+=dy}});return g}
const centred={geometry:translate(winner.geometry,-centre.x,-centre.y),permutation:winner.permutation},centredProof=evaluate(centred);let far=centredProof,offset=0
for(let i=1;i<=60;i++){const dx=i*.01,g=translate(centred.geometry,dx,0);if(analyze(g).legal){const p=evaluate({geometry:g,permutation:winner.permutation});if(Math.abs(p.result.score-centredProof.result.score)<1e-9){far=p;offset=dx}}}
check(offset>.25,'Visibly displaced winner');near(far.result.score,centredProof.result.score)
const translation={scene:sceneId,before:centredProof,after:far,offset}
const cluttered=clone(centred),random=rng(0x22f0bad1);let additions=0
const segmentDistance=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)}
for(let i=0;i<80&&additions<5;i++){
  const next=clone(cluttered),angle=random()*TAU,line={type:'segment',a:polar(.165,angle),b:polar(.17,angle+.5)}
  // Keep the proof visible in the gallery, clear of the opaque whole-array thumbnails.
  if(next.geometry.sites.some(p=>segmentDistance(p,line.a,line.b)<centredProof.model.radius+.008))continue
  next.geometry.curves.push(line);const m=analyze(next.geometry);if(m.legal){const p=evaluate(next);if(JSON.stringify(p.result.factors)===JSON.stringify(centredProof.result.factors)){cluttered.geometry=next.geometry;additions++}}
}
const clutter={scene:sceneId,before:centredProof,after:evaluate(cluttered),additions};check(additions>0,'Clutter added');near(clutter.after.result.score-clutter.before.result.score,-RULES.inkCost*(clutter.after.model.length-clutter.before.model.length))
const sensitivity=[],marginals=[]
for(const scene of data.scenarios){
  const sc=scenarioFrom(scene),pool=data.candidates.filter(c=>c.permutation.length===scene.points.length)
  for(const strength of [.5,1,2])for(const quality of [false,true]){
    const rows=pool.map(c=>{const r=bestAllocation(c.model,c.permutation,sc,{strength,quality});return{id:c.id,score:r.score,kinds:[...new Set(r.groups.filter(g=>r.selected.includes(g.id)).map(g=>g.kind))].sort().join('+')||'none'}}).sort((a,b)=>b.score-a.score)
    sensitivity.push({scene:scene.id,strength,quality,winner:rows[0]})
  }
  const neutral=scene.points.map(()=>({gen:1,m:1,T:1})),values={}
  for(const key of ['gen','m','T']){const factors=neutral.map((f,i)=>({...f,[key]:key==='gen'?(scene.points[i].gen?2:1):(!scene.points[i].gen?2:1)}));values[key]=Math.exp(sc.objective(sc.fast(factors)))}
  marginals.push({scene:scene.id,doubleAll:values})
}
const diagnostics=data.candidates.map(c=>{const mean={x:c.geometry.sites.reduce((s,p)=>s+p.x,0)/c.model.n,y:c.geometry.sites.reduce((s,p)=>s+p.y,0)/c.model.n};return{id:c.id,centreOffset:Math.hypot(mean.x,mean.y),lines:c.model.curves.filter(c=>c.type==='line').length,circles:c.model.curves.filter(c=>c.type==='circle'&&c.closed).length}})
const result={checks,bruteChecks,nativeAxisChecks,maxError,quiz,translation,clutter,sensitivity,marginals,diagnostics,scope:'Source-grounded geometry and role consistency checks; the quiz is unadministered. Human recognition and subjective aesthetics remain unmeasured.'}
writeFileSync(dir+'/audit.json',JSON.stringify(result,null,2)+'\n')
writeFileSync(dir+'/checks.json',JSON.stringify({checks,bruteChecks,nativeAxisChecks,maxError,quizCases:quiz.length,translationOffset:offset,translationRelative:Math.exp(far.result.score-centredProof.result.score),clutterAdditions:additions,clutterRelative:Math.exp(clutter.after.result.score-clutter.before.result.score),sensitivityCases:sensitivity.length,humanParticipants:0},null,2)+'\n')
console.log(JSON.stringify({checks,bruteChecks,nativeAxisChecks,maxError,translationOffset:offset,quizCases:quiz.length,marginals,sensitivityKinds:sensitivity.map(v=>v.winner.kinds)}))
