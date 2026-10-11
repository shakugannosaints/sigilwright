/** Read-only contact oracle for the reported drawing; run from the repository root. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const input = resolve(process.argv[2] ?? join(here, 'share.txt'))
const out = resolve(process.argv[3] ?? here)
const code = readFileSync(input, 'utf8').trim()
const v = await createServer({ root: process.cwd(), configFile: false, logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
const distance = (p, q) => Math.hypot(p.x-q.x, p.y-q.y)
const cross = (a,b) => a.x*b.y-a.y*b.x
const sub = (a,b) => ({x:a.x-b.x,y:a.y-b.y})
const dot = (a,b) => a.x*b.x+a.y*b.y
const at = (p,d,t) => ({x:p.x+d.x*t,y:p.y+d.y*t})
const line = c => c.t==='seg' ? {p:c.a,d:sub(c.b,c.a)} : {p:c.o,d:c.d}
const on = (c,t) => c.t==='seg' ? t>=-1e-11 && t<=1+1e-11 : t>=-1e-11
function gap(p,c) {
  if(c.t==='circle') return Math.abs(distance(p,c.c)-c.r)
  const {p:o,d}=line(c)
  let t=dot(sub(p,o),d)/dot(d,d)
  t=Math.max(0,c.t==='seg'?Math.min(1,t):t)
  return distance(p,at(o,d,t))
}
function intersections(a,b) {
  if(a.t!=='circle' && b.t!=='circle') {
    const A=line(a),B=line(b),w=sub(B.p,A.p),den=cross(A.d,B.d)
    if(Math.abs(den)<1e-14) {
      const ends=c=>c.t==='seg'?[c.a,c.b]:[c.o]
      return [...ends(a).filter(p=>gap(p,b)<1e-11),...ends(b).filter(p=>gap(p,a)<1e-11)]
    }
    const t=cross(w,B.d)/den,u=cross(w,A.d)/den
    return on(a,t)&&on(b,u)?[at(A.p,A.d,t)]:[]
  }
  if(a.t!=='circle' || b.t!=='circle') {
    const c=a.t==='circle'?a:b,l=a.t==='circle'?b:a,{p,d}=line(l)
    const closest=at(p,d,dot(sub(c.c,p),d)/dot(d,d)),h2=c.r*c.r-distance(closest,c.c)**2
    if(h2 < -1e-13) return []
    const L=Math.hypot(d.x,d.y),h=Math.sqrt(Math.max(0,h2)),base=dot(sub(closest,p),d)/dot(d,d)
    return [...new Set([base-h/L,base+h/L])].filter(t=>on(l,t)).map(t=>at(p,d,t))
  }
  const d=distance(a.c,b.c)
  if(d<1e-12||d>a.r+b.r+1e-12||d<Math.abs(a.r-b.r)-1e-12) return []
  const x=(d*d+a.r*a.r-b.r*b.r)/(2*d),h2=a.r*a.r-x*x
  if(h2 < -1e-13) return []
  const u={x:(b.c.x-a.c.x)/d,y:(b.c.y-a.c.y)/d},base=at(a.c,u,x),perp={x:-u.y,y:u.x},h=Math.sqrt(Math.max(0,h2))
  return h<1e-11?[base]:[at(base,perp,h),at(base,perp,-h)]
}

function straightSupports(p, entities) {
  const supports=[]
  for(const e of entities) for(const c of e.curves) {
    if(c.t!=='seg'||gap(p,c)>1e-6) continue
    let d=sub(c.b,c.a),L=Math.hypot(d.x,d.y)
    d={x:d.x/L,y:d.y/L}
    if(d.x < -1e-12 || Math.abs(d.x)<1e-12&&d.y<0) d={x:-d.x,y:-d.y}
    const offset=cross(c.a,d)
    let support=supports.find(s=>Math.abs(cross(s.direction,d))<1e-10&&Math.abs(s.offset-offset)<1e-6)
    if(!support) {support={direction:d,offset,owners:[]};supports.push(support)}
    if(!support.owners.includes(e.id)) support.owners.push(e.id)
  }
  return supports
}

function straightWitness(p, entities) {
  const supports=straightSupports(p, entities.filter(e=>(e.polygon?.axes.length??0)>0))
  for(let i=0;i<supports.length;i++) for(let j=i+1;j<supports.length;j++) for(let k=j+1;k<supports.length;k++)
    for(const a of supports[i].owners) for(const b of supports[j].owners) for(const c of supports[k].owners)
      if(a!==b&&b!==c&&a!==c) return {outlines:[a,b,c],supports:[supports[i],supports[j],supports[k]]}
  return null
}

try {
  await v.ssrLoadModule('/src/content/index.ts')
  const {importDesignPackage}=await v.ssrLoadModule('/src/core/save/designPackage.ts')
  const {analyze,defaultContext}=await v.ssrLoadModule('/src/core/sigil/analyze.ts')
  const {boundaryIndex}=await v.ssrLoadModule('/src/core/geometry/entities.ts')
  const {concurrences}=await v.ssrLoadModule('/src/content/rules/chapter6.ts')
  const b=importDesignPackage(code),doc=b.designs.find(d=>d.id===b.roots[0]).doc
  const ctx=defaultContext({wardTier:6,precision:.0001,capacity:10000,symCap:120,junctionCap:1000})
  const a=analyze(doc,ctx),f=a.features,index=boundaryIndex(f)
  const entities=[...index.outlines.map(e=>({id:e.id,sourceIds:e.sourceIds,curves:e.contactCurves,polygon:e.polygon})),
    ...f.active.filter(s=>!index.owners.has(s.id)).map(s=>({id:s.id,sourceIds:[s.id],curves:s.geom.curves})),
    {id:'ward',sourceIds:['ward'],curves:[{t:'circle',c:{x:0,y:0},r:1}]}]
  const raw=[...f.active.map(s=>({id:s.id,sourceIds:[s.id],curves:s.geom.curves})),entities.at(-1)]
  const candidates=[]
  for(let i=0;i<entities.length;i++) for(let j=i+1;j<entities.length;j++)
    for(const ca of entities[i].curves) for(const cb of entities[j].curves) for(const p of intersections(ca,cb))
      if(Math.hypot(p.x,p.y)<=1+1e-10 && !candidates.some(q=>distance(p,q)<1e-7)) candidates.push(p)
  for(const e of entities) for(const c of e.curves) for(const p of c.t==='seg'?[c.a,c.b]:c.t==='ray'?[c.o]:[])
    if(Math.hypot(p.x,p.y)<=1+1e-10 && !candidates.some(q=>distance(p,q)<1e-7)) candidates.push(p)
  const members=(p,es,tol)=>es.filter(e=>e.curves.some(c=>gap(p,c)<=tol)).map(e=>e.id)
  const mapPoint=p=>({p, members:members(p,entities,1e-6), exactMembers:members(p,entities,1e-10),rawMembers:members(p,raw,1e-6),
    nearest:f.points.map(j=>({p:j.p,geometryIds:j.geometryIds,ids:j.ids,gap:distance(p,j.p)})).sort((u,v)=>u.gap-v.gap)[0]})
  const expected=candidates.map(mapPoint).filter(p=>p.members.length>=3)
  const missing=expected.filter(p=>p.nearest.gap>1e-6||p.nearest.geometryIds.length<3)
  const memberMismatch=expected.filter(p=>p.nearest.gap<=1e-6&&p.members.some(id=>!p.nearest.geometryIds.includes(id)))
  const falsePositive=f.points.filter(j=>j.geometryIds.length>=3&&members(j.p,entities,1e-6).length<3)
  const oracleConcurrences=candidates.flatMap(p=>{const witness=straightWitness(p,entities);return witness?[{p,witness}]:[]})
  // Separately inspect raw ink so the complete-outline index cannot hide a
  // missing triple intersection from this oracle.
  const rawThreeLineLocations=candidates.filter(p=>straightSupports(p,raw).length>=3)
  const missingConcurrences=oracleConcurrences.filter(p=>!concurrences(f).points.some(q=>distance(p.p,q)<=1e-6))
  const extraConcurrences=concurrences(f).points.filter(p=>!oracleConcurrences.some(q=>distance(p,q.p)<=1e-6))
  const nearMiss=candidates.map(p=>({p,members:members(p,entities,1e-6),nearMembers:members(p,entities,.0015),
    gaps:entities.map(e=>({id:e.id,sourceIds:e.sourceIds,gap:Math.min(...e.curves.map(c=>gap(p,c)))})).sort((u,v)=>u.gap-v.gap)}))
    .filter(p=>p.members.length<3&&p.nearMembers.length>=3).sort((u,v)=>u.gaps[2].gap-v.gaps[2].gap)
  const sources=['src/core/sigil/features.ts','src/core/geometry/entities.ts','src/core/geometry/intersect.ts','src/core/geometry/straight.ts',
    'src/content/rules/chapter6.ts','src/content/rules/global.ts']
  const report={revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),inputHash:createHash('sha256').update(code).digest('hex'),
    sourceHashes:Object.fromEntries(sources.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')])),
    context:{wardTier:6,precision:.0001,capacity:10000,symCap:120,junctionCap:1000,contactTolerance:1e-6,allRules:'mastered'},
    scope:'Root-layer contacts; recursive sub-sigil interiors have their own layers. The share code does not include player progression.',
    name:b.name,shapes:doc.shapes.map(s=>({id:s.id,prim:s.prim,p:s.p})),
    junctions:f.points.filter(p=>p.geometryIds.length>=3),concurrences:concurrences(f).points,
    summary:{shapes:doc.shapes.length,entities:entities.length,candidates:candidates.length,detectedJunctions:a.lines.find(l=>l.rule==='gl.junction')?.value,
      detectedConcurrences:concurrences(f).points.length,oracleJunctions:expected.length,missing:missing.length,memberMismatch:memberMismatch.length,
      falsePositive:falsePositive.length,nearMiss:nearMiss.length,oracleConcurrences:oracleConcurrences.length,
      missingConcurrences:missingConcurrences.length,extraConcurrences:extraConcurrences.length,rawThreeLineLocations:rawThreeLineLocations.length},
    missing,memberMismatch,falsePositive,oracleConcurrences,missingConcurrences,extraConcurrences,rawThreeLineLocations,
    nearMissExamples:nearMiss.slice(0,3).map(n=>({p:n.p,closest:n.gaps.slice(0,6)}))}
  writeFileSync(join(out,'result.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report.summary,null,2))
  if(missing.length||memberMismatch.length||falsePositive.length||missingConcurrences.length||extraConcurrences.length)
    process.exitCode=1
} finally {await v.close()}
