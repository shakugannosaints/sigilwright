/** Offline geometry experiment. No game imports, storage, research or economy writes. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {analyze,runStudy,canonical,transform,normalize,empty,merge,addCircle,addStar,addRose,addMoon,
  circleCircle,lineLine,pointSegment,verifiedSeals,unionArea,symmetry,polar,dist,mid,
  circleKey,round,EPS,CAPACITY,INPUTS,RADIUS,MIN_FEATURE} from './amplifier-geometry-study.mjs'

const OUT=resolve('docs/reviews/2026-10-20/amplifier-geometry/v1'),TAU=2*Math.PI
const close=(a,b)=>dist(a,b)<4*EPS
const sameCircle=(a,b)=>close(a,b)&&Math.abs(a.r-b.r)<4*EPS
const fullSet=(a,b)=>a.length===b.length&&a.every(p=>b.some(q=>close(p,q)))
const unique=ps=>ps.filter((p,i)=>!ps.slice(0,i).some(q=>close(p,q)))
const steps=n=>Array.from({length:Math.floor((n-1)/2)},(_,i)=>i+1)
const angles=w=>Array.from({length:w.n},(_,i)=>polar(w.r,w.phase+TAU*i/w.n,w.c))

/** A complete orbit, rather than arbitrary points on the same circle. */
function orbits(w) {
  const groups=[]
  const ps=[]
  for(let i=0;i<w.lines.length;i++) {
    ps.push(mid(w.lines[i].a,w.lines[i].b))
    for(let j=0;j<i;j++)ps.push(...lineLine(w.lines[i],w.lines[j]))
  }
  for(const p of unique(ps)) {
    const r=dist(p,w.c);if(r<EPS||r>w.r+EPS)continue
    let g=groups.find(g=>Math.abs(g.r-r)<4*EPS)
    if(!g){g={r,points:[]};groups.push(g)}g.points.push(p)
  }
  return groups.filter(g=>{
    if(g.points.length<3)return false
    g.points.sort((a,b)=>Math.atan2(a.y-w.c.y,a.x-w.c.x)-Math.atan2(b.y-w.c.y,b.x-w.c.x))
    const a=g.points.map(p=>Math.atan2(p.y-w.c.y,p.x-w.c.x))
    return a.every((v,i)=>Math.abs(((a[(i+1)%a.length]-v+TAU)%TAU)-TAU/a.length)<1e-5)
  }).sort((a,b)=>b.r-a.r)
}
function reflectionPreserves(w,a,b) {
  const center=mid(a,b),theta=Math.atan2(b.y-a.y,b.x-a.x),c=Math.cos(2*theta),s=Math.sin(2*theta)
  const reflect=p=>{const x=p.x-center.x,y=p.y-center.y;return {x:center.x+c*x+s*y,y:center.y+s*x-c*y}}
  return w.lines.every(l=>w.lines.some(o=>(close(reflect(l.a),o.a)&&close(reflect(l.b),o.b))||(close(reflect(l.a),o.b)&&close(reflect(l.b),o.a))))
}

