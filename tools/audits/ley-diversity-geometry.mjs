/** Analytic line/circle arrangement for an isolated mother-sigil experiment.
 * Circles are actual boundaries. Render tessellation is never used for contact,
 * face membership, area, winding, or holes. Not imported by the game. */
export const TAU = 2 * Math.PI
export const RADIUS = .105
export const EPS = RADIUS * .04
export const BUDGET = 18
export const dist = (a, b) => Math.hypot(a.x-b.x, a.y-b.y)
export const mod = a => (a % TAU + TAU) % TAU
export const angleGap = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
export const line = (angle, c) => ({type:'line', angle:mod(angle), c})
export const circle = (x,y,r) => ({type:'circle',x,y,r})
export const cost = curves => curves.reduce((s,c)=>s+(c.type==='circle'?2:1),0)
export const point = (c,t) => c.type==='circle'
  ? {x:c.x+c.r*Math.cos(t),y:c.y+c.r*Math.sin(t)}
  : {x:Math.cos(c.angle)*c.c-Math.sin(c.angle)*t,y:Math.sin(c.angle)*c.c+Math.cos(c.angle)*t}
const parameter = (c,p) => c.type==='circle'?mod(Math.atan2(p.y-c.y,p.x-c.x)):-Math.sin(c.angle)*p.x+Math.cos(c.angle)*p.y
export const curveDistance = (c,p) => c.type==='circle'?Math.abs(dist(c,p)-c.r):Math.abs(Math.cos(c.angle)*p.x+Math.sin(c.angle)*p.y-c.c)
export function separatedCount(input,period=TAU,separation=Math.PI/12) {
  const angles=input.map(a=>(a%period+period)%period).sort((a,b)=>a-b)
  let best=0
  for(let start=0;start<angles.length;start++) {
    let previous=angles[start],count=1
    for(let k=1;k<angles.length;k++) {
      const i=(start+k)%angles.length,a=angles[i]+(i<start?period:0)
      if(a-previous>=separation-1e-10&&angles[start]+period-a>=separation-1e-10){count++;previous=a}
    }
    best=Math.max(best,count)
  }
  return best
}

export function canonical(curves) {
  const out=[]
  for(const raw of curves) {
    let c={...raw}
    if(c.type==='circle') {
      if(!Number.isFinite(c.r)||c.r<.025||c.r>2.5||Math.hypot(c.x,c.y)>1.5||dist(c,{x:0,y:0})>1+c.r)continue
      if(Math.abs(c.r-1)<1e-8&&Math.hypot(c.x,c.y)<1e-8)continue // mother boundary is already present
      if(out.some(b=>b.type==='circle'&&dist(c,b)<1e-7&&Math.abs(c.r-b.r)<1e-7))continue
    } else {
      c.angle=mod(c.angle)
      if(c.angle>=Math.PI){c.angle-=Math.PI;c.c=-c.c}
      if(!Number.isFinite(c.c)||Math.abs(c.c)>=1-1e-8)continue
      if(out.some(b=>b.type==='line'&&angleGap(c.angle,b.angle)<1e-7&&Math.abs(c.c-b.c)<1e-7))continue
    }
    if(cost(out)+cost([c])<=BUDGET)out.push(c)
  }
  return out.map((c,i)=>({...c,id:`c${i}`}))
}

export function intersections(a,b) {
  if(a.type==='line'&&b.type==='line') {
    const ax=Math.cos(a.angle),ay=Math.sin(a.angle),bx=Math.cos(b.angle),by=Math.sin(b.angle),den=ax*by-ay*bx
    return Math.abs(den)<1e-10?[]:[{x:(a.c*by-b.c*ay)/den,y:(ax*b.c-bx*a.c)/den}]
  }
  if(a.type==='circle'&&b.type==='line')return intersections(b,a)
  if(a.type==='line') {
    const nx=Math.cos(a.angle),ny=Math.sin(a.angle),d=nx*b.x+ny*b.y-a.c,h2=b.r*b.r-d*d
    if(h2< -1e-10)return[]
    const q={x:b.x-d*nx,y:b.y-d*ny},h=Math.sqrt(Math.max(0,h2))
    return h2<=1e-10?[q]:[{x:q.x-ny*h,y:q.y+nx*h},{x:q.x+ny*h,y:q.y-nx*h}]
  }
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)
  if(d<1e-10||d>a.r+b.r+1e-10||d<Math.abs(a.r-b.r)-1e-10)return[]
  const t=(a.r*a.r-b.r*b.r+d*d)/(2*d),h2=a.r*a.r-t*t
  if(h2< -1e-10)return[]
  const q={x:a.x+dx*t/d,y:a.y+dy*t/d},h=Math.sqrt(Math.max(0,h2))
  return h2<=1e-10?[q]:[{x:q.x-dy*h/d,y:q.y+dx*h/d},{x:q.x+dy*h/d,y:q.y-dx*h/d}]
}

