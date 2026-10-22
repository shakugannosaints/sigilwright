/** Isolated incremental geometry study. Scores are explicit experimental points. */
import {resolveCurves,curveDistance,point,svgCurve,within,TAU,dist,mod} from './ley-structure-geometry.mjs'
export {resolveCurves,curveDistance,point,svgCurve,TAU,dist,mod}
export const POLICY={base:100,ink:2,tolerance:1e-6,tangentSingle:12,tangentPair:32,tangentCapacity:2,tracePerMember:4,traceCap:3,orbitPerLayer:12,orbitCap:3,radialPerLayer:12,crossTwo:16,crossThree:28,minCrossAngle:Math.PI/12}
export const clone=x=>JSON.parse(JSON.stringify(x))
export const polar=(c,r,a)=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)})
const cross=(a,b)=>a.x*b.y-a.y*b.x
const angleOf=(c,p)=>c.type==='line'?c.angle+Math.PI/2:Math.atan2(p.y-c.y,p.x-c.x)+Math.PI/2
const supportKey=c=>c.type==='line'?'l:'+c.angle.toFixed(7)+':'+c.c.toFixed(7):'c:'+c.x.toFixed(7)+':'+c.y.toFixed(7)+':'+c.r.toFixed(7)
function parameter(c,p){const v=c.type==='line'?-Math.sin(c.angle)*p.x+Math.cos(c.angle)*p.y:mod(Math.atan2(p.y-c.y,p.x-c.x));return c.type==='circle'&&!c.closed&&v<c.lo-1e-8?v+TAU:v}
function insideStroke(c,p,margin=0){if(curveDistance(c,p)>POLICY.tolerance)return false;if(c.closed)return true;const t=parameter(c,p),scale=c.type==='circle'?c.r:1;return(t-c.lo)*scale>=margin-1e-7&&(c.hi-t)*scale>=margin-1e-7}
export function segmentThrough(a,b,padding=.15){const d=dist(a,b),u={x:(b.x-a.x)/d,y:(b.y-a.y)/d};return{type:'segment',a:{x:a.x-padding*u.x,y:a.y-padding*u.y},b:{x:b.x+padding*u.x,y:b.y+padding*u.y}}}
export function tangentStroke(a,b,side,padding=.15){const d=dist(a,b),phi=Math.atan2(b.y-a.y,b.x-a.x),angle=phi+side*Math.asin(b.r/d),t=Math.sqrt(d*d-b.r*b.r),p=polar(a,t,angle);return segmentThrough(a,p,padding)}
export function arc(c,r,start,sweep){if(sweep<=0||sweep>4*Math.atan(.85)+1e-10)throw new Error('Finite arc exceeds the shared bulge limit of 0.85');return{type:'arc',a:polar(c,r,start),b:polar(c,r,start+sweep),bulge:Math.tan(sweep/4)}}
function bestTangents(groups,n){
  let best={value:0,chosen:[]};const use=Array(n).fill(0),remaining=Array(groups.length+1).fill(0)
  for(let i=groups.length-1;i>=0;i--)remaining[i]=remaining[i+1]+groups[i].value
  const visit=(i,value,chosen)=>{if(value+remaining[i]<best.value-1e-9)return;if(i===groups.length){if(value>best.value)best={value,chosen:[...chosen]};return}const g=groups[i];if(g.nodes.every(k=>use[k]<POLICY.tangentCapacity)){g.nodes.forEach(k=>use[k]++);visit(i+1,value+g.value,[...chosen,g]);g.nodes.forEach(k=>use[k]--)}visit(i+1,value,chosen)}
  visit(0,0,[]);return best
}
export function analyze(nodes,raw){
  const curves=resolveCurves({sites:nodes,curves:raw}).map(c=>({...c,key:supportKey(c),path:svgCurve(c)})),facts=[],tangents=[]
  const add=(type,id,value,ns,cs,label,marks=[])=>{const f={type,id,value,nodes:[...new Set(ns)],curves:[...new Set(cs)],label,marks};facts.push(f);return f}
  const members=curves.map(c=>nodes.map((p,i)=>insideStroke(c,p)?i:-1).filter(i=>i>=0)),traces=curves.map((c,i)=>members[i].length>=2?i:-1).filter(i=>i>=0)
  for(const i of traces)add('trace','trace:'+curves[i].key,POLICY.tracePerMember*(Math.min(POLICY.traceCap,members[i].length)-1),members[i],[i],'贯位轨迹 · '+members[i].map(k=>nodes[k].label).join('、'))
  for(let a=0;a<nodes.length;a++)for(let b=0;b<nodes.length;b++)if(a!==b){
    const aa=nodes[a],bb=nodes[b],hits=[]
    for(let i=0;i<curves.length;i++){
      const c=curves[i];if(c.type!=='line'||!insideStroke(c,aa,aa.r))continue
      const nx=Math.cos(c.angle),ny=Math.sin(c.angle),signed=nx*bb.x+ny*bb.y-c.c,q={x:bb.x-signed*nx,y:bb.y-signed*ny}
      if(Math.abs(Math.abs(signed)-bb.r)>POLICY.tolerance||!insideStroke(c,q,bb.r*.45))continue
      const side=Math.sign(cross({x:bb.x-aa.x,y:bb.y-aa.y},{x:q.x-aa.x,y:q.y-aa.y}));hits.push({i,side,q})
    }
    if(hits.length){const both=new Set(hits.map(h=>h.side)).size>=2;tangents.push({type:'tangent',id:'tangent:'+a+'/'+b,value:both?POLICY.tangentPair:POLICY.tangentSingle,nodes:[a,b],curves:hits.map(h=>h.i),label:(both?'成对贯切':'贯心相切')+' · '+aa.label+' → '+bb.label,marks:hits.map(h=>({type:'tangent',point:h.q,centre:{x:bb.x,y:bb.y}}))})}
  }
  const chosen=bestTangents(tangents,nodes.length);facts.push(...chosen.chosen)
  for(let f=0;f<nodes.length;f++){
    const centre=nodes[f],rings=traces.filter(i=>curves[i].type==='circle'&&dist(curves[i],centre)<POLICY.tolerance).sort((a,b)=>curves[a].r-curves[b].r),spaced=[]
    for(const i of rings)if(!spaced.length||curves[i].r-curves[spaced.at(-1)].r>=2*centre.r-1e-7)spaced.push(i)
    if(spaced.length<2)continue
    add('orbit','orbit:'+f,POLICY.orbitPerLayer*(Math.min(POLICY.orbitCap,spaced.length)-1),[f,...spaced.flatMap(i=>members[i])],spaced,'共心弧轨 · '+centre.label+' / '+spaced.length+' 层',[{type:'centre',point:centre}])
    for(let i=0;i<curves.length;i++){
      const c=curves[i];if(c.type!=='line'||!insideStroke(c,centre,centre.r))continue
      for(const side of [-1,1]){
        const slots=spaced.flatMap(ring=>members[ring].filter(k=>insideStroke(c,nodes[k])&&side*((nodes[k].x-centre.x)*(-Math.sin(c.angle))+(nodes[k].y-centre.y)*Math.cos(c.angle))>1e-6).map(k=>({ring,k}))),layers=[...new Set(slots.map(v=>v.ring))]
        if(layers.length>=2)add('radial','radial:'+f+'/'+c.key+'/'+side,POLICY.radialPerLayer*(Math.min(3,layers.length)-1),[f,...slots.map(v=>v.k)],[i,...layers],'径向对位 · '+slots.map(v=>nodes[v.k].label).join('、'))
      }
    }
  }
  for(let n=0;n<nodes.length;n++){
    const p=nodes[n],through=traces.filter(i=>insideStroke(curves[i],p,p.r)),directions=[]
    // Exact maximum of up to three transverse directions; avoids curve-order dependence.
    const separated=(a,b)=>Math.abs(Math.sin(angleOf(curves[a],p)-angleOf(curves[b],p)))>=Math.sin(POLICY.minCrossAngle)-1e-7
    for(let a=0;a<through.length;a++)for(let b=a+1;b<through.length;b++)if(separated(through[a],through[b])){if(directions.length<2)directions.splice(0,directions.length,through[a],through[b]);for(let c=b+1;c<through.length;c++)if(separated(through[a],through[c])&&separated(through[b],through[c]))directions.splice(0,directions.length,through[a],through[b],through[c])}
    if(directions.length>=2)add('cross','cross:'+n,directions.length===2?POLICY.crossTwo:POLICY.crossThree,[n],directions,'交点承位 · '+p.label+' / '+directions.length+' 向',[{type:'cross',point:p}])
  }
  const length=curves.reduce((s,c)=>s+(c.hi-c.lo)*(c.type==='circle'?c.r:1),0),cost=POLICY.ink*length,total=facts.reduce((s,f)=>s+f.value,0),totals={}
  for(const f of facts)totals[f.type]=(totals[f.type]??0)+f.value
  return{score:POLICY.base+total-cost,gross:total,cost,length,curves,members,facts,totals,tangentChoices:tangents.length,tangentUsed:chosen.chosen.length}
}
export function shifted(raw,dx=.035,dy=.023){const c=clone(raw);if(c.type==='circle'){c.x+=dx;c.y+=dy}else{c.a.x+=dx;c.a.y+=dy;c.b.x+=dx;c.b.y+=dy}return c}
export function sequence(nodes,pool,ids){const states=[{ids:[],model:analyze(nodes,[]),delta:0,changes:[]}];for(const id of ids){const previous=states.at(-1),next=[...previous.ids,id],model=analyze(nodes,next.map(k=>pool.find(v=>v.id===k).curve)),before=new Map(previous.model.facts.map(f=>[f.id,f])),after=new Map(model.facts.map(f=>[f.id,f])),changes=[...new Set([...before.keys(),...after.keys()])].map(key=>({...after.get(key)??before.get(key),gone:!after.has(key),gain:(after.get(key)?.value??0)-(before.get(key)?.value??0)})).filter(f=>Math.abs(f.gain)>1e-9);states.push({ids:next,model,delta:model.score-previous.model.score,changes})}return states}
export function greedy(nodes,pool,limit){const ids=[],choices=[];let before=analyze(nodes,[]);for(let step=0;step<limit;step++){const rows=pool.filter(p=>!ids.includes(p.id)).map(p=>{const result=analyze(nodes,[...ids,p.id].map(id=>pool.find(v=>v.id===id).curve));return{id:p.id,score:result.score,delta:result.score-before.score,length:result.length}}).sort((a,b)=>b.score-a.score||a.length-b.length||a.id.localeCompare(b.id));if(!rows.length||rows[0].delta<=1e-8)break;ids.push(rows[0].id);choices.push(rows);before=analyze(nodes,ids.map(id=>pool.find(p=>p.id===id).curve))}return{ids,choices,states:sequence(nodes,pool,ids)}}
