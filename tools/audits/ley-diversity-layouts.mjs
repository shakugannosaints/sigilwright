import {readFileSync} from 'node:fs'
import {RADIUS,TAU,line,circle,canonical,dist,cost} from './ley-diversity-geometry.mjs'
export const rotate=(p,a)=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)})
const ringSites=(n,R,phase=0,c={x:0,y:0})=>Array.from({length:n},(_,i)=>({x:c.x+R*Math.cos(TAU*i/n+phase),y:c.y+R*Math.sin(TAU*i/n+phase)}))
const radial=(n,phase,c={x:0,y:0})=>Array.from({length:n%2?n:n/2},(_,i)=>{const a=TAU*i/n+phase+Math.PI/2;return line(a,Math.cos(a)*c.x+Math.sin(a)*c.y)})
const frame=(R,mode,c={x:0,y:0})=>mode==='bare'?[]:mode==='centres'?[circle(c.x,c.y,R)]:[circle(c.x,c.y,R-RADIUS),circle(c.x,c.y,R+RADIUS)]
export function template(spec) {
  const s={...spec},sites=[],curves=[]
  if(s.type==='grid') {
    const d=s.d??2*RADIUS,nx=s.nx??4,ny=20/nx
    for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)sites.push({x:(x-(nx-1)/2)*d,y:(y-(ny-1)/2)*d})
    if(s.mode!=='centres') {
      for(let x=0;x<=nx;x++)curves.push(line(0,(x-nx/2)*d))
      for(let y=0;y<=ny;y++)curves.push(line(Math.PI/2,(y-ny/2)*d))
    }
    if(s.mode!=='cells') {
      for(let x=0;x<nx;x++)curves.push(line(0,(x-(nx-1)/2)*d))
      for(let y=0;y<ny;y++)curves.push(line(Math.PI/2,(y-(ny-1)/2)*d))
    }
    if(s.round)curves.unshift(circle(0,0,s.round))
  } else if(s.type==='ring') {
    const R=s.R??.72,phase=s.phase??0
    sites.push(...ringSites(20,R,phase));curves.push(...frame(R,s.mode))
    if(s.spokes)curves.push(...radial(20,phase+(s.spokes==='gaps'?Math.PI/20:0)))
  } else if(s.type==='layers') {
    const n=s.n??10,m=20-n,R=s.R??.34,S=s.S??.68,phase=s.phase??0,offset=s.offset??0
    sites.push(...ringSites(n,R,phase),...ringSites(m,S,phase+offset));curves.push(...frame(R,s.mode),...frame(S,s.mode))
    if(s.spokes){curves.push(...radial(n,phase+(s.spokes==='gaps'?Math.PI/n:0)));curves.push(...radial(m,phase+offset+(s.spokes==='gaps'?Math.PI/m:0)))}
  } else if(s.type==='satellites') {
    const k=s.k??4,n=20/k,D=s.D??(k===2?.45:.46),R=s.R??RADIUS/Math.sin(Math.PI/n),phase=s.phase??0
    for(let i=0;i<k;i++) {
      const c={x:D*Math.cos(TAU*i/k),y:D*Math.sin(TAU*i/k)}
      sites.push(...ringSites(n,R,phase,c))
      // A local group always has a real containing frame.
      curves.push(circle(c.x,c.y,R+RADIUS))
      if(s.mode==='centres')curves.push(circle(c.x,c.y,R))
      if(s.mode==='walls')curves.push(circle(c.x,c.y,Math.max(.026,R-RADIUS)))
      if(s.spokes)curves.push(...radial(n,phase,c))
    }
  } else if(s.type==='flower') {
    const k=s.k??5,D=s.D??.38,r=s.r??.42
    curves.push(...ringSites(k,D).map(c=>circle(c.x,c.y,r)))
    // Purposefully include several occupancies, not just a preselected drawing.
    if(k===5)sites.push(...ringSites(5,.29,Math.PI/5),...ringSites(5,.59),...ringSites(10,.84,Math.PI/10))
    else sites.push(...ringSites(4,.17,Math.PI/4),...ringSites(8,.44,Math.PI/8),...ringSites(8,.79,Math.PI/8))
    if(s.outer)curves.push(circle(0,0,.945))
    if(s.centre)curves.push(circle(0,0,.29),circle(0,0,.59))
  } else if(s.type==='triangle') {
    const d=s.d??2*RADIUS,points=[]
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++)points.push({x:d*(x+(Math.abs(y)%2)/2),y:d*y*Math.sqrt(3)/2})
    points.sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)||a.y-b.y||a.x-b.x);sites.push(...points.slice(0,20))
    for(const a of [0,Math.PI/3,2*Math.PI/3])for(let i=-3;i<=3;i++)curves.push(line(a,i*d*(s.mode==='cells'?1.5:Math.sqrt(3)/2)+(s.mode==='cells'?d*.5:0)))
  } else throw new Error(`Unknown template ${s.type}`)
  return {sites,curves:canonical(curves),family:s.type,spec:s}
}
export function randomLayout(rand,kind='random') {
  const sites=[]
  for(let tries=0;tries<30000&&sites.length<20;tries++) {
    const a=rand()*TAU,r=Math.sqrt(rand())*.89,p={x:r*Math.cos(a),y:r*Math.sin(a)}
    if(sites.every(q=>dist(p,q)>2*RADIUS+.001))sites.push(p)
  }
  if(sites.length!==20)throw new Error('Random sequential packing failed')
  const curves=[]
  for(let i=0;i<18;i++) {
    if(kind==='random-lines'||rand()<.5)curves.push(line(rand()*Math.PI,(rand()*2-1)*.8))
    else {const p=sites[Math.floor(rand()*20)],r=.10+rand()*.8,a=rand()*TAU;curves.push(circle(p.x+r*Math.cos(a),p.y+r*Math.sin(a),r))}
  }
  if(kind==='lens-cloud')curves.unshift(circle(-.2,0,.89),circle(.2,0,.89))
  if(kind==='overlap-cloud')for(let i=10;i<20;i++)sites[i]={...sites[i-10]}
  return {sites,curves:canonical(curves),family:kind}
}
export function seeds(rand) {
  const result=[]
  for(const nx of [4,5])for(const d of [2*RADIUS,2.4*RADIUS,2.8*RADIUS])for(const mode of ['cells','centres','mixed'])for(const round of [0,.72])result.push(template({type:'grid',nx,d,mode,round}))
  for(const R of [RADIUS/Math.sin(Math.PI/20),.72,.80,.885])for(const mode of ['bare','walls','centres'])for(const spokes of [null,'centres','gaps'])result.push(template({type:'ring',R,mode,spokes}))
  for(const n of [6,8,10,12])for(const [R,S]of [[.34,.68],[.36,.72],[RADIUS/Math.sin(Math.PI/n),.69]])for(const mode of ['walls','centres'])for(const offset of [0,Math.PI/(20-n)])for(const spokes of [null,'centres','gaps'])
    result.push(template({type:'layers',n,R,S,mode,offset,spokes}))
  for(const k of [2,4])for(const mode of ['bare','walls','centres'])for(const spokes of [false,true])for(const phase of [0,Math.PI/(20/k)])result.push(template({type:'satellites',k,mode,spokes,phase}))
  for(const k of [4,5,6])for(const D of [.30,.38,.46])for(const r of [.32,.42,.5])for(const centre of [false,true])result.push(template({type:'flower',k,D,r,centre,outer:true}))
  for(const d of [2*RADIUS,.25,.30])for(const mode of ['cells','centres'])result.push(template({type:'triangle',d,mode}))
  for(let i=0;i<100;i++)result.push(randomLayout(rand,['random','random-lines','lens-cloud','overlap-cloud'][i%4]))
  const old=JSON.parse(readFileSync('docs/reviews/2026-10-22/ley-external/search.json','utf8'))
  for(const id of new Set(Object.values(old.winners))) {
    const c=old.finalists.find(c=>c.id===id)
    result.push({sites:c.geometry.sites,curves:canonical(c.geometry.lines.map(l=>{
      const dx=l.b.x-l.a.x,dy=l.b.y-l.a.y,n=Math.hypot(dx,dy),angle=Math.atan2(dx,-dy)
      return line(angle,(-dy*l.a.x+dx*l.a.y)/n)
    })),family:`prior-${c.profile}`})
  }
  return result
}

