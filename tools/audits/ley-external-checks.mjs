/** Independent geometric invariants for the experiment and its exported winners. */
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {exterior,lineAt} from './ley-external-rules.mjs'
const dir=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-external')
const report=JSON.parse(readFileSync(resolve(dir,'search.json'),'utf8'))
const fixture=JSON.parse(readFileSync(resolve(dir,'fixture.json'),'utf8'))
const r=.12,eps=r*.04
const point=(x,y,i)=>({id:`p${i}`,x,y,gen:true})
let checks=0,containmentChecks=0,transformations=0
function check(value,label){assert.ok(value,label);checks++}
const points=Array.from({length:20},(_,i)=>point((i%4-1.5)*2*r,(Math.floor(i/4)-2)*2*r,i))
const bounds=[...Array.from({length:5},(_,i)=>lineAt(0,(i-2)*2*r)),...Array.from({length:6},(_,i)=>lineAt(Math.PI/2,(i-2.5)*2*r))].map((l,i)=>({...l,id:`b${i}`}))
const baseline=exterior(points,bounds,r,18)
check(baseline.overlaps===0,'Exact square packing must not overlap')
check(baseline.faceNodes===20&&baseline.occupiedFaces===20,'Every basic square contains its own circle')
check(baseline.cycleNodes===20,'Grid boundary vertices are also on real simple cycles')
check(baseline.detail.every(p=>p.faceContacts===4),'Four actual cell sides per circle, not unions of cells')
const duplicated=exterior(points,[...bounds,...bounds.slice(0,7).map((l,i)=>({...l,id:`dup${i}`}))],r,18)
check(duplicated.detail.every((p,i)=>Math.abs(p.s-baseline.detail[i].s)<1e-10),'Redrawn lines cannot buy more reward')
const crossed=exterior(points,[...bounds,lineAt(0,points[0].x,'cut')],r,18)
check(crossed.detail.filter(p=>p.face>0).length===15,'A new line through one column invalidates precisely those five faces')
check(crossed.detail[0].cut&&crossed.detail[0].face===0,'A larger union of cut faces must not count as enclosing the circle')
const chain=exterior(Array.from({length:6},(_,i)=>point((i-2.5)*2*r,0,i)),[],r,18)
check(chain.cycleNodes===0,'A tangent chain is not a closed circuit')
const triangle=exterior(Array.from({length:3},(_,i)=>point(2*r/Math.sqrt(3)*Math.cos(i*2*Math.PI/3),2*r/Math.sqrt(3)*Math.sin(i*2*Math.PI/3),i)),[],r,18)
check(triangle.cycleNodes===3&&triangle.tangentPairs===3,'A true tangent triangle has three cycle participants')
const coincident=exterior(Array.from({length:20},(_,i)=>point(0,0,i)),bounds,r,18)
check(coincident.usable===0&&coincident.detail.every(p=>p.s===0),'Coincident arrays cannot gain external rewards')
const shifted=points.map(q=>({...q,x:q.x+.8}))
check(exterior(shifted,bounds,r,18).detail.some(p=>!p.valid),'The full exterior circle must fit inside the mother boundary')

// Use independent point-to-line cross products and sampled circle boundaries,
// rather than reusing the recognizer's normals or its clipping function.
const dist=(p,l)=>Math.abs((l.b.x-l.a.x)*(p.y-l.a.y)-(l.b.y-l.a.y)*(p.x-l.a.x))/Math.hypot(l.b.x-l.a.x,l.b.y-l.a.y)
const signed=(p,l)=>(l.b.x-l.a.x)*(p.y-l.a.y)-(l.b.y-l.a.y)*(p.x-l.a.x)
for(const [file,sha]of Object.entries(report.sourceSHA256))check(createHash('sha256').update(readFileSync(file)).digest('hex')===sha,`Source drift: ${file}`)
for(const c of report.finalists){
  const profile=report.profiles.find(p=>p.id===c.profile),radius=profile.radius,tol=radius*.04
  const ps=fixture.points.map((q,i)=>({...q,...c.geometry.sites[i]})),ls=c.geometry.lines
  check(ps.length===20&&ls.length<=18,'Every comparison keeps the same slots and line cap')
  check(ps.every(p=>Math.hypot(p.x,p.y)<=.980000001),'Node centres must remain inside the actual editor limit')
  check(ls.every(l=>Math.hypot(l.a.x-l.b.x,l.a.y-l.b.y)>1e-9),'Degenerate strokes are not drawable lines')
  for(let i=0;i<ps.length;i++)if(c.external.detail[i].face>0){
    const p=ps[i]
    check(ls.every(l=>dist(p,l)>=radius-tol-1e-8),'Every line must leave the whole circle on its cell side')
    for(let k=0;k<72;k++){
      const a=k*Math.PI/36,sample={x:p.x+radius*Math.cos(a),y:p.y+radius*Math.sin(a)}
      check(Math.hypot(sample.x,sample.y)<=1+tol+1e-8,'Sampled circumference stays in the mother disk')
      check(ls.every(l=>signed(sample,l)*Math.sign(signed(p,l))>=-(tol+1e-8)*Math.hypot(l.b.x-l.a.x,l.b.y-l.a.y)),
        'Sampled circle stays in the actual intersection of all cell half-planes')
      containmentChecks++
    }
  }
  if(c.profile==='shared')check(c.external.detail.every(p=>p.s<=2.5+1e-9),'Shared budget has a genuine algebraic ceiling')
  if(Object.values(report.winners).includes(c.id))for(const angle of[.173,.831,1.37]){
    const rotate=p=>({x:p.x*Math.cos(angle)-p.y*Math.sin(angle),y:p.x*Math.sin(angle)+p.y*Math.cos(angle)})
    const moved=exterior(ps.map(p=>({...p,...rotate(p)})),ls.map(l=>({...l,a:rotate(l.b),b:rotate(l.a)})),radius,18)
    for(let i=0;i<ps.length;i++){
      check(moved.detail[i].face===c.external.detail[i].face,'Face recognition is rotation and endpoint-order invariant')
      check(moved.detail[i].tangents===c.external.detail[i].tangents,'Tangent recognition is rotation invariant')
      check(moved.detail[i].neighbours===c.external.detail[i].neighbours,'Neighbour recognition is rotation invariant')
    }
    transformations++
  }
}
const result={checks,containmentSamples:containmentChecks,rigidTransformCases:transformations,
  nativeCrossChecks:report.validation.cases,maxNativeRelativeError:report.validation.maxRelativeError,
  note:'Analytic/sampled containment checks are independent of recognizer normals and SVG polygon clipping. No assertion grades visual beauty.'}
writeFileSync(resolve(dir,'checks.json'),JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result))