function unitsOf(d) {
  const units=[],seals=verifiedSeals(d)
  for(const w of seals)units.push({type:'star',w,vertices:angles(w),orbits:orbits(w),q:Math.log2(w.n)*(1+.35*(w.k-1)),
    domains:[{t:'poly',poly:w.poly}],circles:[{...w.c,r:w.r}],R:Math.hypot(w.c.x,w.c.y)+w.r})
  for(const w of d.roses) {
    const s=Math.sin(Math.PI/w.n),orbit=w.r/(1+s),r=orbit*s,central=orbit-r
    const circles=[{x:0,y:0,r:central},...Array.from({length:w.n},(_,i)=>({...polar(orbit,w.phase+TAU*i/w.n),r}))]
    if(!circles.every(c=>d.circles.some(o=>sameCircle(c,o))))continue
    if(units.some(u=>u.type==='rose'&&u.circles.length===circles.length&&u.circles.every(c=>circles.some(o=>sameCircle(c,o)))))continue
    units.push({type:'rose',w,q:.6*Math.sqrt(w.n),circles,R:w.r,domains:circles.slice(1).map(c=>({t:'circle',c})),
      vertices:Array.from({length:w.n},(_,i)=>polar(central,w.phase+TAU*i/w.n))})
  }
  for(const w of d.moons) {
    const ends=circleCircle(w.a,w.b)
    if(ends.length!==2||Math.abs(w.a.r-w.b.r)>EPS||Math.hypot(w.a.x+w.b.x,w.a.y+w.b.y)>EPS)continue
    if(![w.a,w.b].every(c=>d.circles.some(o=>sameCircle(c,o)))||!d.lines.some(l=>pointSegment(ends[0],l)&&pointSegment(ends[1],l)))continue
    if(units.some(u=>u.type==='moon'&&u.circles.every(c=>[w.a,w.b].some(o=>sameCircle(c,o)))))continue
    units.push({type:'moon',w,q:2.5,circles:[w.a,w.b],R:Math.hypot(w.a.x,w.a.y)+w.a.r,
      vertices:ends,domains:[{t:'lens',a:w.a,b:w.b}]})
  }
  return units
}
function correspondence(a,b) {
  if(a.type==='star'&&b.type==='star') {
    if(a.w.k!==b.w.k&&fullSet(a.vertices,b.vertices))return 'same-vertices'
    if(a.orbits.some(g=>g.r<a.w.r-EPS&&fullSet(g.points,b.vertices))||b.orbits.some(g=>g.r<b.w.r-EPS&&fullSet(g.points,a.vertices)))return 'nested-orbit'
  }
  if(a.type!=='star')[a,b]=[b,a]
  if(a.type!=='star')return null
  if(b.type==='rose'&&[a.vertices,...a.orbits.map(g=>g.points)].some(ps=>fullSet(ps,b.vertices)))return 'rose-tangencies'
  if(b.type==='moon'&&b.vertices.every(p=>a.vertices.some(q=>close(p,q)))&&close(mid(...b.vertices),a.w.c)&&reflectionPreserves(a.w,...b.vertices))return 'moon-axis'
  return null
}
const scalePoint=(p,s)=>({x:p.x*s,y:p.y*s})
function scaleDomain(d,s) {
  const c=v=>({...scalePoint(v,s),r:v.r*s})
  if(d.t==='poly')return {t:'poly',poly:d.poly.map(p=>scalePoint(p,s))}
  if(d.t==='circle')return {t:'circle',c:c(d.c)}
  return {t:'lens',a:c(d.a),b:c(d.b)}
}
function macrotype(units) {
  const counts=Object.fromEntries(['star','rose','moon'].map(t=>[t,units.filter(u=>u.type===t).length]))
  return [counts.star?(counts.star===1?'单星封':'复合星封'):'',counts.rose?'拱卫':'',counts.moon?'双月':''].filter(Boolean).join('＋')
}
/** Rotation/reflection/scale invariant descriptors of the complete active ritual. */
function signature(group) {
  const roots=group.units.filter(u=>u.type==='star').sort((a,b)=>b.w.r-a.w.r||b.w.n-a.w.n||b.w.k-a.w.k)
  const root=roots[0]??group.units[0],n=root.w.n??2,phase=root.w.phase??Math.atan2(root.w.a.y,root.w.a.x)
  const variants=[]
  for(const sign of [1,-1])for(let i=0;i<n;i++) {
    const origin=phase+TAU*i/n
    const parts=group.units.map(u=>{
      const count=u.w.n??2,angle=u.w.phase??Math.atan2(u.w.a.y,u.w.a.x),period=TAU/count
      let p=((sign*(angle-origin))%period+period)%period
      if(Math.abs(p-period)<1e-5||p<1e-5)p=0
      return [u.type,count,u.w.k??0,round(u.R/group.R,5),round(p,5),u.type==='moon'?round(dist(u.w.a,u.w.b)/u.w.a.r,5):null].join(':')
    }).sort()
    variants.push([...parts,group.rings.map(c=>round(c.r/group.R,5)).sort().join(',')].join('|'))
  }
  return variants.sort()[0]
}

