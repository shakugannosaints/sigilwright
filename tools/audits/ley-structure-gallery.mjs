import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const dir='docs/reviews/2026-10-22/ley-structure'
const report=JSON.parse(gunzipSync(readFileSync(`${dir}/search.json.gz`)))
const proof=JSON.parse(readFileSync(`${dir}/counterexample.json`,'utf8'))
const data={scenarios:report.scenarios.map(s=>({...s,name:s.id==='seven-cheat'?'七阵 · 赠送配置':s.name})),runs:report.runs,candidates:report.candidates,proof,constraints:report.constraints,
  counts:{evaluations:report.evaluations,native:report.nativeChecks+proof.nativeChecks,rate:report.gameRateChecks}}
const app=String.raw`
const $=id=>document.getElementById(id),byId=new Map(data.candidates.map(c=>[c.id,c]));
let scenarioId='end-long',schemeId='quality',serial=0;
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const fmt=x=>x.toLocaleString('zh-CN',{maximumFractionDigits:3});
const scene=id=>data.scenarios.find(s=>s.id===id);
const run=(id=scenarioId,scheme=schemeId)=>data.runs.find(r=>r.scenario===id&&r.scheme===scheme);
const label={hub:'辐射',cycle:'闭环',chain:'连轴',room:'围合',support:'供阵','闲置':'基础生产'};
function structure(c,scheme){const groups=c.settlements[scheme].groups,counts=new Map();for(const g of groups){const k=g.members.length+'阵'+label[g.type];counts.set(k,(counts.get(k)||0)+1)}return [...counts].map(([k,n])=>k+(n>1?' × '+n:'')).join(' · ')||'基础生产'}
function svg(c,scheme,scenario,permutation){
  const n=c.geometry.sites.length,r=data.constraints[n].radius,prefix='diagram'+serial++,s=scene(scenario),p=permutation||c.permutation;
  const inverse=new Map(p.map((site,index)=>[site,index]));let nodes='',definitions='';
  c.geometry.sites.forEach((pos,i)=>{
    const index=inverse.get(i),node=s.points[index],design=s.blueprint.nodes.find(n=>n.id===node.id).design,role=c.settlements[scheme].roles[i],f=c.settlements[scheme].factors[i],clip=prefix+'n'+i;
    definitions+='<clipPath id="'+clip+'"><circle r="'+(r*.88)+'"/></clipPath>';
    nodes+='<g class="node '+(node.gen?'source':'amp')+(role==='闲置'?' idle':'')+'" transform="translate('+pos.x+' '+pos.y+')"><title>'+esc(node.id+' · '+label[role]+'\n产出 × '+fmt(f.gen)+'；倍率 × '+fmt(f.m)+'；吞吐 × '+fmt(f.T))+'</title><circle class="footprint" r="'+r+'"/><g transform="scale(1 -1)"><image class="native" href="../ley-external/thumbnails/'+design+'.png" x="'+(-r*.88)+'" y="'+(-r*.88)+'" width="'+(r*1.76)+'" height="'+(r*1.76)+'" clip-path="url(#'+clip+')"/><text class="node-label" y="'+(r+.036)+'">'+esc(node.id)+'</text></g></g>';
  });
  return '<svg viewBox="-1.08 -1.08 2.16 2.16" role="img" aria-label="'+esc(structure(c,scheme))+'"><defs>'+definitions+'</defs><g transform="scale(1 -1)"><circle class="mother" r="1"/><g class="rooms">'+(c.faces||[]).map(f=>'<path fill-rule="evenodd" d="'+f.path+'"/>').join('')+'</g>'+c.curves.map(v=>'<path class="contour" d="'+v.path+'"/>').join('')+nodes+'</g></svg>';
}
function card(id,title,scenario=scenarioId,scheme=schemeId){
  const c=byId.get(id),rr=run(scenario,scheme),v=rr.ranking.find(v=>v.id===id),s=c.settlements[scheme];
  return '<article class="card" data-candidate="'+id+'"><header><b>'+esc(title)+'</b><span>'+esc(structure(c,scheme))+'</span></header>'+svg(c,scheme,scenario)+'<div class="body"><strong>× '+fmt(Math.exp(v.score))+'</strong><small>相对本生产配置的基础产出</small><p>'+fmt(v.relative*100)+'% 本组最佳 · '+c.strokes+' 笔 · 线长 '+fmt(c.length)+' / '+data.constraints[c.geometry.sites.length].length+'</p><p>'+c.geometry.sites.length+' 处合法阵位 · '+s.unrewarded+' 处仅基础生产 · '+c.emptyCrossings+' 个空处交叉</p><details><summary>分工与预算 · '+id+'</summary><p>起始种子：'+esc(c.geometry.family)+'</p><p>'+s.groups.map(g=>label[g.type]+' '+g.members.length+'阵：局部规整 '+fmt(g.quality)+'；分配线长 '+fmt(g.allocatedLength)+'；支持 '+fmt(g.support)).join('<br>')+'</p></details></div></article>';
}
function render(){
  const s=scene(scenarioId),r=run();
  $('context').textContent=s.name+'：'+s.generators+' 个生成阵，'+s.lanes+' 路 × '+s.depth+' 级增幅。所有节点、内部阵图、生产连接和投资在本场景内固定。';
  $('stages').innerHTML=card(r.naive,'朴素结构')+card(r.template,'模板与分配优化')+card(r.winner,'自由搜索与交叉复算赢家');
  $('comparison').innerHTML=['structure','quality'].map(k=>card(run(scenarioId,k).winner,k==='quality'?'分工＋局部规整':'结构分工',scenarioId,k)).join('');
  const seen=new Set(),options=[];
  for(const v of r.ranking){const c=byId.get(v.id),sig=structure(c,schemeId);if(!seen.has(sig)){seen.add(sig);options.push(v)}}
  $('candidate').innerHTML=options.map(v=>'<option value="'+v.id+'">'+esc(structure(byId.get(v.id),schemeId))+' · '+fmt(v.relative*100)+'%</option>').join('');
  $('candidate').value=r.winner;renderCandidate();
  $('all-winners').innerHTML=data.scenarios.map(s=>card(run(s.id,'quality').winner,s.name,s.id,'quality')).join('');
  $('matrix').innerHTML=data.scenarios.map(s=>'<tr><th>'+s.name+'</th>'+['structure','quality'].map(k=>{const r=run(s.id,k);return '<td>'+esc(structure(byId.get(r.winner),k))+'<br>× '+fmt(Math.exp(r.score))+'</td>'}).join('')+'</tr>').join('');
  const caseResult=data.proof.results.find(r=>r.scenario==='end-aether');
  $('proof-context').textContent='同一终局以太配置 · 两图产出均为基础的 '+fmt(caseResult.factor)+' 倍 · 达到本轮该需求赢家的 '+fmt(caseResult.relativeToSearchWinner*100)+'%';
  $('counterexample').innerHTML=['before','after'].map((k,i)=>{const c=data.proof[k];return '<article class="card" data-proof="'+k+'"><header><b>'+(i?'整组移向一侧并旋转':'五组按中心等角分布')+'</b><span>'+esc(structure(c,'quality'))+'</span></header>'+svg(c,'quality','end-aether',caseResult.permutation)+'<div class="body"><strong>× '+fmt(caseResult.factor)+'</strong><p>'+c.strokes+' 笔 · 总线长 '+fmt(c.length)+' · 20 处合法阵位</p></div></article>'}).join('');
  apply();
}
function renderCandidate(){const id=$('candidate').value;$('selected').innerHTML=card(id,'这种实际结构的最佳保留候选');apply()}
function apply(){document.body.classList.toggle('show-labels',$('labels').checked);document.body.classList.toggle('show-rooms',$('rooms').checked);document.body.classList.toggle('hide-native',!$('native').checked)}
$('scenario').innerHTML=data.scenarios.map(s=>'<option value="'+s.id+'">'+s.name+'</option>').join('');$('scenario').value=scenarioId;
$('scenario').onchange=()=>{scenarioId=$('scenario').value;render()};$('scheme').onchange=()=>{schemeId=$('scheme').value;render()};$('candidate').onchange=renderCandidate;
for(const id of ['labels','rooms','native'])$(id).onchange=apply;
render();window.structureGallery={data,structure,svg};
`
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>阵位分工与法阵感：实际收益搜索</title><style>
:root{color-scheme:dark;font-family:system-ui,'Microsoft YaHei',sans-serif;color:#dfdfd4;background:#09121c}*{box-sizing:border-box}body{margin:0}main{max-width:1580px;margin:auto;padding:30px 24px 64px}h1{font-size:28px;color:#edcf8a;font-weight:600;margin:0 0 12px}h2{font-size:20px;font-weight:500;margin:34px 0 14px;color:#edcf8a}p{line-height:1.65}a{color:#9bd4df}.lead{max-width:1100px;color:#afc0ce}.scope{border-left:2px solid #527784;padding:8px 15px;max-width:1200px;color:#aec0cd;font-size:14px}.toolbar{display:flex;gap:18px;flex-wrap:wrap;align-items:center;margin:22px 0 12px}.toolbar label{display:flex;align-items:center;gap:8px}select{max-width:100%;background:#162838;border:1px solid #36505e;color:#e7dfcd;border-radius:4px;padding:9px;font:inherit}input{accent-color:#d6bc7c}.meta{color:#adc3cf;font-size:13px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;max-width:1120px}.card{background:#101e2b;border:1px solid #293f50;border-radius:4px;overflow:hidden;min-width:0}.card header{padding:16px 17px 12px;min-height:78px}.card header b{display:block;font-weight:500;color:#ebca81}.card header span{display:block;font-size:12px;margin-top:8px;color:#a6c5d4}.card svg{display:block;width:100%;background:#0a1420}.mother{fill:none;stroke:#b69b55;stroke-width:.003}.contour{fill:none;stroke:#7ba5b2;stroke-width:.005;stroke-linecap:round}.footprint{fill:#11212c;stroke:#8ab5bf;stroke-width:.003}.amp .footprint{stroke:#d5b56c}.idle .footprint{stroke-dasharray:.012 .008}.node-label{fill:#dae2e0;font-size:.052px;text-anchor:middle;display:none}.show-labels .node-label{display:block}.rooms{fill:#75a9c1;opacity:.14;display:none}.show-rooms .rooms{display:block}.hide-native .native{display:none}.body{padding:15px 17px}.body strong{font-size:23px;font-weight:500;color:#efcf83}.body small{display:block;font-size:11px;color:#b0c4d2;margin:5px 0 12px}.body p{font-size:12px;margin:7px 0;color:#b4c9d8}details{margin-top:12px;font-size:12px}summary{cursor:pointer;color:#b8d1df}.selected{max-width:520px}.table-scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:12px 15px;text-align:left;border-bottom:1px solid #273949}th{font-weight:500}.footer{margin-top:34px;color:#a9bdc9;font-size:13px}.proof-note{max-width:1000px;color:#c7d1d5}@media(max-width:1000px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:620px){main{padding:22px 14px}.grid,.pair{grid-template-columns:1fr}.toolbar{display:block}.toolbar label{margin-bottom:12px}h1{font-size:23px}.card header{min-height:0}}
</style><main><h1>分工能否形成法阵感？</h1><p class="lead">这里展示收益搜索实际选中的构图。比较完整图形、局部结构、产出和预算，判断规整度奖励能把玩家带向哪里。</p><div class="scope">独立实验：七阵与二十阵；完整圆形占位；有限线段、圆弧与整圆；共享线长预算。各场景固定原生阵图、研究投资和生产蓝图。收益以本场景的基础生产为分母。正式游戏继续采用当前规则。</div>
<div class="toolbar"><label>生产配置<select id="scenario" aria-label="生产配置"></select></label><label>规则<select id="scheme" aria-label="规则"><option value="quality">分工＋局部规整</option><option value="structure">结构分工</option></select></label><label><input id="native" type="checkbox" checked>原生阵图</label><label><input id="rooms" type="checkbox">入驻区域</label><label><input id="labels" type="checkbox">设施编号</label></div><p id="context" class="meta"></p>
<h2>从初始结构到收益赢家</h2><div id="stages" class="grid"></div>
<h2>规整度奖励带来了什么？</h2><div id="comparison" class="pair"></div>
<h2>同收益反例：局部规整与整体构图</h2><p class="proof-note">保持五个完整辐射组，将整组平移、旋转，便能重新分配整张图的重心与留白。下方两图的每处阵位加成、总线长及原生生产完全一致。这一对照单独构造，用于检验规则的约束范围。</p><p id="proof-context" class="meta"></p><div id="counterexample" class="pair"></div>
<h2>六种生产配置的实际赢家</h2><div id="all-winners" class="grid"></div>
<h2>保留的其他结构</h2><p><label>按实际检测结构查看 <select id="candidate" aria-label="实际结构"></select></label></p><div id="selected" class="selected"></div>
<h2>结构与收益汇总</h2><div class="table-scroll"><table><thead><tr><th>生产条件</th><th>结构分工</th><th>分工＋局部规整</th></tr></thead><tbody id="matrix"></tbody></table></div>
<div class="footer"><p>${report.evaluations.toLocaleString('zh-CN')} 次生产评估 · ${report.geometryEvaluations.toLocaleString('zh-CN')} 次几何计算 · ${report.nativeChecks+proof.nativeChecks} 次原生蓝图核对 · ${report.gameRateChecks} 个 Game.rate 读数。</p><p>搜索包含多个模板、随机点云、位置分配、局部与整组移动、线段重连、曲率调整、增删轮廓及交叉复算。规整度属于可见规则，搜索只按实际生产选优；同分时优先节省线长。本轮为有界实验，结论适用于所列规则与生产配置。</p><p><a href="README.md">实验说明与完整规则</a> · <a href="summary.json">搜索摘要</a> · <a href="counterexample.json">同收益反例</a> · <a href="checks.json">几何核验</a></p></div></main><script>const data=${JSON.stringify(data).replaceAll('<','\\u003c')};${app}</script></html>`
writeFileSync(`${dir}/gallery.html`,html)
console.log(`Wrote ${dir}/gallery.html (${Buffer.byteLength(html)} bytes)`)
