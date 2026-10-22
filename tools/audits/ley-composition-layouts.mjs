import {TAU,dist,constraints,geometry} from './ley-structure-geometry.mjs'
import {settle} from './ley-structure-rules.mjs'
import {seeds as localSeeds,mutate as localMutate,rng} from './ley-structure-layouts.mjs'
import {composition,localUnits,mean} from './ley-composition-rules.mjs'
export {rng}
const polar=(r,a)=>({x:r*Math.cos(a),y:r*Math.sin(a)})
const plus=(a,b)=>({x:a.x+b.x,y:a.y+b.y})
const circle=(r,centre={x:0,y:0})=>({type:'circle',...centre,r})
const segment=(a,b)=>({type:'segment',a,b})
const rotation=(p,a)=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)})
const membersCentre=(layout,u)=>u.type==='hub'?layout.sites[u.members.find(i=>u.hub===i)??u.members[0]]:u.centre

function unitTemplate(size,type,radius,bulge=0) {
  if(size===1)return {sites:[{x:0,y:0}],curves:[]}
  const hub=type==='hub'&&size>=4,count=hub?size-1:size
  const sites=Array.from({length:count},(_,i)=>polar(radius,TAU*i/count)),curves=[]
  if(hub){sites.unshift({x:0,y:0});for(let i=1;i<size;i++)curves.push(bulge?{type:'arc',a:0,b:i,bulge}:segment(0,i))}
  else for(let i=0;i<size-(type==='chain'?1:0);i++)curves.push(bulge?{type:'arc',a:i,b:(i+1)%size,bulge}:segment(i,(i+1)%size))
  return {sites,curves}
}
export function makeLayout(sizes,kind,options={}) {
  const n=sizes.reduce((a,b)=>a+b,0),foot=constraints(n).radius
  const {localType='hub',localRadius=foot*2.25,phase=-Math.PI/2,R=.55,inner=.3,width=.42,height=.34,bulge=0}=options
  const sites=[],curves=[],anchors=[],spine=[],k=sizes.length
  let pairs=kind==='axis'?Math.floor(k/2):kind==='layers'?k/2:0
  for(let j=0;j<k;j++) {
    const u=unitTemplate(sizes[j],localType,localRadius,bulge),first=sites.length
    let centre,angle=0,reflect=false
    if(kind==='axis') {
      if(k%2&&j===k-1)centre={x:0,y:0}
      else {const row=Math.floor(j/2),y=pairs===1?0:-height+2*height*row/(pairs-1);centre={x:j%2?width:-width,y};reflect=j%2===0}
    } else if(kind==='layers') {
      angle=phase+TAU*(j%pairs)/pairs;centre=polar(j<pairs?inner:R,angle)
    } else if(kind==='cells') {
      angle=phase+TAU*(j+.5)/k;centre=polar(4*R*Math.sin(Math.PI/k)/(3*(TAU/k)),angle)
    } else {angle=phase+TAU*j/k;centre=polar(R,angle)}
    const transform=p=>{const v={x:reflect?-p.x:p.x,y:p.y};return plus(rotation(v,angle),centre)}
    sites.push(...u.sites.map(transform));curves.push(...u.curves.map(c=>({...c,a:c.a+first,b:c.b+first})));anchors.push(centre)
  }
  if(kind==='ring')spine.push(circle(R))
  else if(kind==='axis') {
    spine.push(segment({x:0,y:-height},{x:0,y:height}))
    for(const c of anchors)if(Math.abs(c.x)>1e-8)spine.push(segment({x:0,y:c.y},c))
  } else if(kind==='layers') {
    spine.push(circle(inner),circle(R))
    for(let j=0;j<pairs;j++)spine.push(segment(anchors[j],anchors[j+pairs]))
  } else if(kind==='cells') {
    spine.push(circle(R));for(let j=0;j<k;j++)spine.push(segment({x:0,y:0},polar(R,phase+TAU*j/k)))
  }
  const recipe={sizes,kind,localType,localRadius,phase,R,inner,width,height,bulge}
  return {family:`${kind}-${sizes.join('.')}-${localType}-${bulge}`,sites,curves,spine:{kind,curves:spine},recipe}
}
export function transform(layout,angle=0,dx=0,dy=0,scale=1) {
  const move=p=>plus(rotation({x:p.x*scale,y:p.y*scale},angle),{x:dx,y:dy})
  const cv=c=>c.type==='circle'?{...c,...move(c),r:c.r*scale}:{...c,a:typeof c.a==='number'?c.a:move(c.a),b:typeof c.b==='number'?c.b:move(c.b)}
  return {...layout,sites:layout.sites.map(move),curves:layout.curves.map(cv),spine:layout.spine?{...layout.spine,curves:layout.spine.curves.map(cv)}:undefined,recipe:undefined}
}
export function seeds(n,random) {
  const out=[],patterns=n===7?[[1,1,1,1,1,1,1],[4,1,1,1],[3,3,1]]:
    [Array(20).fill(1),[5,5,5,5],[4,4,4,4,4],[3,3,3,1,3,3,3,1],[4,4,4,4,1,1,1,1],[10,10]]
  for(const sizes of patterns)for(const kind of ['ring','axis','layers','cells']) {
    if(kind==='layers'&&(sizes.length%2||sizes.length<6||sizes.slice(0,sizes.length/2).some((s,i)=>s!==sizes[i+sizes.length/2])))continue
    if(kind==='axis'&&sizes.length<4)continue
    for(const localType of sizes.every(s=>s===1)?['hub']:['hub','cycle','chain'])for(const choice of [0,1,2]) {
      const foot=constraints(n).radius
      const options={localType,localRadius:foot*[2.04,2.3,2.65][choice],R:kind==='cells'?[.64,.70,.76][choice]:kind==='layers'?[.64,.70,.78][choice]:n===7?[.32,.45,.58][choice]:[.48,.61,.76][choice],inner:[.27,.39,.48][choice],width:[.32,.42,.5][choice],height:[.3,.40,.52][choice],phase:-Math.PI/2}
      if(localType!=='hub')options.localRadius=foot*[1.2,1.5,1.8][choice]
      const layout=makeLayout(sizes,kind,options);if(composition(layout).legal)out.push(layout)
      if(!sizes.every(s=>s===1)&&localType!=='chain') {
        const curved=makeLayout(sizes,kind,{...options,bulge:.25});if(composition(curved).legal)out.push(curved)
      }
    }
  }
  // Keep legal unstructured local candidates as competitors, even when no backbone applies.
  out.push(...localSeeds(n,random).map(g=>({...g,family:`local-${g.family}`})))
  return out
}

