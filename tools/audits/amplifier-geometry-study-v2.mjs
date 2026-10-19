/** Frozen offline prototype: baseline usability and interacting geometric laws. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {analyze,empty,merge,addCircle,addStar,addMoon,normalize,transform,verifiedSeals,
  circleCircle,dist,mid,round,EPS,CAPACITY,INPUTS,RADIUS,MIN_FEATURE} from './amplifier-geometry-study.mjs'
import {evaluateV1,runV1,orbits} from './amplifier-geometry-study-v1.mjs'

const OUT=resolve('docs/reviews/2026-10-20/amplifier-geometry/v2'),TAU=2*Math.PI
const near=(a,b,t=1e-6)=>Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b))
const circleId=c=>[c.x,c.y,c.r].map(v=>round(v,9)).join(',')
const areaCache=new Map(),factCache=new WeakMap()

function diskPairArea(a,b) {
  const d=dist(a,b),r=a.r,s=b.r
  if(d>=r+s)return 0
  if(d<=Math.abs(r-s))return Math.PI*Math.min(r,s)**2
  const clamp=x=>Math.max(-1,Math.min(1,x))
  return r*r*Math.acos(clamp((d*d+r*r-s*s)/(2*d*r)))+s*s*Math.acos(clamp((d*d+s*s-r*r)/(2*d*s)))
    -.5*Math.sqrt(Math.max(0,(-d+r+s)*(d+r-s)*(d-r+s)*(d+r+s)))
}
/** Intersection of 1–4 real disks, integrated between all boundary crossings. */
export function diskIntersectionArea(input,fine=false) {
  const all=input.filter((c,i)=>!input.slice(0,i).some(o=>dist(c,o)<1e-12&&Math.abs(c.r-o.r)<1e-12))
  const cs=all.filter((c,i)=>!all.some((o,j)=>i!==j&&dist(c,o)+o.r<c.r+1e-12))
  if(cs.length===1)return Math.PI*cs[0].r**2
  if(cs.length===2)return diskPairArea(...cs)
  const lo=Math.max(...cs.map(c=>c.x-c.r)),hi=Math.min(...cs.map(c=>c.x+c.r))
  if(lo>=hi)return 0
  for(let i=0;i<cs.length;i++)for(let j=0;j<i;j++)if(dist(cs[i],cs[j])>=cs[i].r+cs[j].r)return 0
  const breaks=[lo,hi,...cs.map(c=>c.x)]
  for(let i=0;i<cs.length;i++)for(let j=0;j<i;j++)breaks.push(...circleCircle(cs[i],cs[j]).map(p=>p.x))
  const xs=[...new Set(breaks.filter(x=>x>=lo&&x<=hi))].sort((a,b)=>a-b)
  const f=x=>{
    let low=-Infinity,high=Infinity
    for(const c of cs){const h=Math.sqrt(Math.max(0,c.r*c.r-(x-c.x)**2));low=Math.max(low,c.y-h);high=Math.min(high,c.y+h)}
    return Math.max(0,high-low)
  }
  function integrate(a,b,fa,fm,fb,whole,tol,depth) {
    const m=(a+b)/2,fl=f((a+m)/2),fr=f((m+b)/2),l=(m-a)*(fa+4*fl+fm)/6,r=(b-m)*(fm+4*fr+fb)/6,delta=l+r-whole
    if(!depth||Math.abs(delta)<15*tol)return l+r+delta/15
    return integrate(a,m,fa,fl,fm,l,tol/2,depth-1)+integrate(m,b,fm,fr,fb,r,tol/2,depth-1)
  }
  let result=0
  for(let i=1;i<xs.length;i++) {
    const a=xs[i-1],b=xs[i];if(b-a<1e-12)continue
    const fa=f(a),fm=f((a+b)/2),fb=f(b)
    result+=integrate(a,b,fa,fm,fb,(b-a)*(fa+4*fm+fb)/6,(fine?1e-10:1e-7)*(b-a)/(hi-lo),16)
  }
  return Math.max(0,result)
}
function cachedIntersection(cs,fine) {
  const scale=Math.max(...cs.map(c=>Math.hypot(c.x,c.y)+c.r)),normalized=cs.map(c=>({x:c.x/scale,y:c.y/scale,r:c.r/scale}))
  const id=(fine?'f:':'c:')+normalized.map(circleId).sort().join(';')
  let area=areaCache.get(id)
  if(area===undefined){area=diskIntersectionArea(normalized,fine);areaCache.set(id,area);if(areaCache.size>30000)areaCache.delete(areaCache.keys().next().value)}
  return area*scale*scale
}
const footprint=u=>u.type==='star'?[[{...u.w.c,r:u.w.r}]]:u.type==='moon'?[[u.w.a,u.w.b]]:u.circles.slice(1).map(c=>[c])
function footprintOverlap(a,b,fine) {
  let sum=0
  for(const x of a)for(const y of b)sum+=cachedIntersection([...x,...y],fine)
  return sum
}

