/** Design experiment only. Imported by the audit, never by the game runtime.
 * Faces, boundary paint, core recognition, load and precision are native;
 * all E/Y coefficients below are proposed, not shipped settlement rules. */
import { addShape } from '../../src/core/sigil/ops'
import { analyze, defaultContext } from '../../src/core/sigil/analyze'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { outlineContains, regionGeometry } from '../../src/core/geometry/regions'
import { edgePaint } from '../../src/core/ink/region-color'
import { colorAffinity, paintInterval, pigmentRGB, pigmentTotals } from '../../src/core/ink/pigment'
import { shapePaths } from '../../src/core/ink/paths'
import { inkTotal, type InkId } from '../../src/core/ink/types'

export interface CircleSpec { x: number; y: number; r: number }
export interface CaseSpec { id: string; name: string; route: string; stage: number; budget: number; circles: CircleSpec[]; recipe?: InkId; paint?: 'flat' | 'roles' | 'alternating'; note: string }
const TAU = Math.PI * 2, clamp = (x: number) => Math.max(0, Math.min(1, x))
const mean = (xs: number[]) => xs.length ? xs.reduce((s,x) => s+x,0)/xs.length : 0
const balance = (a: number,b: number) => a+b > 0 ? 4*a*b/(a+b)**2 : 0
const ingredients: Partial<Record<InkId, [InkId,InkId]>> = { steam:['fire','water'], magma:['fire','earth'], thunder:['water','wind'], dust:['earth','wind'] }
const ctx = defaultContext({ capacity:355,precision:0,symCap:20,junctionCap:20,ink:{coverage:.1,power:1,similar:true,opposite:true,geometry:true,processingStage:3} })

export function orbit(n: number, d: number, r: number, angle=0): CircleSpec[] {
  return Array.from({length:n},(_,i)=>({x:d*Math.cos(angle+TAU*i/n),y:d*Math.sin(angle+TAU*i/n),r}))
}
export const rim = (r=.96): CircleSpec => ({x:0,y:0,r})
function rawDoc(cs: CircleSpec[]): SigilDoc {
  return cs.reduce((doc,c)=>addShape(doc,'circle',{cx:c.x,cy:c.y,r:c.r}).doc,emptyDoc())
}
function proper(a: CircleSpec,b: CircleSpec) {
  const d=Math.hypot(a.x-b.x,a.y-b.y)
  return d>Math.abs(a.r-b.r)+1e-7 && d<a.r+b.r-1e-7
}
/** The same paid length budget for every candidate in a route. Material roles
 * are derived from crossing arcs; names and case IDs never enter scoring. */
export function documentFor(s: CaseSpec): SigilDoc {
  const doc=rawDoc(s.circles), lens=doc.shapes.map(x=>shapePaths(x)[0].total), length=lens.reduce((a,b)=>a+b,0)
  if(s.budget===0)return doc
  const painted=clamp(s.budget*.1/length), pair=ingredients[s.recipe??'fire']
  return {...doc,shapes:doc.shapes.map((shape,i)=>{
    const c=s.circles[i], neighbours=s.circles.map((o,j)=>({o,j})).filter(({o,j})=>j!==i&&proper(c,o)), cuts=[0,1]
    for(const {o} of neighbours) {
      const d=Math.hypot(o.x-c.x,o.y-c.y), a=Math.atan2(o.y-c.y,o.x-c.x)
      const angle=Math.acos(Math.max(-1,Math.min(1,(c.r*c.r+d*d-o.r*o.r)/(2*c.r*d))))
      for(const v of [a-angle,a+angle])cuts.push(((v/TAU)%1+1)%1)
    }
    const sorted=[...new Set(cuts)].sort((a,b)=>a-b);let out=shape
    for(let k=1;k<sorted.length;k++){
      const lo=sorted[k-1],hi=sorted[k],mid=(lo+hi)/2,px=c.x+c.r*Math.cos(TAU*mid),py=c.y+c.r*Math.sin(TAU*mid)
      const shared=neighbours.some(({o})=>Math.hypot(px-o.x,py-o.y)<o.r-1e-7)
      const color: InkId = !pair||s.paint==='flat'||!neighbours.length ? s.recipe??'fire' : s.paint==='alternating'||!shared ? pair[i%2] : s.recipe!
      const amount=s.budget*lens[i]*(hi-lo)/length
      out=paintInterval(out,lo,lo+(hi-lo)*painted,{[color]:amount})
    }
    return out
  })}
}