export function attachFixed(layout,kind,parameters={}) {
  const g=structuredClone(layout),base=geometry(g);if(!base.legal)return g
  const units=localUnits(g,settle(g,base)),centre=parameters.centre??{x:0,y:0},angle=parameters.angle??0
  const ps=units.map(u=>u.centre),radii=ps.map(p=>dist(p,centre)),R=parameters.R??mean(radii)
  let curves=[]
  if(kind==='ring')curves=[circle(R,centre)]
  if(kind==='axis') {
    const d=rotation({x:0,y:1},angle),normal=rotation({x:1,y:0},angle),t=p=>(p.x-centre.x)*d.x+(p.y-centre.y)*d.y,foot=p=>plus(centre,{x:t(p)*d.x,y:t(p)*d.y})
    const lo=Math.min(...ps.map(t)),hi=Math.max(...ps.map(t));curves=[segment(plus(centre,{x:lo*d.x,y:lo*d.y}),plus(centre,{x:hi*d.x,y:hi*d.y})),...ps.filter(p=>dist(p,foot(p))>1e-5).map(p=>segment(foot(p),p))]
  }
  if(kind==='cells') {
    const k=parameters.count??units.length;curves=[circle(R,centre)]
    for(let i=0;i<k;i++)curves.push(segment(centre,plus(centre,polar(R,angle+TAU*i/k))))
  }
  if(kind==='layers') {
    const sorted=[...radii].sort((a,b)=>a-b),split=Math.floor(sorted.length/2),a=mean(sorted.slice(0,split)),b=mean(sorted.slice(split))
    curves=[circle(a,centre),circle(b,centre)]
    for(const u of units.filter(u=>Math.abs(dist(u.centre,centre)-a)<.1)) {const v=polar(b,Math.atan2(u.centre.y-centre.y,u.centre.x-centre.x));curves.push(segment(u.centre,plus(centre,v)))}
  }
  g.spine={kind,curves};g.recipe=undefined;return g
}

