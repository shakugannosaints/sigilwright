/** Fifth-round, isolated whole-array cooperation rules. Geometry is inferred
 * from paid continuous drawings, independent of generator/amplifier identity. */
import {geometry,resolveCurves,curveDistance,point,svgCurve,loopPath,TAU,dist,mod,constraints} from './ley-structure-geometry.mjs'
export {TAU,dist,mod,point,svgCurve,resolveCurves,curveDistance,constraints}
export const RULES={clearance:.7,inkCost:.025,tolerance:1e-5,qualityWidth:.55,
  orbit:{gen:.8,m:0,T:0},axis:{gen:.15,m:.30,T:.5},guard:{gen:0,m:.45,T:.2},weave:{gen:.15,m:.12,T:2}}
export const KINDS={axis:'贯轴协同',orbit:'同环齐奏',guard:'围合拱卫',weave:'交织共享'}
export const clone=x=>JSON.parse(JSON.stringify(x))
const mean=xs=>xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length),clamp=x=>Math.max(0,Math.min(1,x))
const cv=xs=>{const m=mean(xs);return m>1e-10?Math.sqrt(mean(xs.map(x=>(x/m-1)**2))):0}
const grade=x=>Math.exp(-((Math.max(0,x-.04)/RULES.qualityWidth)**2))
export function axis(a,b){const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy),u={x:dx/l,y:dy/l},c={x:a.x-u.x*(a.x*u.x+a.y*u.y),y:a.y-u.y*(a.x*u.x+a.y*u.y)},h=Math.sqrt(Math.max(0,1-c.x*c.x-c.y*c.y));return{type:'segment',a:{x:c.x-h*u.x,y:c.y-h*u.y},b:{x:c.x+h*u.x,y:c.y+h*u.y}}}
function radial(sites,ids,c){const radii=ids.map(i=>dist(sites[i],c)),as=ids.map(i=>mod(Math.atan2(sites[i].y-c.y,sites[i].x-c.x))).sort((a,b)=>a-b),gaps=as.map((v,i)=>mod(as[(i+1)%as.length]-v)||TAU);return grade(cv(radii))*grade(cv(gaps))}
function spacing(sites,ids,r){let gap=Infinity;for(let i=0;i<ids.length;i++)for(let j=0;j<i;j++)gap=Math.min(gap,dist(sites[ids[i]],sites[ids[j]])-2*r);return clamp(gap/(r*RULES.clearance))}
function outlines(layout,g){
  const eps=RULES.tolerance,r=g.config.radius,result=[]
  for(const c of g.curves)if(c.type==='circle'&&c.closed){
    result.push({id:'circle:'+c.id,boundary:layout.sites.map((p,i)=>Math.abs(dist(p,c)-c.r)<=eps?i:-1).filter(i=>i>=0),inside:layout.sites.map((p,i)=>dist(p,c)+r<=c.r+eps?i:-1).filter(i=>i>=0),curveIds:[c.id],path:svgCurve(c)+'Z',area:Math.PI*c.r*c.r})
  }
  // Convex closed constellations survive unrelated interior strokes, just as a
  // drawn native polygon survives subdivision. Array centres are the vertices.
  const edges=g.links.filter(e=>g.curves.find(c=>c.id===e.curve).type==='line'),adj=layout.sites.map(()=>new Set()),seen=new Set()
  for(const e of edges){adj[e.a].add(e.b);adj[e.b].add(e.a)}
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)
  const accept=path=>{
    let ids=[...path],ps=ids.map(i=>layout.sites[i]),area=ps.reduce((s,p,i)=>s+p.x*ps[(i+1)%ps.length].y-p.y*ps[(i+1)%ps.length].x,0)/2
    if(Math.abs(area)<eps)return;if(area<0){ids.reverse();ps=ids.map(i=>layout.sites[i]);area=-area}
    if(ps.some((p,i)=>cross(p,ps[(i+1)%ps.length],ps[(i+2)%ps.length])< -eps))return
    const key=[...ids].sort((a,b)=>a-b).join('/');if(seen.has(key))return;seen.add(key)
    const inside=layout.sites.map((p,i)=>ps.every((a,j)=>{const b=ps[(j+1)%ps.length];return((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))/dist(a,b)>=r-eps})?i:-1).filter(i=>i>=0)
    const curveIds=[...new Set(ids.map((a,i)=>{const b=ids[(i+1)%ids.length];return edges.find(e=>e.a===a&&e.b===b||e.a===b&&e.b===a).curve}))]
    result.push({id:'polygon:'+key,boundary:ids,inside,curveIds,path:ps.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join('')+'Z',area})
  }
  for(let start=0;start<adj.length;start++){
    const visit=path=>{const end=path.at(-1);for(const next of adj[end]){if(next===start&&path.length>=3&&path[1]<end)accept(path);else if(next>start&&path.length<8&&!path.includes(next))visit([...path,next])}}
    visit([start])
  }
  return result
}
export function analyze(layout){
  const g=geometry(layout);if(!g.legal)return{legal:false,error:g.error,length:g.length,strokes:g.strokes}
  const eps=RULES.tolerance,r=g.config.radius,axes=[],rooms=[],pairs=[],enclosures=[]
  for(const c of g.curves)if(c.type==='line'){
    const members=layout.sites.map((p,i)=>({p,i,t:-Math.sin(c.angle)*p.x+Math.cos(c.angle)*p.y})).filter(v=>curveDistance(c,v.p)<=eps).sort((a,b)=>a.t-b.t)
    const full=Math.abs(Math.hypot(point(c,c.lo).x,point(c,c.lo).y)-1)<eps&&Math.abs(Math.hypot(point(c,c.hi).x,point(c,c.hi).y)-1)<eps
    if(members.length>=3)axes.push({id:c.id,members:members.map(v=>v.i),full,quality:grade(cv(members.slice(1).map((v,i)=>v.t-members[i].t)))*spacing(layout.sites,members.map(v=>v.i),r),curveIds:[c.id]})
  }
  for(const f of outlines(layout,g)){
    enclosures.push({id:f.id,inside:f.inside,area:f.area})
    const boundary=f.boundary
    if(boundary.length>=3){const c={x:mean(boundary.map(i=>layout.sites[i].x)),y:mean(boundary.map(i=>layout.sites[i].y))};rooms.push({...f,centre:c,quality:radial(layout.sites,boundary,c)*spacing(layout.sites,boundary,r)})}
  }
  const circles=g.curves.filter(c=>c.type==='circle'&&c.closed)
  for(let i=0;i<circles.length;i++)for(let j=i+1;j<circles.length;j++){
    const a=circles[i],b=circles[j],d=dist(a,b),sum=a.r+b.r,diff=Math.abs(a.r-b.r)
    const topology=d>sum+eps?'separate':Math.abs(d-sum)<=eps?'tangent':d<diff-eps?'contained':Math.abs(d-diff)<=eps?'internal-tangent':'woven'
    const left=[],right=[],shared=[],cut=[]
    layout.sites.forEach((p,k)=>{const da=dist(p,a),db=dist(p,b),ia=da+r<=a.r+eps,ib=db+r<=b.r+eps,oa=da-r>=a.r-eps,ob=db-r>=b.r-eps;if(ia&&ob)left.push(k);else if(ib&&oa)right.push(k);else if(ia&&ib)shared.push(k);else if(!oa||!ob)cut.push(k)})
    const members=[...left,...right,...shared]
    pairs.push({id:a.id+'/'+b.id,topology,left,right,shared,cut,quality:spacing(layout.sites,members,r),curveIds:[a.id,b.id]})
  }
  return {legal:true,n:layout.sites.length,radius:r,length:g.length,strokes:g.strokes,emptyCrossings:g.emptyCrossings,
    axes,rooms,pairs,enclosures,curves:g.curves.map(c=>({...c,path:svgCurve(c)})),sites:layout.sites,
    facts:{axes:axes.filter(a=>a.full).length,enclosures:enclosures.length,closedConstellations:rooms.length,woven:pairs.filter(p=>p.topology==='woven').length}}
}
export function groups(model,genBySite,{quality=true,strength=1,lanesBySite}={}){
  const out=[];if(!model.legal)return out
  const add=(kind,id,generators,amps,q,curveIds,extra={})=>{
    // Cooperation uses existing production routes: every support source reaches
    // at least one participating amplifier, and every amplifier has a source.
    if(amps.length&&lanesBySite&&(generators.some(g=>!amps.some(a=>lanesBySite[a]===lanesBySite[g]))||amps.some(a=>!generators.some(g=>lanesBySite[a]===lanesBySite[g]))))return
    const members=[...generators,...amps],ratio=generators.length/Math.max(1,amps.length),w=RULES[kind],s=strength*(quality?q:1)
    const factors=members.map(site=>({site,gen:genBySite[site]?1+w.gen*s:1,m:genBySite[site]?1:1+w.m*s*(kind==='axis'?Math.min(2,ratio):Math.min(6,ratio)),T:genBySite[site]?1:1+w.T*s*ratio}))
    out.push({id:kind+':'+id,kind,members,generators,amps,quality:q,factors,mask:members.reduce((m,i)=>m|(1<<i),0),curveIds,...extra})
  }
  for(const a of model.axes)if(a.full){
    const gs=a.members.filter(i=>genBySite[i]),amps=a.members.filter(i=>!genBySite[i]),first=a.members.indexOf(gs[0]),last=a.members.indexOf(gs.at(-1))
    if(gs.length>=2&&amps.length&&amps.every(i=>a.members.indexOf(i)>first&&a.members.indexOf(i)<last))add('axis',a.id,gs,amps,a.quality,a.curveIds)
  }
  for(const f of model.rooms)if(f.boundary.every(i=>genBySite[i])){
    if(!f.inside.length)add('orbit',f.id,f.boundary,[],f.quality,f.curveIds,{path:f.path})
    else if(f.inside.length===1&&!genBySite[f.inside[0]]){
      const target=model.sites[f.inside[0]],scale=mean(f.boundary.map(i=>dist(model.sites[i],f.centre))),q=f.quality*grade(dist(target,f.centre)/Math.max(scale,1e-8))*spacing(model.sites,[...f.boundary,...f.inside],model.radius)
      add('guard',f.id,f.boundary,f.inside,q,f.curveIds,{path:f.path})
    }
  }
  for(const p of model.pairs)if(p.topology==='woven'&&p.left.length&&p.right.length&&p.shared.length&&p.left.every(i=>genBySite[i])&&p.right.every(i=>genBySite[i])&&p.shared.every(i=>!genBySite[i])){
    const gs=[...p.left,...p.right],q=p.quality*grade(Math.abs(p.left.length-p.right.length)/gs.length)
    add('weave',p.id,gs,p.shared,q,p.curveIds,{left:p.left,right:p.right,shared:p.shared})
  }
  return out
}
/** Exact enumeration of disjoint cooperation choices; each whole array can
 * contribute to one principal cooperation. Existing blueprint wiring stays fixed. */