/** Exact whole-ink matching with a spatial index; finite orders above 32 count. */
export function geometrySymmetry(doc) {
  const tolerance=4e-6,bucket=p=>[Math.floor(p.x/tolerance),Math.floor(p.y/tolerance)]
  const build=(items,position)=>{
    const map=new Map()
    for(const item of items){const p=position(item),key=bucket(p).join(','),list=map.get(key)??[];list.push(item);map.set(key,list)}
    return p=>{const [x,y]=bucket(p),out=[];for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)out.push(...(map.get(`${x+i},${y+j}`)??[]));return out}
  }
  const circles=build(doc.circles,c=>c),lines=build(doc.lines,l=>mid(l.a,l.b)),close=(a,b)=>dist(a,b)<tolerance
  const preserves=map=>doc.circles.every(c=>circles(map(c)).some(o=>close(map(c),o)&&Math.abs(c.r-o.r)<tolerance))&&
    doc.lines.every(l=>{const a=map(l.a),b=map(l.b);return lines(mid(a,b)).some(o=>(close(a,o.a)&&close(b,o.b))||(close(a,o.b)&&close(b,o.a)))})
  const centeredCircles=doc.circles.every(c=>Math.hypot(c.x,c.y)<tolerance)
  if(!doc.lines.length&&centeredCircles)return {rotation:'continuous',mirror:true}
  // Rotation must preserve primitive length and distance from the origin. Its
  // order therefore divides every noncentral orbit bucket's cardinality. This
  // is an upper bound only: candidates still require full actual-ink matching.
  const orbitBuckets=[]
  function orbitCount(kind,size,radius,weight=1) {
    let bucket=orbitBuckets.find(b=>b.kind===kind&&Math.abs(b.size-size)<tolerance&&Math.abs(b.radius-radius)<tolerance)
    if(!bucket){bucket={kind,size,radius,count:0};orbitBuckets.push(bucket)}bucket.count+=weight
  }
  for(const c of doc.circles){const radius=Math.hypot(c.x,c.y);if(radius>tolerance)orbitCount('circle',c.r,radius)}
  for(const l of doc.lines){const p=mid(l.a,l.b),radius=Math.hypot(p.x,p.y);orbitCount(radius>tolerance?'line':'diameter',dist(l.a,l.b),radius,radius>tolerance?1:2)}
  const gcd=(a,b)=>b?gcd(b,a%b):a,maxOrder=orbitBuckets.reduce((n,b)=>gcd(n,b.count),0)
  let rotation=1
  for(let n=maxOrder;n>=2;n--){const c=Math.cos(TAU/n),s=Math.sin(TAU/n);if(preserves(p=>({x:c*p.x-s*p.y,y:s*p.x+c*p.y}))){rotation=n;break}}
  const anchors=[...doc.circles.map(c=>({p:c,kind:'circle',size:c.r})),...doc.lines.map(l=>({p:mid(l.a,l.b),kind:'line',size:dist(l.a,l.b)}))]
    .filter(a=>Math.hypot(a.p.x,a.p.y)>tolerance)
  if(!anchors.length)for(const l of doc.lines)anchors.push({p:l.a,kind:'end',size:dist(l.a,l.b)},{p:l.b,kind:'end',size:dist(l.a,l.b)})
  let mirror=false
  const anchor=anchors[0]
  if(anchor)for(const b of anchors)if(b.kind===anchor.kind&&Math.abs(b.size-anchor.size)<tolerance&&Math.abs(Math.hypot(b.p.x,b.p.y)-Math.hypot(anchor.p.x,anchor.p.y))<tolerance) {
    const angle=(Math.atan2(anchor.p.y,anchor.p.x)+Math.atan2(b.p.y,b.p.x))/2,c=Math.cos(2*angle),s=Math.sin(2*angle)
    if(preserves(p=>({x:c*p.x+s*p.y,y:s*p.x-c*p.y}))){mirror=true;break}
  }
  return {rotation,mirror}
}

