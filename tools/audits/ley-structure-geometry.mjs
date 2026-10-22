/** Finite segment/circular-arc arrangement for the structural allocation experiment.
 * Analytic half-edge area and point containment adapted from ley-diversity-geometry.
 * Rendering samples never define topology, contact, area, or budget. */
import {TAU,dist,mod,angleGap,point,intersections,loopPath} from './ley-diversity-geometry.mjs'
export {TAU,dist,mod,angleGap,point,loopPath}
const circle=(x,y,r)=>({type:'circle',x,y,r,closed:true,lo:0,hi:TAU})
const rawParameter=(c,p)=>c.type==='circle'?mod(Math.atan2(p.y-c.y,p.x-c.x)):-Math.sin(c.angle)*p.x+Math.cos(c.angle)*p.y
const parameter=(c,p)=>{const t=rawParameter(c,p);return c.type==='circle'&&!c.closed&&t<c.lo-1e-8?t+TAU:t}
export const within=(c,p)=>c.id==='mother'||c.closed||parameter(c,p)>=c.lo-1e-8&&parameter(c,p)<=c.hi+1e-8
export function curveDistance(c,p){
  const support=c.type==='circle'?Math.abs(dist(c,p)-c.r):Math.abs(Math.cos(c.angle)*p.x+Math.sin(c.angle)*p.y-c.c)
  return within(c,p)?support:Math.min(dist(p,point(c,c.lo)),dist(p,point(c,c.hi)))
}

export const constraints=n=>({radius:n===7?.105:.075,epsilon:1e-5,strokes:n===7?8:24,length:n===7?4:10})
const anchor=(p,sites)=>typeof p==='number'?sites[p]:p
const tangentParameter=(c,p)=>-Math.sin(c.angle)*p.x+Math.cos(c.angle)*p.y
export function resolveCurves(layout) {
  const groups=[]
  for(const raw of layout.curves) {
    let c
    if(raw.type==='circle')c={...raw,lo:0,hi:TAU,closed:true}
    else {
      const a=anchor(raw.a,layout.sites),b=anchor(raw.b,layout.sites),d=dist(a,b)
      if(d<1e-7)continue
      if(raw.type==='arc'&&Math.abs(raw.bulge)>1e-5) {
        const v=Math.max(-.85,Math.min(.85,raw.bulge)),k=d*(1-v*v)/(4*v)
        const x=(a.x+b.x)/2-(b.y-a.y)/d*k,y=(a.y+b.y)/2+(b.x-a.x)/d*k
        const start=v>0?a:b,r=Math.hypot(a.x-x,a.y-y),lo=mod(Math.atan2(start.y-y,start.x-x))
        c={type:'circle',x,y,r,lo,hi:lo+4*Math.atan(Math.abs(v)),closed:false}
      } else {
        const angle=mod(Math.atan2(b.x-a.x,a.y-b.y))%Math.PI
        c={type:'line',angle,c:Math.cos(angle)*a.x+Math.sin(angle)*a.y}
        const ts=[tangentParameter(c,a),tangentParameter(c,b)].sort((x,y)=>x-y)
        c.lo=ts[0];c.hi=ts[1];c.closed=false
      }
    }
    if(!Object.values(c).filter(x=>typeof x==='number').every(Number.isFinite)||c.hi-c.lo<1e-8)continue
    let g=groups.find(g=>g.c.type===c.type&&(c.type==='line'
      ? angleGap(g.c.angle,c.angle)<1e-8&&Math.abs(g.c.c-c.c)<1e-8
      :dist(g.c,c)<1e-8&&Math.abs(g.c.r-c.r)<1e-8))
    if(!g){g={c,intervals:[]};groups.push(g)}
    if(c.type==='circle'&&c.hi>TAU+1e-8)g.intervals.push([c.lo,TAU],[0,c.hi-TAU])
    else g.intervals.push([c.lo,c.hi])
  }
  const out=[]
  for(const g of groups) {
    const intervals=[]
    for(const p of g.intervals.sort((a,b)=>a[0]-b[0])) {
      const last=intervals.at(-1)
      if(last&&p[0]<=last[1]+1e-8)last[1]=Math.max(last[1],p[1]);else intervals.push([...p])
    }
    if(g.c.type==='circle'&&intervals.length>1&&intervals[0][0]<1e-8&&intervals.at(-1)[1]>TAU-1e-8) {
      const first=intervals.shift(),last=intervals.pop();intervals.push([last[0],first[1]+TAU])
    }
    for(const [lo,hi]of intervals)out.push({...g.c,lo,hi,closed:g.c.type==='circle'&&hi-lo>=TAU-1e-8,id:`c${out.length}`})
  }
  return out
}

