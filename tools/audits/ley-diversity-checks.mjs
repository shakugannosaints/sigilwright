/** Independent analytic examples, contact oracle, grid connectivity, and
 * rigid-transform/relabel invariance. Run after the search. */
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {arrangement,geometry,circle,line,RADIUS,EPS,TAU,canonical} from './ley-diversity-geometry.mjs'
import {lawFacts,settle,SCHEMES} from './ley-diversity-rules.mjs'
import {template,rotate} from './ley-diversity-layouts.mjs'
const dir=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-diversity'),report=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))).toString())
let assertions=0,samples=0,transforms=0,maxError=0,gridLinks=0
const ok=(b,label)=>{assert.ok(b,label);assertions++}
const close=(a,b,label,tol=1e-8)=>{const error=Math.abs(a-b);maxError=Math.max(maxError,error);ok(error<tol,`${label}: ${a} != ${b}`)}
for(const [path,expected]of Object.entries(report.sourceHashes)) {
  const bytes=readFileSync(path),raw=createHash('sha256').update(bytes).digest('hex')
  ok(raw===expected,`Search source changed: ${path}`)
}
for(const [name,cs,faces,holes]of [
  ['disk',[],1,0],['annulus',[circle(0,0,.5)],2,1],
  ['cut-annulus',[circle(0,0,.5),line(0,0)],4,0],
  ['two-disjoint',[circle(-.4,0,.2),circle(.4,0,.2)],3,2],
  ['external-tangent',[circle(-.3,0,.3),circle(.3,0,.3)],3,1],
  ['lens',[circle(-.2,0,.5),circle(.2,0,.5)],4,1],
]) {
  const a=arrangement(cs);close(a.totalArea,Math.PI,`${name} area`);ok(a.faces.length===faces,`${name} faces`)
  ok(a.faces.reduce((s,f)=>s+f.holes.length,0)===holes,`${name} holes`)
  if(name==='lens') {
    const expected=2*.5**2*Math.acos(.4/(2*.5))-.5*.4*Math.sqrt(4*.5**2-.4**2)
    close(a.locate({x:0,y:0}).area,expected,'independent lens area')
  }
}
const factsOf=g=>{const a=geometry(g);return {a,f:lawFacts(g,a)}}
const annular=template({type:'ring',R:.72,mode:'walls'}),cut=template({type:'ring',R:.72,mode:'walls',spokes:'gaps'})
for(const [g,expected]of [[annular,true],[cut,false]]) {
  const {a,f}=factsOf(g);ok(f.proofs.some(p=>p.law==='annulus'&&p.complete)===expected,'true annulus is broken by cross-cutting')
  ok(a.valid.every(Boolean),'annulus fixtures have 20 physically usable positions')
}
for(const offset of [0,Math.PI/10]) {
  const {f}=factsOf(template({type:'layers',n:10,R:.34,S:.68,mode:'centres',offset}))
  ok(f.proofs.some(p=>p.law==='align')===(offset===0),'radial alignment')
  ok(f.proofs.some(p=>p.law==='stagger')===(offset!==0),'half-step staggering')
}
const collided=structuredClone(annular);collided.sites[1]={...collided.sites[0]}
const collision=factsOf(collided)
for(const s of SCHEMES)for(const i of [0,1]) {
  const a=settle(collision.f,collision.a,s.id).factors[i]
  ok(a.gen===1&&a.m===1&&a.T===1,'overlapping positions cannot collect any prototype reward')
}

