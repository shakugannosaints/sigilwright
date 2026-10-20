/** Experimental ink discovery. No drawing parameters, bindings or fixture witnesses are read. */
import {canonical,transform,empty,circleCircle,dist,polar} from './amplifier-geometry-study.mjs'
import {matchAll,quality,evaluateV3,studyBase,bestAt,INPUTS} from './amplifier-geometry-study-v3.mjs'

const TAU=2*Math.PI,CUT=.004
const ce=(a,b)=>Math.max(dist(a,b),Math.abs(a.r-b.r))
const pe=(p,l)=>{const x=l.b.x-l.a.x,y=l.b.y-l.a.y,t=Math.max(0,Math.min(1,((p.x-l.a.x)*x+(p.y-l.a.y)*y)/(x*x+y*y)));return Math.hypot(p.x-l.a.x-t*x,p.y-l.a.y-t*y)}
const le=(a,b)=>Math.max(pe(a.a,b),pe(a.b,b))
const phaseOf=(a,n)=>((a%(TAU/n))+TAU/n)%(TAU/n)
function chordOnCircle(l,c) {
  if(Math.abs(dist(l.a,c)-c.r)<CUT*c.r&&Math.abs(dist(l.b,c)-c.r)<CUT*c.r)return l
  const x=l.b.x-l.a.x,y=l.b.y-l.a.y,px=l.a.x-c.x,py=l.a.y-c.y,A=x*x+y*y,B=2*(px*x+py*y),D=B*B-4*A*(px*px+py*py-c.r*c.r)
  if(D<=0||!A)return undefined
  const lo=(-B-Math.sqrt(D))/(2*A),hi=(-B+Math.sqrt(D))/(2*A),tolerance=CUT*c.r/Math.sqrt(A)
  if(lo < -tolerance||hi>1+tolerance)return undefined
  return {a:{x:l.a.x+lo*x,y:l.a.y+lo*y},b:{x:l.a.x+hi*x,y:l.a.y+hi*y}}
}

