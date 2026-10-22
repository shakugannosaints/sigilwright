import {TAU,dist,constraints,geometry} from './ley-structure-geometry.mjs'
export const rng=seed=>{let x=seed;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return(x>>>0)/4294967296}}
const round=(n,r,x=0,y=0,phase=-Math.PI/2)=>Array.from({length:n},(_,i)=>({x:x+r*Math.cos(phase+TAU*i/n),y:y+r*Math.sin(phase+TAU*i/n)}))
const segment=(a,b)=>({type:'segment',a,b})
function route(ids,mode,curves,bulge=0) {
  if(mode==='hub')for(const i of ids.slice(1))curves.push(segment(ids[0],i))
  else for(let i=1;i<ids.length+(mode==='cycle'?1:0);i++)curves.push(bulge?{type:'arc',a:ids[(i-1)%ids.length],b:ids[i%ids.length],bulge}:segment(ids[(i-1)%ids.length],ids[i%ids.length]))
}
export function seven(mode='cycle') {
  const sites=[...round(6,.45),{x:0,y:0}],curves=[]
  if(mode==='hub')route([6,0,1,2,3,4,5],'hub',curves)
  else if(mode==='circle')curves.push({type:'circle',x:0,y:0,r:.45})
  else if(mode==='rooms')for(const p of sites)curves.push({type:'circle',...p,r:.11})
  else route([0,1,2,3,4,5],'cycle',curves,mode==='arcs'?.25:0)
  return {family:`seven-${mode}`,sites,curves}
}
function modular(n,count,mode,bulge=0,phase=0) {
  const sizes=Array.from({length:count},(_,i)=>Math.floor(n/count)+(i<n%count?1:0))
  const centres=count===1?[{x:0,y:0}]:count===2?[{x:-.40,y:0},{x:.40,y:0}]:count===4?[{x:-.43,y:-.43},{x:.43,y:-.43},{x:.43,y:.43},{x:-.43,y:.43}]:round(count,.53)
  const sites=[],curves=[]
  for(const [j,size]of sizes.entries()) {
    const centre=centres[j],radius=count===1?(mode==='hub'?.5:.65):Math.max(.175,size*.025),first=sites.length
    if(mode==='hub'||mode==='petals') {
      sites.push({...centre},...round(size-1,radius,centre.x,centre.y,phase))
      if(mode==='hub')route(Array.from({length:size},(_,i)=>first+i),'hub',curves)
      else route(Array.from({length:size-1},(_,i)=>first+i+1),'cycle',curves,bulge)
    } else {
      sites.push(...round(size,radius,centre.x,centre.y,phase))
      if(mode==='round')curves.push({type:'circle',...centre,r:radius})
      else route(Array.from({length:size},(_,i)=>first+i),mode,curves,bulge)
    }
  }
  return {family:`modules-${count}-${mode}-${bulge}`,sites,curves}
}
function grid(mode) {
  const sites=Array.from({length:20},(_,i)=>({x:(i%5-2)*.29,y:(Math.floor(i/5)-1.5)*.29})),curves=[]
  if(mode==='rooms')for(const p of sites)curves.push({type:'circle',...p,r:.077})
  else for(let row=0;row<4;row++)route(Array.from({length:5},(_,i)=>row*5+i),'chain',curves)
  return {family:`grid-${mode}`,sites,curves}
}
function randomCloud(n,random,k) {
  const sites=[],r=constraints(n).radius
  for(let trials=0;sites.length<n&&trials<10000;trials++) {
    const p={x:(random()*2-1)*(1-r),y:(random()*2-1)*(1-r)}
    if(Math.hypot(p.x,p.y)+r<=1&&sites.every(q=>dist(p,q)>2*r+.005))sites.push(p)
  }
  if(sites.length<n)return undefined
  const curves=[],ids=sites.map((_,i)=>i)
  if(k%3===0) {
    while(ids.length>=4) {
      const first=ids.shift(),nearest=ids.sort((a,b)=>dist(sites[a],sites[first])-dist(sites[b],sites[first])).splice(0,3)
      route([first,...nearest],'hub',curves)
    }
  } else if(k%3===1)for(const p of sites)if(random()<.65)curves.push({type:'circle',...p,r:r*1.04})
  else route(ids.sort((a,b)=>Math.atan2(sites[a].y,sites[a].x)-Math.atan2(sites[b].y,sites[b].x)),'cycle',curves)
  return {family:`random-${k%3}`,sites,curves}
}
export function seeds(n,random) {
  const all=[]
  if(n===7) {
    for(const mode of ['cycle','hub','circle','rooms','arcs'])all.push(seven(mode))
    for(const mode of ['cycle','hub','round','petals'])all.push(modular(7,1,mode,.3))
    for(const scale of [.75,1.2,1.6])for(const mode of ['cycle','hub','arcs']) {
      const g=seven(mode);g.sites=g.sites.map(p=>({x:p.x*scale,y:p.y*scale}));g.family+=`-scale${scale}`;all.push(g)
    }
  } else {
    for(const count of [1,2,4,5])for(const mode of ['cycle','hub','round','petals'])for(const phase of [0,Math.PI/5])all.push(modular(n,count,mode,mode==='petals'?.35:0,phase))
    for(const mode of ['cycle','hub','petals'])all.push(modular(n,5,mode,.6))
    for(const mode of ['chain','rooms'])all.push(grid(mode))
    for(const mode of ['circle','polygon','walls']) {
      const sites=[...round(10,.32),...round(10,.72)],curves=[]
      if(mode==='polygon')for(const ids of [sites.slice(0,10).map((_,i)=>i),sites.slice(10).map((_,i)=>i+10)])route(ids,'cycle',curves)
      else for(const r of mode==='walls'?[.24,.40,.64,.80]:[.32,.72])curves.push({type:'circle',x:0,y:0,r})
      all.push({family:`double-ring-${mode}`,sites,curves})
    }
  }
  for(let i=0;i<55;i++){const g=randomCloud(n,random,i);if(g)all.push(g)}
  return all.filter(g=>geometry(g).legal)
}
export function mutate(input,model,settlement,random) {
  const g=structuredClone(input),n=g.sites.length,kind=random(),pick=m=>Math.floor(random()*m),jitter=a=>(random()*2-1)*a
  if(kind<.22) {
    const p=g.sites[pick(n)],scale=random()<.65?.025:.12;p.x+=jitter(scale);p.y+=jitter(scale)
  } else if(kind<.42&&settlement.groups.length) {
    const group=settlement.groups[pick(settlement.groups.length)],ids=group.members
    const centre={x:ids.reduce((s,i)=>s+g.sites[i].x,0)/ids.length,y:ids.reduce((s,i)=>s+g.sites[i].y,0)/ids.length}
    const theta=jitter(.4),s=1+jitter(.16),dx=jitter(.07),dy=jitter(.07),radius=Math.max(...ids.map(i=>dist(g.sites[i],centre)))
    const transform=p=>{const x=p.x-centre.x,y=p.y-centre.y;return{x:centre.x+s*(x*Math.cos(theta)-y*Math.sin(theta))+dx,y:centre.y+s*(x*Math.sin(theta)+y*Math.cos(theta))+dy}}
    for(const i of ids)g.sites[i]=transform(g.sites[i])
    for(const c of g.curves)if(c.type==='circle'&&dist(c,centre)<=radius+.001){Object.assign(c,transform(c));c.r*=s}
  } else if(kind<.54&&g.curves.length)g.curves.splice(pick(g.curves.length),1)
  else if(kind<.68) {
    if(random()<.45){const p=g.sites[pick(n)];g.curves.push({type:'circle',x:p.x+jitter(.025),y:p.y+jitter(.025),r:constraints(n).radius*(1.02+random()*1.7)})}
    else {const a=pick(n),b=pick(n);if(a!==b)g.curves.push(random()<.5?segment(a,b):{type:'arc',a,b,bulge:jitter(.8)})}
  } else if(kind<.84&&g.curves.length) {
    const c=g.curves[pick(g.curves.length)]
    if(c.type==='circle'){c.x+=jitter(.04);c.y+=jitter(.04);c.r*=1+jitter(.12)}
    else if(random()<.4)c[random()<.5?'a':'b']=pick(n)
    else {c.type='arc';c.bulge=Math.max(-.85,Math.min(.85,(c.bulge??0)+jitter(.25)))}
  } else if(settlement.groups.length) {
    const group=settlement.groups[pick(settlement.groups.length)],ids=group.members
    g.curves=g.curves.filter(c=>!(typeof c.a==='number'&&ids.includes(c.a)&&ids.includes(c.b)))
    if(ids.length>=4) {
      const mode=random()<.5?'hub':'cycle',ordered=[...ids]
      if(mode==='hub'){const h=ordered.splice(pick(ordered.length),1)[0];ordered.unshift(h)}
      else {const centre={x:ids.reduce((s,i)=>s+g.sites[i].x,0)/ids.length,y:ids.reduce((s,i)=>s+g.sites[i].y,0)/ids.length};ordered.sort((a,b)=>Math.atan2(g.sites[a].y-centre.y,g.sites[a].x-centre.x)-Math.atan2(g.sites[b].y-centre.y,g.sites[b].x-centre.x))}
      route(ordered,mode,g.curves,random()<.4?jitter(.6):0)
    }
  }
  return g
}