/** Only nested-orbit proofs can form a strictly decreasing, equal-ratio chain. */
function chainLengths(e) {
  const result=e.units.map(()=>1),children=e.units.map(()=>[])
  for(const edge of e.relations)if(edge.kind==='nested-orbit') {
    const a=e.units[edge.a],b=e.units[edge.b]
    if(a.type!=='star'||b.type!=='star')continue
    if(a.w.r>b.w.r)children[edge.a].push(edge.b);else children[edge.b].push(edge.a)
  }
  function walk(path,ratios) {
    if(path.length>=3)for(const i of path)result[i]=Math.max(result[i],path.length)
    if(path.length===5)return
    const last=path.at(-1)
    for(const next of children[last]) {
      const ratio=e.units[next].w.r/e.units[last].w.r
      const rs=[...ratios,ratio]
      if(Math.max(...rs)/Math.min(...rs)<=1.02+1e-9)walk([...path,next],rs)
    }
  }
  for(let i=0;i<e.units.length;i++)if(e.units[i].type==='star')walk([i],[])
  return result
}

function facts(e,fine) {
  if(!fine&&factCache.has(e))return factCache.get(e)
  const footprints=e.units.map(footprint),areas=footprints.map(f=>f.reduce((a,cs)=>a+cachedIntersection(cs,fine),0)),crowding=e.units.map(()=>0)
  for(let i=0;i<e.units.length;i++)for(let j=0;j<i;j++) {
    const c=Math.max(0,Math.min(1,footprintOverlap(footprints[i],footprints[j],fine)/Math.sqrt(areas[i]*areas[j])))
    crowding[i]+=c;crowding[j]+=c
  }
  const body=transform(e.base.d,1/e.base.extent),sym=geometrySymmetry(body),order=sym.rotation==='continuous'?12:sym.rotation
  const f={crowding,chains:chainLengths(e),symmetry:sym,S:1+.06*(Math.min(order,12)-1)+(sym.mirror?.12:0),
    W:e.base.d.circles.length+.4*e.base.d.lines.length,
    support:e.units.map(u=>{
      if(u.type!=='star')return {orbits:0,supported:0}
      const tangent=u.w.r*Math.cos(Math.PI*u.w.k/u.w.n)
      const internal=u.orbits.filter(o=>o.r<u.w.r-EPS&&Math.abs(o.r-tangent)>4*EPS)
      const circles=e.base.d.circles.map(c=>({x:c.x/e.base.extent,y:c.y/e.base.extent,r:c.r/e.base.extent}))
      return {orbits:internal.length,supported:internal.filter(o=>circles.some(c=>dist(c,u.w.c)<4*EPS&&Math.abs(c.r-o.r)<4*EPS)).length}
    })}
  if(!fine)factCache.set(e,f)
  return f
}

export function evaluateV2(input,base=analyze(input),e=evaluateV1(input,base),{fine=false,disabled=[],selfSupport=false}={}) {
  const f=facts(e,fine),B=1-Math.exp(-f.W/6),off=new Set(disabled),S=off.has('symmetry')?1:f.S
  const groups=e.groups.map(g=>{
    const contributions=g.units.map(u=>{
      const i=e.units.indexOf(u),crowding=f.crowding[i],retention=off.has('overlap')?1:.85**(4*Math.max(0,crowding-.75))
      const participation=off.has('scale')?1:u.R/g.R,chain=off.has('chain')?1:1+.4*Math.max(0,f.chains[i]-2)
      const support=f.support[i],selfRetention=selfSupport&&!off.has('selfSupport')?.9**Math.max(0,support.orbits-support.supported-3):1
      return {type:u.type,n:u.w.n,k:u.w.k,q:u.q,crowding,retention,participation,chainLength:f.chains[i],chain,
        ...(selfSupport?{internalOrbits:support.orbits,supportedOrbits:support.supported,selfRetention}:{}),value:u.q*retention*participation*chain*selfRetention}
    })
    const ring=.75*Math.sqrt(g.rings.reduce((s,c)=>s+(off.has('scale')?1:(c.r/g.R)**2),0)),Q=contributions.reduce((s,c)=>s+c.value,0)+ring
    const m=1+base.eta*(1.5*B+2*S*Math.sqrt(Q)*(1-.65*g.a)),T=10+50*B+60*g.a*Math.sqrt(Q)
    return {...g,Q,m,T,contributions,ring}
  })
  const fallback={type:'自由圆线',signature:'baseline',a:0,Q:0,m:1+base.eta*1.5*B,T:f.W?10+50*B:0,units:[],rings:[],contributions:[],ring:0}
  return {base,e,groups:[fallback,...groups],facts:f,B,S,legal:base.feature>=MIN_FEATURE-EPS&&f.W>0}
}
const bestAt=(e,I)=>e.groups.map(g=>({g,output:I+(g.m-1)*Math.min(I,g.T)})).sort((a,b)=>b.output-a.output)[0]
const steps=n=>Array.from({length:Math.floor((n-1)/2)},(_,i)=>i+1)
const star=(n,k,r=RADIUS,phase=0,rings=0)=>addStar(empty(),n,k,r,phase,{x:0,y:0},rings)

