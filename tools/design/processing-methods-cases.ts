import { circle, leaf, leafRing, rawCurved, paintCurved, domainGeometry, contains, type CurveSpec } from './processing-curved'
import { orbit, fit, petals, nested, satellites, move } from './processing-combinations'
import { evaluateMethods, type MethodId } from './processing-methods'
import type { InkId } from '../../src/core/ink/types'
import { inkTotal } from '../../src/core/ink/types'
import { shapePaths, pathPoint } from '../../src/core/ink/paths'
import { FUSIONS } from '../../src/core/sigil/types'

export interface MethodCase {
  id:string; name:string; route:string; shapes:CurveSpec[]; note:string
  recipe?:InkId; paint?:'flat'|'roles'; target?:MethodId; stage?:number
}
export const segment=(x1:number,y1:number,x2:number,y2:number):CurveSpec=>({prim:'segment',p:{x1,y1,x2,y2}})
export const lens=()=>[circle(.64,-.27),circle(.64,.27)]
export function lensInterior(n=6,ratio=.62,size=1) {return fit(petals(n,'circle',ratio),.37*size)}
export function flower(n=6,ratio=.67,envelope:number|null=null) {
  const body=fit(petals(n,'circle',ratio),.95)
  return envelope===null?body:[...body,circle(envelope)]
}
export function contactFlower(n=6,size=.34){
  const d=size/(1+Math.sin(Math.PI/n)),r=d*Math.sin(Math.PI/n)
  return orbit(n,d,r)
}
export function holeLens(n=4,r=.09,d=.19,irregular=false){
  return [...lens(),...Array.from({length:n},(_,i)=>{
    const a=2*Math.PI*i/n
    return circle(r*(irregular&&i===0?1.6:1),d*Math.cos(a)+(irregular&&i===1?.09:0),d*Math.sin(a))
  })]
}
export function axisLeaves(twist=0,guide=false,scaled=false){
  const body=Array.from({length:3},(_,i)=>{
    const scale=scaled?Math.pow(.76,i):1
    return leaf(-.38+i*.38,0,.88*scale,.16*scale,twist)
  }).flat()
  return [...body,...(guide?[segment(-.92,0,.88,0)]:[]),circle(.98)]
}
export function scaleCircles(guide=true,ratio=.76){
  return [...Array.from({length:3},(_,i)=>circle(.34*Math.pow(ratio,i),-.43+i*.39)),...(guide?[segment(-.8,0,.72,0)]:[]),circle(.98)]
}
export function radialCuts(shapes:CurveSpec[],n=6,length=.94,phase=0,curved=true){
  return [...shapes,...Array.from({length:n},(_,i)=>{const a=2*Math.PI*i/n+phase
    return curved?{prim:'arc' as const,p:{x1:0,y1:0,x2:length*Math.cos(a),y2:length*Math.sin(a),h:length*.08}}:segment(0,0,length*Math.cos(a),length*Math.sin(a))
  })]
}
export function insetWorkCircles(shapes:CurveSpec[],limit=8){
  // Insertion is an author's geometric calculation, not a scoring tag. An
  // analytic equal-circle lens has radius r-d/2 at its centre. Keep only a
  // candidate actually contained in all working-circle owners of that face.
  const d=rawCurved({shapes}),r=evaluateMethods(d),os=r.outlineData,result:CurveSpec[]=[]
  for(let i=0;i<os.length;i++)for(let j=i+1;j<os.length;j++){
    const a=os[i],b=os[j]
    if(!a.circle||!b.circle||Math.abs(a.radius-b.radius)>1e-7)continue
    const distance=Math.hypot(a.center.x-b.center.x,a.center.y-b.center.y),size=a.radius-distance/2
    if(size<=.012||size>=a.radius*.8)continue
    const x=(a.center.x+b.center.x)/2,y=(a.center.y+b.center.y)/2
    if(result.some(c=>Math.hypot(c.p.cx-x,c.p.cy-y)<1e-5))continue
    result.push(circle(size,x,y))
  }
  return [...shapes,...result.slice(0,limit)]
}
export function spiralFlower(n=6,bulge=.32,twist=Math.PI/4,cut=false){
  const body=fit(leafRing(n,.51,.95,bulge,twist),.95),frame=[...body,circle(.95)]
  return cut?radialCuts(frame,n,.95):frame
}
export function crossedAxes(bulge=.16){
  const row=Array.from({length:3},(_,i)=>leaf(-.38+i*.38,0,.88,bulge,0)).flat()
  return [...fit(Array.from({length:3},(_,i)=>move(row,1,i*Math.PI/3)).flat(),.95),circle(.98)]
}
export function scaledNecklace(n=6,ratio=.76){
  const local=scaleCircles(true,ratio).slice(0,-1)
  return [...fit(Array.from({length:n},(_,i)=>move(local,.45,i*2*Math.PI/n,.55*Math.cos(i*2*Math.PI/n),.55*Math.sin(i*2*Math.PI/n))).flat(),.95),circle(.98)]
}
export function methodCases():MethodCase[]{
  const r:MethodCase[]=[],add=(id:string,name:string,route:string,shapes:CurveSpec[],note:string,target?:MethodId,recipe:InkId='fire',paint:'flat'|'roles'='flat')=>r.push({id,name,route,shapes,note,target,recipe,paint})
  const rim=[circle(.98)]
  add('lens-base','双圆工作域','内切与承接',[...lens(),...rim],'原有交织作为起点。')
  add('lens-near','留隙内圆','内切与承接',[...lens(),circle(.32),...rim],'形成环域，但尚未与工作边界相切。')
  add('lens-incircle','真正内切','内切与承接',[...lens(),circle(.37),...rim],'两段独立工作边界都与中圆接触。','incircle')
  add('lens-inner-loose','中圆内的六瓣','内切与承接',[...lens(),circle(.37),...lensInterior(6,.62,.86),...rim],'已有内部环列，但极点仍未承接中圆。')
  add('lens-relay','同界承接六瓣','内切与承接',[...lens(),circle(.37),...lensInterior(),...rim],'同一中圆内切双圆域，并外接六瓣轮廓。','relay')
  add('circum-loose','宽松外缘','外接与分域',flower(6,.67,.98),'外缘围住花阵，还没有承接极点。')
  add('circum-tight','外缘承接极点','外接与分域',flower(6,.67,.95),'六个真实极点落在共同外缘上。','circum')
  add('partition-dangling','悬空六笔','外接与分域',radialCuts(flower(6,.67,.95),6,.045),'笔画只在中央空白域，不能领取工作分域。')
  add('partition-full','贯通六间室','外接与分域',radialCuts(flower(6,.67,.95),6,.95),'延长笔画，贯通实际工作域；形成有序分域。','partition')
  add('partition-core','直辐类型对照','外接与分域',radialCuts(flower(6,.67,.95),6,.95,0,false),'直辐与圆确实构成原有阵核，因而仍判为生成阵；不以试验阵律覆盖类型。')
  add('tangent-open','留隙闭切稿','闭切与环域',[...lens(),...contactFlower(3,.34).map(s=>({...s,p:{...s.p,r:s.p.r*.91}})),...rim],'三枚内圆间留有缝隙，接触链未闭合。')
  add('tangent-closed','三圆闭切印','闭切与环域',[...lens(),...contactFlower(3,.34),...rim],'三处解析圆接触封出真实中央间室。','closed-tangent')
  add('annulus-tiny','小孔域','闭切与环域',[...lens(),circle(.06),...rim],'孔域真实存在，但参与量很小。')
  add('annulus-balanced','均衡环域','闭切与环域',[...lens(),circle(.26),...rim],'增大孔域，改善工作环域的宽度比例。','annulus')
  add('annulus-off','偏心环域','闭切与环域',[...lens(),circle(.26,.1),...rim],'相同圆半径；偏心削弱环域组织。')
  add('smooth-base','尖接弧叶','平滑与旋纹',[...leafRing(6,.51,.95,.2,Math.PI/4),...rim],'叶形环列保留尖接边界。')
  add('smooth-round','圆润旋叶','平滑与旋纹',[...leafRing(6,.51,.95,.32,Math.PI/4),...rim],'改变鼓度，同时观察旋纹与真实边界平顺程度。','spiral')
  add('smooth-insets','叶间圆润工作域','平滑与旋纹',insetWorkCircles(flower(6,.67,.95),6),'在六个工作间室作内切圆，让内切、平滑与环域共存。','smooth')
  add('spiral-radial','径向长叶','平滑与旋纹',[...leafRing(6,.51,.95,.32,0),...rim],'长轴朝向孔心，尚未形成共同旋向。')
  add('spiral-counter','反向旋叶','平滑与旋纹',[...leafRing(6,.51,.95,.32,-Math.PI/4),...rim],'反向旋纹与正向旋纹都可以成立。','spiral')
  add('point-uneven','不等角共点','共点与多孔',[circle(.46,.46),circle(.46,.46*Math.cos(1.7),.46*Math.sin(1.7)),circle(.46,.46*Math.cos(3.8),.46*Math.sin(3.8)),...rim],'三圆都经过中心，但支持线的夹角不均衡。')
  add('point-equal','等角三圆印','共点与多孔',[...orbit(3,.46,.46),...rim],'中心有三条等角独立支持线。','equiangular')
  add('holes-scattered','散乱四孔','共点与多孔',holeLens(4,.09,.19,true),'四孔大小与位置不一致。')
  add('holes-four','四孔围合','共点与多孔',holeLens(),'四个真实孔域在同一工作域中规则分布。','multi-hole')
  add('holes-six','六孔围合','共点与多孔',holeLens(6,.075,.23),'不同孔数与尺度需要重新安排实际间距。','multi-hole')
  add('axis-tilted','倾斜三叶列','轴列与缩比',axisLeaves(Math.PI/4),'三个工作轮廓共线，长轴没有与共同轴配合。')
  add('axis-aligned','共轴三叶列','轴列与缩比',axisLeaves(),'调整长轴，形成贯穿法阵的有序叶列。','coaxial')
  add('scaled-no-guide','缩比三圆','轴列与缩比',scaleCircles(false),'大小递减，还缺真实导引笔画。')
  add('scaled-guided','沿笔缩比','轴列与缩比',scaleCircles(),'导引笔画实际穿过三个相似圆域的中心。','scaled')
  add('combo-flower','六瓣基底','复合花印',flower(6,.67,.98),'共同基底，逐步添加不同方法。')
  add('combo-frame','收紧外缘','复合花印',flower(6,.67,.95),'启用极点外接。','circum')
  add('combo-insets','六间内切印','复合花印',insetWorkCircles(flower(6,.67,.95),6),'局部内切与平滑闭合改变六个实际工作域。','incircle')
  add('combo-rooms','贯通六间印','复合花印',radialCuts(insetWorkCircles(flower(6,.67,.95),6),6,.95),'增加真正分域，检查同图中不同方法是否协作。','partition')
  add('combo-palette','边界调和花印','复合花印',radialCuts(insetWorkCircles(flower(6,.67,.95),6),6,.95),'汽墨配方：墨迹仍按原生共有／外露边界着色。',undefined,'steam','roles')
  add('leaf-frame','旋叶极点外接','复杂组合',spiralFlower(),'旋纹与外接同时组织整张法阵。')
  add('leaf-rooms','旋叶贯通分域','复杂组合',spiralFlower(6,.32,Math.PI/4,true),'旋纹、外接与弧笔分域共存。')
  add('axes-three','三轴九叶印','复杂组合',crossedAxes(),'三个方向的共轴列阵在一张阵图内交织。')
  add('necklace-six','六向缩比环列','复杂组合',scaledNecklace(),'把真实缩比列阵与环形整体组织结合。')
  add('eight-insets','八瓣局部内切','复杂组合',insetWorkCircles(flower(8,.76,.95),8),'前轮八瓣家族也可以用新方法继续改图。')
  add('eight-rooms','八瓣贯通复合','复杂组合',radialCuts(insetWorkCircles(flower(8,.76,.95),8),8,.95),'外接、内切与分域共同作用，检查是否又集中在八瓣。')
  add('old-double-eight','原双层八瓣','横向比较',nested(8,8,'circle',.65),'前轮成熟方案保留为对照。')
  add('new-relay','大域承接印','横向比较',[...lens(),circle(.37),...lensInterior(),...rim],'以大工作域的边界承接为主体。')
  add('new-multi','六孔围合印','横向比较',holeLens(6,.075,.23),'以多孔空间组织为主体。')
  add('new-axis','共轴叶印','横向比较',axisLeaves(),'以定向工作域列阵为主体。')
  add('new-composite','六间复合花印','横向比较',radialCuts(insetWorkCircles(flower(6,.67,.95),6),6,.95),'以外接、局部内切与贯通分域为主体。')
  add('new-cluster','三心花印','横向比较',satellites(3,.44,.5,0,6,6),'前轮多中心构图，继续保留弱收益结果。')
  return r
}
export function methodDocument(c:MethodCase,budget=400){
  const doc=rawCurved(c)
  // Retain physical item identity between progressive drafts for native bills.
  const stable={...doc,shapes:doc.shapes.map((s,i)=>({...s,id:s.prim==='circle'&&Math.hypot(s.p.cx,s.p.cy)<1e-8&&s.p.r>=.94?'envelope':'method-'+i}))}
  const recipe=c.recipe??'fire',painted=paintCurved(stable,budget,recipe,c.paint??'flat'),pair=FUSIONS[recipe as keyof typeof FUSIONS]
  if(c.paint!=='roles'||!pair)return painted
  const {os,inside}=domainGeometry(stable)
  const proper=os.map((_,i)=>os.flatMap((_,j)=>j!==i&&inside.some(ms=>ms.includes(i)&&ms.includes(j))&&inside.some(ms=>ms.includes(i)&&!ms.includes(j))&&inside.some(ms=>ms.includes(j)&&!ms.includes(i))?[j]:[]))
  const order=os.map((o,i)=>({i,first:Math.min(...o.sources.map(id=>stable.shapes.findIndex(s=>s.id===id)))})).sort((a,b)=>a.first-b.first).map(x=>x.i)
  return {...painted,shapes:painted.shapes.map(s=>{
    const owner=os.findIndex(o=>o.sources.includes(s.id)),paths=shapePaths(s)
    return {...s,ink:s.ink?.map(b=>{
      const position=(b.from+b.to)/2*paths[0].total,path=paths.find(p=>position>=p.offset-1e-8&&position<=p.offset+p.length+1e-8)!
      const p=pathPoint(path,(position-path.offset)/path.length),shared=owner>=0&&proper[owner].some(j=>contains(os[j],p))
      const color:InkId=owner>=0&&proper[owner].length?(shared?recipe:pair[order.indexOf(owner)%2]):recipe
      return {...b,amounts:{[color]:inkTotal(b.amounts)}}
    })}
  })}
}
