import {writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {evaluateV3 as evaluateCore,bestAt,makeChain,verifyV3,matchAll,profileOut,INPUTS} from './amplifier-geometry-study-v3.mjs'
import {analyze,empty,merge,addStar,addCircle,addRose,normalize,transform,round,dist,EPS} from './amplifier-geometry-study.mjs'
import {evaluateV1,orbits} from './amplifier-geometry-study-v1.mjs'
import {evaluateV2} from './amplifier-geometry-study-v2.mjs'

const star=(n,k,r=.94,phase=0,rings=0)=>addStar(empty(),n,k,r,phase,{x:0,y:0},rings)
function snapshot(doc,error,profile='v3') {
  const b=analyze(doc),old=evaluateV2(doc,b,evaluateV1(doc,b),{selfSupport:true}),e=evaluateCore(doc,b,{profile})
  return {error,oldIntersections:b.points,oldLoad:b.load,load:e.cost.L,units:e.units.length,S:e.S,
    inputs:[5,80].map(I=>({input:I,oldOutput:bestAt(old,I).output,output:bestAt(e,I).output})),
    maxSpan:Math.max(...e.groups.map(g=>g.H)),support:e.groups.flatMap(g=>g.contributions).map(c=>c.supportedOrbits),
    maxMultiplier:Math.max(...e.groups.map(g=>g.m))}
}
export function runProbes({profile='v3'}={}) {
  const OUT=profileOut(profile),evaluateV3=(d,b,options={})=>evaluateCore(d,b,{...options,profile})
  let checks=verifyV3(profile).checks
  let seed=20261020
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let sample=0;sample<24;sample++) {
    const n=3+sample%3,a=Array.from({length:n},()=>({x:random(),y:random()})),b=Array.from({length:n},()=>({x:random(),y:random()}))
    let oracle=Infinity
    function enumerate(i,used,worst){if(i===n){oracle=Math.min(oracle,worst);return}for(let j=0;j<n;j++)if(!used.has(j))enumerate(i+1,new Set([...used,j]),Math.max(worst,dist(a[i],b[j])))}
    enumerate(0,new Set(),0)
    assert(Math.abs(matchAll(a,b,dist,10).error-oracle)<1e-12,'Bottleneck matching disagrees with exhaustive permutations');checks++
  }
  const outer=star(9,2),unit=evaluateV1(outer).units[0],o=orbits(unit.w).find(o=>o.r<unit.w.r-EPS&&o.r/unit.w.r>.3&&o.points.length===9)
  const ratio=o.r/unit.w.r,turn=Math.atan2(o.points[0].y,o.points[0].x)
  const chain=makeChain(9,2,ratio,turn,3)
  const alter=(kind,error)=>{
    const ds=chain.seals.map((w,i)=>star(w.n,w.k,w.r*(i===2&&kind==='radius'?1+error:1),w.phase+(i===2&&kind==='phase'?error:0)))
    return merge(...ds)
  }
  const scaffold=star(17,8),u=evaluateV1(scaffold).units[0],internal=u.orbits.filter(o=>o.r<u.w.r-EPS&&Math.abs(o.r-u.w.r*Math.cos(Math.PI*u.w.k/u.w.n))>4*EPS),r=internal[Math.floor(internal.length/2)].r*analyze(scaffold).extent
  const support=error=>{const d=merge(scaffold);addCircle(d,{x:0,y:0,r:r*(1+error)});return d}
  const guard=empty();addRose(guard,8,.94,0)
  const tangent=error=>({...guard,circles:guard.circles.map((c,i)=>i===1?{...c,r:c.r*(1+error)}:c)})
  const fade=error=>({...star(17,8,.94,0,3),seals:[{...star(17,8).seals[0],phase:error}]})
  const tiny=[0,...Array.from({length:25},(_,i)=>10**(-10+i/4)),2e-6,1e-5,2e-5],sweep=[...new Set([...tiny,...tiny.map(e=>-e),...Array.from({length:201},(_,i)=>-.01+i*.0001)])].sort((a,b)=>a-b)
  const curves=[]
  for(const [id,label,make] of [['phase','递阶内层相位',e=>alter('phase',e)],['radius','递阶内层半径',e=>alter('radius',e)],['support','支撑环半径',support],['tangent','单个守卫圆半径',tangent],['recognition','完整星封匹配退出',fade]]) {
    const points=sweep.map(error=>snapshot(make(error),error,profile)),peak=points.find(p=>p.error===0),local=points.filter(p=>Math.abs(p.error)<=1e-5)
    const losses=local.map(p=>Math.abs(p.inputs[0].output-peak.inputs[0].output)/peak.inputs[0].output)
    assert(Math.max(...losses)<.001,`${id}: a 1e-5 edit still causes a large reward cliff`);checks++
    const maxJump=Math.max(...points.slice(1).map((p,i)=>Math.abs(p.inputs[0].output-points[i].inputs[0].output)/Math.max(1,peak.inputs[0].output)))
    const oldTinyLoss=Math.max(...local.map(p=>Math.abs(p.inputs[0].oldOutput-peak.inputs[0].oldOutput)/peak.inputs[0].oldOutput))
    assert(points.every(p=>Number.isFinite(p.maxMultiplier)&&p.maxMultiplier<200),`${id}: recognition fade causes divergent reward`);checks++
    curves.push({id,label,points,summary:{tinyMaxRelativeChange:Math.max(...losses),oldTinyMaxRelativeChange:oldTinyLoss,maxAdjacentRelativeChange:maxJump,step:.0001}})
  }
  const scaleEvidence=[]
  for(const s of [.2,.5,1])for(const angle of [0,.371,Math.PI/2]) {
    const original=evaluateV3(chain),changed=evaluateV3(transform(chain,s,angle))
    for(const I of INPUTS){const a=bestAt(original,I).output,b=bestAt(changed,I).output;assert(Math.abs(a-b)<2e-5*Math.max(1,a));checks++}
    scaleEvidence.push({s,angle,span:Math.max(...changed.groups.map(g=>g.H))})
  }
  const missing={...chain,lines:chain.lines.slice(1)},broken=evaluateV3(missing)
  assert.equal(broken.units.length,2);assert(broken.groups.every(g=>g.H===0));checks+=2
  const duplicate=evaluateV3({...chain,seals:[...chain.seals,...chain.seals]}),complete=evaluateV3(chain)
  assert.equal(duplicate.units.length,complete.units.length);assert(Math.abs(bestAt(duplicate,80).output-bestAt(complete,80).output)<1e-7);checks+=2
  // A near-duplicate witness must not farm a second copy of the same ink.
  const duplicateProposal=evaluateV3({...chain,seals:[...chain.seals,{...chain.seals[0],phase:1e-8}]})
  assert.equal(duplicateProposal.units.length,3);checks++
  // Tool-level rounding tolerance never merges genuinely distinct nearby ink.
  const nearby=merge(star(9,2));addCircle(nearby,{x:0,y:0,r:.94+5e-8})
  assert.equal(evaluateV3(nearby).d.circles.length,2);checks++
  const removed=star(17,8),wrong=merge(scaffold)
  addCircle(wrong,{x:0,y:0,r:(internal[3].r+internal[4].r)*analyze(scaffold).extent/2})
  const supported=evaluateV3(support(0)),wrongE=evaluateV3(wrong),bare=evaluateV3(removed)
  const supportCount=e=>Math.max(...e.groups.flatMap(g=>g.contributions.map(c=>c.supportedOrbits)))
  assert.equal(supportCount(supported),1);assert.equal(supportCount(wrongE),0);assert.equal(supportCount(bare),0);checks+=3
  const clipped=star(9,2);clipped.lines[0]={a:{x:(clipped.lines[0].a.x+clipped.lines[0].b.x)/2,y:(clipped.lines[0].a.y+clipped.lines[0].b.y)/2},b:clipped.lines[0].b}
  assert.equal(evaluateV3(clipped).units.length,0,'Finite-stroke shortage cannot borrow an infinite extension');checks++
  const noisy=merge(chain);addCircle(noisy,{x:.31,y:.12,r:.08})
  const noiseE=evaluateV3(noisy)
  assert.equal(noiseE.units.length,3);assert(noiseE.cost.L>complete.cost.L);assert(noiseE.S<complete.S);checks+=3
  const local=star(9,2,.05),localShift={...local,lines:local.lines.map((l,i)=>i?l:{a:{x:l.a.x+.0001,y:l.a.y},b:{x:l.b.x+.0001,y:l.b.y}})}
  const smallE=evaluateV3(localShift),framed=merge(localShift);addCircle(framed,{x:0,y:0,r:.94})
  const frameE=evaluateV3(framed)
  assert(smallE.units[0].quality<1);assert(Math.abs(smallE.units[0].quality-frameE.units[0].quality)<1e-6);assert(frameE.cost.L>=smallE.cost.L+1);checks+=3
  const micro=[0,1e-10,1e-9,1e-8,1e-7,1e-6,1e-5].map(error=>snapshot(alter('radius',error),error,profile))
  const stackSweep=[];let pile=empty()
  for(let layers=1;layers<=8;layers++) {
    pile=merge(pile,star(17,9-layers))
    const e=evaluateV3(pile),v=bestAt(e,5)
    stackSweep.push({layers,load:e.cost.L,output:v.output,m:v.g.m,T:v.g.T,legal:e.legal,retention:v.g.contributions.map(c=>c.retention)})
  }
  const result={passed:true,checks,scope:'Sampled continuity checks, not a proof for every topology or arbitrary drawing',chain:{n:9,k:2,ratio,turn},curves,micro,scaleEvidence,
    missing:{units:broken.units.length,span:Math.max(...broken.groups.map(g=>g.H))},
    extraInk:{units:noiseE.units.length,qualityUnchanged:noiseE.units.every(u=>u.quality===1),load:noiseE.cost.L,referenceLoad:complete.cost.L,S:noiseE.S,referenceS:complete.S},stackSweep}
  writeFileSync(`${OUT}/precision-probes.json`,JSON.stringify(result)+'\n')
  console.log(JSON.stringify({passed:true,checks,curves:curves.map(({points,...r})=>r),micro},null,2))
  return result
}
if(process.argv[1]?.endsWith('amplifier-geometry-probes-v3.mjs'))runProbes({profile:process.argv.includes('--guard-scale')?'v3-1':'v3'})
