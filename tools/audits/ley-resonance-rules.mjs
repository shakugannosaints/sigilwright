/** Isolated temporal-mechanics workbench. Equal whole-array energy ports;
 * assumptions are deliberately separate from the game's steady economy. */
import {resolveCurves,curveDistance,point,svgCurve,TAU,dist,constraints} from './ley-structure-geometry.mjs'
export const RULES={short:.14,long:.42,shortWidth:.07,longWidth:.10,clearance:.04,capacityDensity:8,inkCost:.012,capacityCost:.006,fieldCost:.04,partitionCost:.012,leak:.025,centreWidth:.25,coreRadius:.12}
export const SCENES=[
  {id:'seven-steady',name:'七阵 · 稳定输入',n:7,period:4,duty:1,phases:1},
  {id:'seven-pulse',name:'七阵 · 同相脉冲',n:7,period:4,duty:.25,phases:1},
  {id:'twenty-steady',name:'二十阵 · 稳定输入',n:20,period:8,duty:1,phases:2},
  {id:'twenty-pulse',name:'二十阵 · 同相脉冲',n:20,period:8,duty:.25,phases:1},
  {id:'twenty-dual',name:'二十阵 · 两相交替',n:20,period:8,duty:.25,phases:2},
  {id:'twenty-triple',name:'二十阵 · 三相交替',n:20,period:6,duty:.25,phases:3},
]
export const FAMILIES={direct:'径向直送',ring:'闭环蓄能',cells:'分区蓄能',open:'开弧直送'}
const clamp=x=>Math.max(0,Math.min(1,x)),mod=x=>(x%TAU+TAU)%TAU
const length=c=>(c.hi-c.lo)*(c.type==='circle'?c.r:1)
const polar=(r,a,c={x:0,y:0})=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)})
const segment=(a,b)=>({type:'segment',a,b})
const copy=x=>JSON.parse(JSON.stringify(x))
const angle=(p,c)=>Math.atan2(p.y-c.y,p.x-c.x)
const extremePoints=(c,angles=[])=>{
  const ts=[c.lo,c.hi]
  if(c.type==='circle')for(const base of [0,Math.PI/2,Math.PI,3*Math.PI/2,Math.atan2(c.y,c.x),...angles])for(let k=-1;k<=2;k++){const t=mod(base)+k*TAU;if(t>c.lo&&t<c.hi)ts.push(t)}
  return ts.map(t=>point(c,t))
}

