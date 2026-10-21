/** Frozen prototype laws, all at full strength. Independent of native drawing
 * internals, colours, blueprint names, and the seed-template family. */
import {TAU,RADIUS,EPS,dist,mod,angleGap,curveDistance,separatedCount} from './ley-diversity-geometry.mjs'
export const LAWS=[
  {id:'line',name:'共线',g:.45,m:.35,T:0,condition:'至少三处有效阵位穿心共线；支撑从第三处起计，最多三份。'},
  {id:'cross',name:'交汇',g:.15,m:.65,T:0,condition:'两条以上得到阵位支撑的轮廓穿心交汇，方向相隔至少15度；最多三份。'},
  {id:'spacing',name:'比例间距',g:.45,m:.30,T:.10,condition:'共线阵位的连续相邻间隔之比为黄金比或2，按合格比例结算。'},
  {id:'orbit',name:'共圆',g:.65,m:.40,T:.10,condition:'至少三处阵位中心落在同一个已绘圆周上。完整组版还要求完整等角排列。'},
  {id:'opposed',name:'对置',g:.20,m:.20,T:.10,condition:'阵位位置关于母阵中心或已绘外框中心成半周对应；不读取内部图案。'},
  {id:'rotation',name:'等角轮列',g:.65,m:.40,T:.25,condition:'至少三处阵位等距、等角成组，全部位于母阵或已绘完整圆框内。'},
  {id:'cycle',name:'闭切',g:1.05,m:.20,T:1.40,condition:'阵位圆形占位相切成环。完整组版须为不分叉的完整等角环。'},
  {id:'boundary',name:'边界相切',g:.25,m:.10,T:.80,condition:'阵位占位与不同边界相切。完整组版须处于未被切开的基本面，并由至少三个方向包围。'},
  {id:'solo',name:'独室',g:.20,m:.65,T:1.80,condition:'真实基本面只完整容纳一个有效阵位，至少两条不同边界；按面积利用率结算。'},
  {id:'room',name:'多阵共室',g:1.25,m:.10,T:.35,condition:'真实基本面完整容纳2至6处阵位；完整组版要求这些阵位形成等角组或等距直列。'},
  {id:'annulus',name:'环域',g:.45,m:.15,T:2.20,condition:'连续环域的内外完整圆边界同心，并容纳至少三处阵位；完整组版要求真实面恰有一孔、等角排列且环宽不超过四倍阵位半径。'},
  {id:'lens',name:'透镜围合',g:.35,m:1.60,T:.10,condition:'阵位占位完整处于两个相交圆的透镜内；完整组版要求所在基本面恰由这两条圆周围合。'},
  {id:'align',name:'层间对位',g:.25,m:1.65,T:.30,condition:'两组同心、同数量等角阵位按径向对齐；轨道半径比1.35至3；两组都取得加成。'},
  {id:'stagger',name:'层间错位',g:.50,m:.30,T:1.80,condition:'上述两层统一错开半步。与同一层对的径向对位互斥。'},
  {id:'shared',name:'共界',g:.30,m:.20,T:1.10,condition:'两个有完整入驻阵位的真实基本面共享正长度边界；按共界长度结算，点接触不算。'},
]
export const SCHEMES=[
  {id:'local',name:'A · 多阵律局部累加',description:'十五条关系分别结算；允许局部共圆、一般相切环、局部相切与相交轮廓组合。旧收益不再独立相乘。'},
  {id:'complete',name:'B · 完整组与实际区域',description:'同样十五条阵律；闭切、共圆、共室须满足完整组，围合与环域读取真实拓扑；仅作用于实际参与阵位。'},
  {id:'coverage',name:'C · 完整组加规模权重',description:'在B基础上，每条证明再乘 sqrt(实际参与阵位数/20)，检验鼓励大范围组织是否过度压制局部组合。'},
  {id:'balanced',name:'D · 完整组与收益再分配',description:'保留B的十五条判定。首轮发现双环同时取得多项倍率加成，故降低同向共线/对位权重，提高围合、共室、环域与错位的收益；独立完整重搜。',weights:{
    line:[.8,.15,.2],cross:[.15,.65,0],spacing:[.7,.15,.1],orbit:[.6,.35,.1],opposed:[.2,.15,.1],rotation:[.5,.3,.25],
    cycle:[1.2,.2,1.4],boundary:[.25,.15,1.2],solo:[.35,1.8,3],room:[2,.4,.7],annulus:[1,.8,5],
    lens:[.7,3.2,1],align:[.4,1,.4],stagger:[.7,.65,3],shared:[.5,.5,1.8],
  }},
]
const cap=x=>Math.max(0,Math.min(1,x))
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x))
const normalAngle=(c,p)=>c.type==='line'?c.angle:Math.atan2(p.y-c.y,p.x-c.x)
const regular=(sites,ids,c)=>{
  if(ids.length<3)return false
  const rs=ids.map(i=>dist(sites[i],c)),r=rs.reduce((s,x)=>s+x,0)/ids.length
  if(r<RADIUS||Math.max(...rs)-Math.min(...rs)>EPS)return false
  const as=ids.map(i=>mod(Math.atan2(sites[i].y-c.y,sites[i].x-c.x))).sort((a,b)=>a-b)
  return as.every((a,i)=>Math.abs((mod(as[(i+1)%as.length]-a)||TAU)-TAU/ids.length)*r<=EPS)
}
const equallySpaced=sites=>{
  if(sites.length===2)return true
  const a=sites[0],b=sites.at(-1),d=dist(a,b)
  if(d<RADIUS)return false
  const nx=(b.x-a.x)/d,ny=(b.y-a.y)/d
  if(sites.some(p=>Math.abs((p.x-a.x)*ny-(p.y-a.y)*nx)>EPS))return false
  const t=sites.map(p=>(p.x-a.x)*nx+(p.y-a.y)*ny).sort((x,y)=>x-y),gap=(t.at(-1)-t[0])/(t.length-1)
  return t.slice(1).every((x,i)=>Math.abs(x-t[i]-gap)<=EPS)
}