export function runProbeStudy({selfSupport=false}={}) {
  const probes=[],stackSweep=[]
  function record(doc,id,label) {
    const d=normalize(doc),base=analyze(d,true),e1=evaluateV1(d,base,true),e=evaluateV2(d,base,e1,{fine:true,selfSupport})
    return {id,label,legal:e.legal,geometry:{circles:base.d.circles,lines:base.d.lines},source:base.d,
      load:round(base.load),eta:round(base.eta),symmetry:e.facts.symmetry,S:round(e.S),
      maxChain:Math.max(0,...e.facts.chains),crowding:e.facts.crowding.map(c=>round(c)),
      inputs:INPUTS.map(I=>{const v=bestAt(e,I);return {input:I,output:round(v.output),m:round(v.g.m),T:round(v.g.T),Q:round(v.g.Q),type:v.g.type,
        retention:v.g.contributions.map(c=>round(c.retention)),activeUnits:v.g.units.length}})}
  }
  const w=verifiedSeals(star(9,2))[0],orbit=orbits(w).find(o=>o.r<w.r-EPS&&o.r/w.r>.3&&o.points.length===9)
  const ratio=orbit.r/w.r,turn=Math.atan2(orbit.points[0].y,orbit.points[0].x)
  const defs=Array.from({length:3},(_,i)=>({n:9,k:2,r:RADIUS*ratio**i,phase:turn*i}))
  const build=ds=>merge(...ds.map(w=>star(w.n,w.k,w.r,w.phase)))
  probes.push(record(build(defs),'chain-aligned','三层完整对应＋等比递阶'))
  for(const amount of [.00001,.001,.01]) {
    probes.push(record(build(defs.map((w,i)=>i===2?{...w,phase:w.phase+amount}:w)),`phase-${amount}`,`最内层相位＋${amount}弧度`))
    probes.push(record(build(defs.map((w,i)=>i===2?{...w,r:w.r*(1+amount)}:w)),`radius-${amount}`,`最内层半径＋${round(amount*100,3)}%`))
  }
  probes.push(record(build(defs.map((w,i)=>i===2?{...w,k:3}:w)),'step-changed','最内层步长2改为3'))
  probes.push(record(build(defs.slice(0,2)),'chain-two','只保留前两层'))
  probes.push(record(build(defs.map((w,i)=>({...w,r:[.94,.71,.45][i],phase:[0,.1,.37][i]}))),'chain-random','相同点数、线数，随意叠放三层'))
  let pile=empty()
  for(let layers=1;layers<=8;layers++) {
    pile=merge(pile,star(17,9-layers))
    stackSweep.push({...record(pile,`stack-${layers}`,`17点同顶堆叠 ${layers}层`),layers})
  }
  return {chain:{n:9,k:2,ratio:round(ratio),turn:round(turn)},probes,stackSweep}
}

export function verifySelfSupport() {
  const verification=verifyV2();let checks=verification.checks
  const d=star(17,8,.8),plain=evaluateV2(d,undefined,undefined,{selfSupport:true}),u=plain.e.units[0]
  const orbit=u.orbits.find(o=>o.r<u.w.r-EPS&&Math.abs(o.r-u.w.r*Math.cos(Math.PI*u.w.k/u.w.n))>EPS)
  assert(orbit);checks++
  const correct=merge(d),wrong=merge(d)
  addCircle(correct,{x:0,y:0,r:orbit.r*plain.base.extent})
  addCircle(wrong,{x:0,y:0,r:orbit.r*plain.base.extent*1.01})
  const c=evaluateV2(correct,undefined,undefined,{selfSupport:true}),w=evaluateV2(wrong,undefined,undefined,{selfSupport:true})
  const contribution=e=>e.groups.find(g=>g.units.length).contributions[0]
  assert.equal(contribution(c).supportedOrbits,contribution(plain).supportedOrbits+1);checks++
  assert.equal(contribution(w).supportedOrbits,contribution(plain).supportedOrbits);checks++
  assert(contribution(c).selfRetention>contribution(plain).selfRetention);checks++
  const duplicate=evaluateV2(merge(correct,correct),undefined,undefined,{selfSupport:true})
  assert.equal(contribution(duplicate).supportedOrbits,contribution(c).supportedOrbits);checks++
  const moved=evaluateV2(transform(correct,.4,.371),undefined,undefined,{selfSupport:true})
  assert(near(contribution(moved).selfRetention,contribution(c).selfRetention));checks++
  assert.equal(evaluateV2(star(5,1),undefined,undefined,{selfSupport:true}).facts.support[0].orbits,0);checks++
  return {checks,passed:true}
}

