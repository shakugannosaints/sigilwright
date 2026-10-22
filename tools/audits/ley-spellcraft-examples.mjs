import {arc,tangentStroke,segmentThrough,polar,dist,resolveCurves,TAU} from './ley-spellcraft-rules.mjs'
const D=Math.PI/180,designs=['d22','d33','d44','d55','d66','d67']
const node=(x,y,i,r=.085)=>({x,y,r,id:'n'+i,label:String(i+1).padStart(2,'0'),design:designs[i%designs.length]})
const geometryKey=curve=>JSON.stringify(resolveCurves({sites:[],curves:[curve]}).map(c=>Object.fromEntries(['type','angle','c','x','y','r','lo','hi'].filter(k=>c[k]!==undefined).map(k=>[k,typeof c[k]==='number'?+c[k].toFixed(7):c[k]]))))
function builder(info,nodes){
  const pool=[],seen=new Map(),hand=[]
  const add=(id,curve,title,detail,story=false)=>{const key=geometryKey(curve);if(seen.has(key)){if(story)hand.push(seen.get(key));return seen.get(key)}seen.set(key,id);pool.push({id,curve,title,detail});if(story)hand.push(id);return id}
  const tangent=(a,b,side,story=false)=>add('t'+a+'-'+b+'-'+(side>0?'p':'m'),tangentStroke(nodes[a],nodes[b],side),'贯切 '+nodes[a].label+' → '+nodes[b].label+(side>0?' · 第一侧':' · 另一侧'),'直线贯穿 '+nodes[a].label+' 的中心，并与 '+nodes[b].label+' 的外缘相切。',story)
  const through=(a,b,story=false)=>add('l'+a+'-'+b,segmentThrough(nodes[a],nodes[b]),'贯位 '+nodes[a].label+' — '+nodes[b].label,'沿两座完整阵图的中心作直线，沿途的共轴阵图一并参与。',story)
  const finish=()=>{
    for(let a=0;a<nodes.length;a++)for(let b=a+1;b<nodes.length;b++)through(a,b)
    for(let a=0;a<nodes.length;a++)for(let b=0;b<nodes.length;b++)if(a!==b&&dist(nodes[a],nodes[b])>nodes[a].r+nodes[b].r){tangent(a,b,1);tangent(a,b,-1)}
    add('free-a',{type:'segment',a:{x:-.72,y:-.81},b:{x:.62,y:-.81}},'横向短线','独立笔画，按当前几何重新识别。')
    add('free-b',{type:'segment',a:{x:-.75,y:.73},b:{x:.45,y:.79}},'斜向短线','独立笔画，按当前几何重新识别。')
    return{...info,nodes,pool,hand,budget:hand.length}
  }
  return{add,tangent,through,finish}
}
function beams(){
  const ns=[node(-.44,0,0),node(.44,0,1),node(0,.44,2),node(0,-.44,3)],b=builder({id:'beams',title:'贯心与相切',subtitle:'从单线到成对的束',description:'四座阵图固定在十字的四端。每一笔由一座阵图的中心和另一座的外缘共同确定。',view:[-.78,-.78,1.56,1.56]},ns)
  for(const [a,c]of[[0,1],[1,0],[2,3],[3,2]])for(const side of[1,-1])b.tangent(a,c,side,true)
  return b.finish()
}
function orbits(){
  const focus={x:-.36,y:0},radii=[.27,.52,.77],angles=[-55*D,0,55*D],ns=[node(focus.x,focus.y,0,.075)]
  for(const r of radii)for(const a of angles){const p=polar(focus,r,a);ns.push(node(p.x,p.y,ns.length,.075))}
  const b=builder({id:'orbits',title:'共心弧轨与对位',subtitle:'开放的弧，也能形成层次',description:'一座阵图确定圆心，其余阵图预先位于三个半径与三个方向上。圆弧和射线逐笔显出这些对应。',view:[-.65,-.92,1.4,1.84]},ns)
  radii.forEach((r,i)=>b.add('o'+i,arc(focus,r,-80*D,160*D),'第 '+(i+1)+' 层共心弧轨','圆弧以 01 为圆心，并经过这一层三座阵图的中心。',true))
  for(let i=0;i<3;i++)b.through(0,7+i,true)
  return b.finish()
}
function junctions(){
  const r=.60,x=.30,h=Math.sqrt(r*r-x*x),left={x:-x,y:0},right={x,y:0},ns=[node(0,h,0),node(0,-h,1),node(-x-r,0,2),node(x+r,0,3)],b=builder({id:'junctions',title:'交点承位',subtitle:'一座阵图承接多条轨迹',description:'两条开放圆弧在上下两座阵图处相交，再用直线增加穿越方向。连续共圆弧按同一条轨迹处理。',view:[-1.14,-.86,2.28,1.72]},ns)
  b.add('jl0',arc(left,r,Math.PI/3-.20,Math.PI-(Math.PI/3-.20)),'左侧上弧','圆弧经过 01 与 03；在 03 处为连续下半弧留下接点。',true)
  b.add('jl1',arc(left,r,Math.PI,2*Math.PI/3+.20),'延续左侧下弧','同一圆的连续弧段延伸到 02，形成贯穿三座阵图的轨迹。',true)
  b.add('jr0',arc(right,r,-2*Math.PI/3-.20,2*Math.PI/3+.20),'右侧下弧','另一条圆弧经过 02 与 04，在 02 与左弧真实横交。',true)
  b.add('jr1',arc(right,r,0,2*Math.PI/3+.20),'延续右侧上弧','右弧继续经过 01，使上下两座阵图同时承担弧线交点。',true)
  b.through(0,1,true);b.through(2,3,true);b.through(2,0,true);b.through(3,1,true)
  return b.finish()
}
function combined(){
  const focus={x:-.35,y:0},target={x:.40,y:0},ns=[node(focus.x,focus.y,0,.075),node(target.x,target.y,1,.075)]
  for(const r of[.34,.64])for(const a of[55*D,-55*D]){const p=polar(focus,r,a);ns.push(node(p.x,p.y,ns.length,.075))}
  const b=builder({id:'combined',title:'弧轨与束印',subtitle:'同一笔承接几种关系',description:'六座阵图固定。贯切线、共心弧和径向线先后叠合，最后一弧同时接入两个已有交点。',view:[-.63,-.74,1.4,1.48]},ns)
  b.tangent(0,1,1,true);b.tangent(0,1,-1,true)
  b.add('co0',arc(focus,.34,-78*D,156*D),'内层弧轨','以 01 为圆心，穿过 03、04 两座阵图。',true)
  b.add('co1',arc(focus,.64,-78*D,156*D),'外层共心弧轨','增加第二个半径，穿过 05、06，并与内层弧形成共心关系。',true)
  b.through(0,4,true);b.through(0,5,true)
  const r=dist(target,ns[4]),a=Math.atan2(ns[4].y-target.y,ns[4].x-target.x),end=TAU-a
  b.add('bridge',arc(target,r,a-.17,end-a+.34),'穿过两个交点的回弧','圆弧以 02 为圆心，经过 05、06。两处已有交点都增加一个有效方向。',true)
  return b.finish()
}
export const EXAMPLES=[beams(),orbits(),junctions(),combined()]