export function discoverInk(ink,{coverage='endpoints'}={}) {
  const d=canonical(transform({...empty(),circles:ink.circles,lines:ink.lines},100)),scale=.01
  const raw=transform(d,scale),proposals=[],near=[]
  // A real circle and real chord seed a hypothesis. Every chord must then be
  // covered injectively; the same finite stroke cannot fill two expected edges.
  for(const c of raw.circles) {
    const chords=coverage==='finite'?raw.lines.map(l=>chordOnCircle(l,c)).filter(Boolean):raw.lines.filter(l=>Math.abs(dist(l.a,c)-c.r)<CUT*c.r&&Math.abs(dist(l.b,c)-c.r)<CUT*c.r)
    if(chords.length<3)continue
    for(let n=3;n<=Math.min(97,chords.length+1);n++) {
      const phases=[]
      for(const l of chords) {
        const a=Math.atan2(l.a.y-c.y,l.a.x-c.x),b=Math.atan2(l.b.y-c.y,l.b.x-c.x)
        const delta=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a))),k=Math.round(delta*n/TAU)
        if(k<1||k>=n/2||Math.abs(delta-TAU*k/n)>.012)continue
        const phase=phaseOf(a,n)
        if(phases.some(p=>p.k===k&&Math.abs(Math.atan2(Math.sin(n*(p.phase-phase)),Math.cos(n*(p.phase-phase))))/n<1e-5))continue
        phases.push({phase,k})
      }
      for(const {phase,k} of phases) {
        const points=Array.from({length:n},(_,i)=>polar(c.r,phase+TAU*i/n,c))
        const lines=points.map((a,i)=>({a,b:points[(i+k)%n]})),hit=matchAll(lines,raw.lines,(a,b)=>le(a,b)/c.r)
        if(quality(hit.error))proposals.push({n,k,r:c.r,phase,c:{x:c.x,y:c.y},indices:hit.assignment,error:hit.error})
        else if(chords.length===n-1&&near.length<20) {
          const matched=lines.filter(a=>raw.lines.some(b=>le(a,b)<CUT*c.r)).length
          if(matched===n-1&&!near.some(p=>p.n===n&&p.k===k&&ce(p.circle,c)<1e-8))near.push({n,k,matched,expected:n,circle:c})
        }
      }
    }
  }
  const unique=[]
  for(const p of proposals) {
    const old=unique.find(q=>Math.abs(p.r-q.r)<1e-9&&dist(p.c,q.c)<1e-9&&p.indices.length===q.indices.length&&p.indices.every(i=>q.indices.includes(i)))
    if(!old)unique.push(p)
    else if(p.error<old.error)Object.assign(old,p)
  }
  // Explicit discovery convention: a uniform chord family on one circumcircle
  // is one maximal seal. Its disconnected polygon cycles are not extra seals.
  const seals=unique.filter(p=>!unique.some(q=>q.n>p.n&&dist(p.c,q.c)<1e-8&&Math.abs(p.r-q.r)<1e-8&&p.indices.every(i=>q.indices.includes(i))))
  raw.seals=seals.map(({indices:_,error:__,...w})=>w)
  // Frozen v3.1 guards and moons are centred on the ward origin.
  for(const central of raw.circles.filter(c=>Math.hypot(c.x,c.y)<1e-7))for(let n=3;n<=97;n++) {
    const s=Math.sin(Math.PI/n),orbit=central.r/(1-s),petal=orbit*s,reach=orbit+petal
    const seeds=raw.circles.filter(c=>Math.abs(Math.hypot(c.x,c.y)-orbit)<CUT*reach&&Math.abs(c.r-petal)<CUT*reach)
    if(seeds.length<n)continue
    const phase=phaseOf(Math.atan2(seeds[0].y,seeds[0].x),n)
    const circles=[{x:0,y:0,r:central.r},...Array.from({length:n},(_,i)=>({...polar(orbit,phase+TAU*i/n),r:petal}))]
    if(quality(matchAll(circles,raw.circles,(a,b)=>ce(a,b)/reach).error))raw.roses.push({n,r:reach,phase})
  }
  for(let i=0;i<raw.circles.length;i++)for(let j=0;j<i;j++) {
    const a=raw.circles[i],b=raw.circles[j],reach=Math.hypot(a.x,a.y)+a.r
    if(Math.abs(a.r-b.r)>CUT*reach||Math.hypot(a.x+b.x,a.y+b.y)>CUT*reach)continue
    const ps=circleCircle(a,b)
    if(ps.length===2&&raw.lines.some(l=>Math.max(pe(ps[0],l),pe(ps[1],l))<CUT*reach))raw.moons.push({a,b})
  }
  return {doc:raw,near,subsetAlternatives:unique.length-seals.length,allSeals:unique}
}

