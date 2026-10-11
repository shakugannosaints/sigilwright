/** Authored drafts and a fixed-cost physical paint allocator for the trial. */
import { evaluateProcessingMethods } from '../../src/core/ink/processing-methods'
import { shapePaths, pathPoint } from '../../src/core/ink/paths'
import { contains } from '../../src/core/geometry/work-domains'
import type { SigilDoc } from '../../src/core/sigil/types'
import type { InkId, InkAmounts } from '../../src/core/ink/types'
import { circle, leafRing, rawCurved, type CurveSpec } from './processing-curved'
import { flower, radialCuts, spiralFlower, crossedAxes, scaledNecklace, lens, lensInterior } from './processing-methods-cases'
import { nested, orbit, move, satellites } from './processing-combinations'
import { SPATIAL_CONTEXT, markedCoordinate } from './processing-spatial'

export const PIGMENT_BUDGET={fire:120,water:120,steam:160} as const
export type PaintMode='uniform'|'roles'|'bands'|'focused'
export interface PaintOptions { mode:PaintMode; phase?:number; innerPhase?:number; focus?:number; productShare?:number }
export interface SpatialCase {
  id:string;name:string;route:string;note:string;shapes:CurveSpec[];paint:PaintOptions
  step?:number;control?:boolean
}
const TAU=Math.PI*2,wrap=(x:number)=>(x%1+1)%1
const skeletons=new Map<string,{doc:SigilDoc;raw:ReturnType<typeof evaluateProcessingMethods>}>()

/** Exactly the same per-colour retained bill for every independent draft.
 * Costs are not manufactured by adding free RGB colour or phantom strokes. */
export function spatialDocument(spec:Pick<SpatialCase,'shapes'|'paint'>):SigilDoc{
  const key=JSON.stringify(spec.shapes)
  let cached=skeletons.get(key)
  if(!cached){const doc=rawCurved(spec);cached={doc,raw:evaluateProcessingMethods(doc,SPATIAL_CONTEXT,'steam')};skeletons.set(key,cached)}
  const {doc,raw}=cached,base=raw.base,os=base.outlineData
  if(spec.paint.mode==='uniform'){
    const lengths=doc.shapes.map(s=>shapePaths(s)[0]?.total??0),length=lengths.reduce((s,x)=>s+x,0)
    return {...doc,shapes:doc.shapes.map((s,i)=>({...s,ink:[{from:0,to:1,amounts:Object.fromEntries(Object.entries(PIGMENT_BUDGET).map(([color,amount])=>[color,amount*lengths[i]/length]))}]}))}
  }
  const cycles=base.evidence.cycles,closed=new Set(os.flatMap(o=>o.sources))
  const slots:{shape:number;from:number;to:number;length:number;color:InkId;weight:number}[]=[]
  for(let index=0;index<doc.shapes.length;index++){
    const shape=doc.shapes[index],owner=os.findIndex(o=>o.sources.includes(shape.id)),o=os[owner]
    const family=cycles.filter(c=>c.ids.includes(owner)).sort((a,b)=>b.extent-a.extent)[0]
    const center=family?.center??{x:0,y:0},angle=o?Math.atan2(o.center.y-center.y,o.center.x-center.x):0
    const order=family?[...family.ids].sort((a,b)=>wrap(Math.atan2(os[a].center.y-center.y,os[a].center.x-center.x)/TAU)-wrap(Math.atan2(os[b].center.y-center.y,os[b].center.x-center.x)/TAU)).indexOf(owner):Math.floor(wrap(angle/TAU)*6+1e-7)
    const small=family?cycles.some(c=>c!==family&&c.extent>family.extent*1.5):o?.radius<.15
    const phase=(spec.paint.phase??0)+(small?spec.paint.innerPhase??0:0)
    const coordinate=o?markedCoordinate(o,angle):null
    const partners=base.evidence.pairs.filter(p=>p.i===owner||p.j===owner).map(p=>p.i===owner?p.j:p.i)
    for(const path of shapePaths(shape)){
      // Split at real path pieces and a finite paint grid. Native evaluation
      // independently clips those paid intervals against the actual edges.
      const n=Math.max(1,Math.ceil(path.length/.04))
      for(let k=0;k<n;k++){
        const p=pathPoint(path,(k+.5)/n),length=path.length/n
        const shared=partners.some(j=>contains(os[j],p)),t=coordinate?.at(p)??(path.offset+(k+.5)/n*path.length)/path.total
        const inkPhase=wrap(t-phase),second=spec.paint.mode==='bands'||spec.paint.mode==='focused'?inkPhase>=.5:order%2===1
        let color:InkId=shared||!partners.length?'steam':second?'water':'fire'
        if(spec.paint.productShare!==undefined&&partners.length){
          const near=wrap(t-phase),share=spec.paint.productShare
          color=near<share?'steam':(near-share)/(1-share)<.5?'fire':'water'
        }
        const weight=spec.paint.mode==='focused'?1+(spec.paint.focus??2)*(shared?1.4:partners.length?1:.1):1
        slots.push({shape:index,from:(path.offset+k/n*path.length)/path.total,to:(path.offset+(k+1)/n*path.length)/path.total,length,color,weight:closed.has(shape.id)?weight:.65*weight})
      }
    }
  }
  // A degenerate draft can have no exposed edge of one colour. Preserve the
  // comparison by placing that paid pigment on real existing path intervals.
  for(const color of Object.keys(PIGMENT_BUDGET) as (keyof typeof PIGMENT_BUDGET)[]){
    if(slots.some(s=>s.color===color))continue
    const available=slots.filter(s=>s.color==='steam'),chosen=available.filter((_,i)=>i%5===(color==='fire'?0:2))
    if(!chosen.length)throw Error('No physical paint allocation for '+color)
    for(const slot of chosen)slot.color=color
  }
  const totals=Object.fromEntries(Object.keys(PIGMENT_BUDGET).map(color=>{
    const xs=slots.filter(s=>s.color===color),length=xs.reduce((s,x)=>s+x.length,0),weighted=xs.reduce((s,x)=>s+x.length*x.weight,0)
    if(length/SPATIAL_CONTEXT.ink!.coverage>PIGMENT_BUDGET[color as keyof typeof PIGMENT_BUDGET]+1e-8)throw Error('Insufficient coverage budget for '+color)
    return [color,{length,weighted}]
  }))
  return {...doc,shapes:doc.shapes.map((s,index)=>({...s,ink:slots.filter(x=>x.shape===index).map(x=>{
    const color=x.color as keyof typeof PIGMENT_BUDGET,t=totals[color],floor=x.length/SPATIAL_CONTEXT.ink!.coverage
    const amount=floor+(PIGMENT_BUDGET[color]-t.length/SPATIAL_CONTEXT.ink!.coverage)*x.length*x.weight/t.weighted
    return {from:x.from,to:x.to,amounts:{[color]:amount} as InkAmounts}
  })}))}
}

