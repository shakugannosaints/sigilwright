/** Independent, frozen v0 design worksheet; never loads or edits live game state. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const OUT = resolve('docs/reviews/2026-10-20/amplifier-geometry')
const TAU = Math.PI * 2, EPS = 1e-7, CAPACITY = 80
const INPUTS = [.2, 5, 80], RADIUS = .94, MIN_FEATURE = .01
const key = n => Math.round(n / EPS)
const pointKey = p => `${key(p.x)},${key(p.y)}`
const dist = (a, b) => Math.hypot(a.x-b.x,a.y-b.y)
const cross = (a,b) => a.x*b.y-a.y*b.x
const sub = (a,b) => ({x:a.x-b.x,y:a.y-b.y})
const polar = (r,a,c={x:0,y:0}) => ({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)})
const mid = (a,b) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const empty = () => ({circles:[], lines:[], seals:[], roses:[], moons:[]})
const circleKey = c => `${pointKey(c)},${key(c.r)}`
const lineKey = l => [pointKey(l.a),pointKey(l.b)].sort().join('|')
const round = (x,n=8) => Number(x.toFixed(n))

function addCircle(d,c) { d.circles.push({...c}); return c }
function addStar(d,n,k,r,phase=-Math.PI/2,c={x:0,y:0},rings=0) {
  const vertices=Array.from({length:n},(_,i)=>polar(r,phase+TAU*i/n,c))
  const lines=vertices.map((a,i)=>({a,b:vertices[(i+k)%n]}))
  addCircle(d,{...c,r}); d.lines.push(...lines)
  d.seals.push({n,k,r,phase,c:{...c}})
  if(rings) {
    const radii=[r*Math.cos(Math.PI*k/n)]
    const cell=sealPolygon(c,lines)
    if(cell.length) radii.push(dist(cell[0],c))
    if(rings>2) for(let i=0;i<lines.length;i++) for(let j=i+1;j<lines.length;j++) {
      for(const p of lineLine(lines[i],lines[j])) {
        const rho=dist(c,p)
        if(rho>MIN_FEATURE && rho<r-EPS) radii.push(rho)
      }
    }
    const seen=new Set()
    for(const rho of radii) if(rho>=MIN_FEATURE && !seen.has(key(rho))) {
      seen.add(key(rho)); addCircle(d,{...c,r:rho})
    }
  }
  return d
}
function addRose(d,n,r=RADIUS,phase=-Math.PI/2) {
  const s=Math.sin(Math.PI/n), orbit=r/(1+s), petal=orbit*s, central=orbit-petal
  addCircle(d,{x:0,y:0,r:central})
  for(let i=0;i<n;i++) addCircle(d,{...polar(orbit,phase+TAU*i/n),r:petal})
  d.roses.push({n,r,phase})
  return central
}
function addMoon(d,r,distance,phase=0) {
  const a={...polar(distance/2,phase),r}, b={...polar(distance/2,phase+Math.PI),r}
  addCircle(d,a);addCircle(d,b)
  const pts=circleCircle(a,b)
  if(pts.length===2) d.lines.push({a:pts[0],b:pts[1]})
  d.moons.push({a,b})
  return d
}
function transform(d,s,a=0) {
  const p=v=>({x:s*(v.x*Math.cos(a)-v.y*Math.sin(a)),y:s*(v.x*Math.sin(a)+v.y*Math.cos(a))})
  return {circles:d.circles.map(c=>({...p(c),r:c.r*s})),
    lines:d.lines.map(l=>({a:p(l.a),b:p(l.b)})),
    seals:d.seals.map(w=>({...w,c:p(w.c),r:w.r*s,phase:w.phase+a})),
    roses:d.roses.map(w=>({...w,r:w.r*s,phase:w.phase+a})),
    moons:d.moons.map(w=>({a:{...p(w.a),r:w.a.r*s},b:{...p(w.b),r:w.b.r*s}}))}
}
function merge(...docs) {
  const out=empty()
  for(const d of docs) for(const k of Object.keys(out)) out[k].push(...d[k])
  return out
}
function normalize(d) {
  const extent=Math.max(...d.circles.map(c=>Math.hypot(c.x,c.y)+c.r),...d.lines.flatMap(l=>[Math.hypot(l.a.x,l.a.y),Math.hypot(l.b.x,l.b.y)]))
  return transform(d,RADIUS/extent)
}
function canonical(d) {
  const circles=[...new Map(d.circles.map(c=>[circleKey(c),c])).values()]
  const buckets=new Map()
  for(const l of d.lines) {
    const length=dist(l.a,l.b);if(length<EPS)continue
    let ux=(l.b.x-l.a.x)/length,uy=(l.b.y-l.a.y)/length
    if(ux<-EPS || (Math.abs(ux)<EPS&&uy<0)){ux=-ux;uy=-uy}
    const h=-uy*l.a.x+ux*l.a.y,bucketKey=`${key(ux)},${key(uy)},${key(h)}`
    const g=buckets.get(bucketKey)??{ux,uy,h,spans:[]}
    g.spans.push([l.a.x*ux+l.a.y*uy,l.b.x*ux+l.b.y*uy].sort((a,b)=>a-b));buckets.set(bucketKey,g)
  }
  const lines=[]
  for(const {ux,uy,h,spans} of buckets.values()) {
    spans.sort((a,b)=>a[0]-b[0]);const merged=[]
    for(const [lo,hi] of spans) {
      const last=merged.at(-1)
      if(last&&lo<=last[1]+EPS)last[1]=Math.max(last[1],hi);else merged.push([lo,hi])
    }
    for(const [lo,hi] of merged)lines.push({a:{x:ux*lo-uy*h,y:uy*lo+ux*h},b:{x:ux*hi-uy*h,y:uy*hi+ux*h}})
  }
  return {...d,circles,lines}
}
function lineLine(l,r) {
  const u=sub(l.b,l.a),v=sub(r.b,r.a),delta=sub(r.a,l.a),det=cross(u,v)
  if(Math.abs(det)<1e-12)return []
  const t=cross(delta,v)/det,s=cross(delta,u)/det
  return t>=-EPS&&t<=1+EPS&&s>=-EPS&&s<=1+EPS?[{x:l.a.x+t*u.x,y:l.a.y+t*u.y}]:[]
}
function lineCircle(l,c) {
  const d=sub(l.b,l.a),o=sub(l.a,c),aa=d.x*d.x+d.y*d.y
  const bb=2*(d.x*o.x+d.y*o.y),cc=o.x*o.x+o.y*o.y-c.r*c.r,disc=bb*bb-4*aa*cc
  if(disc<-1e-10)return []
  const ts=disc<=1e-10?[-bb/(2*aa)]:[(-bb-Math.sqrt(disc))/(2*aa),(-bb+Math.sqrt(disc))/(2*aa)]
  return ts.filter(t=>t>=-EPS&&t<=1+EPS).map(t=>({x:l.a.x+t*d.x,y:l.a.y+t*d.y}))
}
function circleCircle(a,b) {
  const d=dist(a,b)
  if(d<EPS||d>a.r+b.r+EPS||d<Math.abs(a.r-b.r)-EPS)return []
  const x=(a.r*a.r-b.r*b.r+d*d)/(2*d),h2=a.r*a.r-x*x
  if(h2<-1e-10)return []
  const ux=(b.x-a.x)/d,uy=(b.y-a.y)/d,p={x:a.x+ux*x,y:a.y+uy*x}
  if(h2<=1e-10)return [p]
  const h=Math.sqrt(h2)
  return [{x:p.x-uy*h,y:p.y+ux*h},{x:p.x+uy*h,y:p.y-ux*h}]
}
function intersections(d) {
  const cells=new Map(),points=[]
  const add=ps=>{for(const p of ps){
    const ix=Math.floor(p.x/EPS),iy=Math.floor(p.y/EPS)
    let found=false
    for(let dx=-1;dx<=1&&!found;dx++)for(let dy=-1;dy<=1&&!found;dy++)
      found=(cells.get(`${ix+dx},${iy+dy}`)??[]).some(q=>dist(p,q)<=EPS)
    if(found)continue
    const cell=`${ix},${iy}`,bucket=cells.get(cell)??[];bucket.push(p);cells.set(cell,bucket);points.push(p)
  }}
  for(let i=0;i<d.lines.length;i++) {
    for(let j=0;j<i;j++)add(lineLine(d.lines[i],d.lines[j]))
    for(const c of d.circles)add(lineCircle(d.lines[i],c))
  }
  for(let i=0;i<d.circles.length;i++)for(let j=0;j<i;j++)add(circleCircle(d.circles[i],d.circles[j]))
  return points
}
function sealPolygon(c,lines) {
  let poly=[{x:-2,y:-2},{x:2,y:-2},{x:2,y:2},{x:-2,y:2}]
  for(const l of lines) {
    const u=sub(l.b,l.a),sgn=Math.sign(cross(u,sub(c,l.a)))||1
    const signed=p=>sgn*cross(u,sub(p,l.a)),out=[]
    for(let i=0;i<poly.length;i++) {
      const p=poly[i],q=poly[(i+1)%poly.length],vp=signed(p),vq=signed(q)
      if(vp>=-1e-12)out.push(p)
      if((vp>=0)!==(vq>=0)) {const t=vp/(vp-vq);out.push({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)})}
    }
    poly=out;if(poly.length<3)return []
  }
  return poly
}
function polygonArea(p) {return Math.abs(p.reduce((s,a,i)=>s+cross(a,p[(i+1)%p.length]),0))/2}
function pointSegment(p,l) {
  const u=sub(l.b,l.a),v=sub(p,l.a),t=(u.x*v.x+u.y*v.y)/(u.x*u.x+u.y*u.y)
  return t>=-EPS&&t<=1+EPS&&Math.abs(cross(u,v))<=EPS*Math.max(1,dist(l.a,l.b))
}
function verifiedSeals(d) {
  const out=[],seen=new Set()
  for(const w of d.seals) {
    if(!d.circles.some(c=>dist(c,w.c)<EPS&&Math.abs(c.r-w.r)<EPS))continue
    const vs=Array.from({length:w.n},(_,i)=>polar(w.r,w.phase+TAU*i/w.n,w.c))
    const lines=vs.map((a,i)=>({a,b:vs[(i+w.k)%w.n]}))
    if(!lines.every(l=>d.lines.some(s=>pointSegment(l.a,s)&&pointSegment(l.b,s))))continue
    const identity=lines.map(lineKey).sort().join(';');if(seen.has(identity))continue
    seen.add(identity)
    const poly=sealPolygon(w.c,lines)
    if(poly.length<3||!poly.every((p,i)=>lines.some(l=>pointSegment(p,l)&&pointSegment(poly[(i+1)%poly.length],l))))continue
    out.push({...w,lines,poly})
  }
  return out
}
function intervalCircle(c,x) {
  const q=c.r*c.r-(x-c.x)**2;if(q<=0)return null
  const y=Math.sqrt(q);return [c.y-y,c.y+y]
}
function intervalDomain(d,x) {
  if(d.t==='circle')return intervalCircle(d.c,x)
  if(d.t==='lens') {
    const a=intervalCircle(d.a,x),b=intervalCircle(d.b,x)
    if(!a||!b)return null
    return [Math.max(a[0],b[0]),Math.min(a[1],b[1])]
  }
  const ys=[]
  for(let i=0;i<d.poly.length;i++) {
    const a=d.poly[i],b=d.poly[(i+1)%d.poly.length]
    if(Math.abs(b.x-a.x)<1e-12)continue
    const t=(x-a.x)/(b.x-a.x);if(t>=0&&t<=1)ys.push(a.y+t*(b.y-a.y))
  }
  return ys.length>=2?[Math.min(...ys),Math.max(...ys)]:null
}
function unionArea(domains,tolerance=2e-5) {
  if(!domains.length)return 0
  if(domains.length===1&&domains[0].t==='poly')return polygonArea(domains[0].poly)
  const breaks=[-1,1]
  for(const d of domains) {
    if(d.t==='poly')breaks.push(...d.poly.map(p=>p.x))
    else for(const c of d.t==='circle'?[d.c]:[d.a,d.b])breaks.push(c.x-c.r,c.x,c.x+c.r)
  }
  const xs=[...new Set(breaks.map(x=>Math.max(-1,Math.min(1,x))))].sort((a,b)=>a-b)
  const f=x=>{
    const ward=Math.sqrt(Math.max(0,1-x*x))
    const spans=domains.map(d=>intervalDomain(d,x)).filter(Boolean).map(([a,b])=>[Math.max(-ward,a),Math.min(ward,b)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0])
    let sum=0,lo=0,hi=0,started=false
    for(const [a,b] of spans) {
      if(!started){lo=a;hi=b;started=true}
      else if(a<=hi)hi=Math.max(hi,b)
      else {sum+=hi-lo;lo=a;hi=b}
    }
    return sum+(started?hi-lo:0)
  }
  function integrate(a,b,fa,fm,fb,whole,eps,depth) {
    const m=(a+b)/2,l=(a+m)/2,r=(m+b)/2,fl=f(l),fr=f(r)
    const left=(m-a)*(fa+4*fl+fm)/6,right=(b-m)*(fm+4*fr+fb)/6,delta=left+right-whole
    if(depth===0||Math.abs(delta)<=15*eps)return left+right+delta/15
    return integrate(a,m,fa,fl,fm,left,eps/2,depth-1)+integrate(m,b,fm,fr,fb,right,eps/2,depth-1)
  }
  let area=0
  for(let i=1;i<xs.length;i++) {
    const a=xs[i-1],b=xs[i];if(b-a<1e-10)continue
    const fa=f(a),fm=f((a+b)/2),fb=f(b)
    area+=integrate(a,b,fa,fm,fb,(b-a)*(fa+4*fm+fb)/6,tolerance*(b-a)/2,14)
  }
  return area
}
function analyze(input,fine=false) {
  // Geometric numerical tolerances are relative. Restore absolute area and
  // feature size afterwards, so analytic scale search cannot farm roundoff.
  const scale=Math.max(...input.circles.map(c=>Math.hypot(c.x,c.y)+c.r),...input.lines.flatMap(l=>[Math.hypot(l.a.x,l.a.y),Math.hypot(l.b.x,l.b.y)]))
  const d=canonical(transform(input,1/scale)),seals=verifiedSeals(d),points=intersections(d),domains=seals.map(w=>({t:'poly',poly:w.poly}))
  let qStar=0,qRose=0,qMoon=0,feature=Infinity
  for(const w of seals) {
    qStar+=Math.log2(w.n)*(1+.35*(w.k-1))
    for(const l of w.lines)feature=Math.min(feature,Math.abs(cross(sub(l.b,l.a),sub(w.c,l.a)))/dist(l.a,l.b))
  }
  const supported=[]
  for(const c of d.circles) {
    if(seals.some(w=>dist(c,w.c)<EPS&&Math.abs(c.r-w.r)<EPS))continue
    const candidates=seals.filter(w=>dist(c,w.c)<EPS&&c.r<w.r-EPS)
    if(candidates.some(w=>{
      const hits=new Map()
      for(let i=0;i<w.lines.length;i++) {
        for(let j=0;j<i;j++)for(const p of lineLine(w.lines[i],w.lines[j]))if(Math.abs(dist(c,p)-c.r)<EPS)hits.set(pointKey(p),p)
        const l=w.lines[i],p=mid(l.a,l.b)
        if(Math.abs(dist(c,p)-c.r)<EPS)hits.set(pointKey(p),p)
      }
      return hits.size>=3
    }))supported.push(c)
  }
  const roseSeen=new Set()
  for(const w of d.roses) {
    const s=Math.sin(Math.PI/w.n),orbit=w.r/(1+s),r=orbit*s,central=orbit-r
    const expected=[{x:0,y:0,r:central},...Array.from({length:w.n},(_,i)=>({...polar(orbit,w.phase+TAU*i/w.n),r}))]
    const identity=expected.map(circleKey).sort().join(';')
    if(roseSeen.has(identity)||!expected.every(c=>d.circles.some(o=>dist(c,o)<EPS&&Math.abs(c.r-o.r)<EPS)))continue
    roseSeen.add(identity);qRose+=.6*Math.sqrt(w.n)
    domains.push(...expected.slice(1).map(c=>({t:'circle',c})))
  }
  const moonSeen=new Set()
  for(const w of d.moons) {
    const id=[circleKey(w.a),circleKey(w.b)].sort().join('|'),ps=circleCircle(w.a,w.b)
    if(moonSeen.has(id)||ps.length!==2||Math.abs(w.a.r-w.b.r)>EPS)continue
    if(![w.a,w.b].every(c=>d.circles.some(o=>dist(c,o)<EPS&&Math.abs(c.r-o.r)<EPS)))continue
    if(!d.lines.some(l=>pointSegment(ps[0],l)&&pointSegment(ps[1],l)))continue
    if(Math.hypot(w.a.x+w.b.x,w.a.y+w.b.y)>EPS)continue
    moonSeen.add(id);qMoon+=2.5;domains.push({t:'lens',a:w.a,b:w.b})
    feature=Math.min(feature,(w.a.r+w.b.r-dist(w.a,w.b))/2)
  }
  for(const c of d.circles)feature=Math.min(feature,c.r)
  const A=unionArea(domains,fine?1e-8:2e-5)/Math.PI*scale*scale
  const Q=qStar+.75*Math.sqrt(supported.length)+qRose+qMoon
  const load=d.circles.length+.4*d.lines.length+.05*points.length,eta=Math.min(1,(CAPACITY/Math.max(load,EPS))**2)
  const m=A>0?1+4*Math.sqrt(Q/A)*eta:1,T=100*A
  const extent=Math.max(...d.circles.map(c=>Math.hypot(c.x,c.y)+c.r),...d.lines.flatMap(l=>[Math.hypot(l.a.x,l.a.y),Math.hypot(l.b.x,l.b.y)]))
  return {d:transform(d,scale),seals:seals.length,alignedRings:supported.length,roseCount:roseSeen.size,moonCount:moonSeen.size,Q,A,load,eta,m,T,
    points:points.length,feature:feature*scale,extent:extent*scale,components:{star:qStar,ring:.75*Math.sqrt(supported.length),rose:qRose,moon:qMoon}}
}
const extra=(a,I)=>Math.max(0,a.m-1)*Math.min(I,a.T)
// Area-integrator ties prefer less load, never unsupported decorative frames.
function compareOutput(a,b) {
  const delta=b.output-a.output,scale=Math.max(1,a.output,b.output)
  return Math.abs(delta)>2e-5*scale?delta:(a.load??a.a?.load??a.stats?.load)-(b.load??b.a?.load??b.stats?.load)
}
function symmetry(d) {
  const same=(p,q)=>dist(p,q)<2e-6
  const preserves=map=>d.circles.every(c=>d.circles.some(o=>Math.abs(c.r-o.r)<EPS&&same(map(c),o)))&&
    d.lines.every(l=>{const a=map(l.a),b=map(l.b);return d.lines.some(o=>(same(a,o.a)&&same(b,o.b))||(same(a,o.b)&&same(b,o.a)))})
  let rotation=1
  for(let n=2;n<=32;n++){const c=Math.cos(TAU/n),s=Math.sin(TAU/n);if(preserves(p=>({x:p.x*c-p.y*s,y:p.x*s+p.y*c})))rotation=n}
  const axes=[]
  for(const w of d.seals)for(let i=0;i<w.n;i++)axes.push(w.phase+i*Math.PI/w.n)
  for(const c of d.circles)if(Math.hypot(c.x,c.y)>EPS)axes.push(Math.atan2(c.y,c.x))
  let mirror=false
  for(const theta of axes){const c=Math.cos(2*theta),s=Math.sin(2*theta);if(preserves(p=>({x:c*p.x+s*p.y,y:s*p.x-c*p.y}))){mirror=true;break}}
  return {rotation,mirror}
}
function atScale(a,s,I) {return {scale:s,m:1+(a.m-1)/s,T:a.T*s*s,output:I+Math.max(0,a.m-1)/s*Math.min(I,a.T*s*s)}}
function optimum(a,I) {
  const lo=MIN_FEATURE/Math.max(a.feature,EPS),hi=.96/a.extent
  if(lo>hi||a.T<=0)return null
  return atScale(a,Math.max(lo,Math.min(hi,Math.sqrt(I/a.T))),I)
}
function verify() {
  let checks=0
  const near=(a,b,tol=1e-6)=>{assert(Math.abs(a-b)<=tol,`${a} != ${b}`);checks++}
  const pent=analyze(addStar(empty(),5,2,.8)),rin=.8*Math.cos(2*Math.PI/5)/Math.cos(Math.PI/5)
  near(pent.A,5*rin*rin*Math.sin(TAU/5)/2/Math.PI)
  near(unionArea([{t:'circle',c:{x:0,y:0,r:.7}}],1e-9),Math.PI*.49,2e-6)
  const a={x:-.25,y:0,r:.5},b={x:.25,y:0,r:.5},exact=2*.25*Math.acos(.5)-.5*.5*Math.sqrt(1-.25)
  near(unionArea([{t:'lens',a,b}],1e-9),exact,2e-6)
  near(unionArea([{t:'circle',c:a},{t:'circle',c:b}],1e-9),Math.PI*.5-exact,2e-6)
  const doubled=merge(pent.d,pent.d),dup=analyze(doubled)
  near(dup.m,pent.m);near(dup.T,pent.T);near(dup.load,pent.load)
  const split={...pent.d,lines:pent.d.lines.flatMap(l=>[{a:l.a,b:mid(l.a,l.b)},{a:mid(l.a,l.b),b:l.b}])},splitA=analyze(split)
  near(splitA.m,pent.m);near(splitA.T,pent.T);near(splitA.load,pent.load)
  const broken=analyze({...pent.d,lines:pent.d.lines.slice(1)})
  assert.equal(broken.seals,0);checks++
  const moon=analyze(addMoon(empty(),.5,.5));near(moon.A,exact/Math.PI,2e-6)
  const rose=empty();addRose(rose,6,.9)
  near(analyze(rose,true).A,6*(.9/3)**2,2e-6)
  const scaled=analyze(transform(pent.d,.5))
  near(scaled.A,pent.A/4);near(scaled.m-1,2*(pent.m-1));near(scaled.load,pent.load)
  const full=addStar(empty(),7,3,.9,-Math.PI/2,{x:0,y:0},2),fullA=analyze(full)
  assert.equal(fullA.alignedRings,2);checks++
  const rotated=analyze(transform(full,1,.373))
  near(rotated.m,fullA.m);near(rotated.T,fullA.T);near(rotated.load,fullA.load)
  const opt=optimum(pent,.2)
  for(let s=MIN_FEATURE/pent.feature;s<=.96/pent.extent;s+=.001)assert(atScale(pent,s,.2).output<=opt.output+1e-8)
  checks++
  assert.deepEqual(symmetry(pent.d),{rotation:5,mirror:true});checks++
  const mixed=merge(addStar(empty(),5,2,.9,.1),addStar(empty(),7,3,.6,.37))
  assert.deepEqual(symmetry(canonical(mixed)),{rotation:1,mirror:false});checks++
  return {checks,passed:true}
}
const isMain=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)
if(isMain&&process.argv.includes('--verify')) {console.log(JSON.stringify(verify()));process.exit(0)}

/** Optional observer only exposes candidates; frozen v0 scoring is unchanged. */
export function runStudy({writeArtifacts=true,quiet=false,onCandidate}={}) {
const verification=verify()
if(writeArtifacts)mkdirSync(join(OUT,'figures'),{recursive:true})
const modelSource=readFileSync(join(OUT,'model-v0.md'),'utf8').replace(/\r\n/g,'\n')
const seed=20261020;let state=seed
const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
const pick=xs=>xs[Math.floor(random()*xs.length)]
let evaluated=0,legal=0
const best=Object.fromEntries(['fixed','scaled'].map(mode=>[mode,INPUTS.map(()=>[])]))
const efficiencyBest=Object.fromEntries(['fixed','scaled'].map(mode=>[mode,INPUTS.map(()=>[])]))
const familyBest={}
function addCandidate(doc,family,label) {
  evaluated++
  const a=analyze(normalize(doc))
  onCandidate?.(a.d,family,label,a)
  if(!a.Q||!a.A||a.feature<MIN_FEATURE-EPS)return
  legal++
  const record={family,label,a}
  familyBest[family]??={fixed:INPUTS.map(()=>null),scaled:INPUTS.map(()=>null)}
  for(const [j,I] of INPUTS.entries())for(const mode of ['fixed','scaled']) {
    const v=mode==='fixed'?atScale(a,1,I):optimum(a,I);if(!v)continue
    const r={...record,...v,I}
    const list=best[mode][j]
    list.push(r);list.sort(compareOutput);if(list.length>12)list.pop()
    const efficiencyList=efficiencyBest[mode][j]
    efficiencyList.push({...r,target:(r.output-I)/a.load})
    efficiencyList.sort((a,b)=>compareOutput({...a,output:a.target},{...b,output:b.target}));if(efficiencyList.length>12)efficiencyList.pop()
    if(!familyBest[family][mode][j]||compareOutput(r,familyBest[family][mode][j])<0)familyBest[family][mode][j]=r
  }
}
for(let n=3;n<=25;n++)for(let k=1;k<n/2;k++)for(const rings of [0,1,2,3]) {
  addCandidate(addStar(empty(),n,k,RADIUS,-Math.PI/2,{x:0,y:0},rings),'seal',`${n} 点／步长 ${k}／界环 ${rings}`)
}
for(let petals=3;petals<=12;petals++)for(let n=3;n<=15;n++)for(let k=1;k<n/2;k++)for(const rings of [0,2]) {
  const d=empty(),central=addRose(d,petals)
  addStar(d,n,k,central,-Math.PI/2,{x:0,y:0},rings)
  addCandidate(d,'rose',`${petals} 环拱卫／${n} 点步长 ${k}／界环 ${rings}`)
}
for(let q=1;q<=30;q++)for(const rings of [false,true]) {
  const d=addMoon(empty(),.48,.48*(.1+1.85*q/30))
  if(rings)addCircle(d,{x:0,y:0,r:.94})
  addCandidate(d,'moon',`双月／圆心距半径比 ${( .1+1.85*q/30).toFixed(3)}／外框 ${rings}`)
}
for(let iteration=0;iteration<2800;iteration++) {
  let d=empty(),description=[]
  const count=pick([2,2,3,3,4])
  if(random()<.25){const petals=pick([3,4,5,6,7,8,9,10,12]);addRose(d,petals);description.push(`${petals}拱卫`)}
  for(let layer=0;layer<count;layer++) {
    const n=3+Math.floor(random()*21),k=1+Math.floor(random()*Math.floor((n-1)/2)),r=pick([.2,.35,.5,.618,.707,.82,.94])
    const phase=pick([0,Math.PI/n,Math.PI/(2*n),random()*TAU])
    addStar(d,n,k,r,phase,{x:0,y:0},pick([0,0,1,2]))
    description.push(`${n}/${k}@${r}`)
  }
  if(random()<.12)addMoon(d,.35,.2+random()*.45,random()*TAU)
  addCandidate(d,'mixed',description.join(' + '))
  if(!quiet&&iteration%700===699)console.log(JSON.stringify({progress:iteration+1,evaluated}))
}
// Preserve the already-selected full-field geometry; probe shrinking only its
// active construction while adding an unsupported outer circle. No model edits.
const seeds=[...best.fixed.flat(),...best.scaled.flat()].slice()
for(const [i,seedRow] of seeds.entries())for(const s of [.04,.07,.1,.15,.22,.35,.5,.7]) {
  const d=transform(seedRow.a.d,s);addCircle(d,{x:0,y:0,r:.94})
  addCandidate(d,'empty-frame',`空外框／内构图 ${i}／缩放 ${s}`)
}
const references={
  pentagram:addStar(empty(),5,2,.94,-Math.PI/2,{x:0,y:0},2),
  heptagram:addStar(empty(),7,2,.94,-Math.PI/2,{x:0,y:0},2),
  rose6:(()=>{const d=empty(),r=addRose(d,6);return addStar(d,5,2,r,-Math.PI/2,{x:0,y:0},2)})(),
  doubleMoon:addMoon(empty(),.5,.6),
}
function pack(row,id) {
  const doc=transform(row.a.d,row.scale),a=analyze(doc,true)
  assert(Math.abs(a.load-row.a.load)<1e-6,'Uniform scale changed settled load')
  assert(Math.abs(a.Q-row.a.Q)<1e-6,'Uniform scale changed structural Q')
  const actual=row.I+extra(a,row.I),relativeError=Math.abs(actual-row.output)/Math.max(actual,1e-9)
  assert(relativeError<.003,`coarse/fine mismatch ${relativeError}`)
  const stats={m:round(a.m),T:round(a.T),Q:round(a.Q),A:round(a.A),load:round(a.load),eta:round(a.eta),
    circles:a.d.circles.length,lines:a.d.lines.length,intersections:a.points,seals:a.seals,alignedRings:a.alignedRings,
    roses:a.roseCount,moons:a.moonCount,feature:round(a.feature),scale:round(row.scale),input:row.I,output:round(actual),extraPerLoad:round((actual-row.I)/a.load),components:a.components,symmetry:symmetry(a.d)}
  return {id,family:row.family,label:row.label,stats,geometry:{circles:a.d.circles,lines:a.d.lines},source:doc,areaRelativeError:relativeError}
}
const winners=[],shortlist=[]
for(const mode of ['fixed','scaled'])for(const [j,I] of INPUTS.entries()) {
  // Refine all retained finalists before selecting the displayed winner.
  const refined=best[mode][j].map((r,i)=>pack(r,`${mode}-${I}-${i}`)).sort((a,b)=>compareOutput({...a,output:a.stats.output},{...b,output:b.stats.output}))
  const first=refined[0];first.id=`${mode}-${I}`;first.mode=mode;winners.push(first)
  shortlist.push({mode,input:I,results:refined.map(x=>({family:x.family,label:x.label,stats:x.stats}))})
}
const efficiencyWinners=[]
for(const mode of ['fixed','scaled'])for(const [j,I] of INPUTS.entries()) {
  const refined=efficiencyBest[mode][j].map((r,i)=>pack(r,`per-load-${mode}-${I}-${i}`)).sort((a,b)=>compareOutput({...a,output:a.stats.extraPerLoad},{...b,output:b.stats.extraPerLoad}))
  const first=refined[0];first.id=`per-load-${mode}-${I}`;first.mode=mode;efficiencyWinners.push(first)
}
const referenceRows=[]
for(const [name,doc] of Object.entries(references)) {
  const a=analyze(normalize(doc))
  for(const [j,I] of INPUTS.entries())for(const mode of ['fixed','scaled']) {
    const v=mode==='fixed'?atScale(a,1,I):optimum(a,I)
    const row=pack({family:'reference',label:name,a,I,...v},`reference-${name}-${mode}-${I}`);row.mode=mode;referenceRows.push(row)
  }
}
const familyRows=[]
for(const [family,modes] of Object.entries(familyBest))for(const mode of ['fixed','scaled'])for(const row of modes[mode])if(row){
  const p=pack(row,`${family}-${mode}-${row.I}`);p.mode=mode;familyRows.push(p)
}
function svg(row) {
  const stroke=.0045
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.06 -1.06 2.12 2.12" role="img" aria-label="${row.id}">\n`+
    `<rect x="-1.06" y="-1.06" width="2.12" height="2.12" fill="#fff"/>\n<circle cx="0" cy="0" r="1" fill="none" stroke="#aaa" stroke-width=".0025"/>\n`+
    `<g fill="none" stroke="#222" stroke-width="${stroke}">\n`+
    row.geometry.circles.map(c=>`<circle cx="${c.x}" cy="${c.y}" r="${c.r}"/>`).join('\n')+'\n'+
    row.geometry.lines.map(l=>`<path d="M${l.a.x},${l.a.y} L${l.b.x},${l.b.y}"/>`).join('\n')+'\n</g>\n</svg>\n'
}
if(writeArtifacts)for(const row of [...winners,...efficiencyWinners,...familyRows])writeFileSync(join(OUT,'figures',`${row.id}.svg`),svg(row))
const result={model:'v0',modelSha256:createHash('sha256').update(modelSource).digest('hex'),seed,capacity:CAPACITY,inputs:INPUTS,
  search:{evaluated,legal,randomCompositions:2800,globalOptimalityProved:false,aestheticsInObjective:false,liveGameIntegration:false},
  verification,winners,efficiencyWinners,references:referenceRows,familyBest:familyRows,shortlist}
if(writeArtifacts)writeFileSync(join(OUT,'results.json'),JSON.stringify(result)+'\n')
if(!quiet)console.log(JSON.stringify({search:result.search,verification,winners:winners.map(r=>({id:r.id,family:r.family,label:r.label,...r.stats}))},null,2))
return result
}
if(isMain)runStudy()

export {analyze,verify,canonical,transform,normalize,empty,merge,addCircle,addStar,addRose,addMoon,
  circleCircle,lineCircle,lineLine,pointSegment,verifiedSeals,sealPolygon,polygonArea,unionArea,
  symmetry,polar,dist,cross,sub,mid,pointKey,circleKey,lineKey,round,compareOutput,
  EPS,CAPACITY,INPUTS,RADIUS,MIN_FEATURE}
