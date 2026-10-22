/** Isolated second-stage experiment. Explicit paid backbone lines join whole local units.
 * Local array analysis and production stay in ley-structure-profile. */
import {geometry,resolveCurves,curveDistance,within,point,TAU,dist,mod,constraints,svgCurve} from './ley-structure-geometry.mjs'
import {settle} from './ley-structure-rules.mjs'

export const CONTRACTS={
  ring:{name:'环形传递',weights:[4,.10,2]},
  axis:{name:'轴线集中',weights:[1,.60,.8]},
  layers:{name:'内外接力',weights:[1,.15,6]},
  cells:{name:'分区共享',weights:[2,.30,3]},
}
export const SCHEMES=[{id:'local',name:'局部规则',strength:0},{id:'low',name:'跨组奖励 ×0.5',strength:.5},{id:'medium',name:'跨组奖励 ×1',strength:1},{id:'high',name:'跨组奖励 ×2',strength:2}]
export const clamp=x=>Math.max(0,Math.min(1,x))
export const mean=xs=>xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length)
const cv=xs=>{const m=mean(xs);return m>1e-9?Math.sqrt(mean(xs.map(x=>(x/m-1)**2))):0}
export const grade=(error,tolerance=.025,falloff=.35)=>clamp(1-Math.max(0,error-tolerance)/falloff)
const EPS=1e-5
const average=ps=>({x:mean(ps.map(p=>p.x)),y:mean(ps.map(p=>p.y))})
const rotate=(p,a)=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)})
const length=c=>(c.hi-c.lo)*(c.type==='circle'?c.r:1)
const norm=p=>Math.hypot(p.x,p.y)
const dot=(a,b)=>a.x*b.x+a.y*b.y
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y})

export function localUnits(layout,local) {
  const occupied=new Set(),units=[]
  for(const group of local.groups) {
    const ids=group.members.filter(i=>!occupied.has(i));if(!ids.length)continue
    ids.forEach(i=>occupied.add(i))
    const centre=group.type==='hub'?layout.sites[group.hub]:average(ids.map(i=>layout.sites[i]))
    units.push({id:units.length,type:group.type,members:ids,centre,radius:Math.max(...ids.map(i=>dist(layout.sites[i],centre)))+constraints(layout.sites.length).radius})
  }
  for(let i=0;i<layout.sites.length;i++)if(!occupied.has(i))units.push({id:units.length,type:'single',members:[i],centre:layout.sites[i],radius:constraints(layout.sites.length).radius})
  return units
}
const shapeKey=u=>u.type+'/'+u.members.length
function cloudError(a,b,scale) {
  // Symmetric nearest-point distance is used only for the explicit repeated-motif rule.
  const half=(x,y)=>mean(x.map(p=>Math.min(...y.map(q=>dist(p,q)))))
  return (half(a,b)+half(b,a))/(2*Math.max(scale,1e-8))
}
function radialPhase(layout,units,centre) {
  const clouds=units.map(u=>({u,parallel:u.members.map(i=>sub(layout.sites[i],u.centre)),radial:u.members.map(i=>rotate(sub(layout.sites[i],u.centre),-Math.atan2(u.centre.y-centre.y,u.centre.x-centre.x)))}))
  // Two explicit arrangements of repeated motifs: equal world orientation or rotation with the ring.
  return Math.max(...['parallel','radial'].map(mode=>{
    const errors=[]
    for(let i=0;i<clouds.length;i++)for(let j=i+1;j<clouds.length;j++)if(shapeKey(clouds[i].u)===shapeKey(clouds[j].u))errors.push(cloudError(clouds[i][mode],clouds[j][mode],Math.max(clouds[i].u.radius,clouds[j].u.radius)))
    return grade(mean(errors))
  }))
}
function ringTerms(layout,units,c) {
  const ordered=units.map(u=>({u,angle:mod(Math.atan2(u.centre.y-c.y,u.centre.x-c.x))})).sort((a,b)=>a.angle-b.angle)
  const gaps=ordered.map((p,i)=>mod(ordered[(i+1)%ordered.length].angle-p.angle)||TAU)
  const free=gaps.map((a,i)=>a*c.r-ordered[i].u.radius-ordered[(i+1)%ordered.length].u.radius)
  return {spacing:grade(cv(gaps)),phase:radialPhase(layout,units,c),visible:clamp(Math.min(...free)/(2*constraints(layout.sites.length).radius))}
}
const product=terms=>Object.values(terms).reduce((a,b)=>a*b,1)
const none=(kind,reason)=>({kind,quality:0,terms:{},covered:[],unitIds:[],reason})
const finish=(kind,units,terms,extra={})=>({kind,quality:product(terms),terms,covered:[...new Set(units.flatMap(u=>u.members))],unitIds:units.map(u=>u.id),...extra})