export function analyze(layout,params={}) {
  const rules={...RULES,...params},n=layout.sites.length,budget=constraints(n),r=budget.radius
  const centre=layout.kind==='direct'?{x:0,y:0}:layout.centre,k=layout.kind==='cells'?layout.cells:1,theta=layout.theta??0,gap=layout.gap??0
  if(![7,20].includes(n)||!['direct','ring','cells'].includes(layout.kind)||!Number.isInteger(k)||k<1||k>4||gap<0||gap>.5)return {legal:false,error:'parameters'}
  if(layout.order.length!==n||new Set(layout.order).size!==n||layout.order.some(i=>!Number.isInteger(i)||i<0||i>=n))return {legal:false,error:'facility-permutation'}
  if(layout.kind!=='direct'&&(!(layout.radius>0)||Math.hypot(centre.x,centre.y)+layout.radius>1+1e-8))return{legal:false,error:'boundary-outside'}
  if(layout.kind!=='direct'&&Math.hypot(centre.x,centre.y)+rules.coreRadius>layout.radius)return{legal:false,error:'field-misses-core'}
  let minGap=Infinity
  for(let i=0;i<n;i++) {
    const p=layout.sites[i]
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.hypot(p.x,p.y)+r>1+1e-8)return {legal:false,error:'footprint-outside'}
    if(dist(p,{x:0,y:0})<r+rules.coreRadius-1e-8)return {legal:false,error:'core-overlap'}
    if(layout.kind!=='direct'&&dist(p,centre)+r>layout.radius+1e-8)return{legal:false,error:'footprint-outside-field'}
    for(let j=0;j<i;j++){const d=dist(p,layout.sites[j])-2*r;minGap=Math.min(minGap,d);if(d< -1e-8)return{legal:false,error:'overlap'}}
  }
  const boundaries=[]
  if(layout.kind!=='direct') {
    if(gap<1e-8)boundaries.push({type:'circle',...centre,r:layout.radius})
    else {
      // Limited arcs form an open contour without a hidden closing segment.
      const count=6,span=TAU-gap
      for(let i=0;i<count;i++)boundaries.push({type:'arc',a:polar(layout.radius,theta+gap/2+span*i/count,centre),b:polar(layout.radius,theta+gap/2+span*(i+1)/count,centre),bulge:Math.tan(span/(4*count))})
    }
    if(k>1)for(let i=0;i<k;i++)boundaries.push(segment(centre,polar(layout.radius,theta+TAU*i/k,centre)))
  }
  const boundaryCurves=resolveCurves({sites:layout.sites,curves:boundaries}),nodeData=[],rawLeads=[]
  for(let i=0;i<n;i++) {
    const p=layout.sites[i],a=angle(p,centre),d=dist(p,centre),cell=Math.min(k-1,Math.floor(mod(a-theta)/TAU*k))
    if(k>1) {
      for(let j=0;j<k;j++){const wall=resolveCurves({sites:[],curves:[segment(centre,polar(layout.radius,theta+TAU*j/k,centre))]})[0];if(curveDistance(wall,p)<r-1e-8)return{legal:false,error:'partition-cuts-array'}}
    }
    const lead=layout.leads[i],from=layout.kind==='direct'?polar(d-r,a,centre):polar(d+r,a,centre),to=polar(layout.kind==='direct'?rules.coreRadius:layout.radius,a,centre)
    const raw={type:lead.bulge?'arc':'segment',a:from,b:to,...(lead.bulge?{bulge:lead.bulge}:{})}
    if(![0,.35,-.35].includes(lead.bulge)||!['short','long'].includes(lead.band))return{legal:false,error:'lead-type'}
    const c=resolveCurves({sites:[],curves:[raw]})[0];if(!c)return{legal:false,error:'degenerate-lead'}
    const extremes=extremePoints(c)
    if(extremes.some(p=>Math.hypot(p.x,p.y)>1+1e-8))return{legal:false,error:'lead-outside'}
    // Radial sector membership checked analytically against the two half planes.
    if(k>1){const lo=theta+TAU*cell/k,hi=lo+TAU/k;for(const p of extremePoints(c,[lo+Math.PI/2,lo-Math.PI/2,hi+Math.PI/2,hi-Math.PI/2])){const x=p.x-centre.x,y=p.y-centre.y;if(Math.cos(lo)*y-Math.sin(lo)*x< -1e-8||Math.cos(hi)*y-Math.sin(hi)*x>1e-8)return{legal:false,error:'lead-crosses-partition'}}}
    if(layout.kind!=='direct'&&extremePoints(c,c.type==='circle'?[Math.atan2(c.y-centre.y,c.x-centre.x)]:[]).some(p=>dist(p,centre)>layout.radius+1e-8))return{legal:false,error:'lead-leaves-field'}
    const blocked=layout.sites.some((q,j)=>j!==i&&curveDistance(c,q)<r-1e-8)
    const clearance=Math.min(...layout.sites.filter((_,j)=>j!==i).map(q=>dist(p,q)-2*r))
    const resonant=Math.exp(-(((length(c)-rules[lead.band])/rules[lead.band+'Width'])**2))
    const insulated=Math.sqrt(clamp(clearance/rules.clearance)),centred=layout.kind==='direct'?1:Math.exp(-((Math.hypot(centre.x,centre.y)/rules.centreWidth)**2))
    const contact=gap<1e-8||Math.min(mod(a-theta),mod(theta-a))>=gap/2-1e-8
    const gain=lead.enabled===false||blocked||!contact?0:resonant*insulated*centred
    if(lead.enabled!==false)rawLeads.push(raw)
    nodeData.push({cell,gain,resonant,insulated,blocked,contact,length:length(c),curve:{...c,path:svgCurve(c)},facility:layout.order[i]})
  }
  const normalized=resolveCurves({sites:[],curves:[...boundaries,...rawLeads,...(layout.idle??[])]}),totalLength=normalized.reduce((s,c)=>s+length(c),0)
  if(totalLength>budget.length+1e-8||normalized.length>budget.strokes)return{legal:false,error:'shared-budget',length:totalLength,strokes:normalized.length}
  if(normalized.some(c=>extremePoints(c).some(p=>Math.hypot(p.x,p.y)>1+1e-8)))return{legal:false,error:'idle-outside'}
  const capacity=Array.from({length:k},(_,cell)=>layout.kind==='direct'||gap>1e-8?0:Math.max(0,rules.capacityDensity*(layout.radius**2/k-nodeData.filter(d=>d.cell===cell).length*r*r)))
  const totalCapacity=capacity.reduce((a,b)=>a+b,0),transmission=Math.exp(-rules.inkCost*totalLength-rules.capacityCost*totalCapacity-(layout.kind==='direct'?0:rules.fieldCost+rules.partitionCost*(k-1)))
  return {legal:true,rules,n,radius:r,length:totalLength,strokes:normalized.length,capacity,totalCapacity,transmission,nodeData,boundaries:boundaryCurves.map(c=>({...c,path:svgCurve(c)})),idle:resolveCurves({sites:[],curves:layout.idle??[]}).map(c=>({...c,path:svgCurve(c)})),minGap,family:layout.kind==='direct'?'direct':gap>1e-8?'open':layout.kind,centroid:{x:layout.sites.reduce((s,p)=>s+p.x,0)/n,y:layout.sites.reduce((s,p)=>s+p.y,0)/n}}
}