// This oracle directly calculates distance to each infinite straight line or
// true circle, without calling curveDistance, arrangement, or its winding code.
function oracle(g,p) {
  const overlap=g.sites.some(q=>q!==p&&Math.hypot(p.x-q.x,p.y-q.y)<2*RADIUS-EPS)
  const valid=Math.hypot(p.x,p.y)+RADIUS<=1+EPS&&!overlap
  const ds=g.curves.map(c=>c.type==='circle'?Math.abs(Math.hypot(p.x-c.x,p.y-c.y)-c.r):Math.abs(Math.cos(c.angle)*p.x+Math.sin(c.angle)*p.y-c.c))
  return {valid,cut:ds.some(d=>d<RADIUS-EPS)||Math.abs(1-Math.hypot(p.x,p.y))<RADIUS-EPS}
}
const winners=new Set(report.runs.map(r=>r.crossWinner))
const regressions=JSON.parse(readFileSync(resolve(dir,'detector-regressions.json'),'utf8')).cases.map(c=>({id:`regression-${c.name}`,geometry:c.geometry}))
for(const candidate of [...report.candidates,...regressions]) {
  const g=candidate.geometry,{a,f}=factsOf(g)
  close(a.totalArea,Math.PI,'retained area partition')
  for(let i=0;i<g.sites.length;i++) {
    const independent=oracle(g,g.sites[i]);ok(independent.valid===a.nodes[i].valid,'independent physical eligibility')
    ok(independent.cut===a.nodes[i].cut,'independent full-circle cut test')
    if(a.nodes[i].valid&&!a.nodes[i].cut) {
      ok(a.nodes[i].face!==undefined,'every uncut valid footprint belongs to a face')
      ok(a.faces[a.nodes[i].face].area>=Math.PI*(RADIUS-EPS)**2-1e-8,'occupied face area contains a proven interior disk')
    }
    if(a.nodes[i].valid&&!a.nodes[i].cut)for(let k=0;k<48;k++) {
      const angle=TAU*(k+.37)/48,r=RADIUS-EPS*1.1,p={x:g.sites[i].x+r*Math.cos(angle),y:g.sites[i].y+r*Math.sin(angle)}
      ok(a.locate(p)?.id===a.nodes[i].face,'whole footprint remains in same true face');samples++
    }
  }
  for(const theta of [.173,1.913]) {
    const h={sites:g.sites.map(p=>rotate(p,theta)),curves:g.curves.map(c=>{
      if(c.type==='line')return line(c.angle+theta,c.c)
      const p=rotate(c,theta);return circle(p.x,p.y,c.r)
    })},b=factsOf(h)
    for(const scheme of SCHEMES) {
      const x=settle(f,a,scheme.id),y=settle(b.f,b.a,scheme.id)
      for(let i=0;i<20;i++)for(const key of ['gen','m','T'])close(x.factors[i][key],y.factors[i][key],`${candidate.id}/${scheme.id}/${i}/${key}/${theta} rotation invariant factors`,1e-7)
    }
    transforms++
  }
  const reordered={sites:[...g.sites].reverse(),curves:[...g.curves].reverse(),family:'not-the-seed-family',internalBlueprint:'must be ignored'},b=factsOf(reordered)
  for(const scheme of SCHEMES) {
    const x=settle(f,a,scheme.id),y=settle(b.f,b.a,scheme.id)
    for(let i=0;i<20;i++)for(const key of ['gen','m','T'])close(x.factors[i][key],y.factors[19-i][key],`${candidate.id}/${scheme.id}/${i}/${key} relabel and primitive order invariance`,1e-7)
  }
  // Duplicate and reverse-traced boundaries must not create another law hit.
  if(winners.has(candidate.id)) {
    const h={...g,curves:[...g.curves,...g.curves.map(c=>c.type==='circle'?{...c}:line(c.angle+Math.PI,-c.c))]},b=factsOf(h)
    close(b.a.budget,a.budget,'deduplicated drawing budget')
    for(const scheme of SCHEMES) {
      const x=settle(f,a,scheme.id),y=settle(b.f,b.a,scheme.id)
      for(let i=0;i<20;i++)for(const key of ['gen','m','T'])close(x.factors[i][key],y.factors[i][key],'redrawing does not multiply rewards',1e-7)
    }
  }
}

// Independent straight segment/curve intersection test. A connected raster
// component gives a proven wall-free path; only this sound direction is tested.
function blocks(a,b,c) {
  if(c.type==='line') {
    const nx=Math.cos(c.angle),ny=Math.sin(c.angle),u=nx*a.x+ny*a.y-c.c,v=nx*b.x+ny*b.y-c.c
    return u*v<=0
  }
  const x=a.x-c.x,y=a.y-c.y,dx=b.x-a.x,dy=b.y-a.y,A=dx*dx+dy*dy,B=2*(x*dx+y*dy),C=x*x+y*y-c.r*c.r,D=B*B-4*A*C
  if(D<0)return false
  const root=Math.sqrt(D)
  return [(-B-root)/(2*A),(-B+root)/(2*A)].some(t=>t>=0&&t<=1)
}
for(const id of winners) {
  const g=report.candidates.find(c=>c.id===id).geometry,a=geometry(g),N=75,step=2/N,sites=[],parents=[]
  for(let y=0;y<N;y++)for(let x=0;x<N;x++) {
    const p={x:-1+(x+.31)*step,y:-1+(y+.43)*step}
    const eligible=Math.hypot(p.x,p.y)<.99&&!g.curves.some(c=>c.type==='circle'?Math.abs(Math.hypot(p.x-c.x,p.y-c.y)-c.r)<1e-7:Math.abs(Math.cos(c.angle)*p.x+Math.sin(c.angle)*p.y-c.c)<1e-7)
    sites.push(eligible?p:null);parents.push(parents.length)
  }
  const root=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i]}return i}
  for(let y=0;y<N;y++)for(let x=0;x<N;x++)for(const j of [x+1<N?y*N+x+1:-1,y+1<N?(y+1)*N+x:-1]) {
    const i=y*N+x;if(j<0||!sites[i]||!sites[j]||g.curves.some(c=>blocks(sites[i],sites[j],c)))continue
    parents[root(j)]=root(i);gridLinks++
  }
  const components=new Map()
  for(let i=0;i<sites.length;i++)if(sites[i]) {
    const p=sites[i],key=root(i),id=a.locate(p)?.id
    if(components.has(key))ok(components.get(key)===id,'independent grid-connected points share a true face')
    else components.set(key,id)
  }
}
const result={assertions,footprintSamples:samples,rigidTransforms:transforms,independentGridLinks:gridLinks,maxAbsoluteError:maxError,
  nativeChecks:report.nativeChecks,gameRateChecks:report.gameRateChecks,maxNativeRelativeError:report.maxRelativeError,
  scope:'Analytic area/holes examples, independent point-to-curve eligibility and footprint probes, line/arc faces, rigid rotations, node/primitive relabeling, duplicate boundaries, independent raster paths. No subjective beauty test and no global-optimality claim.'}
writeFileSync(resolve(dir,'checks.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2))