function integral(e) {
  const {curve:c,a,b,dir}=e
  if(c.type==='line') {const p=point(c,a),q=point(c,b);return dir*(p.x*q.y-q.x*p.y)/2}
  return dir*(c.x*c.r*(Math.sin(b)-Math.sin(a))+c.y*c.r*(Math.cos(a)-Math.cos(b))+c.r*c.r*(b-a))/2
}
function contains(loop,p) {
  let winding=0
  for(const e of loop.edges) {
    const c=e.curve
    if(c.type==='line') {
      const a=e.start,b=e.end,dyA=Math.abs(a.y-p.y)<1e-10?0:a.y-p.y,dyB=Math.abs(b.y-p.y)<1e-10?0:b.y-p.y
      if((dyA<=0&&dyB>0)||(dyB<=0&&dyA>0)) {
        const x=dyA===0?a.x:dyB===0?b.x:a.x-dyA*(b.x-a.x)/(dyB-dyA)
        if(x>p.x)winding+=dyB>dyA?1:-1
      }
    } else {
      const s=(p.y-c.y)/c.r
      if(Math.abs(s)>=1-1e-12)continue
      const root=Math.asin(s)
      for(const raw of [mod(root),mod(Math.PI-root)]) {
        const from=Math.ceil((e.a-raw-1e-10)/TAU),to=Math.floor((e.b-raw+1e-10)/TAU)
        for(let k=from;k<=to;k++) {
          const t=raw+k*TAU,up=Math.cos(t)>0
          // Half-open in Y, not in arc parameter: include the lower endpoint
          // and exclude the upper, in either direction of traversal.
          if(Math.abs(t-e.a)<=1e-10&&!up||Math.abs(t-e.b)<=1e-10&&up)continue
          if(c.x+c.r*Math.cos(t)>p.x)winding+=(up?1:-1)*e.dir
        }
      }
    }
  }
  return winding!==0
}

export function arrangement(input) {
  const curves=[...canonical(input),{...circle(0,0,1),id:'mother'}]
  const vertices=[],params=curves.map(()=>[])
  const vertex=p=>{
    let k=vertices.findIndex(q=>dist(p,q)<1e-8)
    if(k<0){k=vertices.length;vertices.push({...p,out:[]})}
    return k
  }
  for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++)for(const p of intersections(curves[i],curves[j])) {
    if(Math.hypot(p.x,p.y)>1+1e-8)continue
    const k=vertex(p)
    params[i].push({t:parameter(curves[i],p),v:k});params[j].push({t:parameter(curves[j],p),v:k})
  }
  const halves=[],edges=[]
  const add=(c,a,b,u,v)=>{
    if(b-a<1e-9)return
    const mid=point(c,(a+b)/2)
    if(Math.hypot(mid.x,mid.y)>1+1e-8)return
    const index=edges.length
    edges.push({curve:c,a,b,u,v,length:c.type==='circle'?c.r*(b-a):b-a,half:halves.length})
    for(const dir of [1,-1]) {
      const h={index:halves.length,edge:index,curve:c,a,b,dir,from:dir>0?u:v,to:dir>0?v:u,start:vertices[dir>0?u:v],end:vertices[dir>0?v:u]}
      const t=dir>0?a:b,step=dir*Math.min((b-a)*.01,1e-5/(c.r??1))
      // Analytic chord direction avoids subtracting almost identical points
      // at a short edge or near-tangent intersection.
      const direction=c.type==='circle'?t+dir*Math.PI/2+step/2:c.angle+dir*Math.PI/2
      h.angle=Math.atan2(Math.sin(direction),Math.cos(direction))
      halves.push(h);vertices[h.from].out.push(h.index)
    }
  }
  for(let i=0;i<curves.length;i++) {
    const c=curves[i],ps=params[i].sort((a,b)=>a.t-b.t).filter((p,j,a)=>!j||Math.abs(p.t-a[j-1].t)>1e-8)
    if(c.type==='circle') {
      if(!ps.length)ps.push({t:0,v:vertex(point(c,0))})
      for(let k=0;k<ps.length;k++){const a=ps[k],b=ps[(k+1)%ps.length];add(c,a.t,b.t+(k===ps.length-1?TAU:0),a.v,b.v)}
    } else for(let k=0;k<ps.length-1;k++)add(c,ps[k].t,ps[k+1].t,ps[k].v,ps[k+1].v)
  }
  for(const v of vertices)v.out.sort((a,b)=>halves[a].angle-halves[b].angle||a-b)
  for(const h of halves) {
    const outgoing=vertices[h.to].out,at=outgoing.indexOf(h.index^1)
    h.next=outgoing[(at+outgoing.length-1)%outgoing.length]
  }
  const seen=new Set(),loops=[]
  for(const start of halves)if(!seen.has(start.index)) {
    const hs=[];let h=start
    while(!seen.has(h.index)&&hs.length<=halves.length){seen.add(h.index);hs.push(h);h=halves[h.next]}
    if(h.index!==start.index)throw new Error('Arrangement half-edge walk did not close')
    const area=hs.reduce((s,e)=>s+integral(e),0)
    if(Math.abs(area)<1e-10)continue
    const e=hs.find(e=>edges[e.edge].length>1e-7)??hs[0],t=(e.a+e.b)/2,p=point(e.curve,t)
    const tangent=e.curve.type==='circle'?{x:-Math.sin(t)*e.dir,y:Math.cos(t)*e.dir}:{x:-Math.sin(e.curve.angle)*e.dir,y:Math.cos(e.curve.angle)*e.dir}
    loops.push({edges:hs,area,witness:{x:p.x-tangent.y*1e-6,y:p.y+tangent.x*1e-6}})
  }
  const faces=loops.filter(l=>l.area>0).map((l,i)=>({id:i,outer:l,holes:[],area:l.area,edges:[...l.edges],occupants:[]}))
  const locate=p=>faces.filter(f=>contains(f.outer,p)).sort((a,b)=>a.outer.area-b.outer.area)[0]
  for(const l of loops.filter(l=>l.area<0)) {
    const f=locate(l.witness)
    if(f){f.holes.push(l);f.area+=l.area;f.edges.push(...l.edges)}
  }
  for(const f of faces) {
    f.boundaries=[...new Set(f.edges.map(e=>e.curve.id))]
    f.perimeter=f.edges.reduce((s,e)=>s+edges[e.edge].length,0)
    for(const e of f.edges)e.face=f.id
  }
  return {curves,vertices,edges,halves,faces,locate,
    totalArea:faces.reduce((s,f)=>s+f.area,0)}
}