export function geometry(layout) {
  const config=constraints(layout.sites.length),curves=resolveCurves(layout),r=config.radius
  let error,overlaps=0
  for(const p of layout.sites)if(Math.hypot(p.x,p.y)+r>1+1e-8)error='footprint-outside'
  for(let i=0;i<layout.sites.length;i++)for(let j=i+1;j<layout.sites.length;j++)if(dist(layout.sites[i],layout.sites[j])<2*r-1e-8){error='overlap';overlaps++}
  let length=0
  for(const c of curves) {
    length+=(c.hi-c.lo)*(c.type==='circle'?c.r:1)
    const ts=[c.lo,c.hi]
    if(c.type==='circle') {
      const far=mod(Math.atan2(c.y,c.x))
      for(const a of [far,far+TAU])if(a>=c.lo&&a<=c.hi)ts.push(a)
    }
    if(ts.some(t=>Math.hypot(point(c,t).x,point(c,t).y)>1+1e-8))error='curve-outside'
  }
  if(curves.length>config.strokes||length>config.length+1e-8)error='budget'
  if(error)return {legal:false,error,overlaps,length,strokes:curves.length,config,curves}
  const model=arrangement(curves)
  if(Math.abs(model.totalArea-Math.PI)>1e-7)throw new Error(`Invalid partition: ${model.totalArea}`)
  const nodes=layout.sites.map((p,i)=>{
    const cut=curves.some(c=>curveDistance(c,p)<r-1e-7),face=cut?undefined:model.locate(p)
    if(face)face.occupants.push(i)
    return {i,p,cut,face:face?.id}
  })
  const adjacency=layout.sites.map(()=>new Set()),links=[]
  for(const c of curves) {
    const members=layout.sites.map((p,i)=>({i,t:parameter(c,p),p})).filter(v=>curveDistance(c,v.p)<=config.epsilon).sort((a,b)=>a.t-b.t)
    const pairs=members.slice(1).map((v,i)=>[members[i],v])
    if(c.closed&&members.length>=3)pairs.push([members.at(-1),{...members[0],t:members[0].t+TAU}])
    for(const [a,b]of pairs) {
      if(a.i===b.i)continue
      adjacency[a.i].add(b.i);adjacency[b.i].add(a.i)
      links.push({a:a.i,b:b.i,curve:c.id,lo:a.t,hi:b.t})
    }
  }
  let emptyCrossings=0
  for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++)for(const p of intersections(curves[i],curves[j]))if(within(curves[i],p)&&within(curves[j],p)&&layout.sites.every(q=>dist(p,q)>r))emptyCrossings++
  return {...model,curves,legal:true,overlaps,length,strokes:curves.length,config,nodes,links,adjacency,emptyCrossings}
}

export function svgCurve(c) {
  const p=point(c,c.lo),q=point(c,c.hi)
  if(c.type==='line')return `M${p.x},${p.y}L${q.x},${q.y}`
  let d=`M${p.x},${p.y}`;const n=Math.ceil((c.hi-c.lo)/Math.PI)
  for(let i=1;i<=n;i++){const v=point(c,c.lo+(c.hi-c.lo)*i/n);d+=`A${c.r},${c.r} 0 0 1 ${v.x},${v.y}`}
  return d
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
  const curves=[...input,{...circle(0,0,1),id:'mother'}]
  const vertices=[],params=curves.map(()=>[])
  const vertex=p=>{
    let k=vertices.findIndex(q=>dist(p,q)<1e-8)
    if(k<0){k=vertices.length;vertices.push({...p,out:[]})}
    return k
  }
  for(let i=0;i<curves.length;i++)if(!curves[i].closed&&curves[i].id!=='mother')for(const t of [curves[i].lo,curves[i].hi])params[i].push({t,v:vertex(point(curves[i],t))});
  for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++)for(const p of intersections(curves[i],curves[j])) {
    if(Math.hypot(p.x,p.y)>1+1e-8||!within(curves[i],p)||!within(curves[j],p))continue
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
    if(c.type==='circle'&&(c.closed||c.id==='mother')) {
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