export function evaluateV1(input,base=analyze(input),fine=false) {
  // Normalize tolerances; economic reference radius is independently group-local.
  const d=canonical(transform(base.d,1/base.extent)),units=unitsOf(d),parents=units.map((_,i)=>i),relations=[]
  const find=i=>parents[i]===i?i:(parents[i]=find(parents[i]))
  for(let i=0;i<units.length;i++)for(let j=0;j<i;j++) {
    const kind=correspondence(units[i],units[j]);if(!kind)continue
    parents[find(i)]=find(j);relations.push({a:j,b:i,kind})
  }
  const sets=new Map()
  units.forEach((u,i)=>{const root=find(i),xs=sets.get(root)??[];xs.push(i);sets.set(root,xs)})
  const groups=[]
  for(const indices of sets.values()) {
    const us=indices.map(i=>units[i]),stars=us.filter(u=>u.type==='star'),R=Math.max(...us.map(u=>u.R))
    const baseCircles=us.flatMap(u=>u.circles)
    const rings=d.circles.filter(c=>!baseCircles.some(o=>sameCircle(c,o))&&stars.some(u=>
      close(c,u.w.c)&&c.r<u.w.r-EPS&&u.orbits.some(o=>Math.abs(o.r-c.r)<4*EPS)))
    const domains=us.flatMap(u=>u.domains).map(d=>scaleDomain(d,1/R)),a=unionArea(domains,fine?1e-9:2e-6)/Math.PI
    const Q=us.reduce((q,u)=>q+u.q,0)+.75*Math.sqrt(rings.length),m=a>0?1+4*base.eta*Math.sqrt(Q/a):1,T=100*a
    const g={units:us,rings,R,a,Q,m,T,relations:relations.filter(e=>indices.includes(e.a)&&indices.includes(e.b)),type:macrotype(us)}
    g.signature=signature(g);groups.push(g)
  }
  return {d:base.d,base,groups,units,relations,legal:base.feature>=MIN_FEATURE-EPS&&groups.length>0}
}
function bestAt(e,I) {
  return e.groups.map(g=>({g,output:I+(g.m-1)*Math.min(I,g.T)})).sort((a,b)=>b.output-a.output)[0]
}

