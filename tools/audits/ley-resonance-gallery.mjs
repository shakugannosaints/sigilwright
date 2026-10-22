import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {build} from 'vite'

const dir='docs/reviews/2026-10-22/ley-resonance'
const report=JSON.parse(gunzipSync(readFileSync(dir+'/search.json.gz'))),audit=JSON.parse(readFileSync(dir+'/audit.json','utf8'))
const data={...report,sourceHashes:undefined,audit}
// Bundle the exact audited rules into a self-contained file:// workbench.
const entry=resolve('tools/audits/ley-resonance-rules.mjs')
const built=await build({configFile:false,logLevel:'error',plugins:[{name:'resonance-display-exports',enforce:'pre',transform:(code,id)=>id.replaceAll('\\','/')===entry.replaceAll('\\','/')?{code:code+'\nexport {resolveCurves,svgCurve};',map:null}:null}],build:{write:false,minify:false,lib:{entry,name:'ResonanceLab',formats:['iife']}}})
const bundle=(Array.isArray(built)?built:[built]).flatMap(x=>x.output).filter(x=>x.type==='chunk').map(x=>x.code).join('\n')
const app=String.raw`
const {analyze,compile,simulate,clone,RULES,resolveCurves,svgCurve}=ResonanceLab;
const $=id=>document.getElementById(id),TAU=Math.PI*2,colors=['#8bd7d2','#edc181','#b8a1ed'];
const byId=new Map(data.candidates.map(c=>[c.id,c])),sceneOf=id=>data.scenes.find(s=>s.id===id),runOf=id=>data.runs.find(r=>r.scene===id);
const pct=n=>(100*n).toFixed(1)+'%',fmt=(n,d=3)=>Number.isFinite(n)?n.toFixed(d):'—',esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const family=g=>g.kind==='direct'?'径向直送':g.gap?'开弧直送':g.kind==='cells'?g.cells+' 区蓄能':'闭环蓄能';
const errors={'parameters':'构型参数超出范围','facility-permutation':'阵图身份重复','boundary-outside':'蓄能边界超出母阵','field-misses-core':'蓄能域需要包含母阵核心','footprint-outside':'阵图超出母阵','core-overlap':'阵图与母阵核心重叠','footprint-outside-field':'阵图超出蓄能域','overlap':'完整阵图占位重叠','partition-cuts-array':'分区线穿过完整阵图','lead-type':'线路类型超出范围','degenerate-lead':'连接长度为零','lead-outside':'连接线超出母阵','lead-crosses-partition':'连接线跨越分区','lead-leaves-field':'连接线超出蓄能域','shared-budget':'线长或笔画超过预算','idle-outside':'闲置线超出母阵'};
let scene='twenty-dual',layout=clone(byId.get(runOf(scene).winner).geometry),selected=0,model,result,compiled,drag=null,note='';
const polar=(r,a,c={x:0,y:0})=>({x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)});
const pathOf=raw=>resolveCurves({sites:[],curves:raw}).map(svgCurve);
function paths(g){
  const r=g.sites.length===7?.105:.075,c=g.kind==='direct'?{x:0,y:0}:g.centre,boundaries=[],leads=[];
  if(g.kind!=='direct'){
    if(!g.gap)boundaries.push({type:'circle',...c,r:g.radius});
    else for(let i=0;i<6;i++){const span=(TAU-g.gap)/6;boundaries.push({type:'arc',a:polar(g.radius,g.theta+g.gap/2+span*i,c),b:polar(g.radius,g.theta+g.gap/2+span*(i+1),c),bulge:Math.tan(span/4)});}
    if(g.kind==='cells')for(let i=0;i<g.cells;i++)boundaries.push({type:'segment',a:c,b:polar(g.radius,g.theta+TAU*i/g.cells,c)});
  }
  g.sites.forEach((p,i)=>{const a=Math.atan2(p.y-c.y,p.x-c.x),d=Math.hypot(p.x-c.x,p.y-c.y),from=polar(d+(g.kind==='direct'?-r:r),a,c),to=polar(g.kind==='direct'?RULES.coreRadius:g.radius,a,c),lead=g.leads[i];leads.push(pathOf([{type:lead.bulge?'arc':'segment',a:from,b:to,...(lead.bulge?{bulge:lead.bulge}:{})}]));});
  return {boundaries:pathOf(boundaries),leads,idle:pathOf(g.idle??[])};
}
function drawing(g,s,active=false,m=analyze(g)){
  const r=g.sites.length===7?.105:.075,p=paths(g),k=g.kind==='cells'?g.cells:1,c=g.centre;let fill='';
  if(g.kind!=='direct'&&!g.gap){
    if(k===1)fill='<circle class="pool" cx="'+c.x+'" cy="'+c.y+'" r="'+g.radius+'" fill="'+colors[(g.tunes[0]??0)%s.phases]+'"/>';
    else for(let j=0;j<k;j++){const a=polar(g.radius,g.theta+TAU*j/k,c),b=polar(g.radius,g.theta+TAU*(j+1)/k,c);fill+='<path class="pool" fill="'+colors[(g.tunes[j]??0)%s.phases]+'" d="M '+c.x+' '+c.y+' L '+a.x+' '+a.y+' A '+g.radius+' '+g.radius+' 0 0 1 '+b.x+' '+b.y+' Z"/>';}
  }
  return '<g transform="scale(1 -1)"><circle class="mother" r="1"/>'+fill+p.boundaries.map(d=>'<path class="boundary" d="'+d+'"/>').join('')+p.idle.map(d=>'<path class="idle" d="'+d+'"/>').join('')+p.leads.map((row,i)=>g.leads[i].enabled===false?'':row.map(d=>'<path class="lead '+(g.leads[i].band==='long'?'long':'')+(m.legal&&m.nodeData[i].gain<.2?' weak':'')+'" d="'+d+'"/>').join('')).join('')+'<circle class="core" r=".12"/><circle class="core-dot" r=".013"/>'+g.sites.map((v,i)=>{
    const phase=g.order[i]%s.phases,color=colors[phase];
    return '<g class="node'+(active?' movable':'')+(active&&selected===i?' selected':'')+'" data-index="'+i+'" transform="translate('+v.x+' '+v.y+')" style="--phase:'+color+'"><title>阵图 '+(g.order[i]+1)+' · '+String.fromCharCode(65+phase)+' 相</title><circle class="footprint" r="'+r+'"/><circle class="inner" r="'+r*.62+'"/><g transform="scale(1 -1)"><text class="phase-label" y=".018">'+String.fromCharCode(65+phase)+'</text></g></g>';
  }).join('')+'</g>';
}
function mini(g,s){return '<svg viewBox="-1.07 -1.07 2.14 2.14" role="img" aria-label="'+family(g)+'">'+drawing(g,s)+'</svg>';}
function card(g,s,title,score,sub='',id=''){
  return '<article class="card"'+(id?' data-candidate="'+id+'" tabindex="0" role="button" aria-label="试用'+family(g)+'"':'')+'><header><b>'+title+'</b><span>'+family(g)+'</span></header>'+mini(g,s)+'<div class="card-body"><strong>'+pct(score)+'</strong><span>有效服务</span><p>'+sub+'</p></div></article>';
}
function graph(series,key,max,color,height=130){
  const w=650,h=height,left=40,top=12,bottom=h-25,span=series.at(-1)?.time||1;
  const points=series.map(p=>(left+p.time/span*(w-left-15)).toFixed(2)+','+(bottom-p[key]/max*(bottom-top)).toFixed(2)).join(' ');
  const guides=[0,.5,1].map(v=>'<line x1="'+left+'" y1="'+(bottom-v*(bottom-top))+'" x2="'+(w-15)+'" y2="'+(bottom-v*(bottom-top))+'" stroke="#283b47"/><text x="31" y="'+(bottom-v*(bottom-top)+4)+'" text-anchor="end">'+fmt(v*max,1)+'</text>').join('');
  return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+(key==='stored'?'蓄能量时序':'输入与有效服务时序')+'">'+guides+'<polyline points="'+points+'" fill="none" stroke="'+color+'" stroke-width="1.8"/>'+(key==='served'?'<polyline points="'+series.map(p=>(left+p.time/span*(w-left-15)).toFixed(2)+','+(bottom-p.input/max*(bottom-top)).toFixed(2)).join(' ')+'" fill="none" stroke="#8b9caa" stroke-width="1.3" stroke-dasharray="4 3"/>':'')+'<text x="'+left+'" y="'+(h-5)+'">0 s</text><text x="'+(w-15)+'" y="'+(h-5)+'" text-anchor="end">'+fmt(span,1)+' s</text></svg>';
}
function update(){
  const s=sceneOf(scene);model=analyze(layout);result=simulate(layout,compiled,{model,trace:true});
  $('board').innerHTML=drawing(layout,s,true,model);$('board').classList.toggle('invalid',!model.legal);
  $('current-family').textContent=family(layout);$('score').textContent=model.legal?pct(result.score):'待调整';
  $('status').textContent=model.legal?(note||'拖动一个完整阵图，观察连接距离、净间距与服务比例。'):(errors[model.error]??model.error)+'。可继续拖动或恢复。';$('status').classList.toggle('invalid',!model.legal);
  $('winner-score').textContent='搜索最佳 '+pct(runOf(scene).score)+' · 每个阵图需求 1/'+s.n+' 单位/秒';
  $('selected').value=String(selected);$('band').value=layout.leads[selected].band;$('curve').value=String(layout.leads[selected].bulge);$('enabled').checked=layout.leads[selected].enabled!==false;
  $('cut').disabled=layout.kind==='direct';$('cut').textContent=layout.gap?'闭合蓄能环':'剪开蓄能环';
  $('budget').textContent=fmt(model.length)+' / '+(s.n===7?4:10);$('capacity').textContent=fmt(model.totalCapacity);$('gap').textContent=fmt(model.minGap);$('minimum').textContent=model.legal?pct(result.minService):'—';
  const d=model.legal?model.nodeData[selected]:null;$('node-detail').textContent=d?'阵图 '+(layout.order[selected]+1)+' · '+String.fromCharCode(65+layout.order[selected]%s.phases)+' 相 · 可见线长 '+fmt(d.length)+' · 连接效率 '+pct(d.gain):'占位合法后显示线路效率';
  if(model.legal){
    $('flow-chart').innerHTML=graph(result.series,'served',Math.max(1,...result.series.map(p=>p.input)),'#8bd7d2');$('store-chart').innerHTML=graph(result.series,'stored',Math.max(.1,model.totalCapacity),'#edc181',110);
    const l=result.ledger;$('ledger').textContent='能量核对：输入 '+fmt(l.input)+' + 初始蓄能 '+fmt(l.initialStored)+' = 有效服务 '+fmt(l.served)+' + 溢出 '+fmt(l.spill)+' + 损耗 '+fmt(l.loss)+' + 末尾蓄能 '+fmt(l.finalStored)+'；残差 '+result.residual.toExponential(1)+'。';
  }else{$('flow-chart').innerHTML='';$('store-chart').innerHTML='';$('ledger').textContent='调整为合法构图后计算时序。';}
}
function setScene(id,g){
  scene=id;layout=clone(g??byId.get(runOf(id).winner).geometry);selected=0;note='';compiled=compile(sceneOf(id),{dt:.025});$('scene').value=id;
  $('selected').innerHTML=layout.sites.map((_,i)=>'<option value="'+i+'">阵位 '+(i+1)+'</option>').join('');
  const s=sceneOf(id);$('scenario-description').textContent=s.duty===1?'稳定输入对照：总输入与总需求恒为 1 单位/秒。':'新增玩法假设：'+s.phases+' 相输入，周期 '+s.period+' 秒，每相输入开启 '+(s.period*s.duty)+' 秒；总输入均值为 1 单位/秒。';
  $('families').innerHTML=Object.entries(runOf(id).families).map(([f,row])=>row?card(byId.get(row.id).geometry,s,data.families[f],row.score,'最低瞬时服务 '+pct(row.minService),row.id):'<article class="empty"><b>'+data.families[f]+'</b><p>当前预算的保留池中没有合法候选。</p></article>').join('');update();
}
function mutate(fn){fn(layout);layout.recipe=undefined;note='';update();}
$('scene').innerHTML=data.scenes.map(s=>'<option value="'+s.id+'">'+s.name+'</option>').join('');$('scene').onchange=()=>setScene($('scene').value);
$('reset').onclick=()=>setScene(scene);$('selected').onchange=()=>{selected=+$('selected').value;update();};
$('band').onchange=()=>mutate(g=>g.leads[selected].band=$('band').value);$('curve').onchange=()=>mutate(g=>g.leads[selected].bulge=+$('curve').value);$('enabled').onchange=()=>mutate(g=>g.leads[selected].enabled=$('enabled').checked);
$('cut').onclick=()=>mutate(g=>g.gap=g.gap?0:.18);
$('compress').onclick=()=>mutate(g=>g.sites=g.sites.map(p=>({x:g.centre.x+(p.x-g.centre.x)*.95,y:g.centre.y+(p.y-g.centre.y)*.95})));
$('idle').onclick=()=>{
  const g=clone(layout),i=g.idle.length,a=.3+i*.7;g.idle.push({type:'segment',a:polar(.22,a),b:polar(.22,a+Math.PI*.83)});
  if(analyze(g).legal){layout=g;note='新增闲置线已计入线长和损耗。';}else note='当前笔画或线长预算已满；可从下方加载闲置线对照。';update();
};
function tryFamily(el){const c=byId.get(el.dataset.candidate);if(c){layout=clone(c.geometry);selected=0;note='已载入该家族在当前场景的最高收益候选。';update();}}
$('families').onclick=e=>{const el=e.target.closest('[data-candidate]');if(el)tryFamily(el);};$('families').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const el=e.target.closest('[data-candidate]');if(el){e.preventDefault();tryFamily(el);}}};
const board=$('board');function eventPoint(e){const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());return{x:p.x,y:-p.y};}
board.onpointerdown=e=>{const target=e.target.closest('.node');if(!target)return;selected=+target.dataset.index;const p=eventPoint(e);drag={pointer:e.pointerId,dx:layout.sites[selected].x-p.x,dy:layout.sites[selected].y-p.y};board.setPointerCapture(e.pointerId);update();e.preventDefault();};
board.onpointermove=e=>{if(!drag||e.pointerId!==drag.pointer)return;const p=eventPoint(e);layout.sites[selected]={x:p.x+drag.dx,y:p.y+drag.dy};layout.recipe=undefined;note='阵位已移动。';update();};
board.onpointerup=board.onpointercancel=e=>{if(drag&&e.pointerId===drag.pointer){drag=null;if(board.hasPointerCapture(e.pointerId))board.releasePointerCapture(e.pointerId);}};
const proofInfo=[['cut','切开环：失去有限蓄能','twenty-pulse'],['compressed','挤紧：越过线路工作区间','twenty-pulse'],['phaseMix','混放：两相争用单相储能','twenty-dual'],['clutter','闲置线：额外成本仍然成立','twenty-pulse'],['translation','平移：与母阵的耦合变弱','twenty-pulse'],['angularVoid','同收益反例：留下约 120° 空缺','seven-steady']];
$('proofs').innerHTML=proofInfo.map(([key,title,id])=>{
  const p=data.audit[key],s=sceneOf(id);return '<section class="proof"><div class="section-title"><h2>'+title+'</h2><button data-proof="'+key+'" data-scene="'+id+'">载入右图试改</button></div><div class="pair" id="proof-'+key+'">'+card(p.before.geometry,s,'原始构图',p.before.result.score,'同一输入、相同阵图需求')+card(p.after.geometry,s,'变化后的构图',p.after.result.score,'相对原图 '+pct(p.after.result.score/p.before.result.score))+'</div></section>';
}).join('');
$('proofs').onclick=e=>{const el=e.target.closest('[data-proof]');if(el){setScene(el.dataset.scene,data.audit[el.dataset.proof].after.geometry);$('workbench').scrollIntoView({behavior:'smooth'});}};
$('all-winners').innerHTML=data.scenes.map(s=>{const run=runOf(s.id),c=byId.get(run.winner);return card(c.geometry,s,s.name,run.score,c.id+' · '+c.model.strokes+' 笔 · 可见线长 '+fmt(c.model.length));}).join('');
const dist=data.audit.distance,max=Math.max(...dist.map(x=>x.score)),left=48,bottom=155,w=660;
$('distance').innerHTML='<svg viewBox="0 0 700 190" role="img" aria-label="阵位距离与有效服务关系"><line x1="48" y1="155" x2="660" y2="155" stroke="#4f6474"/><polyline fill="none" stroke="#8bd7d2" stroke-width="2" points="'+dist.map(p=>(left+(p.scale-.7)/.6*(w-left))+','+(bottom-p.score/max*125)).join(' ')+'"/>'+[.7,.8,.9,1,1.1,1.2,1.3].map(x=>'<text x="'+(left+(x-.7)/.6*(w-left))+'" y="180" text-anchor="middle">'+x.toFixed(1)+'×</text>').join('')+'<text x="48" y="18">最高 '+pct(max)+'</text><text x="660" y="18" text-anchor="end">横轴：阵位轨道缩放；空白区间为非法占位</text></svg>';
$('matrix').innerHTML=data.scenes.map(s=>'<tr><th>'+s.name+'</th>'+[4,8,12].map(cap=>'<td>'+[0,.025,.1].map(leak=>{const row=data.audit.sensitivity.find(v=>v.scene===s.id&&v.capacityDensity===cap&&v.leak===leak);return family(byId.get(row.winner.id).geometry);}).join(' / ')+'</td>').join('')+'</tr>').join('');
setScene(scene);window.resonanceWorkbench={data,state:()=>({scene,layout:clone(layout),model:clone(model),result:clone(result),selected})};
`
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>第四轮：蓄能与分区的阵位实验</title><style>
:root{color-scheme:dark;font-family:system-ui,'Microsoft YaHei',sans-serif;background:#0b141d;color:#dbe4e9;--gold:#edc181;--cyan:#8bd7d2;--muted:#a5b8c4}*{box-sizing:border-box}body{margin:0}main{max-width:1460px;margin:auto;padding:32px 30px 70px}h1{font-size:29px;letter-spacing:.02em;font-weight:550;color:#f0d3a0;margin:10px 0 15px}h2{font-size:20px;font-weight:500;color:#e5c594;margin:0}p{line-height:1.75}.kicker{font-size:12px;letter-spacing:.18em;color:var(--muted)}.lead{max-width:1050px;font-size:15px;color:#c5d4dd}.scope{padding:13px 18px;border-left:2px solid var(--gold);background:#14222d;font-size:13px;color:#b6c8d1;line-height:1.8;max-width:1180px}.toolbar{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin:24px 0 0}label{display:flex;align-items:center;gap:10px;font-size:13px}select,button{font:inherit;color:#dbe4e9;border:1px solid #3d5867;border-radius:4px;background:#192b39;padding:9px 12px;max-width:100%}button{cursor:pointer}button:hover,select:hover{border-color:var(--cyan)}button:focus-visible,select:focus-visible{outline:2px solid var(--gold);outline-offset:3px}button:disabled{opacity:.35;cursor:default}input{accent-color:var(--cyan)}.meta{font-size:12px;color:var(--muted);line-height:1.8}.section-title{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:30px 0 14px}.section-title button{font-size:12px}.workbench{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(300px,.85fr);border:1px solid #2b4353;background:#11202c}.board-wrap{min-width:0;border-right:1px solid #2b4353;background:#0c1823;padding:15px}.board-heading{display:flex;align-items:center;justify-content:space-between;color:#c3d2d9;font-size:13px;padding:2px 7px 10px}.tag{font-size:11px;letter-spacing:.03em;border:1px solid #36515e;padding:4px 8px;color:#8fb9c7}#board{display:block;width:100%;aspect-ratio:1/1;max-height:610px;touch-action:none}.legend{font-size:11px;color:var(--muted);display:flex;gap:15px;justify-content:center;flex-wrap:wrap}.legend i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px}.inspector{padding:26px;min-width:0}.score{font-size:52px;font-weight:450;color:var(--cyan);line-height:1.2;margin:5px 0}.score-caption{font-size:12px;color:var(--muted)}#winner-score{font-size:12px;color:#afc0ca;margin:8px 0 21px}.stats{display:grid;grid-template-columns:1fr 1fr;gap:13px;margin:18px 0 24px}.stat{border-bottom:1px solid #2d4352;padding-bottom:12px}.stat span{display:block;font-size:11px;color:var(--muted);margin-bottom:5px}.stat b{font-size:17px;font-weight:500}.control-row{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}.control-row select{padding:7px 8px}.actions{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 14px}.actions button{font-size:12px;padding:8px 10px}.status{min-height:40px;font-size:12px;color:#b2cbd0;line-height:1.7}.invalid{color:#efa293}.time-grid{display:grid;grid-template-columns:1.2fr 1fr;gap:20px;padding:0 3px;margin:20px 0 5px}.plot h3{font-size:12px;font-weight:500;color:var(--muted);margin:0 0 8px}.plot svg{display:block;width:100%}svg text{font-family:inherit;font-size:11px;fill:#9eb3c0}.mother{fill:none;stroke:#6b6250;stroke-width:.0035}.pool{fill-opacity:.045}.boundary{fill:none;stroke:#d6b77f;stroke-width:.0055}.lead{fill:none;stroke:#9cc6cf;stroke-width:.005;stroke-linecap:round}.lead.long{stroke:#bad4dc}.lead.weak{stroke:#815f68;stroke-dasharray:.016 .01}.idle{fill:none;stroke:#b38791;stroke-width:.004}.core{fill:#142431;stroke:#687a89;stroke-width:.003}.core-dot{fill:#d8c496}.footprint{fill:#0e1d29;stroke:var(--phase);stroke-width:.0035}.inner{fill:none;stroke:var(--phase);stroke-width:.0018;opacity:.4}.phase-label{font-size:.05px;fill:var(--phase);text-anchor:middle}.movable{cursor:grab}.selected .footprint{stroke-width:.008}.invalid .footprint{stroke:#dc8f83}.pair{display:grid;grid-template-columns:1fr 1fr;gap:18px;max-width:1030px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.family-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.card{border:1px solid #2d4351;border-radius:5px;overflow:hidden;background:#11212e;min-width:0}.card[data-candidate]{cursor:pointer}.card[data-candidate]:hover{border-color:#87bfc8}.card header{padding:15px 18px}.card header b{font-size:14px;color:#dec59a;font-weight:500;display:block}.card header span{display:block;font-size:11px;color:var(--muted);margin-top:6px}.card svg{width:100%;display:block;background:#0b1722}.card-body{padding:13px 18px}.card-body strong{font-weight:500;color:#b1dbd9;font-size:24px}.card-body>span{font-size:11px;color:var(--muted);margin-left:10px}.card-body p{font-size:11px;color:var(--muted);margin:9px 0 0}.empty{border:1px dashed #3b515c;padding:22px;font-size:12px;color:var(--muted)}.empty b{font-weight:500}.proof{margin-top:36px}.table-scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:12px;line-height:1.7}th,td{padding:12px 15px;text-align:left;border-bottom:1px solid #2b404e}th{font-weight:500;color:#d4c7ae}.footer{font-size:12px;color:var(--muted);line-height:1.9;margin-top:35px}.distance{max-width:940px;padding:16px;background:#11212e;border:1px solid #2d4351}.distance svg{width:100%;display:block}a{color:var(--cyan)}details{font-size:13px;color:var(--muted);line-height:1.8;margin:28px 0}summary{cursor:pointer;color:#d5c7ab}
@media(max-width:1050px){main{padding:24px 20px}.workbench{grid-template-columns:1fr 1fr}.inspector{padding:20px}.family-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.score{font-size:42px}}
@media(max-width:700px){main{padding:22px 14px}h1{font-size:24px}.workbench{grid-template-columns:1fr}.board-wrap{border-right:0;border-bottom:1px solid #2b4353}.time-grid{grid-template-columns:1fr}.pair,.grid{grid-template-columns:1fr}.family-grid{gap:9px}.family-grid .card header{padding:12px}.family-grid .card-body{padding:12px}.family-grid .card-body>span{display:block;margin:3px 0}.section-title{align-items:flex-start}.section-title h2{font-size:18px}.section-title button{flex-shrink:0}.score{font-size:46px}.scope{padding:12px}.legend{font-size:10px}.toolbar label{width:100%}}
</style><main>
<div class="kicker">SIGILWRIGHT / 阵位实验 04 / 2026.10.22</div><h1>蓄能、分区，能把构筑推向法阵吗？</h1>
<p class="lead">这一轮形成了直送、闭环、两区与三区之间的用途差异。完整构图仍留有反例：七阵可以保持相同收益，在一侧留下约 120° 空缺。下面展示搜索实际保留的图形，并用同一套规则即时计算拖动后的结果。</p>
<div class="scope">本轮采用等额需求的完整阵图，实验新增“脉冲供能、相位专属蓄能”。百分比表示额定需求被有效服务的比例；与正式游戏经济的连接属于后续设计。图中的 A／B／C 表示输入相位，每个圆代表一个完整阵图。</div>
<div class="toolbar"><label>输入条件<select id="scene" aria-label="输入条件"></select></label><button id="reset">恢复搜索结果</button><span class="tag">拖动阵图 · 切换直线与圆弧 · 实时重算</span></div><p class="meta" id="scenario-description"></p>
<div class="workbench" id="workbench"><div class="board-wrap"><div class="board-heading"><b id="current-family"></b><span class="tag">母阵半径 1</span></div><svg id="board" viewBox="-1.09 -1.09 2.18 2.18" role="img" aria-label="可拖动的完整阵位图"></svg><div class="legend"><span><i style="background:#8bd7d2"></i>A 相</span><span><i style="background:#edc181"></i>B 相</span><span><i style="background:#b8a1ed"></i>C 相</span><span>金线：蓄能边界</span><span>浅线：有效连接</span></div></div>
<div class="inspector"><div class="score-caption">有效服务 / 额定需求</div><div class="score" id="score"></div><div id="winner-score"></div><div class="stats"><div class="stat"><span>可见线长 / 预算</span><b id="budget"></b></div><div class="stat"><span>总蓄能容量</span><b id="capacity"></b></div><div class="stat"><span>最小阵图净间隙</span><b id="gap"></b></div><div class="stat"><span>最低瞬时服务</span><b id="minimum"></b></div></div>
<div class="control-row"><label>选中<select id="selected" aria-label="选中阵位"></select></label><label>波段<select id="band" aria-label="线路波段"><option value="short">短 · 0.14</option><option value="long">长 · 0.42</option></select></label></div><div class="control-row"><label>线型<select id="curve" aria-label="线路形状"><option value="0">直线</option><option value="0.35">圆弧 ＋</option><option value="-0.35">圆弧 −</option></select></label><label><input type="checkbox" id="enabled" checked>接入</label></div><p class="meta" id="node-detail"></p><div class="actions"><button id="cut">剪开蓄能环</button><button id="compress">阵位内收 5%</button><button id="idle">添加闲置线</button></div><p class="status" id="status" aria-live="polite"></p></div></div>
<div class="time-grid"><div class="plot"><h3>供能时序 · 灰虚线为输入，青线为有效服务，单位/秒</h3><div id="flow-chart"></div></div><div class="plot"><h3>蓄能量 · 先预热两个周期，再观察两个周期</h3><div id="store-chart"></div></div></div><p class="meta" id="ledger"></p>
<div class="section-title"><h2>同一条件，各家族的最好候选</h2><span class="meta">点击图卡载入</span></div><div id="families" class="family-grid"></div>
<div class="section-title"><h2>六种输入条件下的实际赢家</h2></div><p class="meta">每张图均直接采用搜索坐标。所有结果使用相同的物理占位、线长与笔画预算，以及同一套收益规则。</p><div id="all-winners" class="grid"></div>
<div class="section-title"><h2>线路有工作区间，压紧阵位会失去效率</h2></div><p class="meta">固定二十阵同相脉冲赢家的边界，只缩放阵位轨道。短波段连接的理想可见长度为 0.14；相邻阵图净间隙达到 0.04 后隔离效率饱和。</p><div id="distance" class="distance"></div>
<div id="proofs"></div>
<div class="section-title"><h2>容量与泄漏改变时，取舍是否保留？</h2></div><p class="meta">每格依次为泄漏 0 / 0.025 / 0.1 的赢家。54 组参数重新评估相同保留池；每组参数的独立扩展搜索尚待验证。</p><div class="table-scroll"><table><thead><tr><th>输入条件</th><th>容量密度 4</th><th>容量密度 8</th><th>容量密度 12</th></tr></thead><tbody id="matrix"></tbody></table></div>
<details><summary>几何与收益如何连接</summary><p>闭环提供有限存储；每个储能区固定调谐一种相位，其余相位即时通过。分区把总容量分给各区，并增加边界成本。连接长度接近选定波段时效率最高；相邻阵图需要净间隔。母阵与蓄能域的中心偏移会减弱耦合。</p><p>产出端按可见线长、储能容量、域与分区数支付维护损耗。闲置线增加成本；重绘同一物理线按解析并集计费。评分只包含实际有效服务，额定输出上限为 100%。</p><p>这里搜索的几何语法为径向连接、圆形边界、径向分区和两种有限圆弧。开放边界按整域失去存储处理；多区局部泄漏、自由拓扑、不同功能阵图与现有增幅经济的结合仍需单独建模。</p></details>
<div class="footer"><p>${report.evaluations.toLocaleString('zh-CN')} 次收益评估 · ${report.candidates.length} 个保留候选 · 54 组参数复算 · 独立连续时间能量核算。步进模型与连续模型的最大服务比例差 ${(100*audit.maxOracleError).toFixed(4)} 个百分点。</p><p>完整构图的最终判断仍由可见形态决定。等收益扇形空缺表明当前规则的构图约束仍有缺口；默认规则尚属设计实验。</p><p><a href="README.md">实验结论与复现说明</a> · <a href="summary.json">搜索摘要</a> · <a href="checks.json">数值检查</a></p></div>
</main><script>${bundle.replaceAll('</script','<\\/script')}</script><script>const data=${JSON.stringify(data).replaceAll('<','\\u003c')};${app}</script></html>`
writeFileSync(dir+'/gallery.html',html);console.log(`Wrote ${dir}/gallery.html (${Buffer.byteLength(html)} bytes)`)