export function mutate(input,model,random) {
  const pick=n=>Math.floor(random()*n),jitter=a=>(random()*2-1)*a,kind=random()
  if(kind<.28&&input.recipe) {
    const recipe={...input.recipe},field=['R','inner','localRadius','width','height','phase','bulge'][pick(7)]
    recipe[field]+=jitter(field==='phase'?.35:field==='bulge'?.15:.045)
    recipe.localRadius=Math.max(.08,recipe.localRadius);recipe.R=Math.max(.15,recipe.R);recipe.inner=Math.max(.12,Math.min(recipe.R-.1,recipe.inner));recipe.width=Math.max(.15,recipe.width);recipe.height=Math.max(.12,recipe.height);recipe.bulge=Math.max(-.8,Math.min(.8,recipe.bulge))
    return makeLayout(recipe.sizes,recipe.kind,recipe)
  }
  if(kind<.43) {
    const g=structuredClone(input);g.recipe=undefined
    const u=model.units[pick(model.units.length)],theta=jitter(.5),dx=jitter(.08),dy=jitter(.08),old=u.centre
    let target={x:old.x+dx,y:old.y+dy},turn=theta
    if(input.spine?.kind==='ring'&&random()<.7) {
      const c=model.spine.find(c=>c.type==='circle'&&c.closed)
      if(c){const angle=Math.atan2(old.y-c.y,old.x-c.x)+theta;target=plus(c,polar(c.r,angle));turn=theta}
    }
    for(const i of u.members)g.sites[i]=plus(target,rotation({x:g.sites[i].x-old.x,y:g.sites[i].y-old.y},turn))
    return g
  }
  if(kind<.53)return transform(input,jitter(.25),jitter(.06),jitter(.06),1+jitter(.06))
  if(kind<.64) {
    const g=localMutate(input,model.geom,model.local,random);g.recipe=undefined;return g
  }
  if(kind<.78&&input.spine?.curves.length) {
    const g=structuredClone(input);g.recipe=undefined;const cs=g.spine.curves,i=pick(cs.length),c=cs[i]
    if(random()<.32)cs.splice(i,1)
    else if(c.type==='circle'){c.r+=jitter(.05);c.x+=jitter(.035);c.y+=jitter(.035)}
    else {const key=random()<.5?'a':'b';if(typeof c[key]==='number')c[key]=pick(g.sites.length);else c[key]={x:c[key].x+jitter(.07),y:c[key].y+jitter(.07)}}
    return g
  }
  if(kind<.88) {
    const g=structuredClone(input);g.recipe=undefined
    const contract=['ring','axis','layers','cells'][pick(4)]
    return attachFixed(g,contract,{angle:jitter(Math.PI),R:.3+random()*.5,count:3+pick(5)})
  }
  const g=structuredClone(input);g.recipe=undefined
  if(random()<.5)g.spine=undefined
  else {g.spine??={kind:['ring','axis','layers','cells'][pick(4)],curves:[]};const a=pick(g.sites.length),b=pick(g.sites.length);if(a!==b)g.spine.curves.push(segment(a,b))}
  return g
}