export function verifyV1() {
  let checks=0
  const near=(a,b,tol=2e-5)=>{assert(Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b)),`${a} != ${b}`);checks++}
  const one=addStar(empty(),7,3,.8,0,{x:0,y:0},2),e=evaluateV1(one,undefined,true),g=e.groups[0]
  for(const s of [.1,.5,1.15])for(const angle of [0,.371]) {
    const es=evaluateV1(transform(one,s,angle),undefined,true),h=es.groups[0]
    near(h.Q,g.Q);near(h.a,g.a);near(h.m,g.m);near(h.T,g.T);near(es.base.load,e.base.load)
    assert.equal(h.signature,g.signature);checks++
  }
  const framed=merge(one);addCircle(framed,{x:0,y:0,r:.96})
  const frame=evaluateV1(framed,undefined,true);near(frame.groups[0].a,g.a);near(frame.groups[0].Q,g.Q)
  assert(frame.base.load>e.base.load);checks++
  const unrelated=merge(one,addStar(empty(),5,2,.55,.231)),un=evaluateV1(unrelated)
  assert.equal(un.groups.length,2);assert.equal(un.relations.length,0);checks+=2
  near(Math.max(...un.groups.map(g=>g.Q)),g.Q)
  const same=merge(one,addStar(empty(),7,2,.8,0)),yes=evaluateV1(same)
  assert.equal(yes.groups.length,1);assert(yes.relations.some(r=>r.kind==='same-vertices'));checks+=2
  const wrong=evaluateV1(merge(one,addStar(empty(),7,2,.8,.02)))
  assert.equal(wrong.groups.length,2);checks++
  const outer=addStar(empty(),5,2,.85,0),w=verifiedSeals(outer)[0],orbit=orbits(w).find(g=>g.r<.8)
  const angle=Math.atan2(orbit.points[0].y,orbit.points[0].x),nested=merge(outer,addStar(empty(),orbit.points.length,1,orbit.r,angle))
  assert(evaluateV1(nested).relations.some(r=>r.kind==='nested-orbit'));checks++
  assert.equal(evaluateV1(merge(outer,addStar(empty(),orbit.points.length,1,orbit.r,angle+.02))).groups.length,2);checks++
  // One coincident vertex is insufficient when the rest of the orbit disagrees.
  const point=angles(w)[0],single=merge(outer,addStar(empty(),3,1,w.r,Math.atan2(point.y,point.x)))
  assert.equal(evaluateV1(single).groups.length,2);checks++
  const rose=empty(),central=addRose(rose,6,.9,0);addStar(rose,6,2,central,0)
  assert(evaluateV1(rose).relations.some(r=>r.kind==='rose-tangencies'));checks++
  const moon=addMoon(empty(),.45,.4),h=Math.sqrt(.45**2-.2**2);addStar(moon,8,3,h,Math.PI/2)
  assert(evaluateV1(moon).relations.some(r=>r.kind==='moon-axis'));checks++
  const broken={...same,lines:same.lines.slice(1)},brokenE=evaluateV1(broken)
  assert.equal(brokenE.units.length,1);assert.equal(brokenE.relations.length,0);checks+=2
  const duplicated=evaluateV1(merge(same,same));near(duplicated.base.load,yes.base.load);near(duplicated.groups[0].Q,yes.groups[0].Q)
  const split={...same,lines:same.lines.flatMap(l=>[{a:l.a,b:mid(l.a,l.b)},{a:mid(l.a,l.b),b:l.b}])},se=evaluateV1(split)
  near(se.base.load,yes.base.load);near(se.groups[0].Q,yes.groups[0].Q)
  // Active motifs must establish their own radius even inside a much larger frame.
  const tiny=transform(one,.1);addCircle(tiny,{x:0,y:0,r:.94})
  const tinyE=evaluateV1(tiny);near(tinyE.groups[0].a,g.a);near(tinyE.groups[0].Q,g.Q)
  // Unrelated motifs are all charged, but output is one group, not their sum.
  for(const I of INPUTS)near(bestAt(un,I).output,Math.max(...un.groups.map(g=>I+(g.m-1)*Math.min(I,g.T))))
  const reflected={...same,circles:same.circles.map(c=>({...c,y:-c.y})),lines:same.lines.map(l=>({a:{x:l.a.x,y:-l.a.y},b:{x:l.b.x,y:-l.b.y}})),seals:same.seals.map(w=>({...w,phase:-w.phase,c:{x:w.c.x,y:-w.c.y}}))}
  assert.equal(evaluateV1(reflected).groups[0].signature,yes.groups[0].signature);checks++
  return {checks,passed:true}
}

