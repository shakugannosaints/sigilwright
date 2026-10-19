/** Frozen offline v3. No imports into the game, storage access, or production writes. */
import {readFileSync,writeFileSync,mkdirSync,openSync,writeSync,closeSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {analyze,canonical,transform,normalize,empty,merge,addCircle,addStar,addRose,addMoon,
  circleCircle,unionArea,verifiedSeals,pointSegment,cross,sub,polar,dist,mid,round,EPS,RADIUS,MIN_FEATURE} from './amplifier-geometry-study.mjs'
import {evaluateV1,orbits,signature} from './amplifier-geometry-study-v1.mjs'
import {diskIntersectionArea,runV2} from './amplifier-geometry-study-v2.mjs'

export const OUT=resolve('docs/reviews/2026-10-20/amplifier-geometry/v3'),INPUTS=[.2,5,20,80,320,1280]
export const profileOut=profile=>profile==='v3-1'?resolve(OUT,'../v3-1'):OUT
const TAU=2*Math.PI,templateCache=new Map(),areaCache=new Map()
export const quality=(e,full=2e-6,end=.004)=>{
  if(e<=full)return 1
  if(e>=end||!Number.isFinite(e))return 0
  const t=(e-full)/(end-full);return 1-t*t*(3-2*t)
}
const lineError=(a,b)=>Math.min(Math.max(dist(a.a,b.a),dist(a.b,b.b)),Math.max(dist(a.a,b.b),dist(a.b,b.a)))
const circleError=(a,b)=>Math.max(dist(a,b),Math.abs(a.r-b.r))
function pointToSegment(p,l) {
  const dx=l.b.x-l.a.x,dy=l.b.y-l.a.y,t=Math.max(0,Math.min(1,((p.x-l.a.x)*dx+(p.y-l.a.y)*dy)/(dx*dx+dy*dy)))
  return Math.hypot(p.x-l.a.x-t*dx,p.y-l.a.y-t*dy)
}
const segmentCoverage=(a,b)=>Math.max(pointToSegment(a.a,b),pointToSegment(a.b,b))

/** Minimum bottleneck perfect injection. Nearest-neighbour reuse is forbidden. */
export function matchAll(expected,actual,error,cut=.004) {
  if(!expected.length)return {error:0,assignment:[]}
  if(expected.length>actual.length)return {error:Infinity,assignment:[]}
  const edges=[]
  for(const a of expected) {
    const row=[]
    for(let j=0;j<actual.length;j++){const e=error(a,actual[j]);if(e<cut)row.push({j,e})}
    if(!row.length)return {error:Infinity,assignment:[]}
    edges.push(row.sort((a,b)=>a.e-b.e||a.j-b.j))
  }
  const nearest=edges.map(xs=>xs[0])
  if(new Set(nearest.map(x=>x.j)).size===expected.length)return {error:Math.max(...nearest.map(x=>x.e)),assignment:nearest.map(x=>x.j)}
  const levels=[...new Set(edges.flatMap(xs=>xs.map(x=>x.e)))].sort((a,b)=>a-b)
  function tryAt(limit) {
    const owners=new Map(),assignment=[]
    function visit(i,seen) {
      for(const {j,e} of edges[i]) {
        if(e>limit)break
        if(seen.has(j))continue
        seen.add(j)
        if(!owners.has(j)||visit(owners.get(j),seen)){owners.set(j,i);assignment[i]=j;return true}
      }
      return false
    }
    for(let i=0;i<expected.length;i++)if(!visit(i,new Set()))return null
    return assignment
  }
  let lo=0,hi=levels.length-1,assignment=tryAt(levels[hi])
  if(!assignment)return {error:Infinity,assignment:[]}
  while(lo<hi){const m=(lo+hi)>>1,hit=tryAt(levels[m]);if(hit){hi=m;assignment=hit}else lo=m+1}
  return {error:levels[lo],assignment:tryAt(levels[lo])}
}

function template(type,w) {
  if(type==='star') {
    const id=`${w.n}/${w.k}`
    let proto=templateCache.get(id)
    if(!proto){proto=evaluateV1(addStar(empty(),w.n,w.k,1,0)).units[0];templateCache.set(id,proto)}
    const p=v=>polar(w.r*Math.hypot(v.x,v.y),Math.atan2(v.y,v.x)+w.phase,w.c)
    return {...proto,w:{...w,lines:proto.w.lines.map(l=>({a:p(l.a),b:p(l.b)})),poly:proto.w.poly.map(p)},
      vertices:proto.vertices.map(p),orbits:proto.orbits.map(o=>({r:o.r*w.r,points:o.points.map(p)})),
      circles:[{...w.c,r:w.r}],domains:[{t:'poly',poly:proto.w.poly.map(p)}],R:Math.hypot(w.c.x,w.c.y)+w.r}
  }
  if(type==='rose') {
    const s=Math.sin(Math.PI/w.n),orbit=w.r/(1+s),r=orbit*s,central=orbit-r
    const circles=[{x:0,y:0,r:central},...Array.from({length:w.n},(_,i)=>({...polar(orbit,w.phase+TAU*i/w.n),r}))]
    return {type,w,q:.6*w.n,circles,R:w.r,domains:circles.slice(1).map(c=>({t:'circle',c})),
      vertices:Array.from({length:w.n},(_,i)=>polar(central,w.phase+TAU*i/w.n)),orbits:[]}
  }
  const vertices=circleCircle(w.a,w.b)
  return {type,w,q:2.5,circles:[w.a,w.b],R:Math.hypot(w.a.x,w.a.y)+w.a.r,
    domains:[{t:'lens',a:w.a,b:w.b}],vertices,orbits:[]}
}
function unitsOf(d) {
  const units=[],seen=new Map()
  for(const [type,ws] of [['star',d.seals],['rose',d.roses],['moon',d.moons]])for(const w of ws) {
    const u=template(type,w),scale=u.type==='star'?u.w.r:u.R
    if(!u.vertices.length)continue
    const circles=matchAll(u.circles,d.circles,(a,b)=>circleError(a,b)/scale)
    const lines=u.type==='star'?u.w.lines:u.type==='moon'&&u.vertices.length===2?[{a:u.vertices[0],b:u.vertices[1]}]:[]
    const strokes=matchAll(lines,d.lines,(a,b)=>segmentCoverage(a,b)/scale)
    let e=Math.max(circles.error,strokes.error)
    if(type==='moon')e=Math.max(e,Math.abs(w.a.r-w.b.r)/scale,Math.hypot(w.a.x+w.b.x,w.a.y+w.b.y)/scale)
    const q=quality(e);if(!q)continue
    const id=`${type}:${circles.assignment.slice().sort((a,b)=>a-b)}:${strokes.assignment.slice().sort((a,b)=>a-b)}`
    const old=seen.get(id)
    if(old!==undefined){if(units[old].quality<q)units[old]={...u,quality:q,error:e,id};continue}
    seen.set(id,units.length);units.push({...u,quality:q,error:e,id})
  }
  return units
}
const setError=(a,b,R)=>a.length===b.length?matchAll(a,b,(p,q)=>dist(p,q)/R).error:Infinity
function relation(a,b) {
  const R=Math.max(a.R,b.R),choices=[]
  if(a.type==='star'&&b.type==='star') {
    if(a.w.k!==b.w.k)choices.push({kind:'same-vertices',error:setError(a.vertices,b.vertices,R)})
    for(const [outer,inner] of [[a,b],[b,a]])if(outer.w.r>inner.w.r)for(const o of outer.orbits)
      if(o.r<outer.w.r-EPS)choices.push({kind:'nested-orbit',error:setError(o.points,inner.vertices,R)})
  }
  const star=a.type==='star'?a:b,other=a.type==='star'?b:a
  if(star.type==='star'&&other.type==='rose')for(const points of [star.vertices,...star.orbits.map(o=>o.points)])
    choices.push({kind:'rose-tangencies',error:setError(points,other.vertices,R)})
  if(star.type==='star'&&other.type==='moon'&&other.vertices.length===2) {
    const e=matchAll(other.vertices,star.vertices,(p,q)=>dist(p,q)/R).error
    const c=mid(...other.vertices),angle=Math.atan2(other.vertices[1].y-other.vertices[0].y,other.vertices[1].x-other.vertices[0].x)
    const phaseError=Math.abs(Math.sin(star.w.n*(angle-star.w.phase)))/star.w.n
    choices.push({kind:'moon-axis',error:Math.max(e,dist(c,star.w.c)/R,phaseError)})
  }
  choices.sort((a,b)=>a.error-b.error)
  return choices.length?{...choices[0],quality:quality(choices[0].error)}:{kind:null,error:Infinity,quality:0}
}
function chains(units,edges) {
  const values=units.map(()=>0),children=units.map(()=>[])
  for(const e of edges)if(e.kind==='nested-orbit') {
    const outer=units[e.a].w.r>units[e.b].w.r?e.a:e.b,inner=outer===e.a?e.b:e.a
    children[outer].push({next:inner,q:e.quality})
  }
  function walk(path,ratios,q) {
    if(path.length>=3) {
      const regular=quality(Math.max(...ratios)-Math.min(...ratios),.0002,.04)
      const h=ratios.reduce((s,x)=>s-x,0)*q*regular
      for(const i of path)values[i]=Math.max(values[i],h)
      if(!regular)return
    }
    for(const {next,q:edge} of children[path.at(-1)])walk([...path,next],[...ratios,Math.log(units[next].w.r/units[path.at(-1)].w.r)],q*edge*units[next].quality)
  }
  for(let i=0;i<units.length;i++)if(units[i].type==='star')walk([i],[],units[i].quality)
  return values
}

/** Continuous pair potentials, separate from the old unique-intersection diagnostic. */
export function continuousLoad(d) {
  const lines=d.lines.map(l=>({p:mid(l.a,l.b),h:dist(l.a,l.b)/2,angle:Math.atan2(l.b.y-l.a.y,l.b.x-l.a.x)}))
  const p=(a,b,scale)=>Math.max(0,1-(dist(a,b)/scale)**2)**2
  let congestion=0
  for(let i=0;i<lines.length;i++) {
    const a=lines[i]
    for(let j=0;j<i;j++){const b=lines[j];congestion+=p(a.p,b.p,a.h+b.h)*Math.sin(a.angle-b.angle)**2}
    for(const c of d.circles)congestion+=.5*p(a.p,c,a.h+c.r)
  }
  for(let i=0;i<d.circles.length;i++)for(let j=0;j<i;j++)congestion+=.25*p(d.circles[i],d.circles[j],d.circles[i].r+d.circles[j].r)
  const W=d.circles.length+.4*d.lines.length,L=W+.05*congestion
  return {W,congestion,L,eta:Math.min(1,(80/L)**2)}
}
function softSymmetry(d,units) {
  const R=Math.max(...d.circles.map(c=>Math.hypot(c.x,c.y)+c.r),...d.lines.flatMap(l=>[Math.hypot(l.a.x,l.a.y),Math.hypot(l.b.x,l.b.y)]))
  const preserves=map=>{
    const circles=d.circles.map(c=>({...map(c),r:c.r})),lines=d.lines.map(l=>({a:map(l.a),b:map(l.b)}))
    return quality(Math.max(matchAll(circles,d.circles,(a,b)=>circleError(a,b)/R).error,matchAll(lines,d.lines,(a,b)=>lineError(a,b)/R).error))
  }
  let rotation=1,rotationQuality=0,score=0
  const ns=new Set([...Array.from({length:11},(_,i)=>i+2),...units.map(u=>u.w.n??2)])
  // A full score at order >= 12 is the mathematical upper bound. Test larger
  // orders first; nearly coincident alternating layers can make low-order
  // bottleneck matching expensive, and cannot improve that upper bound.
  for(const n of [...ns].sort((a,b)=>b-a))if(!d.lines.length||(2*d.lines.length)%n===0) {
    const c=Math.cos(TAU/n),s=Math.sin(TAU/n),q=preserves(p=>({x:c*p.x-s*p.y,y:s*p.x+c*p.y})),v=q*(Math.min(n,12)-1)
    if(v>score){score=v;rotation=n;rotationQuality=q}
    if(score===11)break
  }
  const axes=new Set([0,Math.PI/2,...units.flatMap(u=>[u.w.phase??Math.atan2(u.w.a.y,u.w.a.x),(u.w.phase??0)+Math.PI/(u.w.n??2)])])
  let mirrorQuality=0
  for(const angle of axes){const c=Math.cos(2*angle),s=Math.sin(2*angle);mirrorQuality=Math.max(mirrorQuality,preserves(p=>({x:c*p.x+s*p.y,y:s*p.x-c*p.y})));if(mirrorQuality===1)break}
  return {rotation,rotationQuality,mirrorQuality,S:1+.06*score+.12*mirrorQuality}
}
const footprint=u=>u.type==='star'?[[{...u.w.c,r:u.w.r}]]:u.type==='moon'?[[u.w.a,u.w.b]]:u.circles.slice(1).map(c=>[c])
function diskArea(cs,fine) {
  const key=(fine?'f:':'c:')+cs.map(c=>[c.x,c.y,c.r].map(v=>round(v,10)).join(',')).sort().join(';')
  let a=areaCache.get(key)
  if(a===undefined){a=diskIntersectionArea(cs,fine);areaCache.set(key,a);if(areaCache.size>50000)areaCache.delete(areaCache.keys().next().value)}
  return a
}
function scaledDomain(d,s) {
  const p=p=>({x:p.x*s,y:p.y*s}),c=c=>({...p(c),r:c.r*s})
  return d.t==='poly'?{t:'poly',poly:d.poly.map(p)}:d.t==='circle'?{t:'circle',c:c(d.c)}:{t:'lens',a:c(d.a),b:c(d.b)}
}
function weightedArea(units,weights,R,fine) {
  const levels=[...new Set(weights.filter(w=>w>0))].sort((a,b)=>a-b)
  let a=0,previous=0
  for(const level of levels) {
    const domains=units.flatMap((u,i)=>weights[i]>=level?u.domains.map(d=>scaledDomain(d,1/R)):[])
    a+=(level-previous)*unionArea(domains,fine?1e-9:2e-6)/Math.PI;previous=level
  }
  return Math.min(1,Math.max(0,a))
}
function supports(u,d) {
  if(u.type!=='star')return {internal:0,supported:0}
  const tangent=u.w.r*Math.cos(Math.PI*u.w.k/u.w.n),os=u.orbits.filter(o=>o.r<u.w.r-EPS&&Math.abs(o.r-tangent)>4*EPS)
  // Monotone circles/orbits: minimum-cost ordered injection is continuous even
  // when two candidate assignments exchange order. No circle supports twice.
  const targets=os.slice().sort((a,b)=>a.r-b.r),circles=d.circles.slice().sort((a,b)=>a.r-b.r)
  const dp=Array.from({length:targets.length+1},()=>Array(circles.length+1).fill(0))
  for(let i=1;i<=targets.length;i++)for(let j=1;j<=circles.length;j++) {
    const o=targets[i-1],spacing=Math.min(...u.orbits.filter(p=>p!==o).map(p=>Math.abs(p.r-o.r))),end=Math.min(.004,spacing/(4*u.w.r))
    const e=circleError({...u.w.c,r:o.r},circles[j-1])/u.w.r,q=quality(e,Math.min(2e-6,end/4),end)
    dp[i][j]=Math.max(dp[i-1][j],dp[i][j-1],dp[i-1][j-1]+q)
  }
  return {internal:os.length,supported:dp[targets.length][circles.length]}
}

export function evaluateV3(input,base=analyze(input),{fine=false,disabled=[],profile='v3'}={}) {
  // Run the frozen canonicalizer in 100x coordinates: its 1e-7 numerical
  // tolerance becomes 1e-9. Do not use base.d, already canonicalized at 1e-7.
  const raw=transform(canonical(transform(input,100/base.extent)),.01)
  const d={...raw,circles:raw.circles.filter((c,i)=>!raw.circles.slice(0,i).some(b=>circleError(c,b)<1e-9)),
    lines:raw.lines.filter((l,i)=>!raw.lines.slice(0,i).some(b=>lineError(l,b)<1e-9))}
  const units=unitsOf(d),off=new Set(disabled),edges=[]
  for(let i=0;i<units.length;i++)for(let j=0;j<i;j++){const r=relation(units[j],units[i]);if(r.quality)edges.push({a:j,b:i,...r})}
  const path=units.map((u,i)=>units.map((_,j)=>i===j?1:0))
  for(const e of edges){path[e.a][e.b]=e.quality*units[e.b].quality;path[e.b][e.a]=e.quality*units[e.a].quality}
  for(let k=0;k<units.length;k++)for(let i=0;i<units.length;i++)for(let j=0;j<units.length;j++)path[i][j]=Math.max(path[i][j],path[i][k]*path[k][j])
  const cost=continuousLoad(d),B=1-Math.exp(-cost.W/6),symmetry=softSymmetry(d,units),S=off.has('symmetry')?1:symmetry.S
  const h=off.has('chain')?units.map(()=>0):chains(units,edges),support=units.map(u=>supports(u,d)),crowding=units.map(()=>0)
  const footprints=units.map(footprint),areas=footprints.map(f=>f.reduce((s,cs)=>s+diskArea(cs,fine),0))
  for(let i=0;i<units.length;i++)for(let j=0;j<i;j++) {
    let overlap=0
    for(const a of footprints[i])for(const b of footprints[j])overlap+=diskArea([...a,...b],fine)
    const ratio=Math.max(0,Math.min(1,overlap/Math.sqrt(areas[i]*areas[j])))
    crowding[i]+=ratio*units[j].quality;crowding[j]+=ratio*units[i].quality
  }
  const groups=[],seen=new Set()
  for(let root=0;root<units.length;root++) {
    const weights=path[root].map(q=>q*units[root].quality),key=weights.join(',');if(seen.has(key))continue;seen.add(key)
    const R=Math.max(units[root].R,...units.map((u,i)=>u.R*weights[i])),a=weightedArea(units,weights,R,fine),rings=[]
    for(const c of d.circles) {
      const intrinsic=Math.max(0,...units.map(u=>u.quality*Math.max(...u.circles.map(b=>quality(circleError(c,b)/(u.type==='star'?u.w.r:u.R))))))
      if(intrinsic===1)continue
      let q=0
      units.forEach((u,i)=>{if(u.type==='star')for(const o of u.orbits)if(o.r<u.w.r-EPS)q=Math.max(q,weights[i]*quality(circleError(c,{...u.w.c,r:o.r})/u.w.r))})
      q*=1-intrinsic
      if(q)rings.push({...c,quality:q})
    }
    const contributions=units.map((u,i)=>{
      const retention=off.has('overlap')?1:.85**(4*Math.max(0,crowding[i]-.75)),participation=off.has('scale')?1:Math.min(1,u.R/R)
      const selfRetention=off.has('selfSupport')?1:.9**Math.max(0,support[i].internal-support[i].supported-3),chain=1+.4*h[i]
      return {type:u.type,n:u.w.n,k:u.w.k,quality:u.quality,membership:weights[i],q:u.q,crowding:crowding[i],retention,participation,
        span:h[i],chain,internalOrbits:support[i].internal,supportedOrbits:support[i].supported,selfRetention,value:weights[i]*u.q*retention*participation*selfRetention*chain}
    })
    const ring=.75*Math.sqrt(rings.reduce((s,c)=>s+c.quality*(c.r/R)**2,0)),Q=contributions.reduce((s,c)=>s+c.value,0)+ring
    const H=Math.max(0,...h.map((v,i)=>v*weights[i])),G=off.has('guard')?0:Math.min(1,units.reduce((s,u,i)=>s+(u.type==='rose'?weights[i]*contributions[i].retention*areas[i]/(Math.PI*R*R):0),0))
    const m=1+cost.eta*(1.5*B+2*S*Math.sqrt(Q)*(1-.65*a)),T=2+30*Math.sqrt(a)+16*H+600*G
    const active=units.filter((_,i)=>weights[i]>1e-9),type=H>.01?'递阶'+(active.some(u=>u.type==='rose')?'＋拱卫':''):active.some(u=>u.type==='rose')?'拱卫'+(active.some(u=>u.type==='star')?'＋星封':''):active.filter(u=>u.type==='star').length>1?'复合星封':active.some(u=>u.type==='star')?'单星封'+(active.some(u=>u.type==='moon')?'＋双月':''):'双月'
    const g={units:active,rings,R,a,Q,m,T,H,G,contributions,ring,type};g.signature=active.length?signature(g):'faded';groups.push(g)
  }
  groups.push({type:'自由圆线',signature:'baseline',units:[],rings:[],contributions:[],R:1,a:0,Q:0,H:0,G:0,ring:0,m:1+cost.eta*1.5*B,T:cost.W?10+50*B:0})
  return scoreProfile({base,d,units,edges,groups,cost,B,S,symmetry,legal:base.feature>=MIN_FEATURE-EPS&&cost.W>0},profile)
}
export function scoreProfile(e,profile='v3') {
  if(profile==='v3'||!e.units.some(u=>u.type==='rose'))return e
  assert.equal(profile,'v3-1')
  return {...e,groups:e.groups.map(g=>{
    const contributions=g.contributions.map(c=>{if(c.type!=='rose')return c;const s=Math.sin(Math.PI/c.n),participation=Math.sqrt(s/(1+s));return {...c,q:c.q*participation,value:c.value*participation,guardParticipation:participation}})
    const Q=contributions.reduce((s,c)=>s+c.value,0)+g.ring,m=1+e.cost.eta*(1.5*e.B+2*e.S*Math.sqrt(Q)*(1-.65*g.a))
    return {...g,contributions,Q,m}
  })}
}
export const bestAt=(e,I)=>e.groups.map(g=>({g,output:I+(g.m-1)*Math.min(I,g.T)})).sort((a,b)=>b.output-a.output)[0]

export function verifyV3(profile='v3') {
  let checks=0
  const eq=(a,b,t=2e-5)=>{assert(Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b)),`${a} != ${b}`);checks++}
  eq(quality(0),1);eq(quality(2e-6),1);eq(quality(.004),0);assert(quality(.002)>0&&quality(.002)<1);checks++
  assert(!Number.isFinite(matchAll([0,0],[0,1],(a,b)=>Math.abs(a-b),.1).error));checks++
  const d=addStar(empty(),9,4,.8,0,{x:0,y:0},3),e=evaluateV3(d),v=bestAt(e,20)
  for(const s of [.2,.8,1.1])for(const angle of [0,.371]) {
    const a=evaluateV3(transform(d,s,angle)),b=bestAt(a,20);eq(a.cost.L,e.cost.L);eq(b.output,v.output);eq(b.g.Q,v.g.Q);eq(b.g.T,v.g.T)
  }
  for(const changed of [merge(d,d),{...d,lines:d.lines.flatMap(l=>[{a:l.a,b:mid(l.a,l.b)},{a:mid(l.a,l.b),b:l.b}])}]) {
    const b=evaluateV3(changed);eq(b.cost.L,e.cost.L);eq(bestAt(b,20).output,v.output)
  }
  const incomplete={...d,lines:d.lines.slice(1)};assert.equal(evaluateV3(incomplete).units.length,0);checks++
  const borrowed={...d,lines:d.lines.map(()=>d.lines[0])};assert.equal(evaluateV3(borrowed).units.length,0);checks++
  const shifted={...d,lines:d.lines.map(l=>({a:{x:l.a.x+1e-7,y:l.a.y},b:{x:l.b.x+1e-7,y:l.b.y}}))}
  eq(evaluateV3(shifted).units[0].quality,1)
  const rose=empty(),c=addRose(rose,6,.94,0);assert(c>0);checks++
  assert.equal(evaluateV3(rose).units.length,1);checks++
  if(profile==='v3-1') {
    const a=evaluateV3(rose),b=evaluateV3(rose,undefined,{profile}),g=b.groups.find(g=>g.contributions.length)
    const s=Math.sin(Math.PI/6);eq(g.contributions[0].q,.6*6*Math.sqrt(s/(1+s)));eq(g.T,a.groups.find(g=>g.contributions.length).T);eq(a.cost.L,b.cost.L)
    const scaled=evaluateV3(transform(rose,.2,.371),undefined,{profile});eq(bestAt(scaled,320).output,bestAt(b,320).output)
    assert(bestAt(b,5).output<bestAt(a,5).output);checks++
  }
  return {checks,passed:true}
}