function ring(layout,curves,units) {
  if(curves.length!==1||curves[0].type!=='circle'||!curves[0].closed)return none('ring','需要一条完整环线')
  const c=curves[0],members=units.filter(u=>curveDistance(c,u.centre)<=EPS)
  if(members.length<3)return none('ring','至少三个完整阵组接入环线')
  return finish('ring',members,{concentric:grade(norm(c)),...ringTerms(layout,members,c)})
}
function axis(layout,curves,units) {
  if(curves.length<3||curves.some(c=>c.type!=='line'))return none('axis','需要贯心轴与至少两条横向支线')
  let best=none('axis','至少两对完整阵组镜像接入')
  for(const trunk of curves) {
    const d={x:-Math.sin(trunk.angle),y:Math.cos(trunk.angle)},normal={x:Math.cos(trunk.angle),y:Math.sin(trunk.angle)}
    const branches=curves.filter(c=>c!==trunk&&Math.abs(Math.cos(c.angle-trunk.angle))<1e-6)
    if(branches.length!==curves.length-1)continue
    const connected=units.filter(u=>{
      const x=dot(u.centre,normal)-trunk.c,y=dot(u.centre,d)
      if(y<trunk.lo-EPS||y>trunk.hi+EPS)return false
      if(Math.abs(x)<EPS)return true
      const foot={x:trunk.c*normal.x+y*d.x,y:trunk.c*normal.y+y*d.y}
      return branches.some(c=>curveDistance(c,foot)<=EPS&&curveDistance(c,u.centre)<=EPS)
    })
    const paired=[],errors=[],phaseErrors=[],used=new Set(),levels=[],widths=[]
    for(const u of connected) {
      const x=dot(u.centre,normal)-trunk.c;if(x<=EPS||used.has(u.id))continue
      const reflected={x:u.centre.x-2*x*normal.x,y:u.centre.y-2*x*normal.y}
      const candidates=connected.filter(v=>!used.has(v.id)&&dot(v.centre,normal)-trunk.c<-EPS&&shapeKey(v)===shapeKey(u)).sort((a,b)=>dist(a.centre,reflected)-dist(b.centre,reflected))
      const v=candidates[0];if(!v||dist(v.centre,reflected)>.12)continue
      used.add(u.id);used.add(v.id);paired.push(u,v);errors.push(dist(v.centre,reflected));levels.push((dot(u.centre,d)+dot(v.centre,d))/2);widths.push(x)
      const cloud=u.members.map(i=>{const p=sub(layout.sites[i],u.centre),k=dot(p,normal);return{x:p.x-2*k*normal.x,y:p.y-2*k*normal.y}})
      phaseErrors.push(cloudError(cloud,v.members.map(i=>sub(layout.sites[i],v.centre)),Math.max(u.radius,v.radius)))
    }
    if(levels.length<2)continue
    const centreUnits=connected.filter(u=>Math.abs(dot(u.centre,normal)-trunk.c)<=EPS)
    const members=[...paired,...centreUnits],sorted=levels.sort((a,b)=>a-b),gaps=sorted.slice(1).map((y,i)=>y-sorted[i])
    const visible=paired.map(u=>Math.abs(dot(u.centre,normal)-trunk.c)-u.radius)
    const terms={throughCentre:grade(Math.abs(trunk.c)),centredRhythm:grade(Math.abs(mean(levels))),mirror:grade(mean(errors)),phase:grade(mean(phaseErrors)),rhythm:grade(cv(gaps)),widths:grade(cv(widths)),visible:clamp(Math.min(...visible)/(2*constraints(layout.sites.length).radius))}
    const v=finish('axis',members,terms,{trunk:trunk.id,pairs:paired.length/2})
    if(v.quality*v.covered.length>best.quality*best.covered.length)best=v
  }
  return best
}
function layers(layout,curves,units) {
  const rings=curves.filter(c=>c.type==='circle'&&c.closed).sort((a,b)=>a.r-b.r),bridges=curves.filter(c=>c.type==='line')
  if(rings.length!==2||bridges.length+rings.length!==curves.length)return none('layers','需要两条完整环线与径向桥线')
  const [a,b]=rings;if(dist(a,b)>EPS)return none('layers','两条环线需要同心')
  const inner=units.filter(u=>curveDistance(a,u.centre)<=EPS),outer=units.filter(u=>curveDistance(b,u.centre)<=EPS),pairs=[],used=new Set()
  for(const u of inner) {
    const ray=sub(u.centre,a),target={x:b.x+ray.x*b.r/a.r,y:b.y+ray.y*b.r/a.r}
    const v=outer.find(v=>!used.has(v.id)&&shapeKey(v)===shapeKey(u)&&dist(v.centre,target)<=EPS&&bridges.some(c=>curveDistance(c,u.centre)<=EPS&&curveDistance(c,v.centre)<=EPS))
    if(v){used.add(v.id);pairs.push([u,v])}
  }
  if(pairs.length<3)return none('layers','至少三对阵组通过径向桥线对应')
  const innerMatched=pairs.map(p=>p[0]),outerMatched=pairs.map(p=>p[1]),ta=ringTerms(layout,innerMatched,a),tb=ringTerms(layout,outerMatched,b)
  const r=constraints(layout.sites.length).radius,clearance=pairs.map(([u,v])=>dist(u.centre,v.centre)-u.radius-v.radius)
  const terms={concentric:grade(norm(a)),spacing:Math.min(ta.spacing,tb.spacing),phase:Math.min(ta.phase,tb.phase),visible:Math.min(ta.visible,tb.visible,clamp(Math.min(...clearance)/(2*r)))}
  return finish('layers',pairs.flat(),terms,{pairs:pairs.map(([u,v])=>[u.id,v.id])})
}