export function verifyV2() {
  let checks=0
  const eq=(a,b,tol=2e-5)=>{assert(near(a,b,tol),`${a} != ${b}`);checks++}
  const disk={x:0,y:0,r:.6},touch={x:1.2,y:0,r:.6}
  eq(diskIntersectionArea([disk]),Math.PI*.36);eq(diskIntersectionArea([disk,touch]),0)
  eq(diskIntersectionArea([disk,{x:0,y:0,r:.3}]),Math.PI*.09)
  const a={x:-.25,y:0,r:.5},b={x:.25,y:0,r:.5},exact=.5*Math.acos(.5)-.25*Math.sqrt(.75)
  eq(diskIntersectionArea([a,b]),exact);eq(diskIntersectionArea([a,b,{x:0,y:0,r:1}],true),exact)
  eq(diskIntersectionArea([a,b,a]),exact)
  const tri=[a,b,{x:0,y:.25,r:.5}],s=.43
  eq(diskIntersectionArea(tri.map(c=>({x:s*c.x,y:s*c.y,r:s*c.r})),true),s*s*diskIntersectionArea(tri,true))
  const one=star(9,3,.8),ev=evaluateV2(one),g=bestAt(ev,5).g
  for(const scale of [.2,.8,1.1])for(const angle of [0,.371]) {
    const x=evaluateV2(transform(one,scale,angle)),h=bestAt(x,5).g
    eq(h.Q,g.Q);eq(h.m,g.m);eq(h.T,g.T);eq(x.base.load,ev.base.load)
  }
  const dup=evaluateV2(merge(one,one)),split=evaluateV2({...one,lines:one.lines.flatMap(l=>[{a:l.a,b:mid(l.a,l.b)},{a:mid(l.a,l.b),b:l.b}])})
  for(const x of [dup,split]){eq(x.base.load,ev.base.load);eq(bestAt(x,5).output,bestAt(ev,5).output)}
  const sketch=empty();for(const [x,y,r] of [[-.3,.1,.25],[.2,.3,.19],[.27,-.2,.31]])addCircle(sketch,{x,y,r})
  const free=evaluateV2(sketch)
  assert.equal(free.e.groups.length,0);checks++
  assert(bestAt(free,5).output>=7.5);assert(bestAt(free,80).output>=96);checks+=2
  assert.deepEqual(geometrySymmetry(normalize(star(49,24))),{rotation:49,mirror:true});checks++
  const piles=[];for(let k=1;k<=7;k++)piles.push(star(17,k))
  const packed=evaluateV2(merge(...piles)),untaxed=evaluateV2(merge(...piles),undefined,undefined,{disabled:['overlap']})
  assert(packed.facts.crowding.every(c=>c>5.9));assert(bestAt(packed,5).output<bestAt(untaxed,5).output);checks+=2
  const w=verifiedSeals(star(9,2))[0],orbit=orbits(w).find(o=>o.r<w.r-EPS&&o.r/w.r>.3&&o.points.length===9)
  assert(orbit);checks++
  let chain=star(9,2),r=RADIUS,phase=0,ratio=orbit.r/w.r,turn=Math.atan2(orbit.points[0].y,orbit.points[0].x)
  for(let i=1;i<3;i++){r*=ratio;phase+=turn;chain=merge(chain,star(9,2,r,phase))}
  const aligned=evaluateV2(chain),moved={...chain,seals:chain.seals.slice(0,2),circles:chain.circles.slice(0,2),lines:chain.lines.slice(0,18)}
  assert(aligned.facts.chains.every(n=>n===3));assert(evaluateV2(moved).facts.chains.every(n=>n<3));checks+=2
  const noise=merge(one);addCircle(noise,{x:.31,y:.12,r:.08})
  assert(evaluateV2(noise).S<ev.S);checks++
  const tiny=transform(star(7,3),.3),moon=addMoon(empty(),.48,.6),v=evaluateV2(merge(tiny,moon))
  assert(v.groups.filter(x=>x.units.length).flatMap(x=>x.contributions).every(c=>c.retention<=1));checks++
  return {checks,passed:true}
}