export function mutate(original,rand) {
  let g=structuredClone(original),kind=Math.floor(rand()*13),i=Math.floor(rand()*20),j=Math.floor(rand()*20)
  const pick=a=>a[Math.floor(rand()*a.length)],sigma=pick([.0001,.0008,.003,.012,.035,.09,.20])
  if(kind===0&&g.spec) {
    const s={...g.spec},key=pick(Object.keys(s).filter(k=>typeof s[k]==='number'&&!['nx','n','k'].includes(k)))
    if(key)s[key]+=(rand()*2-1)*sigma
    g=template(s)
  } else if(kind===1) {
    const a=(rand()*2-1)*sigma,dx=(rand()*2-1)*sigma,dy=(rand()*2-1)*sigma
    g.sites=g.sites.map(p=>{const q=rotate(p,a);return{x:q.x+dx,y:q.y+dy}})
    g.curves=g.curves.map(c=>{
      if(c.type==='circle'){const q=rotate(c,a);return circle(q.x+dx,q.y+dy,c.r)}
      const angle=c.angle+a;return line(angle,c.c+Math.cos(angle)*dx+Math.sin(angle)*dy)
    });delete g.spec
  } else if(kind===2) {
    const scale=1+(rand()*2-1)*sigma
    g.sites=g.sites.map(p=>({x:p.x*scale,y:p.y*scale}));g.curves=g.curves.map(c=>c.type==='circle'?circle(c.x*scale,c.y*scale,c.r*scale):line(c.angle,c.c*scale));delete g.spec
  } else if(kind===3||kind===4) {
    g.sites[i]={x:g.sites[i].x+(rand()*2-1)*sigma,y:g.sites[i].y+(rand()*2-1)*sigma};delete g.spec
  } else if(kind===5&&g.curves.length) {
    const at=Math.floor(rand()*g.curves.length),c=g.curves[at]
    if(c.type==='circle'){c.x+=(rand()*2-1)*sigma;c.y+=(rand()*2-1)*sigma;c.r+=(rand()*2-1)*sigma}
    else {c.angle+=(rand()*2-1)*sigma;c.c+=(rand()*2-1)*sigma}delete g.spec
  } else if(kind===6) {
    if(g.curves.length)g.curves.splice(Math.floor(rand()*g.curves.length),1);delete g.spec
  } else if(kind===7||kind===8) {
    const p=g.sites[i],q=g.sites[j],angle=Math.atan2(q.y-p.y,q.x-p.x)+Math.PI/2
    const c=rand()<.5?line(angle,p.x*Math.cos(angle)+p.y*Math.sin(angle)+pick([0,RADIUS,-RADIUS]))
      :circle(p.x,p.y,dist(p,q)+pick([0,RADIUS,-RADIUS]))
    if(cost(g.curves)+cost([c])>18&&g.curves.length)g.curves.splice(Math.floor(rand()*g.curves.length),1)
    g.curves.push(c);delete g.spec
  } else if(kind===9&&g.curves.length) {
    const c=pick(g.curves),p=g.sites[i]
    if(c.type==='circle'){const a=Math.atan2(p.y-c.y,p.x-c.x),r=c.r+pick([0,RADIUS,-RADIUS]);g.sites[i]={x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)}}
    else {const offset=p.x*Math.cos(c.angle)+p.y*Math.sin(c.angle)-c.c-pick([0,RADIUS,-RADIUS]);g.sites[i]={x:p.x-offset*Math.cos(c.angle),y:p.y-offset*Math.sin(c.angle)}}delete g.spec
  } else if(kind===10) {
    const a=rand()*TAU;g.sites[i]={x:g.sites[j].x+2*RADIUS*Math.cos(a),y:g.sites[j].y+2*RADIUS*Math.sin(a)};delete g.spec
  } else if(g.spec) {
    const s={...g.spec}
    if(s.type==='layers'){s.offset=rand()<.5?0:Math.PI/(20-s.n);s.spokes=pick([null,'centres','gaps']);s.mode=pick(['centres','walls'])}
    else if(s.type==='ring'){s.spokes=pick([null,'centres','gaps']);s.mode=pick(['centres','walls','bare'])}
    else if(s.type==='grid')s.mode=pick(['centres','cells','mixed'])
    else if(s.type==='satellites'){s.mode=pick(['bare','walls','centres']);s.spokes=rand()<.5}
    else if(s.type==='flower'){s.centre=rand()<.5;s.r+=(rand()*2-1)*sigma}
    g=template(s)
  } else if(g.curves.length) {
    const p=g.sites[i],q=g.sites[j];g.curves[Math.floor(rand()*g.curves.length)]=line(Math.atan2(q.y-p.y,q.x-p.x)+Math.PI/2,0)
  }
  g.sites=g.sites.map(p=>{const d=Math.hypot(p.x,p.y);return d>.98?{x:p.x/d*.98,y:p.y/d*.98}:p})
  g.curves=canonical(g.curves)
  return g
}