export function faceCentroid(face) {
  let ix=0,iy=0
  for(const e of face.edges) {
    const c=e.curve
    if(c.type==='line') {
      const a=e.start,b=e.end
      ix+=(b.y-a.y)*(a.x*a.x+a.x*b.x+b.x*b.x)/3
      iy-=(b.x-a.x)*(a.y*a.y+a.y*b.y+b.y*b.y)/3
    } else {
      const fx=t=>c.r*c.x*c.x*Math.sin(t)+c.x*c.r*c.r*(t+Math.sin(2*t)/2)+c.r**3*(Math.sin(t)-Math.sin(t)**3/3)
      const fy=t=>-c.r*c.y*c.y*Math.cos(t)+c.y*c.r*c.r*(t-Math.sin(2*t)/2)+c.r**3*(-Math.cos(t)+Math.cos(t)**3/3)
      ix+=e.dir*(fx(e.b)-fx(e.a));iy+=e.dir*(fy(e.b)-fy(e.a))
    }
  }
  return {x:ix/(2*face.area),y:iy/(2*face.area)}
}
function cells(layout,curves,units) {
  const outlines=curves.filter(c=>c.type==='circle'&&c.closed)
  if(outlines.length!==1)return none('cells','需要一条完整外界与内部隔线')
  const outer=outlines[0],model=geometry({...layout,curves:layout.spine.curves})
  if(!model.legal)return none('cells','分区笔画需要满足摆放预算')
  const occupied=[]
  for(const f of model.faces) {
    if(f.area>=Math.PI*outer.r*outer.r-1e-8||f.edges.some(e=>e.curve.id==='mother'))continue
    const us=units.filter(u=>u.members.every(i=>f.occupants.includes(i)))
    if(us.length)occupied.push({face:f,units:us,centre:faceCentroid(f)})
  }
  if(occupied.length<3)return none('cells','至少三个完整入驻且相邻的分区')
  const edges=new Map(),adj=occupied.map(()=>new Set())
  occupied.forEach((row,i)=>{for(const e of row.face.edges)if(e.curve.id!=='mother'&&e.curve.type==='line'){if(!edges.has(e.edge))edges.set(e.edge,[]);edges.get(e.edge).push(i)}})
  let shared=0
  for(const [edge,ids]of edges)if(ids.length===2&&ids[0]!==ids[1]){adj[ids[0]].add(ids[1]);adj[ids[1]].add(ids[0]);shared+=model.edges[edge].length}
  const reached=new Set([0]),queue=[0];for(const i of queue)for(const j of adj[i])if(!reached.has(j)){reached.add(j);queue.push(j)}
  if(reached.size!==occupied.length)return none('cells','完整入驻分区需要通过共界连成整体')
  const offsets=occupied.map(o=>dist(average(o.units.flatMap(u=>u.members.map(i=>layout.sites[i]))),o.centre)/Math.sqrt(o.face.area/Math.PI))
  const compact=occupied.map(o=>4*Math.PI*o.face.area/o.face.perimeter**2)
  const terms={concentric:grade(norm(outer)),equalAreas:grade(cv(occupied.map(o=>o.face.area))),centredOccupants:grade(mean(offsets)),compact:clamp(Math.min(...compact)/.6)}
  return finish('cells',occupied.flatMap(o=>o.units),terms,{sharedLength:shared,faces:occupied.map(o=>({id:o.face.id,area:o.face.area,centre:o.centre,members:o.units.flatMap(u=>u.members)}))})
}