export function evaluate(doc: SigilDoc,stage: number,recipe: InkId='fire') {
  const a=analyze(doc,ctx,{namedFilter:()=>false}),g=regionGeometry(a.features)
  if(g.warning)throw Error('Native geometry limit')
  const circles=g.outlines.filter(o=>o.geom.family==='circle')
  // Circular edges travel counterclockwise, so their left incident face is
  // inside the contour. Prefer this exact topological evidence to a single
  // offset probe; very short arcs make that probe fragile after rotation.
  const ins=g.regions.map(r=>circles.map((o,i)=>{
    const incident=r.edges.map(id=>g.edges[id]).filter(e=>e.outlines.includes(o.id)&&e.left!==e.right)
    const inside=incident.length?incident.some(e=>e.left===r.id):outlineContains(o,r.probe)
    return inside?i:-1
  }).filter(i=>i>=0))
  const area=(predicate:(members:number[])=>boolean)=>g.regions.reduce((s,r)=>s+(predicate(ins[r.id])?r.area:0),0)
  const totals=circles.map((_,i)=>area(ms=>ms.includes(i)))
  const pairs:{i:number;j:number;speed:number;yield:number;mix:number}[]=[]
  const color=(ids:number[],e:InkId,purity=false,other?:InkId)=>{
    const ss=[...new Set(ids)].flatMap(id=>edgePaint(g,id)),length=ss.reduce((s,x)=>s+x.length,0)
    const normalization=purity&&other ? 1-colorAffinity({[e]:1},other) : 1
    return length ? ss.reduce((sum,x)=>{
      const affinity=colorAffinity(x.amounts,e)
      const match=purity&&other ? clamp((affinity-colorAffinity(x.amounts,other))/Math.max(1e-8,normalization)) : affinity
      return sum+x.length*x.coating*match
    },0)/length : 0
  }
  const bounds=(ids:number[])=>[...new Set(ids.flatMap(id=>g.regions[id].edges))]
  for(let i=0;i<circles.length;i++)for(let j=i+1;j<circles.length;j++){
    const common=area(ms=>ms.includes(i)&&ms.includes(j)),aa=totals[i]-common,ab=totals[j]-common
    if(Math.min(common,aa,ab)<1e-7)continue
    const ca=circles[i].geom,cb=circles[j].geom,d=Math.hypot(ca.center!.x-cb.center!.x,ca.center!.y-cb.center!.y)
    const cos=(ca.radius!**2+cb.radius!**2-d*d)/(2*ca.radius!*cb.radius!),angle=Math.sqrt(Math.max(0,1-cos*cos))
    const u=common/Math.min(totals[i],totals[j]),balanced=balance(aa,ab),speed=4*u*(1-u)*Math.sqrt(angle*balanced),yieldScore=(1-u)**2*Math.sqrt(angle*balanced)
    let mix=0
    if(stage>=2&&ingredients[recipe]){
      const [e1,e2]=ingredients[recipe]!,ai=g.regions.filter(r=>ins[r.id].includes(i)&&!ins[r.id].includes(j)).map(r=>r.id),bi=g.regions.filter(r=>ins[r.id].includes(j)&&!ins[r.id].includes(i)).map(r=>r.id)
      const shared=g.regions.filter(r=>ins[r.id].includes(i)&&ins[r.id].includes(j)).map(r=>r.id),ae=bounds(ai),be=bounds(bi)
      // Only the exclusive external arcs supply ingredient identity; their
      // common arcs carry the resulting mixed pigment instead.
      const outside=(es:number[],index:number,other:number)=>es.filter(e=>g.edges[e].outlines.includes(circles[index].id)&&!outlineContains(circles[other],{
        x:g.edges[e].curve.t==='circle'?g.edges[e].curve.c.x+g.edges[e].curve.r*Math.cos(TAU*(g.edges[e].from+g.edges[e].to)/2):(g.edges[e].a.x+g.edges[e].b.x)/2,
        y:g.edges[e].curve.t==='circle'?g.edges[e].curve.c.y+g.edges[e].curve.r*Math.sin(TAU*(g.edges[e].from+g.edges[e].to)/2):(g.edges[e].a.y+g.edges[e].b.y)/2}))
      const oa=outside(ae,i,j),ob=outside(be,j,i)
      const split=Math.max(Math.sqrt(color(oa,e1,true,e2)*color(ob,e2,true,e1)),Math.sqrt(color(oa,e2,true,e1)*color(ob,e1,true,e2)))
      mix=split*color(bounds(shared),recipe)
    }
    pairs.push({i,j,speed,yield:yieldScore,mix})
  }
  const processing=pairs.length>0&&a.cores.length===0&&a.features.subCores.length===0
  const kind=a.cores.length||a.features.subCores.length?'generator':processing?'processing':'amplifier'
  const active=new Set(pairs.flatMap(p=>[p.i,p.j])), pairFor=(i:number,j:number)=>pairs.find(p=>p.i===Math.min(i,j)&&p.j===Math.max(i,j))
  const faceData=g.regions.map(r=>{
    const ms=ins[r.id].filter(i=>active.has(i)),local=pairs.filter(p=>ms.includes(p.i)||ms.includes(p.j))
    const perimeter=r.perimeter,form=Math.sqrt(clamp(4*Math.PI*r.area/Math.max(1e-10,perimeter**2)))
    const crowded=1/(1+.35*Math.max(0,ms.length-2)**2),affinity=color(r.edges,recipe)
    const best=local.reduce((b,p)=>p.speed>b.speed?p:b,{speed:0,yield:0,mix:0})
    const weight=ms.length?r.area*(.3+.7*form)*crowded:0
    const e=weight/.8*(.25+.75*best.speed)*(1+.5*affinity+(stage>=2?.7*best.mix:0))*a.eta
    const y=1+1.6*best.yield*(1+.5*affinity+(stage>=2?1.5*best.mix:0))*a.eta
    return {id:r.id,ms,weight,e,y}
  })
  interface Cycle {ids:number[];center:{x:number;y:number};hole:number;area:number;radius:number;extent:number;strength:number;enclosure:number}
  const cycles:Cycle[]=[]
  // A real face in the complement of crossing contours establishes the hole.
  // K3 with a triple-covered center has no such face and gains no cycle bonus.
  if(stage>=3)for(const face of g.regions){
    if(ins[face.id].some(i=>active.has(i)))continue
    const ids=[...new Set(face.outerEdges.flatMap(e=>g.edges[e].outlines.map(id=>circles.findIndex(c=>c.id===id))))].filter(i=>i>=0&&active.has(i))
    if(ids.length<3)continue
    const center={x:mean(ids.map(i=>circles[i].geom.center!.x)),y:mean(ids.map(i=>circles[i].geom.center!.y))}
    ids.sort((i,j)=>Math.atan2(circles[i].geom.center!.y-center.y,circles[i].geom.center!.x-center.x)-Math.atan2(circles[j].geom.center!.y-center.y,circles[j].geom.center!.x-center.x))
    const distances=ids.map(i=>Math.hypot(circles[i].geom.center!.x-center.x,circles[i].geom.center!.y-center.y)),radius=mean(distances),rs=ids.map(i=>circles[i].geom.radius!),mr=mean(rs)
    const angles=ids.map(i=>Math.atan2(circles[i].geom.center!.y-center.y,circles[i].geom.center!.x-center.x)),step=TAU/ids.length
    const variance=mean(angles.map((angle,i)=>(((angles[(i+1)%ids.length]-angle+TAU)%TAU)/step-1)**2+(distances[i]/radius-1)**2+(rs[i]/mr-1)**2))
    const links=ids.map((id,i)=>pairFor(id,ids[(i+1)%ids.length]))
    if(links.some(p=>!p))continue
    const compact=Math.sqrt(clamp(4*Math.PI*(face.area+face.holeArea)/Math.max(1e-10,face.outerEdges.reduce((s,e)=>s+g.edges[e].length,0)**2)))
    const strength=compact*Math.exp(-4*variance)*Math.sqrt(Math.min(...links.map(p=>p!.speed)))
    const extent=Math.max(...ids.map((_,k)=>distances[k]+rs[k])),workArea=area(ms=>ms.some(i=>ids.includes(i)))
    let enclosure=0
    if(stage>=4)for(let i=0;i<circles.length;i++){
      if(active.has(i))continue
      const c=circles[i].geom,off=Math.hypot(c.center!.x-center.x,c.center!.y-center.y)
      if(c.radius!<extent+off+1e-7)continue
      const paint=color(g.edges.flatMap((e,k)=>e.outlines.includes(circles[i].id)?[k]:[]),recipe)
      enclosure=Math.max(enclosure,Math.sqrt(clamp(workArea/(Math.PI*c.radius!**2)))/(1+8*(off/c.radius!)**2)*paint)
    }
    cycles.push({ids,center,hole:face.id,area:workArea,radius,extent,strength,enclosure})
  }
  const couplings:{parent:number;child:number;strength:number;aligned:number;color:number}[]=[]
  if(stage>=5)for(let p=0;p<cycles.length;p++)for(let c=0;c<cycles.length;c++){
    if(p===c)continue
    const parent=cycles[p],child=cycles[c],minHole=Math.min(...parent.ids.map(i=>Math.hypot(circles[i].geom.center!.x-parent.center.x,circles[i].geom.center!.y-parent.center.y)-circles[i].geom.radius!)),offset=Math.hypot(parent.center.x-child.center.x,parent.center.y-child.center.y)
    if(child.extent+offset>=minHole-1e-7)continue
    const k=child.extent/minHole,centering=1/(1+8*(offset/Math.max(minHole,1e-7))**2),scale=4*k*(1-k)
    // The child regulates the parent's real hole, not its whole outer work
    // area. Use the filled hole's capacity so inserting material into that
    // space cannot shrink its denominator and mint repeated area credits.
    const hole=g.regions[parent.hole],holeCapacity=hole.area+hole.holeArea
    const strength=centering*scale*Math.sqrt(balance(holeCapacity,child.area))*Math.sqrt(parent.strength*child.strength)
    let aligned=0,correspondence=0
    const outlineEdges=(id:number)=>g.edges.flatMap((e,k)=>e.outlines.includes(circles[id].id)?[k]:[])
    const appearance=(id:number)=>{
      const ss=outlineEdges(id).flatMap(id=>edgePaint(g,id)),length=ss.reduce((s,x)=>s+x.length,0)
      const painted=ss.reduce((s,x)=>s+x.length*x.coating,0)
      return {density:length?painted/length:0,rgb:[0,1,2].map(k=>painted?ss.reduce((s,x)=>s+x.length*x.coating*pigmentRGB(x.amounts)[k],0)/painted:0)}
    }
    for(const id of child.ids){
      const point=circles[id].geom.center!,angle=Math.atan2(point.y-child.center.y,point.x-child.center.x)
      const targets=parent.ids.map(i=>{const p=circles[i].geom.center!,v=Math.atan2(p.y-parent.center.y,p.x-parent.center.x);return {id:i,delta:Math.abs(Math.atan2(Math.sin(angle-v),Math.cos(angle-v)))}}).sort((a,b)=>a.delta-b.delta),near=targets[0]
      aligned+=Math.cos(Math.PI*clamp(near.delta/(TAU/parent.ids.length)))**2/child.ids.length
      const aa=appearance(id),weights=targets.map(t=>Math.exp(-8*(t.delta/(TAU/parent.ids.length))**2)),sum=weights.reduce((s,x)=>s+x,0)
      // Blend the actual neighboring correspondences continuously. Picking
      // one arbitrarily at a tied angle would jump between different inks.
      correspondence+=targets.reduce((score,t,i)=>{const bb=appearance(t.id),similarity=Math.exp(-14*aa.rgb.reduce((s,x,k)=>s+((x-bb.rgb[k])/255)**2,0));return score+weights[i]/sum*Math.min(aa.density,bb.density)*similarity},0)/child.ids.length
    }
    couplings.push({parent:p,child:c,strength,aligned,color:correspondence})
  }
  // Each physical face contributes once. Relations modify its local result;
  // repeated envelopes or alternate parent schemes take the best, never sum.
  const rows=faceData.map(f=>{
    const related=cycles.map((c,i)=>({c,i})).filter(({c})=>f.ms.some(id=>c.ids.includes(id))),cycle=Math.max(0,...related.map(({c})=>c.strength)),enclosure=Math.max(0,...related.map(({c})=>c.enclosure*c.strength))
    const links=couplings.filter(x=>related.some(r=>r.i===x.parent||r.i===x.child)),hierarchy=Math.max(0,...links.map(x=>x.strength))
    const radial=stage>=6?Math.max(0,...links.map(x=>x.strength*x.aligned*x.color)):0
    const staggered=stage>=6?Math.max(0,...links.map(x=>x.strength*(1-x.aligned)*x.color)):0
    return {...f,cycle,enclosure,hierarchy,radial,staggered,e:f.e*(1+2.5*cycle+.5*enclosure+1.2*hierarchy+3*radial),y:f.y+4*cycle+2.5*enclosure+8*hierarchy+3*staggered}
  })
  const E=processing?rows.reduce((s,f)=>s+f.e,0):0,input=rows.reduce((s,f)=>s+f.e/f.y,0),Y=E>0?E/input:1
  return {kind,E,Y,load:a.load,eta:a.eta,ink:inkTotal(pigmentTotals(doc)),length:doc.shapes.reduce((s,x)=>s+(shapePaths(x)[0]?.total??0),0),
    pairs:pairs.length,cycles:cycles.length,couplings:couplings.length,workArea:faceData.reduce((s,f)=>s+f.weight,0),
    roles:{interweave:mean(pairs.map(p=>p.speed)),harmony:mean(pairs.map(p=>p.mix)),cycle:Math.max(0,...cycles.map(c=>c.strength)),enclosure:Math.max(0,...cycles.map(c=>c.enclosure*c.strength)),hierarchy:Math.max(0,...couplings.map(c=>c.strength))},
    nativeKind:a.kind,regions:g.regions.map(r=>({area:r.area,members:ins[r.id].length,holes:r.holes.length,holeArea:r.holeArea})),
    geometry:g,colors:doc.shapes.map(s=>(s.ink??[]).map(b=>({from:b.from,to:b.to,rgb:pigmentRGB(b.amounts)})))}
}

