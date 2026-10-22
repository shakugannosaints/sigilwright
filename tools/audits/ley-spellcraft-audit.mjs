import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {EXAMPLES} from './ley-spellcraft-examples.mjs'
import {POLICY,analyze,sequence,greedy,clone,shifted,dist,tangentStroke,segmentThrough,arc,polar} from './ley-spellcraft-rules.mjs'
const dir='docs/reviews/2026-10-23/ley-spellcraft';mkdirSync(dir,{recursive:true})
let checks=0,frames=0;const check=(v,message)=>{checks++;assert.ok(v,message)},near=(a,b)=>check(Math.abs(a-b)<1e-7,`${a} != ${b}`)
const proofs=[]
for(const e of EXAMPLES){
  for(let i=0;i<e.nodes.length;i++)for(let j=0;j<i;j++)check(dist(e.nodes[i],e.nodes[j])>e.nodes[i].r+e.nodes[j].r,'Whole arrays have separate footprints')
  for(const p of e.pool)if(p.curve.type==='arc')check(Math.abs(p.curve.bulge)<.85,'Arc supported by the shared finite-arc normalizer')
  check(new Set(e.hand).size===e.hand.length,'Each narrative step adds one distinct stroke')
  const hand=sequence(e.nodes,e.pool,e.hand),g=greedy(e.nodes,e.pool,e.budget)
  for(const states of[hand,g.states])for(let k=0;k<states.length;k++){
    const state=states[k];frames++;near(state.model.score,POLICY.base+state.model.gross-state.model.cost)
    if(k){check(state.ids.length===states[k-1].ids.length+1,'One stroke per step');check(state.delta>0,'Every selected step increases the experimental reward')}
    const raw=state.ids.map(id=>e.pool.find(p=>p.id===id).curve)
    if(raw.length){near(analyze(e.nodes,[...raw,clone(raw.at(-1))]).score,state.model.score);near(analyze(e.nodes,[...raw,clone(raw.at(-1))]).length,state.model.length)}
  }
  // Independent check of the finite, one-step candidate ranking at each chosen action.
  for(let k=0;k<g.ids.length;k++){const prefix=g.ids.slice(0,k),chosen=e.pool.find(p=>p.id===g.ids[k]),score=analyze(e.nodes,[...prefix.map(id=>e.pool.find(p=>p.id===id).curve),chosen.curve]).score;for(const candidate of e.pool.filter(p=>!prefix.includes(p.id)))check(score+1e-8>=analyze(e.nodes,[...prefix.map(id=>e.pool.find(p=>p.id===id).curve),candidate.curve]).score,'Greedy action maximizes the next score in its disclosed pool')}
  // Rigid motion is a desired invariance in this experiment, independent of page centering.
  const raw=e.hand.map(id=>e.pool.find(p=>p.id===id).curve),angle=.37,transform=p=>({x:Math.cos(angle)*p.x-Math.sin(angle)*p.y+.12,y:Math.sin(angle)*p.x+Math.cos(angle)*p.y-.08}),ns=e.nodes.map(p=>({...p,...transform(p)})),rs=raw.map(p=>({...p,a:transform(p.a),b:transform(p.b)}))
  near(analyze(ns,rs).score,hand.at(-1).model.score)
  const offset=[...raw.slice(0,-1),shifted(raw.at(-1))],shift=analyze(e.nodes,offset)
  check(shift.score<hand.at(-1).model.score,'Offset last stroke breaks actual geometric relations')
  proofs.push({...e,story:hand,greedy:{ids:g.ids,states:g.states,choices:g.choices.map(rows=>rows.slice(0,5))},offset:{raw:offset,model:shift}})
}
// Independent elementary tangent oracle: foot lies on the circle; radius is perpendicular.
const a={x:0,y:0,r:.08,label:'A'},b={x:.6,y:0,r:.08,label:'B'},upper=tangentStroke(a,b,1),lower=tangentStroke(a,b,-1)
for(const line of[upper,lower]){
  const dx=line.b.x-line.a.x,dy=line.b.y-line.a.y,den=dx*dx+dy*dy,t=((b.x-line.a.x)*dx+(b.y-line.a.y)*dy)/den,foot={x:line.a.x+t*dx,y:line.a.y+t*dy}
  near(dist(foot,b),b.r);near((foot.x-b.x)*dx+(foot.y-b.y)*dy,0);near((a.x-line.a.x)*dy-(a.y-line.a.y)*dx,0)
}
const one=analyze([a,b],[upper]),two=analyze([a,b],[upper,lower]);near(one.gross,12);near(two.gross,32)
check(analyze([a,b],[shifted(upper)]).facts.every(f=>f.type!=='tangent'),'Nearby line is not tangent')
const centreLine=segmentThrough(a,b);check(analyze([a,b],[centreLine]).facts.every(f=>f.type!=='tangent'),'Passing through the target is distinct from tangency')
const ns=[{x:0,y:0,r:.06,label:'C'},{x:.4,y:0,r:.06,label:'R'},{x:0,y:.4,r:.06,label:'U'}],lines=[segmentThrough(ns[0],ns[1]),segmentThrough(ns[0],ns[2])],crossed=analyze(ns,lines)
near(crossed.totals.cross,16);near(analyze(ns,[lines[0],lines[0]]).totals.cross??0,0)
const focus={x:0,y:0,r:.06,label:'F'},arcNodes=[focus,...[.3,.55].flatMap(r=>[-.6,.6].map(theta=>({...polar(focus,r,theta),r:.06,label:r+':'+theta})))],arcs=[arc(focus,.3,-.9,1.8),arc(focus,.55,-.9,1.8)]
near(analyze(arcNodes,arcs).totals.orbit,12)
const displaced=clone(arcNodes);displaced[0].x=.02;near(analyze(displaced,arcs).totals.orbit??0,0)
const long=arc(focus,.3,-.9,1.8),split=[arc(focus,.3,-.9,.9),arc(focus,.3,0,.9)];near(analyze(arcNodes,[long]).score,analyze(arcNodes,split).score)
for(const sweep of[0,Math.PI]){checks++;assert.throws(()=>arc(focus,.3,0,sweep))}
const paths=['tools/audits/ley-spellcraft-rules.mjs','tools/audits/ley-spellcraft-examples.mjs','tools/audits/ley-structure-geometry.mjs','tools/audits/ley-diversity-geometry.mjs'],sourceHashes=Object.fromEntries(paths.map(p=>[p,createHash('sha256').update(readFileSync(p,'utf8').replaceAll('\r\n','\n')).digest('hex')]))
const summary={date:'2026-10-23',checks,frames,humanParticipants:0,nativeEconomy:false,policy:POLICY,sourceHashes,examples:proofs.map(e=>({id:e.id,title:e.title,arrays:e.nodes.length,candidates:e.pool.length,budget:e.budget,story:e.story.map(s=>({stroke:s.ids.at(-1)??null,score:s.model.score,delta:s.delta,totals:s.model.totals})),greedy:e.greedy.states.map(s=>({stroke:s.ids.at(-1)??null,score:s.model.score,delta:s.delta,totals:s.model.totals})),offsetScore:e.offset.model.score})),scope:'Hand-constructed fixed arrays; exact finite geometry and experimental points. Greedy is one-step selection within the disclosed finite pool. Human magic-feel preference and native economy remain unmeasured.'}
writeFileSync(dir+'/data.json',JSON.stringify({policy:POLICY,examples:proofs},null,2)+'\n');writeFileSync(dir+'/checks.json',JSON.stringify(summary,null,2)+'\n')
console.log(JSON.stringify({checks,frames,examples:summary.examples.map(e=>({id:e.id,pool:e.candidates,steps:e.budget,story:e.story.at(-1).score,greedy:e.greedy.at(-1).score}))}))