export function composition(layout) {
  const geom=geometry(layout);if(!geom.legal)return {legal:false,error:geom.error}
  const local=settle(layout,geom),units=localUnits(layout,local),raw=layout.spine?.curves??[]
  const spine=resolveCurves({sites:layout.sites,curves:raw}),spineLength=spine.reduce((s,c)=>s+length(c),0)
  // Distinct line purposes are paid separately. Redraws within either purpose normalize.
  const totalLength=geom.length+spineLength,strokes=geom.strokes+spine.length
  if(totalLength>geom.config.length+1e-8||strokes>geom.config.strokes)return {legal:false,error:'shared-budget'}
  for(const c of spine) {
    const ts=[c.lo,c.hi]
    if(c.type==='circle')for(const t of [mod(Math.atan2(c.y,c.x)),mod(Math.atan2(c.y,c.x))+TAU])if(t>=c.lo&&t<=c.hi)ts.push(t)
    if(ts.some(t=>norm(point(c,t))>1+1e-8))return {legal:false,error:'spine-outside'}
  }
  const kind=layout.spine?.kind,detect={ring,axis,layers,cells}[kind]
  const relation=detect?detect(layout,spine,units):none('none','局部规则')
  relation.coverage=relation.covered.length/layout.sites.length
  relation.strength=relation.quality*relation.coverage
  return {legal:true,geom,local,units,spine,spineLength,length:totalLength,strokes,relation}
}
export function factorsFor(model,strength=1,weightScale=1) {
  const factors=model.local.factors.map(f=>({...f})),r=model.relation,w=CONTRACTS[r.kind]?.weights
  if(w)for(const i of r.covered)for(const [j,k]of ['gen','m','T'].entries())factors[i][k]+=strength*r.strength*w[j]*weightScale
  return factors
}
export function packModel(layout,model) {
  return {geometry:layout,length:model.length,strokes:model.strokes,localLength:model.geom.length,spineLength:model.spineLength,emptyCrossings:model.geom.emptyCrossings,
    curves:model.geom.curves.map(c=>({...c,path:svgCurve(c)})),spine:model.spine.map(c=>({...c,path:svgCurve(c)})),
    local:{...model.local,groups:model.local.groups.map(g=>({...g,links:undefined,edgeIds:undefined}))},units:model.units,relation:model.relation}
}