export function candidates(): CaseSpec[] {
  const base=(id:string,name:string,route:string,stage:number,budget:number,circles:CircleSpec[],note:string,recipe:InkId='fire',paint:CaseSpec['paint']='flat'):CaseSpec=>({id,name,route,stage,budget,circles,note,recipe,paint})
  return [
    base('lens-graze','两圆① 近切','交织',1,80,[{x:-.48,y:0,r:.49},{x:.48,y:0,r:.49}],'共有域太窄；细小交点不会免费提供大量加工能力。'),
    base('lens-wide','两圆② 调整间距','交织',1,80,[{x:-.27,y:0,r:.65},{x:.27,y:0,r:.65}],'扩大共有域，同时保留两侧独占域。'),
    base('lens-economy','两圆③ 偏向节墨','交织',1,80,[{x:-.42,y:0,r:.54},{x:.42,y:0,r:.54}],'减小重叠，改善原料利用率；并非所有指标都上升。'),
    base('lens-flat','调和① 全涂成品色','调和',2,120,[{x:-.3,y:0,r:.62},{x:.3,y:0,r:.62}],'与下一稿同几何、同墨量。','steam','flat'),
    base('lens-roles','调和② 两侧原色·交织处混色','调和',2,120,[{x:-.3,y:0,r:.62},{x:.3,y:0,r:.62}],'颜色对应真实的独占弧和交织弧，而非左右屏幕位置。','steam','roles'),
    base('cluster-triple','三圆① 三重共有中心','环列',3,220,orbit(3,.32,.57),'三个圆两两相交，中央仍被三重覆盖。'),
    base('cluster-hole','三圆② 打开中央孔域','环列',3,220,orbit(3,.50,.46),'同为三个圆、六个交点，获得真实孔域。'),
    base('flower-broken','六瓣① 留有断口','环列',3,220,orbit(6,.55,.38).map((c,i)=>i===0?{...c,x:.55*Math.cos(.64),y:.55*Math.sin(.64)}:c),'仍有交织域，但中央孔域未闭合；图元数量并没有少。'),
    base('flower-irregular','六瓣② 间距不均','环列',3,220,orbit(6,.55,.38).map((c,i)=>i===0?{...c,x:c.x-.13,y:c.y+.06}:c),'断续和不均衡会降低环列中的薄弱部分。'),
    base('flower-six','六瓣③ 调整到均衡花环','环列',3,220,orbit(6,.55,.38),'半径、间距和交织宽度共同优化。'),
    base('flower-bare','包络① 保留开放外缘','包络',4,300,orbit(6,.55,.38),'与下一稿同研究、同总墨量。'),
    base('flower-rim','包络② 围合外缘','包络',4,300,[...orbit(6,.55,.38),rim()],'外环只帮助已有工作域，不凭空增加加工面积。'),
    base('flower-many-rims','对照·额外堆三道外环','包络',4,300,[...orbit(6,.55,.38),rim(.94),rim(.96),rim(.98)],'多包络取最强一条，新增轮廓还分走墨水。'),
    base('double-start','复合① 只有外层','复合',5,400,[...orbit(6,.57,.38),rim(.98)],'预留孔域，但尚未利用内外层配合。'),
    base('double-small','复合② 内层占孔过满','复合',5,400,[...orbit(6,.57,.38),...orbit(6,.095,.0684,Math.PI/6),rim(.98)],'内层压缩了内外边界之间的余地；层数相同仍有优化空间。'),
    base('double-balanced','复合③ 重新调整内层','复合',5,400,[...orbit(6,.57,.38),...orbit(6,.075,.063,Math.PI/6),rim(.98)],'以真实孔域容量、内层面积与尺度共同限制复合收益。'),
    base('phase-aligned','界映① 内外对位','界映',6,400,[...orbit(6,.57,.38),...orbit(6,.075,.063),rim(.98)],'对位侧重加工速度；颜色须在对应边界相似。'),
    base('phase-between','界映② 旋转 15°','界映',6,400,[...orbit(6,.57,.38),...orbit(6,.075,.063,Math.PI/12),rim(.98)],'几何、墨量、研究相同，仅旋转内层。'),
    base('phase-staggered','界映③ 内外交错','界映',6,400,[...orbit(6,.57,.38),...orbit(6,.075,.063,Math.PI/6),rim(.98)],'交错侧重原料利用率，可按供料瓶颈选择。'),
    base('steam-flat','综合色① 全图同色','综合色',6,400,[...orbit(6,.57,.38),...orbit(6,.075,.063,Math.PI/6),rim(.98)],'同几何的全图混色对照。','steam','flat'),
    base('steam-roles','综合色② 边界分色','综合色',6,400,[...orbit(6,.57,.38),...orbit(6,.075,.063,Math.PI/6),rim(.98)],'同总墨量，外露弧交替原色，共有弧使用混色。','steam','roles'),
    base('branch-throughput','分支·八瓣吞吐型','分支',6,400,[...orbit(8,.5284090909090909,.4015909090909091),rim()],'与复合型同研究、同墨量；优先处理充足的原料。'),
    base('branch-economy','分支·双层节墨型','分支',6,400,[...orbit(6,.57,.38),...orbit(6,.075,.063,Math.PI/6),rim(.98)],'供料紧缺时优势明显，充足时仍受加工速度限制。'),
    base('control-stack','反例·近重合圆堆','反例',5,400,orbit(12,.025,.92),'轮廓多、共有覆盖密集，不构成高效环列。'),
    base('control-amplifier','类型对照·同心双环','反例',5,400,[rim(),rim(.65)],'没有交织域，应保留增幅阵类型。'),
    base('control-tangent','类型对照·相切双圆','反例',5,400,[{x:-.48,y:0,r:.48},{x:.48,y:0,r:.48}],'相切没有正面积共有域，不属于加工阵。'),
  ]
}