export function circleRoute(n=8,ratio=.72,inside=.65,phase=0,cuts=true,insets=true){
  let shapes=nested(n,6,'circle',inside,phase,.7,ratio)
  shapes[shapes.length-1]=circle(.95)
  if(insets){
    // Complete the adjacent-petal orbit. Taking the first N intersections in
    // world-coordinate order gave an arbitrary, visibly lopsided selection.
    const outer=shapes.slice(0,n)
    const inscribed=outer.map((a,i)=>{const b=outer[(i+1)%n],d=Math.hypot(a.p.cx-b.p.cx,a.p.cy-b.p.cy)
      return circle(Math.max(0,a.p.r-d/2),(a.p.cx+b.p.cx)/2,(a.p.cy+b.p.cy)/2)
    }).filter(s=>s.p.r>.012)
    shapes=[...shapes.slice(0,-1),...inscribed,shapes.at(-1)!]
  }
  return cuts?radialCuts(shapes,n,.95):shapes
}
export function leafRoute(n=6,bulge=.27,degree=45,cuts=true,inner=false,phase=Math.PI/n,length=.7){
  let shapes=[...orbit(n,.55,.3),...leafRing(n,.53,length,bulge,degree*Math.PI/180,phase),circle(.98)]
  if(inner){const r=evaluateProcessingMethods(rawCurved({shapes}),SPATIAL_CONTEXT,'steam'),c=r.base.evidence.cycles.sort((a,b)=>b.strength-a.strength)[0]
    if(c)shapes=[...shapes.slice(0,-1),...move(lensInterior(6,.62,.9),c.clearance/.37),shapes.at(-1)!]
  }
  return cuts?radialCuts(shapes,n,.95):shapes
}
export function compoundRoute(count=3,scale=.44,offset=.5,inner=.65){
  return [...Array.from({length:count},(_,i)=>{const a=TAU*i/count
    return move(nested(6,6,'circle',inner,0,.7,.67),scale,a,offset*Math.cos(a),offset*Math.sin(a))
  }).flat(),circle(.98)]
}
export function relayRoute(count=3,scale=.46,offset=.47,holes=true){
  const unit=[...lens(),circle(.37),...(holes?lensInterior(6,.62,1):[])]
  return [...Array.from({length:count},(_,i)=>{const a=TAU*i/count
    return move(unit,scale,a+Math.PI/2,offset*Math.cos(a),offset*Math.sin(a))
  }).flat(),circle(.98)]
}