function extraCandidates(add,maxPoints=49) {
  for(let n=26;n<=maxPoints;n++)for(const k of steps(n))for(const rings of [0,2,3])add(star(n,k,RADIUS,0,rings),'expanded-seal',`${n}点／步长${k}／界环${rings}`)
  for(let n=3;n<=maxPoints;n++)for(let k=1;k<Math.floor((n-1)/2);k++)add(merge(star(n,k),star(n,k+1)),'expanded-double',`${n}点同顶 ${k}＋${k+1}`)
  for(let n=3;n<=31;n++)for(const k of steps(n)) {
    const w=verifiedSeals(star(n,k))[0]
    for(const orbit of orbits(w).filter(o=>o.r<w.r-EPS&&o.r/w.r>.3&&o.points.length===n)) {
      const ratio=orbit.r/w.r,turn=Math.atan2(orbit.points[0].y,orbit.points[0].x)
      for(const rings of [0,2]) {
        let doc=star(n,k,RADIUS,0,rings)
        for(let length=2;length<=5;length++) {
          doc=merge(doc,star(n,k,RADIUS*ratio**(length-1),turn*(length-1),rings))
          if(length>=3)add(doc,'harmonic-chain',`${n}/${k} ${length}层递阶／比${round(ratio,4)}／界环${rings}`)
        }
      }
    }
  }
  let state=20261021
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
  for(let i=0;i<300;i++) {
    const d=empty(),count=3+Math.floor(random()*10)
    // Every sketch has W >= 3. The remaining circles/lines are unconstrained.
    for(let j=0;j<count;j++)if(j<3||random()<.5) {
      const angle=random()*TAU,rho=random()*.55;addCircle(d,{x:rho*Math.cos(angle),y:rho*Math.sin(angle),r:.08+random()*.25})
    } else d.lines.push({a:{x:random()*1.4-.7,y:random()*1.4-.7},b:{x:random()*1.4-.7,y:random()*1.4-.7}})
    add(d,'casual',`普通自由圆线 ${i+1}`)
  }
}

const compare=(a,b)=>{const delta=b.target-a.target;return Math.abs(delta)>2e-5*Math.max(1,a.target,b.target)?delta:a.base.load-b.base.load}
function svg(row) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.06 -1.06 2.12 2.12" role="img" aria-label="'+row.id+'">\n'+
    '<rect x="-1.06" y="-1.06" width="2.12" height="2.12" fill="#fff"/><circle cx="0" cy="0" r="1" fill="none" stroke="#aaa" stroke-width=".0025"/>\n'+
    '<g fill="none" stroke="#222" stroke-width=".0045">\n'+row.geometry.circles.map(c=>`<circle cx="${c.x}" cy="${c.y}" r="${c.r}"/>`).join('\n')+'\n'+
    row.geometry.lines.map(l=>`<path d="M${l.a.x},${l.a.y} L${l.b.x},${l.b.y}"/>`).join('\n')+'\n</g></svg>\n'
}