export function lawFacts(layout,geom) {
  const sites=layout.sites,n=sites.length,valid=geom.nodes.filter(p=>p.valid).map(p=>p.i),curves=geom.curves
  const proofs=[],groups=[],centres=[{x:0,y:0,frame:'mother',r:1}]
  for(const c of curves.filter(c=>c.type==='circle').sort((a,b)=>b.r-a.r||a.x-b.x||a.y-b.y))if(!centres.some(p=>dist(p,c)<EPS))centres.push({x:c.x,y:c.y,frame:c.id,r:c.r})
  const add=(law,members,strength=1,complete=true,reference=[])=>{
    members=[...new Set(members)].filter(i=>geom.valid[i])
    if(members.length&&strength>1e-10)proofs.push({law,members,strength:cap(strength),complete,reference})
  }
  for(const c of centres) {
    const buckets=[]
    for(const i of [...valid].sort((a,b)=>dist(sites[a],c)-dist(sites[b],c))) {
      const d=dist(sites[i],c)
      if(d<RADIUS||d+RADIUS>c.r+EPS)continue
      const b=buckets.at(-1)
      if(b&&d-b.r<=EPS)b.ids.push(i)
      else buckets.push({r:d,ids:[i]})
    }
    for(const b of buckets)if(regular(sites,b.ids,c)) {
      const angles=b.ids.map(i=>mod(Math.atan2(sites[i].y-c.y,sites[i].x-c.x))).sort((a,b)=>a-b)
      // Fit the common phase from all n-fold angles. The smallest raw angle
      // picks a different noisy member after a rigid rotation and is unstable.
      const n=b.ids.length,phase=mod(Math.atan2(angles.reduce((s,a)=>s+Math.sin(n*a),0),angles.reduce((s,a)=>s+Math.cos(n*a),0))/n)%(TAU/n)
      const group={members:b.ids,c:{x:c.x,y:c.y},r:b.ids.reduce((s,i)=>s+dist(sites[i],c),0)/b.ids.length,phase,frame:c.frame}
      if(!groups.some(g=>sameSet(g.members,b.ids)&&dist(g.c,c)<EPS))groups.push(group)
      add('rotation',b.ids,1,true,[c.frame])
    }
    for(const i of valid) {
      const p={x:2*c.x-sites[i].x,y:2*c.y-sites[i].y}
      const j=valid.find(j=>j!==i&&dist(sites[j],p)<=EPS)
      if(j!==undefined&&i<j&&dist(sites[i],c)+RADIUS<=c.r+EPS)add('opposed',[i,j],1,true,[c.frame])
    }
  }
  const supported=[]
  for(const c of curves) {
    const ids=valid.filter(i=>curveDistance(c,sites[i])<=EPS)
    if(ids.length<3)continue
    supported.push({c,ids})
    if(c.type==='line') {
      add('line',ids,Math.min(3,ids.length-2)/3,true,[c.id])
      const ts=ids.map(i=>-Math.sin(c.angle)*sites[i].x+Math.cos(c.angle)*sites[i].y).sort((a,b)=>a-b)
      const gaps=ts.slice(1).map((t,i)=>t-ts[i]);let hit=0
      for(let i=1;i<gaps.length;i++) {
        const ratio=Math.max(gaps[i]/gaps[i-1],gaps[i-1]/gaps[i])
        if([2,(1+Math.sqrt(5))/2].some(x=>Math.abs(ratio/x-1)<=.04))hit++
      }
      if(hit)add('spacing',ids,hit/Math.max(1,gaps.length-1),true,[c.id])
    } else add('orbit',ids,1,regular(sites,ids,c),[c.id])
  }
  for(const i of valid) {
    const cs=supported.filter(s=>s.ids.includes(i)),directions=separatedCount(cs.map(s=>normalAngle(s.c,sites[i])),Math.PI)
    if(directions>=2)add('cross',[i],Math.min(3,directions-1)/3,true,cs.map(s=>s.c.id))
    const node=geom.nodes[i]
    if(node.contacts)add('boundary',[i],Math.min(3,node.contacts)/3,!node.cut&&node.surrounded,node.tangents.map(t=>t.id))
  }
  const visited=new Set()
  for(const i of valid)if(!visited.has(i)) {
    const component=[i];visited.add(i)
    for(let k=0;k<component.length;k++)for(const j of geom.peers[component[k]])if(geom.valid[j]&&!visited.has(j)){visited.add(j);component.push(j)}
    const isClosed=component.length>=3&&component.every(j=>geom.peers[j].filter(k=>geom.valid[k]).length===2)
    const isRegular=isClosed&&groups.some(g=>sameSet(g.members,component))
    if(isClosed)add('cycle',component,1,isRegular)
    else for(const j of component) {
      const peers=geom.peers[j].filter(k=>geom.valid[k]);let inCycle=false
      for(let a=0;a<peers.length&&!inCycle;a++) {
        const reachable=new Set([j,peers[a]]),queue=[peers[a]]
        for(let k=0;k<queue.length;k++)for(const q of geom.peers[queue[k]])if(geom.valid[q]&&!reachable.has(q)){reachable.add(q);queue.push(q)}
        inCycle=peers.some((q,b)=>a!==b&&reachable.has(q))
      }
      if(inCycle)add('cycle',[j],1,false)
    }
  }
  for(const f of geom.faces) {
    const ids=f.occupants
    if(f.boundaries.length>=2&&ids.length===1) {
      const density=cap(2*Math.sqrt(Math.PI*RADIUS*RADIUS/Math.max(f.area,1e-12)))
      add('solo',ids,density,true,f.boundaries)
    }
    if(f.boundaries.length>=2&&ids.length>=2&&ids.length<=6) {
      const complete=groups.some(g=>sameSet(g.members,ids))||equallySpaced(ids.map(i=>sites[i]))
      add('room',ids,1,complete,f.boundaries)
    }
    if(ids.length>=3&&f.holes.length===1&&f.outer.edges.every(e=>e.curve.type==='circle')&&f.holes[0].edges.every(e=>e.curve.type==='circle')) {
      const outs=[...new Map(f.outer.edges.map(e=>[e.curve.id,e.curve])).values()],ins=[...new Map(f.holes[0].edges.map(e=>[e.curve.id,e.curve])).values()]
      if(outs.length===1&&ins.length===1&&dist(outs[0],ins[0])<=EPS) {
        const width=outs[0].r-ins[0].r,complete=width<=4*RADIUS+EPS&&regular(sites,ids,outs[0])
        add('annulus',ids,1,complete,[outs[0].id,ins[0].id])
      }
    }
  }
  // Local annulus can coexist with radial cutting: the stricter two schemes
  // deliberately require the actual one-hole face above.
  const round=[...curves.filter(c=>c.type==='circle'),{type:'circle',x:0,y:0,r:1,id:'mother'}]
  for(let a=0;a<round.length;a++)for(let b=a+1;b<round.length;b++) {
    const [inner,outer]=[round[a],round[b]].sort((x,y)=>x.r-y.r)
    if(dist(inner,outer)<=EPS&&outer.r-inner.r>=2*RADIUS-EPS) {
      const ids=valid.filter(i=>dist(sites[i],inner)>=inner.r+RADIUS-EPS&&dist(sites[i],outer)<=outer.r-RADIUS+EPS)
      if(ids.length>=3)add('annulus',ids,1,false,[inner.id,outer.id])
    }
    const x=round[a],y=round[b],d=dist(x,y)
    if(x.id==='mother'||y.id==='mother'||d<=Math.abs(x.r-y.r)+EPS||d>=x.r+y.r-EPS)continue
    const ids=valid.filter(i=>dist(sites[i],x)+RADIUS<=x.r+EPS&&dist(sites[i],y)+RADIUS<=y.r+EPS)
    for(const i of ids) {
      const node=geom.nodes[i],face=node.face===undefined?undefined:geom.faces[node.face]
      const complete=face&&face.boundaries.length===2&&face.boundaries.includes(x.id)&&face.boundaries.includes(y.id)
      add('lens',[i],1,!!complete,[x.id,y.id])
    }
  }
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++) {
    const [a,b]=[groups[i],groups[j]].sort((x,y)=>x.r-y.r),n=a.members.length
    if(n!==b.members.length||dist(a.c,b.c)>EPS||b.r/a.r<1.35||b.r/a.r>3||b.r-a.r<2*RADIUS-EPS)continue
    const step=TAU/n,phase=mod(b.phase-a.phase)%step,delta=Math.min(phase,step-phase)
    const ids=[...a.members,...b.members]
    if(delta*b.r<=EPS)add('align',ids,1,true,[a.frame,b.frame])
    if(Math.abs(delta-step/2)*b.r<=EPS)add('stagger',ids,1,true,[a.frame,b.frame])
  }
  const sharedPairs=new Map()
  for(const edge of geom.edges) {
    const x=geom.halves[edge.half].face,y=geom.halves[edge.half+1].face
    if(x===undefined||y===undefined||x===y)continue
    const a=geom.faces[x],b=geom.faces[y]
    if(!a.occupants.length||!b.occupants.length)continue
    const key=[x,y].sort((a,b)=>a-b).join('/'),old=sharedPairs.get(key)
    if(old){old.length+=edge.length;old.curves.add(edge.curve.id)}
    else sharedPairs.set(key,{a,b,length:edge.length,curves:new Set([edge.curve.id])})
  }
  for(const p of sharedPairs.values()) {
    const strength=cap(4*p.length/Math.max(p.a.perimeter,p.b.perimeter))
    add('shared',[...p.a.occupants,...p.b.occupants],strength,true,[...p.curves])
  }
  return {proofs,groups,supported:supported.map(s=>({id:s.c.id,members:s.ids}))}
}

export function settle(facts,geom,scheme) {
  const n=geom.nodes.length,values=Array.from({length:n},()=>Object.fromEntries(LAWS.map(l=>[l.id,0])))
  const selected=Array.from({length:n},()=>({}))
  for(const p of facts.proofs) {
    if(scheme!=='local'&&!p.complete)continue
    const q=p.strength*(scheme==='coverage'?Math.sqrt(p.members.length/n):1)
    for(const i of p.members)if(q>values[i][p.law]){values[i][p.law]=q;selected[i][p.law]=p}
  }
  const weights=SCHEMES.find(s=>s.id===scheme)?.weights
  const factors=values.map(row=>({gen:1+LAWS.reduce((s,l)=>s+(weights?.[l.id]?.[0]??l.g)*row[l.id],0),m:1+LAWS.reduce((s,l)=>s+(weights?.[l.id]?.[1]??l.m)*row[l.id],0),T:1+LAWS.reduce((s,l)=>s+(weights?.[l.id]?.[2]??l.T)*row[l.id],0)}))
  return {factors,values,selected}
}
