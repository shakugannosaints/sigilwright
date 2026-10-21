/** Experimental exterior rules only. Not imported by the game. Unit-disk coordinates. */
export const RULES = {
  tangentPer: .25, tangentCap: 3, neighbourPer: .15, neighbourCap: 3,
  faceTwo: .35, faceClosed: .7, cycle: .3, amplifierGainShare: .4,
  relativeTolerance: .04, distinctContactAngle: Math.PI / 12,
}
export const lineAt = (angle, c, id = '') => {
  // These are endpoints defining an infinite line, not pre-clipped disk
  // intersections. Keep them distinct even for outside-disk proposals.
  const nx = Math.cos(angle), ny = Math.sin(angle), t = 1
  return { id, a: { x: nx*c-ny*t, y: ny*c+nx*t }, b: { x: nx*c+ny*t, y: ny*c-nx*t } }
}
export function normal(l) {
  const dx=l.b.x-l.a.x, dy=l.b.y-l.a.y, d=Math.hypot(dx,dy)
  if (d<1e-9) return null
  let nx=-dy/d,ny=dx/d,c=nx*l.a.x+ny*l.a.y
  if(nx < -1e-10 || (Math.abs(nx)<1e-10 && ny<0)){nx=-nx;ny=-ny;c=-c}
  return {nx,ny,c,id:l.id}
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const angleDiff=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
const distinct = angles => {
  // Order-independent maximum subset for the small contact sets: angular
  // separation is measured at the circle, including opposite-side tangents.
  const sorted = angles.map(a => (a+Math.PI*4)%(Math.PI*2)).sort((a,b)=>a-b)
  let best=[]
  for(let k=0;k<sorted.length;k++) {
    const chosen=[sorted[k]]
    for(let j=1;j<sorted.length;j++) {
      const a=sorted[(k+j)%sorted.length]
      if(chosen.every(b=>angleDiff(a,b)>=RULES.distinctContactAngle-1e-9))chosen.push(a)
    }
    if(chosen.length>best.length)best=chosen
  }
  return best
}
const surrounds = angles => {
  if(angles.length<3)return false
  const a=angles.map(x=>(x+4*Math.PI)%(2*Math.PI)).sort((a,b)=>a-b)
  return Math.max(...a.map((x,i)=>((a[(i+1)%a.length]+(i===a.length-1?2*Math.PI:0))-x))) < Math.PI-1e-6
}
export function exterior(points, lines, radius, maxLines) {
  const eps=radius*RULES.relativeTolerance, n=points.length
  const overlap=Array(n).fill(false), peers=Array.from({length:n},()=>[])
  let overlaps=0,minDistance=Infinity
  for(let i=0;i<n;i++) for(let j=i+1;j<n;j++) {
    const d=distance(points[i],points[j]);minDistance=Math.min(minDistance,d)
    if(d<2*radius-eps){overlap[i]=overlap[j]=true;overlaps++}
    else if(Math.abs(d-2*radius)<=eps){peers[i].push(j);peers[j].push(i)}
  }
  const valid=points.map((p,i)=>!overlap[i]&&Math.hypot(p.x,p.y)+radius<=1+eps)
  const ns=[]
  for(const line of lines.slice(0,maxLines)) {
    const a=normal(line)
    if(!a||Math.abs(a.c)>=1)continue
    if(ns.some(b=>Math.abs(a.nx-b.nx)+Math.abs(a.ny-b.ny)<1e-6&&Math.abs(a.c-b.c)<1e-6))continue
    ns.push(a)
  }
  // A new tangent needs >=3 distinct, usable circles touching that line, either
  // through the centre (native tolerance) or at its circumference (new tolerance).
  // Native 共线 still runs with exactly the old activation and deduplication.
  const active=new Set(ns.filter(l=>points.filter((p,i)=>valid[i]&&(
    Math.abs(l.nx*p.x+l.ny*p.y-l.c)<=.02 || Math.abs(Math.abs(l.nx*p.x+l.ny*p.y-l.c)-radius)<=eps)).length>=3).map(l=>l.id))
  const detail=points.map((p,i)=>{
    const tangent=[],allTangent=[],normals=[]
    let cut=false,signature=''
    for(const l of ns) {
      const signed=l.nx*p.x+l.ny*p.y-l.c, d=Math.abs(signed)
      signature+=signed>=0?'1':'0'
      if(d<radius-eps)cut=true
      if(Math.abs(d-radius)<=eps) {
        const angle=Math.atan2(-Math.sign(signed)*l.ny,-Math.sign(signed)*l.nx)
        allTangent.push({line:l.id,angle})
        if(active.has(l.id))tangent.push(angle)
      }
    }
    const boundary=Math.abs(1-Math.hypot(p.x,p.y)-radius)<=eps
    if(boundary)normals.push(Math.atan2(p.y,p.x))
    normals.push(...allTangent.map(t=>t.angle))
    const contactAngles=distinct(normals), faceContacts=valid[i]&&!cut?contactAngles.length:0
    const face=faceContacts>=3&&surrounds(contactAngles)?RULES.faceClosed:faceContacts>=2?RULES.faceTwo:0
    // A vertex lies on a simple tangent cycle iff two of its neighbours can
    // reach one another without that vertex. A bridge between cycles is not one.
    const neighbours=peers[i].filter(j=>valid[j])
    let cycle=false
    if(valid[i]) for(let a=0;a<neighbours.length&&!cycle;a++) {
      const seen=new Set([i,neighbours[a]]), queue=[neighbours[a]]
      for(let k=0;k<queue.length;k++) for(const j of peers[queue[k]]) if(valid[j]&&!seen.has(j)){seen.add(j);queue.push(j)}
      cycle=neighbours.some((j,b)=>b!==a&&seen.has(j))
    }
    const t=valid[i]?distinct(tangent).length:0, degree=valid[i]?neighbours.length:0
    const s=RULES.tangentPer*Math.min(RULES.tangentCap,t)+RULES.neighbourPer*Math.min(RULES.neighbourCap,degree)
      +face+(cycle?RULES.cycle:0)
    return {id:p.id,valid:valid[i],overlap:overlap[i],tangents:t,neighbours:degree,cycle,faceContacts,face,
      signature,cut,s,gen:1+s,m:1+RULES.amplifierGainShare*s,T:1+s}
  })
  return { factors:Object.fromEntries(detail.map(p=>[p.id,{gen:p.gen,m:p.m,T:p.T}])), detail,
    overlaps,minDistance,usable:valid.filter(Boolean).length, activeTangents:[...active],normals:ns,
    occupiedFaces:new Set(detail.filter(p=>p.face>0).map(p=>p.signature)).size,
    tangentPairs:detail.reduce((s,p)=>s+p.neighbours,0)/2,
    faceNodes:detail.filter(p=>p.face>0).length,cycleNodes:detail.filter(p=>p.cycle).length }
}

/** Clip a disk polygon by the exact sign pattern of a node. Rendering only:
 * recognition uses analytic distance to infinite lines and the true circle. */
export function facePolygon(p, lines, steps=256) {
  let poly=Array.from({length:steps},(_,i)=>({x:Math.cos(2*Math.PI*i/steps),y:Math.sin(2*Math.PI*i/steps)}))
  for(const l of lines) {
    const s=l.nx*p.x+l.ny*p.y-l.c>=0?1:-1, out=[]
    const d=q=>s*(l.nx*q.x+l.ny*q.y-l.c)
    for(let i=0;i<poly.length;i++) {
      const a=poly[i],b=poly[(i+1)%poly.length],da=d(a),db=d(b)
      if(da>=-1e-9)out.push(a)
      if((da>=0)!==(db>=0)){const t=da/(da-db);out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})}
    }
    poly=out
    if(!poly.length)break
  }
  return poly
}
