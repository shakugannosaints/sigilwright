import {analyze,clone,RULES} from './ley-resonance-rules.mjs'
import {constraints,TAU} from './ley-structure-geometry.mjs'
import {rng} from './ley-structure-layouts.mjs'
export {rng}
const polar=(r,a,c={x:0,y:0})=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)})
export function make(n,kind,options={}) {
  const {radius=n===7?.50:.87,orbit=kind==='direct'?(n===7?.36:.62):radius-constraints(n).radius-.14,cells=2,theta=0,bulge=0,band=kind==='direct'&&n===20?'long':'short',gap=0}=options
  const k=kind==='cells'?cells:1,sites=[],order=[]
  for(let c=0;c<k;c++) {
    const ids=Array.from({length:n},(_,i)=>i).filter(i=>i%k===c)
    for(let j=0;j<ids.length;j++){sites.push(polar(orbit,theta+TAU*(c+(j+.5)/ids.length)/k));order.push(ids[j])}
  }
  return {kind,sites,order,centre:{x:0,y:0},radius,cells,theta,gap,tunes:Array.from({length:k},(_,i)=>i),leads:sites.map(()=>({band,bulge,enabled:true})),idle:[],recipe:{n,kind,radius,orbit,cells,theta,bulge,band,gap}}
}
export function seeds(n,random) {
  const out=[]
  for(const kind of ['direct','ring','cells'])for(const cells of kind==='cells'?[2,3,4]:[1])for(const radius of n===7?[.44,.48,.51,.54,.58]:[.74,.79,.83,.87,.91])for(const d of [.08,.11,.14,.18])for(const bulge of [0,.35]) {
    const orbit=kind==='direct'?(n===7?.105:.075)+RULES.coreRadius+(n===7?d:.32+d):radius-constraints(n).radius-d
    const g=make(n,kind,{radius,orbit,cells,bulge});if(analyze(g).legal)out.push(g)
    if(kind==='ring'){const open=clone(g);open.gap=.25;open.recipe=undefined;if(analyze(open).legal)out.push(open)}
  }
  // Unstructured angular spacing and individual positions participate too.
  const starting=[...out]
  for(let j=0;j<80&&starting.length;j++) {
    const g=clone(starting[Math.floor(random()*starting.length)]);g.recipe=undefined
    for(const p of g.sites){p.x+=(random()-.5)*.18;p.y+=(random()-.5)*.18}
    if(analyze(g).legal)out.push(g)
  }
  return out
}
export function mutate(input,random) {
  const g=clone(input),n=g.sites.length,pick=x=>Math.floor(random()*x),jitter=x=>(random()*2-1)*x,which=random()
  if(which<.21) {
    const i=pick(n);g.sites[i].x+=jitter(.045);g.sites[i].y+=jitter(.045);g.recipe=undefined
  } else if(which<.37) {
    const i=pick(n),j=pick(n);[g.order[i],g.order[j]]=[g.order[j],g.order[i]]
  } else if(which<.53) {
    const scale=1+jitter(.055);g.sites=g.sites.map(p=>({x:g.centre.x+(p.x-g.centre.x)*scale,y:g.centre.y+(p.y-g.centre.y)*scale}));g.recipe=undefined
  } else if(which<.63) {
    g.radius+=jitter(.035);g.recipe=undefined
  } else if(which<.72) {
    const i=pick(n),field=pick(3)
    if(field===0)g.leads[i].band=g.leads[i].band==='short'?'long':'short'
    else if(field===1)g.leads[i].bulge=[0,.35,-.35][pick(3)]
    else g.leads[i].enabled=!g.leads[i].enabled
  } else if(which<.79) {
    const dx=jitter(.035),dy=jitter(.035);g.centre.x+=dx;g.centre.y+=dy;g.sites=g.sites.map(p=>({x:p.x+dx,y:p.y+dy}));g.recipe=undefined
  } else if(which<.84) {
    g.tunes[pick(g.tunes.length)]=pick(3)
  } else if(which<.90&&g.kind!=='direct') {
    g.gap=g.gap?Math.max(0,Math.min(.5,g.gap+jitter(.15))):random()<.5?.12:0;g.recipe=undefined
  } else if(which<.96&&g.recipe) {
    const r={...g.recipe},field=['orbit','radius','theta'][pick(3)];r[field]+=jitter(field==='theta'?.15:.035);return make(n,g.kind,r)
  } else if(g.idle.length&&random()<.5)g.idle.splice(pick(g.idle.length),1)
  else g.idle.push({type:'segment',a:polar(.15+random()*.1,random()*TAU),b:polar(.15+random()*.1,random()*TAU)})
  return g
}