export function pulseIntegral(t,dt,period,duty,offset=0) {
  if(duty===1)return dt
  let on=0,start=t-offset,end=t+dt-offset
  for(let j=Math.floor(start/period);j<=Math.floor(end/period);j++)on+=Math.max(0,Math.min(end,j*period+duty*period)-Math.max(start,j*period))
  return on/duty
}
export function compile(scene,{dt=.1,warmup=2,cycles=2}={}) {
  const steps=Math.round((warmup+cycles)*scene.period/dt),step=(warmup+cycles)*scene.period/steps,skip=Math.round(warmup*scene.period/step),input=[]
  for(let t=0;t<steps;t++)input.push(Array.from({length:scene.n},(_,i)=>pulseIntegral(t*step,step,scene.period,scene.duty,(i%scene.phases)/scene.phases*scene.period+(scene.jitter??0)*Math.sin(i*2.399)*scene.period)/scene.n))
  return {scene,dt:step,steps,skip,input,duration:(steps-skip)*step}
}

/** Finite storage supplies equal whole-array loads from pulsed ambient input.
 * Leads deliver reservoir/core energy to the arrays; conversion loss occurs
 * after a rated output port, so unused incoming overflow cannot pay for idle ink.
 * One fixed tuning per pool.
 * Untuned input can serve its own phase immediately; excess is spilled.
 * ledger: input + initialStored = served + spill + losses + finalStored. */
export function simulate(layout,compiled,{model=analyze(layout),trace=false,params={}}={}) {
  if(!model.legal)return {legal:false,error:model.error,score:-Infinity}
  const rules={...model.rules,...params},scene=compiled.scene,P=scene.phases,k=model.capacity.length,dt=compiled.dt,stores=Array(k).fill(0)
  const members=Array.from({length:k},()=>Array.from({length:P},()=>[]))
  model.nodeData.forEach((d,i)=>members[d.cell][d.facility%P].push(i))
  const demand=members.map(row=>row.map(ids=>ids.length/scene.n*dt)),tunes=Array.from({length:k},(_,j)=>(layout.tunes[j]??0)%P)
  const efficiencies=members.map(row=>row.map(ids=>ids.length?ids.reduce((s,i)=>s+model.nodeData[i].gain,0)/ids.length*model.transmission:0))
  const incoming=Array.from({length:k},()=>Array(P).fill(0)),series=[]
  const ledger={input:0,served:0,spill:0,loss:0,initialStored:0,finalStored:0},byPhase=Array(P).fill(0)
  let minService=1
  for(let t=0;t<compiled.steps;t++) {
    if(t===compiled.skip)ledger.initialStored=stores.reduce((a,b)=>a+b,0)
    for(const row of incoming)row.fill(0)
    let input=0,loss=0,served=0,spill=0
    model.nodeData.forEach(d=>{const raw=compiled.input[t][d.facility];input+=raw;incoming[d.cell][d.facility%P]+=raw})
    for(let cell=0;cell<k;cell++) {
      const leaked=stores[cell]*(1-Math.exp(-rules.leak*dt));stores[cell]-=leaked;loss+=leaked
      for(let p=0;p<P;p++) {
        let available=incoming[cell][p],need=demand[cell][p],got=Math.min(need,available);available-=got;need-=got
        if(p===tunes[cell]&&model.capacity[cell]>0) {
          const discharge=Math.min(need,stores[cell]);stores[cell]-=discharge;got+=discharge
          const stored=Math.min(available,Math.max(0,model.capacity[cell]-stores[cell]));stores[cell]+=stored;available-=stored
        }
        const delivered=got*efficiencies[cell][p];served+=delivered;loss+=got-delivered;spill+=available;if(t>=compiled.skip)byPhase[p]+=delivered
      }
    }
    if(t>=compiled.skip){ledger.input+=input;ledger.served+=served;ledger.spill+=spill;ledger.loss+=loss;minService=Math.min(minService,served/dt);if(trace)series.push({time:(t-compiled.skip)*dt,input:input/dt,served:served/dt,stored:stores.reduce((a,b)=>a+b,0),spill:spill/dt})}
  }
  ledger.finalStored=stores.reduce((a,b)=>a+b,0)
  const residual=ledger.input+ledger.initialStored-ledger.served-ledger.spill-ledger.loss-ledger.finalStored
  return {legal:true,score:ledger.served/compiled.duration,minService,ledger,residual,byPhase,series,capacity:model.totalCapacity,transmission:model.transmission}
}
export const clone=copy
