import {analyze,axis,clone,TAU,dist,resolveCurves,curveDistance,point,constraints} from './ley-relations-rules.mjs'
import {rng} from './ley-structure-layouts.mjs'
export {rng}
export const polar=(r,a,c={x:0,y:0})=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)})
const segment=(a,b)=>({type:'segment',a,b})
function contour(points,kind,c,r){return kind==='circle'?[{type:'circle',...c,r}]:points.map((p,i)=>segment(p,points[(i+1)%points.length]))}
export function guardFixture(kind='circle'){
  const sites=Array.from({length:6},(_,i)=>polar(.59,TAU*i/6)),geometry={sites:[...sites,{x:0,y:0}],curves:contour(sites,kind,{x:0,y:0},.59),family:'single-'+kind}
  return{geometry,permutation:[0,1,2,3,4,5,6]}
}
export function axisFixture(minimal=false){
  const sites=minimal?[{x:-.6,y:0},{x:.6,y:0},{x:-.55,y:.55},{x:.55,y:.55},{x:-.55,y:-.55},{x:.55,y:-.55},{x:0,y:0}]:Array.from({length:7},(_,i)=>({x:-.86+i*.86/3,y:0}))
  return{geometry:{sites,curves:[axis({x:-1,y:0},{x:1,y:0})],family:'one-axis'},permutation:minimal?[0,1,2,3,4,5,6]:[0,1,2,4,5,6,3]}
}
export function weaveFixture(){return{geometry:{sites:[{x:-.33,y:-.115},{x:-.33,y:.115},{x:.33,y:-.115},{x:.33,y:.115},{x:0,y:.73},{x:0,y:-.73},{x:0,y:0}],curves:[{type:'circle',x:-.18,y:0,r:.31},{type:'circle',x:.18,y:0,r:.31}],family:'two-fields'},permutation:[0,1,2,3,4,5,6]}}
function sevenSeeds(){
  const out=[axisFixture(),weaveFixture(),guardFixture(),guardFixture('polygon')]
  for(const size of [3,4,5,6])for(const kind of ['circle','polygon'])for(const r of [.31,.42,.59]){
    const pts=Array.from({length:size},(_,i)=>polar(r,TAU*(i+.25)/size)),g={sites:[...pts,{x:0,y:0}],curves:contour(pts,kind,{x:0,y:0},r),family:'single-'+kind}
    const free=Array.from({length:20},(_,i)=>polar(.86,TAU*i/20));for(const p of free)if(g.sites.length<7&&g.sites.every(q=>dist(p,q)>.24))g.sites.push(p)
    const p=[...Array(size).keys(),...Array.from({length:6-size},(_,i)=>size+1+i),size];if(g.sites.length===7&&analyze(g).legal)out.push({geometry:g,permutation:p})
  }
  // The amplifier can be outside an otherwise unchanged source constellation.
  const orbit=guardFixture();orbit.geometry.sites=orbit.geometry.sites.map((p,i)=>i===6?{x:.83,y:0}:{x:p.x*.7,y:p.y*.7});orbit.geometry.curves[0].r*=.7;orbit.geometry.family='source-orbit';out.push(orbit)
  return out
}
function partitionCounts(n,k){return Array.from({length:k},(_,i)=>Math.floor(n/k)+(i<n%k?1:0))}
function multiGuards(n,k,kind,spread,radius,rotation=0){
  const sites=[],curves=[],units=[],counts=partitionCounts(n,k)
  for(let j=0;j<k;j++){
    const c=polar(spread,rotation+TAU*j/k),start=sites.length,count=counts[j]-1,pts=Array.from({length:count},(_,i)=>polar(radius,rotation+TAU*(j/k+(i+.5)/count),c));sites.push(...pts,c);curves.push(...contour(pts,kind,c,radius));units.push({members:Array.from({length:counts[j]},(_,i)=>start+i),centre:c})
  }
  return{sites,curves,family:k+'-'+kind+'-groups',units}
}
function grid(n,rows,step,rotation=0,columns=false){
  const sites=[],curves=[],counts=partitionCounts(n,rows),rot=p=>({x:p.x*Math.cos(rotation)-p.y*Math.sin(rotation),y:p.x*Math.sin(rotation)+p.y*Math.cos(rotation)})
  for(let j=0;j<rows;j++){const y=(j-(rows-1)/2)*step;for(let i=0;i<counts[j];i++)sites.push(rot({x:(i-(counts[j]-1)/2)*step,y}));curves.push(axis(rot({x:-1,y}),rot({x:1,y})))}
  if(columns){const count=Math.max(...counts);for(let i=0;i<count;i++){const x=(i-(count-1)/2)*step;curves.push(axis(rot({x,y:-1}),rot({x,y:1})))}}
  return{sites,curves,family:columns?'cross-grid':'parallel-axes'}
}
function packFields(n,generators,r,d,rotation=0){
  const circles=[{type:'circle',x:-d,y:0,r},{type:'circle',x:d,y:0,r}],foot=constraints(n).radius,sites=[],types=[]
  const choices=[];for(let x=-.9;x<=.9;x+=.045)for(let y=-.9;y<=.9;y+=.045)if(Math.hypot(x,y)+foot<=1)choices.push({x,y})
  const inside=(p,c)=>dist(p,c)+foot<=c.r+1e-5,outside=(p,c)=>dist(p,c)-foot>=c.r-1e-5
  const take=(count,predicate,type)=>{for(let j=0;j<count;j++){
    const valid=choices.filter(p=>predicate(p)&&sites.every(q=>dist(p,q)>=2*foot+.025));if(!valid.length)return false
    valid.sort((a,b)=>{const score=p=>Math.min(...sites.map(q=>dist(p,q)),.6)-.01*Math.hypot(p.x,p.y);return score(b)-score(a)});sites.push(valid[0]);types.push(type)
  }return true}
  // Prioritize a usable shared core; surplus facilities remain visible outside.
  take(Math.min(n-generators,3),p=>inside(p,circles[0])&&inside(p,circles[1]),false)
  const core=sites.length;take(Math.floor(generators/2),p=>inside(p,circles[0])&&outside(p,circles[1]),true);const left=types.filter(Boolean).length
  take(generators-left,p=>inside(p,circles[1])&&outside(p,circles[0]),true)
  take(generators-types.filter(Boolean).length,p=>outside(p,circles[0])&&outside(p,circles[1]),true)
  take(n-generators-core,p=>outside(p,circles[0])&&outside(p,circles[1]),false)
  if(sites.length!==n)return undefined
  const rot=p=>({x:p.x*Math.cos(rotation)-p.y*Math.sin(rotation),y:p.x*Math.sin(rotation)+p.y*Math.cos(rotation)})
  const permutation=[...types.map((v,i)=>v?i:-1).filter(i=>i>=0),...types.map((v,i)=>v?-1:i).filter(i=>i>=0)]
  return{geometry:{sites:sites.map(rot),curves:circles.map(c=>({...c,...rot(c)})),family:'two-fields'},permutation}
}
export function seeds(scenario,random){
  const n=scenario.points.length,identity=Array.from({length:n},(_,i)=>i),out=n===7?sevenSeeds():[]
  if(n===20){
    for(const rows of [3,4,5])for(const step of [.19,.23,.27,.31])for(const angle of [0,Math.PI/6,Math.PI/4])out.push({geometry:grid(n,rows,step,angle),permutation:identity})
    for(const k of [3,4,5])for(const type of ['circle','polygon'])for(const spread of [.40,.49,.58,.64])for(const radius of [.19,.235,.28])for(const angle of [0,.35])out.push({geometry:multiGuards(n,k,type,spread,radius,angle),permutation:identity})
    for(const r of [.39,.47,.55,.62])for(const d of [.18,.26,.34]){const c=packFields(n,scenario.generators,r,d);if(c)out.push(c)}
    // One full axis through a pair of guarded constellations plus free satellites.
    for(const radius of [.22,.27,.32]){
      const sites=[],curves=[];for(const x of [-.45,.45]){const c={x,y:0},ps=Array.from({length:5},(_,i)=>polar(radius,TAU*(i+.5)/5,c));sites.push(...ps,c);curves.push(...contour(ps,'circle',c,radius))}
      for(const y of [-.45,.45])for(const x of [-.3,-.1,.1,.3])sites.push({x,y});curves.push(axis({x:-1,y:0},{x:1,y:0}));out.push({geometry:{sites,curves,family:'axis-and-fields'},permutation:identity})
    }
  }
  const legal=out.filter(v=>analyze(v.geometry).legal),distinct=new Map()
  for(const v of legal){distinct.set(JSON.stringify(v.geometry),v);const p=[...v.permutation];for(let i=p.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[p[i],p[j]]=[p[j],p[i]]}distinct.set(JSON.stringify(v.geometry)+p.join(','),{geometry:v.geometry,permutation:p})}
  return [...distinct.values()]
}
export function mutate(input,random){
  const g=clone(input),pick=n=>Math.floor(random()*n),jitter=n=>(random()*2-1)*n,which=random(),cs=resolveCurves(g),r=constraints(g.sites.length).radius
  delete g.units
  if(which<.25){
    const i=pick(g.sites.length),p=g.sites[i],carrier=cs.find(c=>curveDistance(c,p)<1e-5)
    if(carrier&&random()<.8){if(carrier.type==='circle'){const a=Math.atan2(p.y-carrier.y,p.x-carrier.x)+jitter(.14);g.sites[i]=polar(carrier.r,a,carrier)}else{p.x-=Math.sin(carrier.angle)*jitter(.07);p.y+=Math.cos(carrier.angle)*jitter(.07);const d=Math.cos(carrier.angle)*p.x+Math.sin(carrier.angle)*p.y-carrier.c;p.x-=Math.cos(carrier.angle)*d;p.y-=Math.sin(carrier.angle)*d}}
    else{p.x+=jitter(.05);p.y+=jitter(.05)}
  }else if(which<.45){
    const dx=jitter(.045),dy=jitter(.045);g.sites.forEach(p=>{p.x+=dx;p.y+=dy});g.curves.forEach(c=>{if(c.type==='circle'){c.x+=dx;c.y+=dy}else{c.a.x+=dx;c.a.y+=dy;c.b.x+=dx;c.b.y+=dy;const old=cs.find(v=>v.type==='line'&&curveDistance(v,{x:c.a.x-dx,y:c.a.y-dy})<1e-6);if(old&&Math.abs(Math.hypot(point(old,old.lo).x,point(old,old.lo).y)-1)<1e-6&&Math.abs(Math.hypot(point(old,old.hi).x,point(old,old.hi).y)-1)<1e-6)Object.assign(c,axis(c.a,c.b))}})
  }else if(which<.59&&g.curves.some(c=>c.type==='circle')){
    const indices=g.curves.map((c,i)=>c.type==='circle'?i:-1).filter(i=>i>=0),c=g.curves[indices[pick(indices.length)]],ratio=1+jitter(.07),old={...c};c.r*=ratio
    g.sites.forEach(p=>{if(Math.abs(dist(p,old)-old.r)<1e-5){p.x=old.x+(p.x-old.x)*ratio;p.y=old.y+(p.y-old.y)*ratio}})
  }else if(which<.69&&g.curves.length){g.curves.splice(pick(g.curves.length),1)
  }else if(which<.80){
    const a=g.sites[pick(g.sites.length)],b=g.sites[pick(g.sites.length)];if(dist(a,b)>r)g.curves.push(axis(a,b))
  }else if(which<.90){
    const c=cs.filter(c=>c.type==='circle'&&c.closed)[0];if(c){const i=g.curves.findIndex(v=>v.type==='circle'&&dist(v,c)<1e-7);if(i>=0){g.curves.splice(i,1);const gap=.08+random()*.14,start=random()*TAU,span=(TAU-gap)/6;for(let j=0;j<6;j++)g.curves.push({type:'arc',a:polar(c.r,start+j*span,c),b:polar(c.r,start+(j+1)*span,c),bulge:Math.tan(span/4)})}}
  }else{
    const scale=1+jitter(.035);g.sites.forEach(p=>{p.x*=scale;p.y*=scale});g.curves.forEach(c=>{if(c.type==='circle'){c.x*=scale;c.y*=scale;c.r*=scale}else{const full=Math.abs(Math.hypot(c.a.x,c.a.y)-1)<1e-5&&Math.abs(Math.hypot(c.b.x,c.b.y)-1)<1e-5;c.a.x*=scale;c.a.y*=scale;c.b.x*=scale;c.b.y*=scale;if(full)Object.assign(c,axis(c.a,c.b))}})
  }
  return g
}