export function geometry(layout) {
  const curves=canonical(layout.curves),r=RADIUS,eps=EPS,n=layout.sites.length
  const valid=layout.sites.map(p=>Math.hypot(p.x,p.y)+r<=1+eps),overlap=Array(n).fill(false),peers=Array.from({length:n},()=>[])
  let overlaps=0
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++) {
    const d=dist(layout.sites[i],layout.sites[j])
    if(d<2*r-eps){overlap[i]=overlap[j]=true;valid[i]=valid[j]=false;overlaps++}
    else if(Math.abs(d-2*r)<=eps){peers[i].push(j);peers[j].push(i)}
  }
  const a=arrangement(curves)
  const nodes=layout.sites.map((p,i)=>{
    const cut=a.curves.some(c=>curveDistance(c,p)<r-eps)
    const face=valid[i]&&!cut?a.locate(p):undefined,tangents=[]
    for(const c of a.curves)if(Math.abs(curveDistance(c,p)-r)<=eps) {
      if(c.type==='line') {
        const signed=Math.cos(c.angle)*p.x+Math.sin(c.angle)*p.y-c.c
        tangents.push({id:c.id,angle:mod(c.angle+(signed>0?Math.PI:0))})
      } else {
        const d=dist(c,p)
        if(d>eps)tangents.push({id:c.id,angle:mod(Math.atan2(c.y-p.y,c.x-p.x)+(d<c.r?Math.PI:0))})
      }
    }
    const angles=tangents.map(t=>t.angle).sort((x,y)=>x-y),contacts=separatedCount(angles)
    const maxGap=angles.length?Math.max(...angles.map((x,k)=>mod(angles[(k+1)%angles.length]-x)||TAU)):TAU
    if(face)face.occupants.push(i)
    return {i,p,valid:valid[i],overlap:overlap[i],cut,face:face?.id,tangents,contacts,surrounded:contacts>=3&&maxGap<Math.PI-1e-6}
  })
  return {...a,curves:a.curves.filter(c=>c.id!=='mother'),nodes,valid,peers,overlaps,budget:cost(curves)}
}

/** Exact SVG paths from the same arcs, solely for the evidence viewer. */
export function loopPath(loop) {
  let d=''
  for(const [i,e]of loop.edges.entries()) {
    const c=e.curve,a=e.dir>0?e.a:e.b,b=e.dir>0?e.b:e.a,p=point(c,a),q=point(c,b)
    if(!i)d+=`M${p.x},${p.y}`
    if(c.type==='line')d+=`L${q.x},${q.y}`
    else {
      const count=Math.ceil(Math.abs(b-a)/Math.PI)
      for(let j=1;j<=count;j++){const end=point(c,a+(b-a)*j/count);d+=`A${c.r},${c.r} 0 0 ${e.dir>0?1:0} ${end.x},${end.y}`}
    }
  }
  return d+'Z'
}