/** Fixed grammar ranges. Both models score every candidate in this pool. */
function additionalCandidates(add) {
  const star=(n,k,r=RADIUS,phase=-Math.PI/2,rings=0)=>addStar(empty(),n,k,r,phase,{x:0,y:0},rings)
  for(let n=3;n<=25;n++) {
    const ks=steps(n)
    for(let a=0;a<ks.length;a++)for(let b=a+1;b<ks.length;b++)for(const rings of [0,3])
      add(merge(star(n,ks[a],RADIUS,-Math.PI/2,rings),star(n,ks[b])),'same-vertices',`${n}点同顶 ${ks[a]}＋${ks[b]}／界环${rings}`)
    if(ks.length>=3)for(const chosen of [ks,ks.slice(-3),ks.filter(k=>k%2===1)])if(chosen.length>=3)
      add(merge(...chosen.map(k=>star(n,k))),'same-vertices',`${n}点同顶 ${chosen.join('＋')}`)
  }
  for(let n=3;n<=19;n++)for(const k of steps(n)) {
    const outer=star(n,k),w=verifiedSeals(outer)[0]
    for(const orbit of orbits(w).filter(g=>g.r<w.r-EPS&&g.points.length<=25)) {
      const count=orbit.points.length,phase=Math.atan2(orbit.points[0].y,orbit.points[0].x)
      for(const innerK of [...new Set([1,Math.max(1,Math.floor(count/4)),Math.floor((count-1)/2)])])for(const rings of [0,3]) {
        const inner=star(count,innerK,orbit.r,phase,rings)
        add(merge(outer,inner),'nested',`${n}/${k} 外封 → ${count}/${innerK} 轨道 ${round(orbit.r/w.r,4)}／界环${rings}`)
        if(rings===0)add(merge(outer,star(count,innerK,orbit.r,phase+.017)),'broken-correspondence',`${n}/${k} 嵌套错相 ${count}/${innerK}`)
        if(rings===0&&count<=15&&innerK>1) {
          const innerW=verifiedSeals(inner)[0],third=orbits(innerW).find(g=>g.r<innerW.r-EPS&&g.points.length<=25)
          if(third)add(merge(outer,inner,star(third.points.length,Math.floor((third.points.length-1)/2),third.r,Math.atan2(third.points[0].y,third.points[0].x))),
            'nested',`${n}/${k} → ${count}/${innerK} → ${third.points.length} 三层对应`)
        }
      }
    }
  }
  for(let n=3;n<=12;n++)for(const k of steps(n))for(const rings of [0,3]) {
    const rose=empty(),central=addRose(rose,n,RADIUS)
    add(merge(rose,star(n,k,central,-Math.PI/2,rings)),'rose-correspondence',`${n}环拱卫＋同切点 ${n}/${k}／界环${rings}`)
    if(k>1)add(merge(rose,...[k-1,k].map(step=>star(n,step,central))),'rose-correspondence',`${n}环拱卫＋同顶 ${k-1}＋${k}`)
  }
  // A rose can surround a full internal star orbit; normalize the entire drawing.
  for(let n=3;n<=12;n++)for(const k of steps(n)) {
    const outer=star(n,k),w=verifiedSeals(outer)[0]
    for(const orbit of orbits(w).filter(g=>g.r<w.r-EPS&&g.points.length>=3&&g.points.length<=12)) {
      const count=orbit.points.length,s=Math.sin(Math.PI/count),rose=empty()
      addRose(rose,count,orbit.r*(1+s)/(1-s),Math.atan2(orbit.points[0].y,orbit.points[0].x))
      add(merge(outer,rose),'rose-correspondence',`${n}/${k}星封＋${count}环轨道拱卫`)
    }
  }
  for(const q of [.1,.2,.4,.6,.8,1,1.2,1.4,1.6,1.75,1.85,1.9,1.95])for(let n=4;n<=24;n+=2)for(const k of steps(n))for(const rings of [0,3]) {
    const moon=addMoon(empty(),.48,.48*q),h=.48*Math.sqrt(1-q*q/4)
    add(merge(moon,star(n,k,h,Math.PI/2,rings)),'moon-correspondence',`双月${q}＋${n}/${k}共弦合星／界环${rings}`)
    if(rings===0&&k===Math.floor((n-1)/2)) {
      if(k>1)add(merge(moon,star(n,k,h,Math.PI/2),star(n,k-1,h,Math.PI/2)),'moon-correspondence',`双月${q}＋${n}点同顶 ${k-1}＋${k}`)
      add(merge(moon,star(n,k,h,Math.PI/2+.017)),'broken-correspondence',`双月${q}＋${n}/${k}共弦错相`)
    }
  }
}