export function spatialCases():SpatialCase[]{
  const rows:SpatialCase[]=[],add=(id:string,name:string,route:string,shapes:CurveSpec[],paint:PaintOptions,note:string,control=false)=>{
    rows.push({id,name,route,shapes,paint,note,step:rows.filter(r=>r.route===route&&!r.control).length+1,control})
  }
  const uniform:PaintOptions={mode:'uniform'},roles:PaintOptions={mode:'roles'},focus:PaintOptions={mode:'focused',phase:0,innerPhase:.5,focus:3}
  add('circle-start','六瓣初稿','圆花炼域',flower(6,.67,.98),uniform,'三色等浓混铺，六瓣交织。')
  add('circle-geometry','八间复合','圆花炼域',circleRoute(),uniform,'改变交叠比例，收紧外缘，加内切、分域与真实孔域内层。')
  add('circle-roles','外露与共有弧分色','圆花炼域',circleRoute(),roles,'几何完全相同；两种基础色放在外露弧，汽墨承接共有弧。')
  add('circle-bands','试移内层色带','圆花炼域',circleRoute(),focus,'保持每种墨用量，移动内层色带并重新分配浓淡；检查这次尝试是否值得。')
  add('circle-crowded','过度扩大的内层','圆花炼域',circleRoute(8,.72,1.4),focus,'内层越出真正的孔缘，破坏承载关系。',true)
  add('leaf-start','径向尖叶','旋叶编织',spiralFlower(6,.2,0,false),uniform,'没有共同旋向，先观察工作域。')
  add('leaf-geometry','旋叶间室','旋叶编织',spiralFlower(6,.32,Math.PI/4,true),uniform,'倾转叶片，调鼓度，收紧外接并贯通间室。')
  add('leaf-woven','圆叶交织','旋叶编织',leafRoute(),uniform,'第二族轮廓进入真实横交，尝试编织而不是重描。')
  add('leaf-roles','交织边界调和','旋叶编织',leafRoute(),roles,'同样几何与三色预算，改为外露基础色、共有调和色。')
  add('leaf-inner','孔内再构六瓣','旋叶编织',leafRoute(6,.27,45,true,true),roles,'保留边界调和的配色方法，先单独添加有限内层。')
  add('leaf-bands','分配旋叶色带','旋叶编织',leafRoute(6,.27,45,true,true),focus,'加有限内层，比较同相与配方反相的用途。')
  add('leaf-stacked','继续增加叶瓣','旋叶编织',spiralFlower(12,.32,Math.PI/4,true),focus,'数量增加的对照，完整保留有效或无效结果。',true)
  add('compound-start','三枚独立花印','多心镶嵌',satellites(3,.4,.54,0,0,6),uniform,'各单元自行工作；共同包络尚不能证明多心复合。')
  add('compound-geometry','三心孔域组织','多心镶嵌',compoundRoute(),uniform,'每个单元由真实孔域承载内层；共同区域保留三孔。')
  add('compound-roles','各心边界分色','多心镶嵌',compoundRoute(),roles,'在各单元的共有／外露边界重新分配固定三色。')
  add('compound-bands','母域与内层对应','多心镶嵌',compoundRoute(),focus,'尝试对置色带，将速度与利用率分工。')
  add('compound-overlap','把三心挤到一起','多心镶嵌',compoundRoute(3,.44,.24),focus,'共有工作量归并，多孔组织可能消失。',true)
  add('relay-start','三间透镜','孔缘承接',relayRoute(3,.46,.47,false),uniform,'在真实透镜工作域中设置内切圆。')
  add('relay-geometry','孔缘承接六瓣','孔缘承接',relayRoute(),uniform,'内圆同时内切大域、外接内部工作轮廓。')
  add('relay-roles','沿承接边界调和','孔缘承接',relayRoute(),roles,'相同几何，按共有／外露边界配色。')
  add('relay-bands','孔缘对置色带','孔缘承接',relayRoute(),focus,'同样成本下改变边界色带相位和浓淡。')
  add('axis-control','三轴九叶','其他路线',crossedAxes(.2),roles,'共轴规则真实成立，检查局部方法是否足以支撑成熟路线。',true)
  add('scale-control','六向缩比','其他路线',scaledNecklace(6,.76),roles,'缩比与导引真实成立，不隐去表现偏弱的路线。',true)
  return rows
}