export function bestAllocation(model,permutation,scenario,options={}){
  if(!model.legal)return undefined
  const genBySite=Array(model.n);permutation.forEach((site,i)=>genBySite[site]=scenario.points[i].gen)
  const summary=scenario.summary,byId=new Map(),lanesBySite=summary?Array(model.n):undefined
  if(summary){for(const source of summary.sourceRates)byId.set(source.id,source.lane);summary.chains.forEach((chain,lane)=>chain.forEach(id=>byId.set(id,lane)));permutation.forEach((site,i)=>lanesBySite[site]=byId.get(scenario.points[i].id))}
  const candidates=groups(model,genBySite,{...options,lanesBySite}),siteFactors=Array.from({length:model.n},()=>({gen:1,m:1,T:1})),delivery=Math.exp(-(options.inkCost??RULES.inkCost)*model.length)
  let best,sets=0,overflow=false
  function visit(start,mask,selected){
    if(++sets>12000){overflow=true;return}
    const factors=permutation.map(i=>siteFactors[i]),channels=scenario.fast(factors).map(x=>x*delivery),score=scenario.objective(channels)
    if(!best||score>best.score+1e-11){best={score,channels,factors:factors.map(f=>({...f})),selected:[...selected],delivery}}
    for(let i=start;i<candidates.length;i++){
      const c=candidates[i];if(mask&c.mask||overflow)continue
      for(const f of c.factors)siteFactors[f.site]={gen:f.gen,m:f.m,T:f.T}
      visit(i+1,mask|c.mask,[...selected,c.id]);for(const site of c.members)siteFactors[site]={gen:1,m:1,T:1}
    }
  }
  visit(0,0,[]);if(overflow)return{complete:false,sets}
  return{...best,complete:true,sets,groups:candidates,genBySite}
}
/** Browser-side numerical replica, checked against native flow in the run. */
export function scenarioFrom(summary){
  const index=new Map(summary.points.map((p,i)=>[p.id,i])),follow=+summary.stats['amp.follow'],efficiency=+summary.stats['amp.efficiency'],full=+summary.stats['amp.fullDepth']
  const fast=factors=>{
    const channels=Array(summary.sourceRates[0].values.length).fill(0),lanes=summary.chains.map(()=>channels.slice())
    for(const source of summary.sourceRates)for(let e=0;e<channels.length;e++)lanes[source.lane][e]+=source.values[e]*factors[index.get(source.id)].gen
    summary.chains.forEach((chain,lane)=>chain.forEach((id,depth)=>{
      const f=factors[index.get(id)],m=summary.baseAmplifier.m*f.m,T=summary.baseAmplifier.T*f.T,input=lanes[lane],raw=input.reduce((a,b)=>a+b,0),weight=efficiency**Math.max(0,depth+1-full)
      for(let e=0;e<input.length;e++)if(input[e]>0){const budget=follow>0?Math.min(input[e],T+input[e]*follow):input[e]*Math.min(1,T/raw);input[e]*=(1+budget/input[e]*(m-1))**weight}
    }))
    for(const lane of lanes)for(let e=0;e<channels.length;e++)channels[e]+=lane[e]
    return channels
  }
  const neutral=summary.points.map(()=>({gen:1,m:1,T:1})),base=fast(neutral),metrics=xs=>({mana:xs.reduce((s,v,i)=>s+v*summary.metricCoefficients[i],0),aether:xs[summary.aetherIndex]})
  const b=metrics(base),objective=xs=>{const v=metrics(xs);return summary.objective==='aether'?Math.log(v.aether/b.aether):(Math.log(v.mana/b.mana)+Math.log(v.aether/b.aether))/2}
  return{points:summary.points,fast,objective,metrics,summary}
}