/** Search refinement, never coefficient fitting: solve throughput = input. */
function continuousMoonCandidates(add) {
  const build=(q,n,ks,rings)=>{
    const d=addMoon(empty(),.48,.48*q),h=.48*Math.sqrt(1-q*q/4)
    if(n)for(const k of ks)addStar(d,n,k,h,Math.PI/2,{x:0,y:0},rings)
    return normalize(d)
  }
  const patterns=[{n:0,ks:[],rings:0}]
  for(let n=4;n<=24;n+=2) {
    for(const k of steps(n))for(const rings of [0,3])patterns.push({n,ks:[k],rings})
    const k=Math.floor((n-1)/2);if(k>1)patterns.push({n,ks:[k-1,k],rings:0})
  }
  for(const {n,ks,rings} of patterns)for(const I of INPUTS) {
    let lo=.01,hi=2*(RADIUS-MIN_FEATURE)/(RADIUS+MIN_FEATURE)
    for(let iteration=0;iteration<29;iteration++) {
      const q=(lo+hi)/2,d=build(q,n,ks,rings),e=evaluateV1(d),g=bestAt(e,I).g
      if(g.T>I)lo=q;else hi=q
    }
    const q=(lo+hi)/2,doc=build(q,n,ks,rings)
    add(doc,'continuous-moon',`双月圆距连续精化 ${round(q,6)}${n?`＋${n}点 ${ks.join('＋')}／界环${rings}`:''}／目标吞吐${I}`)
  }
}

const cmp=(a,b)=>{const delta=b.target-a.target;return Math.abs(delta)>2e-5*Math.max(1,a.target,b.target)?delta:a.base.load-b.base.load}
function scaledV0(base,I) {
  const lo=MIN_FEATURE/Math.max(base.feature,EPS),hi=.96/base.extent
  if(lo>hi||base.T<=0)return null
  const s=Math.max(lo,Math.min(hi,Math.sqrt(I/base.T))),m=1+(base.m-1)/s,T=base.T*s*s
  return {s,m,T,output:I+(m-1)*Math.min(I,T)}
}
function svg(row) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.06 -1.06 2.12 2.12" role="img" aria-label="${row.id}">\n`+
    '<rect x="-1.06" y="-1.06" width="2.12" height="2.12" fill="#fff"/><circle cx="0" cy="0" r="1" fill="none" stroke="#aaa" stroke-width=".0025"/>\n'+
    '<g fill="none" stroke="#222" stroke-width=".0045">\n'+row.geometry.circles.map(c=>`<circle cx="${c.x}" cy="${c.y}" r="${c.r}"/>`).join('\n')+'\n'+
    row.geometry.lines.map(l=>`<path d="M${l.a.x},${l.a.y} L${l.b.x},${l.b.y}"/>`).join('\n')+'\n</g></svg>\n'
}