const star=(n,k,r=RADIUS,phase=0,rings=0)=>addStar(empty(),n,k,r,phase,{x:0,y:0},rings)
const steps=n=>Array.from({length:Math.floor((n-1)/2)},(_,i)=>i+1)
/** Search needs only extent/eligibility; do not calculate retired economics or
 * materialize thousands of old intersection diagnostics for every candidate. */
export function studyBase(input) {
  const extentOf=d=>Math.max(...d.circles.map(c=>Math.hypot(c.x,c.y)+c.r),...d.lines.flatMap(l=>[Math.hypot(l.a.x,l.a.y),Math.hypot(l.b.x,l.b.y)]))
  const scale=extentOf(input),d=canonical(transform(input,1/scale))
  let feature=Infinity
  for(const w of verifiedSeals(d))for(const l of w.lines)feature=Math.min(feature,Math.abs(cross(sub(l.b,l.a),sub(w.c,l.a)))/dist(l.a,l.b))
  for(const w of d.moons) {
    const ps=circleCircle(w.a,w.b)
    if(ps.length!==2||Math.abs(w.a.r-w.b.r)>EPS||Math.hypot(w.a.x+w.b.x,w.a.y+w.b.y)>EPS)continue
    if(![w.a,w.b].every(c=>d.circles.some(b=>circleError(c,b)<EPS))||!d.lines.some(l=>pointSegment(ps[0],l)&&pointSegment(ps[1],l)))continue
    feature=Math.min(feature,(w.a.r+w.b.r-dist(w.a,w.b))/2)
  }
  for(const c of d.circles)feature=Math.min(feature,c.r)
  return {feature:feature*scale,extent:extentOf(d)*scale}
}
export function makeChain(n,k,ratio,turn,length,r=RADIUS,rings=0) {
  return merge(...Array.from({length},(_,i)=>star(n,k,r*ratio**i,turn*i,rings)))
}
function expandedCandidates(add,maxPoints=65) {
  for(let n=3;n<=maxPoints;n++) {
    const rose=empty(),central=addRose(rose,n,RADIUS,0)
    add(rose,'expanded-guard',`${n}守卫圆`)
    for(const k of steps(n))for(const rings of [0,2,3])add(merge(rose,star(n,k,central,0,rings)),'expanded-guard',`${n}拱卫＋${n}/${k}星封／界环${rings}`)
  }
  for(let n=66;n<=maxPoints;n++)for(const k of steps(n)) {
    for(const rings of [0,2,3])add(star(n,k,RADIUS,0,rings),'extended-star',`${n}/${k}星封／界环${rings}`)
    if(k+1<n/2)add(merge(star(n,k),star(n,k+1)),'extended-double',`${n}点同顶 ${k}＋${k+1}`)
  }
  for(let n=3;n<=49;n++)for(const k of steps(n)) {
    const w=template('star',{n,k,r:RADIUS,phase:0,c:{x:0,y:0}})
    for(const o of w.orbits.filter(o=>o.r<RADIUS-EPS&&o.r/RADIUS>.25&&o.points.length===n)) {
      const ratio=o.r/RADIUS,turn=Math.atan2(o.points[0].y,o.points[0].x)
      for(const length of [3,4,5,6])for(const rings of [0,2]) {
        const d=makeChain(n,k,ratio,turn,length,RADIUS,rings)
        // A generator bound, not an economic discontinuity. These candidates
        // cannot satisfy the frozen physical minimum even before evaluation.
        if(RADIUS*ratio**(length-1)<MIN_FEATURE)continue
        add(d,'expanded-chain',`${n}/${k} ${length}层递阶／比${round(ratio,5)}／界环${rings}`)
        if(n<=25&&length<=4&&rings===0) {
          const rose=empty(),central=addRose(rose,n,RADIUS,0)
          add(merge(rose,makeChain(n,k,ratio,turn,length,central,0)),'guard-chain',`${n}拱卫＋${length}层${n}/${k}递阶`)
        }
      }
    }
  }
}
const packNumbers=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,typeof v==='number'?round(v):v]))
function packRecord(record,I,id,profile='v3') {
  const base=analyze(record.doc,true),e=evaluateV3(record.doc,base,{fine:true,profile}),{g,output}=bestAt(e,I)
  const source=transform(e.d,base.extent)
  return {id,family:record.family,label:record.label,source,geometry:{circles:source.circles,lines:source.lines},stats:packNumbers({input:I,output,m:g.m,T:g.T,Q:g.Q,a:g.a,H:g.H,G:g.G,
    load:e.cost.L,oldLoad:base.load,eta:e.cost.eta,extraPerLoad:(output-I)/e.cost.L,circles:e.d.circles.length,lines:e.d.lines.length,intersections:base.points,type:g.type,signature:g.signature,S:e.S}),
    contributions:g.contributions.map(packNumbers),symmetry:packNumbers(e.symmetry)}
}
function svg(row) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.06 -1.06 2.12 2.12" role="img" aria-label="${row.label}"><circle cx="0" cy="0" r="1" fill="none" stroke="#aaa" stroke-width=".0025"/><g fill="none" stroke="#222" stroke-width=".0045">`+
    row.geometry.circles.map(c=>`<circle cx="${c.x}" cy="${c.y}" r="${c.r}"/>`).join('')+row.geometry.lines.map(l=>`<path d="M${l.a.x},${l.a.y} L${l.b.x},${l.b.y}"/>`).join('')+'</g></svg>\n'
}
export function runV3(poolPath='F:/temp/codex/amplifier-v3/v2-1-pool.jsonl',{profile='v3'}={}) {
  const out=profileOut(profile),pack=(row,I,id)=>packRecord(row,I,id,profile)
  const modelSha256=createHash('sha256').update(readFileSync(join(out,`model-${profile}.md`),'utf8').replace(/\r\n/g,'\n')).digest('hex')
  const records=[],counts={},dedup=new Map(),goals=['output','perLoad']
  function add(doc,family,label,origin='new') {
    const d=normalize(doc),id=JSON.stringify(d)
    if(dedup.has(id))return dedup.get(id)
    const base=studyBase(d),skip=profile==='v3-1'&&base.feature<MIN_FEATURE-EPS,e0=skip?null:evaluateV3(d,base),e=skip?null:scoreProfile(e0,profile)
    const record={doc:d,family,label,origin,index:records.length,legal:e?.legal??false,cost:e?.cost.L??0,
      values:INPUTS.map(I=>{if(!e)return {input:I,output:I,type:'非法',signature:'ineligible',m:1,T:0,H:0,G:0};const {g,output}=bestAt(e,I);return {input:I,output,type:g.type,signature:g.signature,m:g.m,T:g.T,H:g.H,G:g.G}}),referenceValues:INPUTS.map(I=>e0?bestAt(e0,I).output:I)}
    records.push(record);counts[origin]=(counts[origin]??0)+1
    dedup.set(id,record)
    if(records.length%2000===0)console.log(JSON.stringify({evaluated:records.length,phase:origin}))
    return record
  }
  const old=readFileSync(poolPath,'utf8').trim().split('\n')
  assert.equal(old.length,23160,'Must include every frozen v2.1 candidate')
  for(const line of old){const {doc,family,label}=JSON.parse(line);add(doc,family,label,'v2-1')}
  if(profile==='v3-1') {
    const previous=JSON.parse(readFileSync(join(OUT,'results.json'),'utf8'))
    for(const row of [...previous.winners,...previous.efficiencyWinners,...previous.familyBest])add(row.source,'v3-reference',row.label,'v3-reference')
  }
  expandedCandidates(add,profile==='v3-1'?97:65)
  const score=(r,i,goal)=>profile==='v3-1'&&!r.legal?-Infinity:(r.values[i].output-INPUTS[i])/(goal==='perLoad'?r.cost:1)
  function seedsByRoute(limit) {
    const seeds=new Set()
    for(let i=0;i<INPUTS.length;i++)for(const goal of goals)for(const route of ['单星封','递阶','拱卫','双月','复合星封']) {
      const rows=records.filter(r=>r.legal&&r.values[i].type.startsWith(route)).sort((a,b)=>score(b,i,goal)-score(a,i,goal))
      rows.slice(0,limit).forEach(r=>seeds.add(r))
    }
    return [...seeds]
  }
  for(const seed of seedsByRoute(8)) {
    const d=seed.doc,base=evaluateV3(d),intrinsic=base.units.flatMap(u=>u.circles.map(c=>({...c,x:c.x*base.base.extent,y:c.y*base.base.extent,r:c.r*base.base.extent})))
    const extras=d.circles.filter(c=>!intrinsic.some(p=>circleError(c,p)<1e-7)).sort((a,b)=>a.r-b.r)
    for(const reverse of [false,true])for(let remove=1;remove<=Math.min(5,extras.length);remove++) {
      const removed=new Set((reverse?extras.slice().reverse():extras).slice(0,remove))
      add({...d,circles:d.circles.filter(c=>!removed.has(c))},'v3-support-search',`${seed.label}／${reverse?'外':'内'}侧删${remove}界环`,'refinement')
    }
    if(d.seals.length>=3&&d.seals.length<=6)for(let i=0;i<d.seals.length;i++)for(const delta of [-1,1]) {
      const changed=d.seals.map((w,j)=>({...w,k:w.k+(i===j?delta:0)}))
      if(changed.some(w=>w.k<1||2*w.k>=w.n))continue
      const rebuilt=merge(...changed.map(w=>star(w.n,w.k,w.r,w.phase)))
      for(const c of d.circles)if(!d.seals.some(w=>circleError({...w.c,r:w.r},c)<1e-7))addCircle(rebuilt,c)
      add(rebuilt,'v3-step-search',`${seed.label}／第${i+1}层步长${delta>0?'+':''}${delta}`,'refinement')
    }
  }
  for(let i=0;i<INPUTS.length;i++)for(const goal of goals) {
    const seeds=records.filter(r=>r.legal&&r.doc.moons.length===1&&r.doc.roses.length===0).sort((a,b)=>score(b,i,goal)-score(a,i,goal)).slice(0,4)
    for(const seed of seeds) {
      const w=seed.doc.moons[0],q0=dist(w.a,w.b)/w.a.r,make=q=>{
        const d=addMoon(empty(),.48,.48*q),h=.48*Math.sqrt(1-q*q/4)
        for(const s of seed.doc.seals)addStar(d,s.n,s.k,h,Math.PI/2,{x:0,y:0},seed.doc.circles.length>3?3:0)
        return d
      }
      let lo=Math.max(.01,q0-.16),hi=Math.min(1.95,q0+.16)
      for(let j=0;j<16;j++) {
        const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3,ra=add(make(a),'v3-moon-search',`双月间距${round(a,7)}／${INPUTS[i]}／${goal}`,'continuous'),rb=add(make(b),'v3-moon-search',`双月间距${round(b,7)}／${INPUTS[i]}／${goal}`,'continuous')
        const ea=ra??records.find(r=>JSON.stringify(r.doc)===JSON.stringify(normalize(make(a)))),eb=rb??records.find(r=>JSON.stringify(r.doc)===JSON.stringify(normalize(make(b))))
        if(!ea||!eb)break
        if(score(ea,i,goal)<score(eb,i,goal))lo=a;else hi=b
      }
    }
  }
  const winners=[],efficiencyWinners=[],familyBest=[],diversity=[],casual=[]
  for(let i=0;i<INPUTS.length;i++) {
    const I=INPUTS[i],legal=records.filter(r=>r.legal),winner=legal.slice().sort((a,b)=>score(b,i,'output')-score(a,i,'output'))[0],peak=score(winner,i,'output')
    winners.push(pack(winner,I,`${profile}-${I}-output`));efficiencyWinners.push(pack(legal.slice().sort((a,b)=>score(b,i,'perLoad')-score(a,i,'perLoad'))[0],I,`${profile}-${I}-perLoad`))
    const types=[...new Set(legal.map(r=>r.values[i].type))]
    for(const type of types)familyBest.push(pack(legal.filter(r=>r.values[i].type===type).sort((a,b)=>score(b,i,'output')-score(a,i,'output'))[0],I,`family-${i}-${familyBest.length}`))
    diversity.push({input:I,thresholds:[.9,.95,.99].map(fraction=>{const near=legal.filter(r=>score(r,i,'output')>=fraction*peak*(1-2e-5));return {fraction,structures:new Set(near.map(r=>r.values[i].signature)).size,types:[...new Set(near.map(r=>r.values[i].type))].sort()}})})
    const sketches=records.filter(r=>r.family==='casual'&&r.legal).map(r=>r.values[i].output/I).sort((a,b)=>a-b),target=I===80?1.2:I<=5?1.5:null
    casual.push({input:I,count:sketches.length,target,passed:target?sketches.filter(x=>x>=target).length:null,min:round(sketches[0]),median:round(sketches[Math.floor(sketches.length/2)])})
  }
  const finalists=new Map([...winners,...efficiencyWinners,...familyBest].map(r=>[JSON.stringify(r.source),r]))
  const ablations=[]
  for(const row of finalists.values())for(const disabled of [['chain'],['guard'],['overlap'],['selfSupport'],['symmetry']]) {
    const e=evaluateV3(row.source,undefined,{fine:true,disabled,profile})
    ablations.push({id:row.id,disabled,inputs:INPUTS.map(I=>({input:I,output:round(bestAt(e,I).output)}))})
  }
  const samePoolV3Winners=profile==='v3-1'?INPUTS.map((I,i)=>packRecord(records.filter(r=>r.legal).sort((a,b)=>b.referenceValues[i]-a.referenceValues[i])[0],I,`same-pool-v3-${I}`)):undefined
  const result={model:profile,modelSha256,inputs:INPUTS,capacity:80,search:{evaluated:records.length,legal:records.filter(r=>r.legal).length,counts,
    oldCandidateEvents:old.length,globalOptimalityProved:false,aestheticsInObjective:false,liveGameIntegration:false},verification:verifyV3(profile),winners,efficiencyWinners,familyBest,diversity,casual,ablations,
    ...(samePoolV3Winners?{parentModelSha256:createHash('sha256').update(readFileSync(join(OUT,'model-v3.md'),'utf8').replace(/\r\n/g,'\n')).digest('hex'),samePoolV3Winners}: {})}
  mkdirSync(join(out,'figures'),{recursive:true})
  for(const row of [...winners,...efficiencyWinners,...familyBest,...(samePoolV3Winners??[])])writeFileSync(join(out,'figures',row.id+'.svg'),svg(row))
  writeFileSync(join(out,'results.json'),JSON.stringify(result)+'\n')
  console.log(JSON.stringify({search:result.search,winners:winners.map(r=>({label:r.label,...r.stats})),diversity,casual},null,2))
  return result
}
export function preparePool(path='F:/temp/codex/amplifier-v3/v2-1-pool.jsonl') {
  mkdirSync(resolve(path,'..'),{recursive:true})
  const fd=openSync(path,'w');let count=0,result
  try {result=runV2({selfSupport:true,writeArtifacts:false,quiet:true,onCandidate:(doc,family,label)=>{
    writeSync(fd,JSON.stringify({doc,family,label})+'\n');if(++count%5000===0)console.log(JSON.stringify({oldCandidateEvents:count}))
  }})} finally {closeSync(fd)}
  assert.equal(JSON.stringify(result),readFileSync(resolve(OUT,'../v2-1/results.json'),'utf8').trim(),'Frozen V2.1 replay changed')
  return {replayIdentical:true,count,path}
}
export function verifyStudyBase(path='F:/temp/codex/amplifier-v3/v2-1-pool.jsonl') {
  const rows=readFileSync(path,'utf8').trim().split('\n');let checks=0,samples=0
  for(let i=0;i<rows.length;i+=79) {
    const d=JSON.parse(rows[i]).doc,a=analyze(d),b=studyBase(d)
    assert.equal(b.extent,a.extent);assert.equal(b.feature,a.feature);checks+=2;samples++
    if(i%3===0){const x=evaluateV3(d,a),y=evaluateV3(d,b);assert.equal(bestAt(x,80).output,bestAt(y,80).output);assert.equal(x.legal,y.legal);checks+=2}
  }
  const result={passed:true,checks,samples,oldCandidateEvents:rows.length,sampleEvery:79,comparison:'Exact extent, eligibility feature, output and legal status; no rounding tolerance'}
  writeFileSync(join(OUT,'search-base-checks.json'),JSON.stringify(result)+'\n');return result
}
const main=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)
if(main) {
  const path=process.argv.find(s=>s.startsWith('--pool='))?.slice(7)
  if(process.argv.includes('--verify'))console.log(JSON.stringify(verifyV3(process.argv.includes('--guard-scale')?'v3-1':'v3')))
  else if(process.argv.includes('--verify-search-base'))console.log(JSON.stringify(verifyStudyBase(path)))
  else if(process.argv.includes('--prepare-pool'))console.log(JSON.stringify(preparePool(path)))
  else if(process.argv.includes('--search'))runV3(path,{profile:process.argv.includes('--guard-scale')?'v3-1':'v3'})
}