export function runV2({writeArtifacts=true,quiet=false,selfSupport=false,onCandidate}={}) {
  const out=selfSupport?resolve(OUT,'../v2-1'):OUT,model=selfSupport?'v2-1':'v2'
  const compute=(d,b,e,options={})=>evaluateV2(d,b,e,{...options,selfSupport})
  const verification=selfSupport?verifySelfSupport():verifyV2(),records=[],poolCounts={v1:0,new:0,continuous:0},lists={v1:INPUTS.map(()=>({output:[],perLoad:[]})),v2:INPUTS.map(()=>({output:[],perLoad:[]}))}
  function add(doc,family,label,base,e1,origin='new') {
    base??=analyze(normalize(doc));e1??=evaluateV1(base.d,base)
    const e2=compute(base.d,base,e1),record={doc:base.d,base,e1,e2,family,label,origin,index:records.length}
    records.push(record);poolCounts[origin]++
    onCandidate?.(base.d,family,label,base,e1,e2)
    if(!quiet&&records.length%3000===0)console.log(JSON.stringify({evaluated:records.length}))
    if(!e2.legal)return record
    for(const [i,I] of INPUTS.entries())for(const [model,e] of [['v1',e1],['v2',e2]])if(e.groups.length) {
      const v=bestAt(e,I)
      for(const goal of ['output','perLoad']) {
        const row={...record,model,I,...v,target:(v.output-I)/(goal==='perLoad'?base.load:1)},list=lists[model][i][goal]
        list.push(row);list.sort(compare);if(list.length>20)list.pop()
      }
    }
    return record
  }
  const v1=runV1({writeArtifacts:false,quiet:true,onCandidate:(d,f,l,b,e)=>add(d,f,l,b,e,'v1')})
  assert.equal(JSON.stringify(v1),readFileSync(resolve(OUT,'../v1/results.json'),'utf8').trim(),'V1 replay changed')
  extraCandidates(add,selfSupport?65:49)
  if(selfSupport) {
    const seeds=new Set()
    for(const I of INPUTS)for(const r of records.filter(r=>r.e2.legal&&r.e1.units.length===1&&r.e1.units[0].type==='star'&&r.doc.circles.length>=4)
      .sort((a,b)=>bestAt(b.e2,I).output-bestAt(a.e2,I).output).slice(0,100))seeds.add(r)
    for(const seed of seeds) {
      const unit=seed.e1.units[0],r=unit.w.r*seed.base.extent,tangent=r*Math.cos(Math.PI*unit.w.k/unit.w.n)
      const support=seed.doc.circles.filter(c=>Math.abs(c.r-r)>EPS&&Math.abs(c.r-tangent)>EPS).sort((a,b)=>a.r-b.r)
      for(let remove=0;remove<=Math.min(4,support.length);remove++)for(const removeTangent of [false,true]) {
        if(!remove&&!removeTangent)continue
        const removed=new Set(support.slice(0,remove))
        const circles=seed.doc.circles.filter(c=>!removed.has(c)&&(!removeTangent||Math.abs(c.r-tangent)>EPS))
        add({...seed.doc,circles},'support-pruning',`${unit.w.n}/${unit.w.k} 保留${support.length-remove}支撑轨道／${removeTangent?'去掉':'保留'}切距环`)
      }
    }
  }
  // Refine the real v2 objective, not v1's throughput equality. Each coarse
  // family finalist supplies a local bracket; no global optimum is claimed.
  const moonSeeds=new Map()
  for(const record of records)if(record.e2.legal&&record.e1.units.some(u=>u.type==='moon'))for(const [i,I] of INPUTS.entries()) {
    const v=bestAt(record.e2,I),key=`${i}|${record.e1.units.filter(u=>u.type==='star').map(u=>`${u.w.n}/${u.w.k}`).sort().join('+')}|${record.base.alignedRings}`
    const old=moonSeeds.get(key),r={record,...v,I,i};if(!old||v.output>old.output)moonSeeds.set(key,r)
  }
  const selected=[]
  for(const I of INPUTS)selected.push(...[...moonSeeds.values()].filter(r=>r.I===I&&r.record.e1.units.every(u=>u.type==='star'||u.type==='moon')).sort((a,b)=>b.output-a.output).slice(0,8))
  for(const seed of selected) {
    const units=seed.record.e1.units,moon=units.find(u=>u.type==='moon'),q0=dist(moon.w.a,moon.w.b)/moon.w.a.r,stars=units.filter(u=>u.type==='star')
    const make=q=>{const d=addMoon(empty(),.48,.48*q),h=.48*Math.sqrt(1-q*q/4);for(const u of stars)addStar(d,u.w.n,u.w.k,h,Math.PI/2,{x:0,y:0},seed.record.base.alignedRings?3:0);return d}
    let lo=Math.max(.01,q0-.16),hi=Math.min(1.95,q0+.16)
    for(let iteration=0;iteration<20;iteration++) {
      const left=lo+(hi-lo)/3,right=hi-(hi-lo)/3
      const a=add(make(left),'v2-continuous',`双月圆距精化 ${round(left,6)}／输入${seed.I}`,undefined,undefined,'continuous')
      const b=add(make(right),'v2-continuous',`双月圆距精化 ${round(right,6)}／输入${seed.I}`,undefined,undefined,'continuous')
      if(bestAt(a.e2,seed.I).output<bestAt(b.e2,seed.I).output)lo=left;else hi=right
    }
  }
  function pack(row,id) {
    const base=analyze(row.doc,true),e1=evaluateV1(row.doc,base,true),e=row.model==='v1'?e1:compute(row.doc,base,e1,{fine:true}),v=bestAt(e,row.I),g=v.g
    const stats={input:row.I,output:round(v.output),m:round(g.m),T:round(g.T),Q:round(g.Q),a:round(g.a),load:round(base.load),eta:round(base.eta),
      extraPerLoad:round((v.output-row.I)/base.load),circles:base.d.circles.length,lines:base.d.lines.length,intersections:base.points,type:g.type,signature:g.signature,
      symmetry:row.model==='v1'?geometrySymmetry(transform(base.d,1/base.extent)):e.facts.symmetry,
      ...(row.model==='v2'?{B:round(e.B),S:round(e.S),contributions:g.contributions.map(c=>Object.fromEntries(Object.entries(c).map(([k,v])=>[k,typeof v==='number'?round(v):v])))}:{})}
    return {id,model:row.model,family:row.family,label:row.label,origin:row.origin,stats,geometry:{circles:row.doc.circles,lines:row.doc.lines},source:row.doc}
  }
  const winners=[],efficiencyWinners=[]
  for(const [model,inputs] of Object.entries(lists))for(const [i,goals] of inputs.entries())for(const [goal,rows] of Object.entries(goals)) {
    const packed=rows.map((r,j)=>pack(r,`${model}-${INPUTS[i]}-${goal}-${j}`)).sort((a,b)=>compare({target:goal==='output'?a.stats.output-INPUTS[i]:a.stats.extraPerLoad,base:{load:a.stats.load}},
      {target:goal==='output'?b.stats.output-INPUTS[i]:b.stats.extraPerLoad,base:{load:b.stats.load}}))
    const best=packed[0];best.id=`${model}-${INPUTS[i]}-${goal}`;(goal==='output'?winners:efficiencyWinners).push(best)
  }
  const familyBest=[],diversity=[],casual=[]
  for(const I of INPUTS) {
    const top=winners.find(r=>r.model==='v2'&&r.stats.input===I),max=top.stats.output-I,byType=new Map(),thresholds=Object.fromEntries([.9,.95,.99].map(t=>[t,{signatures:new Set(),types:new Set()}]))
    const sketches=[]
    for(const r of records)if(r.e2.legal) {
      const v=bestAt(r.e2,I),row={...r,model:'v2',I,...v,target:v.output-I}
      if(!byType.has(v.g.type)||compare(row,byType.get(v.g.type))<0)byType.set(v.g.type,row)
      for(const [fraction,b] of Object.entries(thresholds))if(v.output-I>=Number(fraction)*max*(1-2e-5)){b.signatures.add(v.g.signature);b.types.add(v.g.type)}
      if(r.family==='casual')sketches.push({record:r,output:v.output,ratio:v.output/I})
    }
    const quantile=(xs,p)=>xs.slice().sort((a,b)=>a-b)[Math.floor((xs.length-1)*p)]
    const ratios=sketches.map(r=>r.ratio),target=I===80?1.2:1.5
    casual.push({input:I,count:sketches.length,target,passed:ratios.filter(x=>x>=target).length,min:round(Math.min(...ratios)),p10:round(quantile(ratios,.1)),median:round(quantile(ratios,.5)),p90:round(quantile(ratios,.9)),
      representative:pack({...sketches.sort((a,b)=>a.ratio-b.ratio)[Math.floor(sketches.length/2)].record,model:'v2',I},`casual-${I}`)})
    for(const row of byType.values())familyBest.push(pack(row,`family-${familyBest.length}-${I}`))
    diversity.push({input:I,thresholds:Object.entries(thresholds).map(([fraction,b])=>({fraction:Number(fraction),structures:b.signatures.size,types:[...b.types].sort()}))})
  }
  const ablations=[]
  for(const disabled of [[],['overlap'],['scale'],['symmetry'],['chain'],...(selfSupport?[['selfSupport']]:[])])for(const I of INPUTS) {
    let best
    for(const r of records)if(r.e2.legal) {
      const e=disabled.length?compute(r.doc,r.base,r.e1,{disabled}):r.e2,v=bestAt(e,I),row={...r,...v,target:v.output-I}
      if(!best||compare(row,best)<0)best=row
    }
    ablations.push({disabled,input:I,label:best.label,output:round(best.output),type:best.g.type,load:round(best.base.load),signature:best.g.signature})
  }
  const result={model,modelSha256:createHash('sha256').update(readFileSync(join(out,`model-${model}.md`),'utf8').replace(/\r\n/g,'\n')).digest('hex'),capacity:CAPACITY,inputs:INPUTS,
    search:{evaluated:records.length,legal:records.filter(r=>r.e2.legal).length,poolCounts,globalOptimalityProved:false,aestheticsInObjective:false,liveGameIntegration:false},
    verification,v1ReplayIdentical:true,winners,efficiencyWinners,familyBest,diversity,casual,ablations,probes:runProbeStudy({selfSupport})}
  if(writeArtifacts) {
    mkdirSync(join(out,'figures'),{recursive:true})
    for(const row of [...winners,...efficiencyWinners,...familyBest,...casual.map(r=>r.representative)])writeFileSync(join(out,'figures',row.id+'.svg'),svg(row))
    writeFileSync(join(out,'results.json'),JSON.stringify(result)+'\n')
  }
  if(!quiet)console.log(JSON.stringify({search:result.search,verification,diversity,casual:casual.map(({representative,...r})=>r),
    winners:winners.map(r=>({id:r.id,label:r.label,...r.stats})),ablations},null,2))
  return result
}
const main=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)
if(main) {
  if(process.argv.includes('--verify'))console.log(JSON.stringify(process.argv.includes('--self-support')?verifySelfSupport():verifyV2()))
  else if(process.argv.includes('--probes')) {
    const selfSupport=process.argv.includes('--self-support'),path=join(selfSupport?resolve(OUT,'../v2-1'):OUT,'results.json'),result=JSON.parse(readFileSync(path,'utf8'))
    result.probes=runProbeStudy({selfSupport});writeFileSync(path,JSON.stringify(result)+'\n')
    console.log(JSON.stringify(result.probes,null,2))
  }
  else runV2({selfSupport:process.argv.includes('--self-support')})
}