export function runV1({writeArtifacts=true,quiet=false,includeContinuous=true,onCandidate}={}) {
  const verification=verifyV1(),records=[],poolCounts={original:0,additional:0},byGenerator={}
  const lists=Object.fromEntries(['v0-fixed','v0-scaled','v1'].map(model=>[model,INPUTS.map(()=>({output:[],perLoad:[]}))]))
  function add(doc,family,label,base,origin='additional') {
    base??=analyze(normalize(doc));poolCounts[origin]++;byGenerator[family]=(byGenerator[family]??0)+1
    const e=evaluateV1(base.d,base),r={family,label,base,e,origin,index:records.length};records.push(r)
    onCandidate?.(base.d,family,label,base,e)
    if(!e.legal)return
    for(const [i,I] of INPUTS.entries()) {
      const v1=bestAt(e,I),scaled=scaledV0(base,I),fixed={s:1,m:base.m,T:base.T,output:I+(base.m-1)*Math.min(I,base.T)}
      for(const [model,v] of [['v0-fixed',fixed],['v0-scaled',scaled],['v1',v1]])if(v)for(const goal of ['output','perLoad']) {
        const row={...r,model,I,...v,target:goal==='output'?v.output-I:(v.output-I)/base.load}
        const list=lists[model][i][goal];list.push(row);list.sort(cmp);if(list.length>16)list.pop()
      }
    }
    if(!quiet&&records.length%2500===0)console.log(JSON.stringify({evaluated:records.length}))
  }
  const original=runStudy({writeArtifacts:false,quiet:true,onCandidate:(doc,family,label,base)=>add(doc,family,label,base,'original')})
  const saved=readFileSync(resolve(OUT,'../results.json'),'utf8').trim()
  assert.equal(JSON.stringify(original),saved,'V0 replay changed')
  additionalCandidates(add)
  if(includeContinuous)continuousMoonCandidates(add)
  function pack(row,id) {
    let doc=row.base.d,stats,proof
    if(row.model==='v1') {
      const e=evaluateV1(doc,row.base,true),v=bestAt(e,row.I),g=v.g
      stats={m:g.m,T:g.T,Q:g.Q,A:g.a,R:g.R*row.base.extent,input:row.I,output:v.output,type:g.type,
        activeUnits:g.units.length,activeGroups:e.groups.length,activeRings:g.rings.length,signature:g.signature}
      proof=g.relations.map(e=>e.kind)
      stats.motifs=g.units.map(u=>({type:u.type,n:u.w.n,k:u.w.k,radiusRatio:round(u.R/g.R),
        ...(u.type==='moon'?{distanceRatio:round(dist(u.w.a,u.w.b)/u.w.a.r)}:{})}))
    } else {
      doc=transform(doc,row.s);const b=analyze(doc,true)
      stats={m:b.m,T:b.T,Q:b.Q,A:b.A,input:row.I,output:row.I+(b.m-1)*Math.min(row.I,b.T),type:'v0局部累计',scale:row.s}
    }
    const b=analyze(doc,true)
    stats={...stats,load:b.load,eta:b.eta,extraPerLoad:(stats.output-row.I)/b.load,
      circles:b.d.circles.length,lines:b.d.lines.length,intersections:b.points,symmetry:symmetry(b.d),inkExtent:b.extent}
    for(const k of Object.keys(stats))if(typeof stats[k]==='number')stats[k]=round(stats[k])
    return {id,model:row.model,family:row.family,label:row.label,origin:row.origin,stats,proof,
      geometry:{circles:doc.circles,lines:doc.lines},source:doc}
  }
  const winners=[],efficiencyWinners=[]
  for(const [model,inputs] of Object.entries(lists))for(const [i,goals] of inputs.entries())for(const [goal,rows] of Object.entries(goals)) {
    const packed=rows.map((r,j)=>pack(r,`${model}-${INPUTS[i]}-${goal}-${j}`)).sort((a,b)=>cmp(
      {target:goal==='output'?a.stats.output-INPUTS[i]:a.stats.extraPerLoad,base:{load:a.stats.load}},
      {target:goal==='output'?b.stats.output-INPUTS[i]:b.stats.extraPerLoad,base:{load:b.stats.load}}))
    const best=packed[0];best.id=`${model}-${INPUTS[i]}-${goal}`
    ;(goal==='output'?winners:efficiencyWinners).push(best)
  }
  const diversity=[],familyBest=[],originalPool=[]
  for(const [i,I] of INPUTS.entries()) {
    const winning=winners.find(r=>r.model==='v1'&&r.stats.input===I),max=winning.stats.output-I
    const byType=new Map(),near=Object.fromEntries([.9,.95,.99].map(t=>[t,{signatures:new Set(),types:new Set()}]))
    let oldBest
    for(const r of records)if(r.e.legal) {
      // Recheck near-frontier area before assigning the fixed diversity thresholds.
      let v=bestAt(r.e,I)
      if(v.output-I>=.899*max&&!r.fineE)r.fineE=evaluateV1(r.base.d,r.base,true)
      if(r.fineE)v=bestAt(r.fineE,I)
      const row={...r,model:'v1',I,...v,target:v.output-I}
      if(!byType.has(v.g.type)||cmp(row,byType.get(v.g.type))<0)byType.set(v.g.type,row)
      for(const [t,b] of Object.entries(near))if(v.output-I>=Number(t)*max*(1-2e-5)){b.signatures.add(v.g.signature);b.types.add(v.g.type)}
      if(r.origin==='original'&&(!oldBest||cmp(row,oldBest)<0))oldBest=row
    }
    for(const row of byType.values())familyBest.push(pack(row,`family-${i}-${familyBest.length}`))
    originalPool.push(pack(oldBest,`original-pool-v1-${I}`))
    diversity.push({input:I,thresholds:Object.entries(near).map(([fraction,b])=>({fraction:Number(fraction),structures:b.signatures.size,types:[...b.types].sort()}))})
  }
  // Same pool, same thresholds. V0 signs the paid motifs together; V1 signs the
  // selected complete ritual. Dead frames/unused strokes do not create varieties.
  const diversityComparison=[]
  for(const model of ['v0-scaled','v1'])for(const [i,I] of INPUTS.entries())for(const goal of ['output','perLoad']) {
    const best=(goal==='output'?winners:efficiencyWinners).find(r=>r.model===model&&r.stats.input===I)
    const ceiling=goal==='output'?best.stats.output-I:best.stats.extraPerLoad
    const near=Object.fromEntries([.9,.95,.99].map(t=>[t,{signatures:new Set(),types:new Set()}]))
    for(const r of records)if(r.e.legal) {
      const v=model==='v1'?bestAt(r.fineE??r.e,I):scaledV0(r.base,I);if(!v)continue
      const target=(v.output-I)/(goal==='perLoad'?r.base.load:1)
      if(target<.899*ceiling)continue
      let sg,type
      if(model==='v1') {
        if(!r.fineE)r.fineE=evaluateV1(r.base.d,r.base,true)
        const fine=bestAt(r.fineE,I);sg=fine.g.signature;type=fine.g.type
        v.output=fine.output
      } else {
        const us=r.e.units,rs=[...new Map(r.e.groups.flatMap(g=>g.rings).map(c=>[circleKey(c),c])).values()]
        sg=signature({units:us,rings:rs,R:Math.max(...us.map(u=>u.R))});type=macrotype(us)
      }
      const fineTarget=(v.output-I)/(goal==='perLoad'?r.base.load:1)
      for(const [t,b] of Object.entries(near))if(fineTarget>=Number(t)*ceiling*(1-2e-5)){b.signatures.add(sg);b.types.add(type)}
    }
    diversityComparison.push({model,input:I,goal,thresholds:Object.entries(near).map(([fraction,b])=>({fraction:Number(fraction),structures:b.signatures.size,types:[...b.types].sort()}))})
  }
  // V0 winners, evaluated with V1 unchanged, provide a direct same-diagram check.
  const rescoredV0=original.winners.filter(r=>r.mode==='scaled').map(row=>{
    const base=analyze(row.source,true),e=evaluateV1(row.source,base,true),v=bestAt(e,row.stats.input)
    return pack({base,e,...v,model:'v1',I:row.stats.input,label:row.label,family:row.family,origin:'original'},`old-winner-v1-${row.stats.input}`)
  })
  const result={model:'v1',modelSha256:createHash('sha256').update(readFileSync(join(OUT,'model-v1.md'),'utf8').replace(/\r\n/g,'\n')).digest('hex'),
    capacity:CAPACITY,inputs:INPUTS,verification,v0ReplayIdentical:true,
    search:{poolCounts,evaluated:records.length,legal:records.filter(r=>r.e.legal).length,
      legalByOrigin:Object.fromEntries(Object.keys(poolCounts).map(origin=>[origin,records.filter(r=>r.origin===origin&&r.e.legal).length])),
      byGenerator,globalOptimalityProved:false,aestheticsInObjective:false,liveGameIntegration:false},
    winners,efficiencyWinners,familyBest,diversity,diversityComparison,originalPool,rescoredV0}
  if(writeArtifacts) {
    mkdirSync(join(OUT,'figures'),{recursive:true})
    for(const r of [...winners,...efficiencyWinners,...familyBest,...originalPool,...rescoredV0])writeFileSync(join(OUT,'figures',r.id+'.svg'),svg(r))
    writeFileSync(join(OUT,'results.json'),JSON.stringify(result)+'\n')
  }
  if(!quiet)console.log(JSON.stringify({search:result.search,verification,diversity,
    winners:winners.map(r=>({id:r.id,label:r.label,...r.stats})),efficiencyWinners:efficiencyWinners.map(r=>({id:r.id,label:r.label,...r.stats}))},null,2))
  return result
}
export {orbits,signature,macrotype}
const main=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)
if(main) {
  if(process.argv.includes('--verify'))console.log(JSON.stringify(verifyV1()))
  else runV1()
}
