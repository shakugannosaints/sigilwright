import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {geometry,resolveCurves,curveDistance,point,TAU,dist} from './ley-structure-geometry.mjs'
import {settle} from './ley-structure-rules.mjs'
import {seven,seeds,mutate,rng} from './ley-structure-layouts.mjs'
let checks=0,legalMutations=0,independentContainment=0,maxAreaError=0
const near=(a,b,tol=1e-8)=>{checks++;assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`)}
const yes=x=>{checks++;assert.ok(x)}
const cycle=seven('cycle'),hub=seven('hub'),cg=geometry(cycle),hg=geometry(hub)
near(cg.length,hg.length);yes(cg.legal&&hg.legal)
const hs=settle(hub,hg);near(hs.factors[6].m,8.2);for(let i=0;i<6;i++)near(hs.factors[i].gen,1)
const inconsistent=structuredClone(hub);inconsistent.curves[0]={...inconsistent.curves[0],type:'arc',bulge:.6}
yes(settle(inconsistent,geometry(inconsistent)).groups.find(g=>g.type==='hub').quality<.9)
const consistent=structuredClone(hub);consistent.curves=consistent.curves.map(c=>({...c,type:'arc',bulge:.2}))
near(settle(consistent,geometry(consistent)).groups.find(g=>g.type==='hub').quality,1)
const chord=structuredClone(cycle);chord.curves.push({type:'segment',a:0,b:3})
yes(!settle(chord,geometry(chord)).groups.some(g=>g.type==='cycle'))
const bad=structuredClone(hub);bad.sites[0]={...bad.sites[1]};yes(!geometry(bad).legal)
const empty={...cycle,curves:[]};for(const f of settle(empty,geometry(empty)).factors)near(f.gen,1)
const finite={sites:cycle.sites,curves:[{type:'segment',a:{x:.3,y:0},b:{x:.6,y:0}}]}
near(curveDistance(resolveCurves(finite)[0],{x:0,y:0}),.3)
const divided={...finite,curves:[{type:'segment',a:{x:.3,y:0},b:{x:.45,y:0}},{type:'segment',a:{x:.45,y:0},b:{x:.6,y:0}}]}
near(geometry(finite).length,geometry(divided).length);near(resolveCurves(divided).length,1)
const quadrants=Array.from({length:4},(_,i)=>({type:'arc',a:{x:.3*Math.cos(i*TAU/4),y:.3*Math.sin(i*TAU/4)},b:{x:.3*Math.cos((i+1)*TAU/4),y:.3*Math.sin((i+1)*TAU/4)},bulge:Math.tan(Math.PI/8)}))
const arcCircle={sites:cycle.sites,curves:quadrants},whole={sites:cycle.sites,curves:[{type:'circle',x:0,y:0,r:.3}]}
near(resolveCurves(arcCircle).length,1);yes(resolveCurves(arcCircle)[0].closed)
near(geometry(arcCircle).length,geometry(whole).length);near(geometry(whole).faces.find(f=>f.area<1).area,Math.PI*.09)
const openArc={sites:cycle.sites,curves:[quadrants[0]]};near(geometry(openArc).faces.length,1);near(geometry(openArc).totalArea,Math.PI)
yes(curveDistance(resolveCurves(openArc)[0],{x:-.3,y:0})>.4)
const duplicate={...whole,curves:[...whole.curves,...whole.curves]};near(geometry(duplicate).length,geometry(whole).length)
const half={sites:cycle.sites,curves:[{type:'segment',a:{x:-1,y:0},b:{x:1,y:0}}]}
for(const f of geometry(half).faces)near(f.area,Math.PI/2)
function transformed(g,angle,dx=0,dy=0) {
  const transform=p=>({x:p.x*Math.cos(angle)-p.y*Math.sin(angle)+dx,y:p.x*Math.sin(angle)+p.y*Math.cos(angle)+dy})
  return {...g,sites:g.sites.map(transform),curves:g.curves.map(c=>c.type==='circle'?{...c,...transform(c)}:{...c,a:typeof c.a==='number'?c.a:transform(c.a),b:typeof c.b==='number'?c.b:transform(c.b)})}
}
for(const original of [cycle,hub,seven('arcs'),seven('circle')])for(const angle of [.17,1.03,2.89,5.9]) {
  const g=transformed(original,angle,.03,-.02),before=settle(original,geometry(original)),after=settle(g,geometry(g))
  for(let i=0;i<g.sites.length;i++)for(const k of ['gen','m','T'])near(before.factors[i][k],after.factors[i][k])
}
const renumber=structuredClone(cycle),reverse=i=>cycle.sites.length-1-i
renumber.sites.reverse();for(const c of renumber.curves){c.a=reverse(c.a);c.b=reverse(c.b)}
const reverseFactors=settle(renumber,geometry(renumber)).factors.reverse(),originalFactors=settle(cycle,cg).factors
for(let i=0;i<7;i++)near(reverseFactors[i].m,originalFactors[i].m)
function polygon(loop) {
  const points=[]
  for(const e of loop.edges) {
    const steps=e.curve.type==='circle'?Math.ceil((e.b-e.a)/.02):1
    for(let j=0;j<steps;j++){const t=e.dir>0?e.a+(e.b-e.a)*j/steps:e.b-(e.b-e.a)*j/steps;points.push(point(e.curve,t))}
  }
  return points
}
function inside(poly,p) {
  let hit=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const a=poly[i],b=poly[j]
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit
  }
  return hit
}
function independent(g,random) {
  const polygons=g.faces.map(f=>({id:f.id,outer:polygon(f.outer),holes:f.holes.map(polygon)}))
  for(let i=0;i<35;i++) {
    const p={x:random()*2-1,y:random()*2-1}
    if(Math.hypot(p.x,p.y)>.998||g.curves.some(c=>curveDistance(c,p)<.001))continue
    const matches=polygons.filter(f=>inside(f.outer,p)&&!f.holes.some(h=>inside(h,p)))
    yes(matches.length===1);near(g.locate(p).id,matches[0].id);independentContainment++
  }
  for(const node of g.nodes)if(!node.cut)for(let i=0;i<16;i++) {
    const a=TAU*i/16,p={x:node.p.x+g.config.radius*.995*Math.cos(a),y:node.p.y+g.config.radius*.995*Math.sin(a)},f=polygons.find(f=>f.id===node.face)
    yes(inside(f.outer,p)&&!f.holes.some(h=>inside(h,p)));independentContainment++
  }
}
const random=rng(0x77aa1011)
for(const n of [7,20])for(const initial of seeds(n,random)) {
  let layout=initial,g=geometry(layout),s=settle(layout,g)
  independent(g,random)
  for(let i=0;i<7;i++) {
    const candidate=mutate(layout,g,s,random),next=geometry(candidate)
    if(!next.legal)continue
    maxAreaError=Math.max(maxAreaError,Math.abs(next.totalArea-Math.PI));near(next.totalArea,Math.PI)
    for(const scheme of ['structure','quality']) {const result=settle(candidate,next,scheme);yes(result.usedLength<=next.length+1e-8);yes(result.factors.every(f=>Object.values(f).every(x=>Number.isFinite(x)&&x>=1)))}
    legalMutations++;layout=candidate;g=next;s=settle(layout,g)
  }
}
let retainedChecks=0,sourceHashesVerified=0
const file='docs/reviews/2026-10-22/ley-structure/search.json.gz'
if(existsSync(file)&&!process.argv.includes('--fixtures')) {
  const report=JSON.parse(gunzipSync(readFileSync(file)))
  for(const [path,hash]of Object.entries(report.sourceHashes)){assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),hash,path);sourceHashesVerified++}
  for(const candidate of report.candidates) {
    const g=geometry(candidate.geometry);yes(g.legal);near(g.length,candidate.length)
    for(const scheme of ['structure','quality']) {
      const result=settle(candidate.geometry,g,scheme)
      for(let i=0;i<result.factors.length;i++)for(const k of ['gen','m','T'])near(result.factors[i][k],candidate.settlements[scheme].factors[i][k])
    }
    retainedChecks++
  }
}
const result={checks,legalMutations,independentContainment,maxAreaError,retainedChecks,sourceHashesVerified,scope:'Analytic area fixtures; finite endpoint and arc membership; duplicate/split invariance; overlap; cycle/chord conflict; support ledger; rigid transform and renumbering; independent polygon-ray membership; all retained candidates replay.'}
if(!process.argv.includes('--fixtures'))writeFileSync('docs/reviews/2026-10-22/ley-structure/checks.json',JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result))