function idsFor(u,ink,extent) {
  const ids=new Set(),radius=u.type==='star'?u.w.r:u.R
  for(let i=0;i<ink.circles.length;i++){const c=ink.circles[i];if(u.circles.some(b=>ce({...c,x:c.x/extent,y:c.y/extent,r:c.r/extent},b)<CUT*radius))ids.add(ink.circleIds[i])}
  const lines=u.type==='star'?u.w.lines:u.type==='moon'?[{a:u.vertices[0],b:u.vertices[1]}]:[]
  for(let i=0;i<ink.lines.length;i++){const l=ink.lines[i],line={a:{x:l.a.x/extent,y:l.a.y/extent},b:{x:l.b.x/extent,y:l.b.y/extent}};if(lines.some(b=>Math.min(le(b,line),le(line,b))<CUT*radius))ids.add(ink.lineIds[i])}
  return [...ids]
}
function edgeEvidence(edge,units) {
  if(edge.kind!=='nested-orbit')return edge
  const outer=units[edge.a].w.r>units[edge.b].w.r?units[edge.a]:units[edge.b],inner=outer===units[edge.a]?units[edge.b]:units[edge.a]
  const choices=outer.orbits.filter(o=>o.r<outer.w.r-1e-7&&o.points.length===inner.vertices.length).map(o=>({o,error:matchAll(o.points,inner.vertices,(a,b)=>dist(a,b)/Math.max(outer.R,inner.R)).error})).sort((a,b)=>a.error-b.error)
  const orbit=choices[0]?.o,mids=outer.w.lines.map(l=>({x:(l.a.x+l.b.x)/2,y:(l.a.y+l.b.y)/2}))
  return {...edge,orbitKind:orbit&&orbit.points.every(p=>mids.some(q=>dist(p,q)<1e-8))?'midpoint':'intersection'}
}
function chainEvidence(e) {
  const stars=e.units.map((u,i)=>({u,i})).filter(({u})=>u.type==='star').sort((a,b)=>b.u.w.r-a.u.w.r)
  const active=e.edges.filter(x=>x.kind==='nested-orbit'&&x.quality>.0001),degrees=new Map()
  for(const edge of active){const outer=e.units[edge.a].w.r>e.units[edge.b].w.r?edge.a:edge.b;degrees.set(outer,(degrees.get(outer)??0)+1)}
  const paths=new Map(stars.map(({i})=>[i,[i]]))
  for(const {u,i} of stars)for(const edge of e.edges.filter(x=>x.kind==='nested-orbit'&&x.quality>.0001&&(x.a===i||x.b===i))) {
    const j=edge.a===i?edge.b:edge.a
    if(e.units[j].w.r>=u.w.r)continue
    const path=[...paths.get(i),j]
    if(path.length>paths.get(j).length)paths.set(j,path)
  }
  const path=[...paths.values()].sort((a,b)=>b.length-a.length)[0]??[],ratios=path.slice(1).map((i,j)=>e.units[i].w.r/e.units[path[j]].w.r)
  return {layers:path.length,starCount:stars.length,path,ratios,branched:[...degrees.values()].some(n=>n>1),unconnected:stars.filter(({i})=>!active.some(e=>e.a===i||e.b===i)).map(({i})=>i),regularity:ratios.length>1?quality(Math.max(...ratios.map(Math.log))-Math.min(...ratios.map(Math.log)),.0002,.04):0}
}
function missedRelations(e) {
  const misses=[]
  for(let a=0;a<e.units.length;a++)for(let b=0;b<e.units.length;b++) {
    const outer=e.units[a],inner=e.units[b]
    if(outer.type!=='star'||inner.type!=='star'||outer.w.n!==inner.w.n||outer.w.r<=inner.w.r||e.edges.some(x=>x.kind==='nested-orbit'&&(x.a===a&&x.b===b||x.a===b&&x.b===a)))continue
    let error=Infinity
    for(const o of outer.orbits)if(o.r<outer.w.r-1e-7&&o.points.length===inner.vertices.length)error=Math.min(error,matchAll(o.points,inner.vertices,(p,q)=>dist(p,q)/Math.max(outer.R,inner.R),.08).error)
    if(error>=.004&&error<.08)misses.push({a,b,error})
  }
  return misses
}
export function inspectInk(ink,options={}) {
  if(!ink.circles.length&&!ink.lines.length)return {empty:true,units:[],edges:[],near:[],values:[]}
  const start=performance.now(),discovery=discoverInk(ink,options),doc=discovery.doc,base=studyBase(doc)
  const e=evaluateV3(doc,base,{profile:'v3-1'}),values=INPUTS.map(input=>{
    const {g,output}=bestAt(e,input)
    return {input,output,m:g.m,T:g.T,type:g.type,H:g.H,G:g.G,a:g.a,ring:g.ring,contributions:g.contributions,
      unitIds:g.units.map(u=>e.units.indexOf(u)),rings:g.rings.length}
  })
  return {empty:false,discoveryCoverage:options.coverage??'endpoints',legal:e.legal,cost:e.cost,symmetry:e.symmetry,elapsedMs:performance.now()-start,extent:base.extent,feature:base.feature,
    counts:{circles:e.d.circles.length,lines:e.d.lines.length},subsetAlternatives:discovery.subsetAlternatives,
    units:e.units.map((u,i)=>({i,type:u.type,n:u.w.n,k:u.w.k,quality:u.quality,error:u.error,ids:idsFor(u,ink,base.extent)})),
    edges:e.edges.map(edge=>edgeEvidence(edge,e.units)),misses:missedRelations(e),chain:chainEvidence(e),near:discovery.near,values,doc}
}
