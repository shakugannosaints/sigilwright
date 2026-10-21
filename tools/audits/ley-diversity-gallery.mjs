/** Static, offline-readable evidence gallery; no game code or storage access. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {gunzipSync} from 'node:zlib'
const dir=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-diversity')
const report=JSON.parse(gunzipSync(readFileSync(resolve(dir,'search.json.gz'))).toString())
const data={...report,earned:{source:report.earned.source,upgrades:report.earned.upgrades},cheat:{stats:report.cheat.stats}}
delete data.sourceHashes
data.scenarios=data.scenarios.map(s=>({id:s.id,name:s.name,basis:s.basis,generators:s.generators,lanes:s.lanes,depth:s.depth,objective:s.objective,points:s.points,blueprint:s.blueprint,stats:s.stats,nativeBaselineRates:s.nativeBaselineRates}))
data.candidates=data.candidates.map(c=>({...c,foundIn:c.foundIn.filter(f=>f.stage!=='family'),facts:{groups:c.facts.groups},
  settlements:Object.fromEntries(Object.entries(c.settlements).map(([id,s])=>[id,{factors:s.factors,values:s.values.map(row=>report.laws.map(l=>row[l.id]))}]))}))
data.validation=data.validation.map(v=>({...v,rates:{mana:v.rates.mana,aether:v.rates.aether,insight:v.rates.insight}}))
mkdirSync(resolve(dir,'layouts'),{recursive:true})
const app=String.raw`
const byId=new Map(data.candidates.map(c=>[c.id,c]));
const $=id=>document.getElementById(id),fmt=n=>n>=1e5||n<.01?n.toExponential(3):n.toLocaleString('zh-CN',{maximumFractionDigits:3});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
let scenarioId='end-balanced',schemeId=data.schemes.some(s=>s.id==='balanced')?'balanced':'complete';
const scenario=()=>data.scenarios.find(s=>s.id===scenarioId),scheme=()=>data.schemes.find(s=>s.id===schemeId),run=(sc=scenarioId,sh=schemeId)=>data.runs.find(r=>r.scenario===sc&&r.scheme===sh);
const value=(id,sc=scenarioId,sh=schemeId)=>data.runs.find(r=>r.scenario===sc&&r.scheme===sh).ranking.find(r=>r.candidate===id);
const native=(id,sc=scenarioId,sh=schemeId)=>data.validation.find(v=>v.scenario===sc&&v.scheme===sh&&v.candidate===id);
function structure(c){
  const groups=c.facts.groups,centres=[];
  const enclosed=c.faces.reduce((s,f)=>s+f.occupants.length,0),cut=c.nodes.filter(n=>n.valid&&n.cut).length,mode=enclosed>=14?' · 围合为主':cut>=14?' · 贯穿为主':' · 混合关系';
  for(const g of groups)if(!centres.some(p=>Math.hypot(p.x-g.c.x,p.y-g.c.y)<.02))centres.push(g.c);
  if(centres.length>1)return centres.length+' 组局部环列'+mode;
  if(groups.length>1)return groups.map(g=>g.members.length).sort((a,b)=>a-b).join(' + ')+' 阵位分层环列'+mode;
  if(groups.length===1)return groups[0].members.length+' 阵位等角环列'+mode;
  if(c.faces.reduce((s,f)=>s+f.occupants.length,0)>=16)return '以完整围合为主';
  return '混合外部结构';
}
function svg(c,sh=schemeId,sc=scenarioId){
  const scene=data.scenarios.find(s=>s.id===sc),inverse=new Map(c.permutation.map((site,i)=>[site,i])),rad=data.radius;
  const prefix=c.id+'-'+sh+'-'+sc,defs='<clipPath id="'+prefix+'-clip"><circle r="1"/></clipPath>';
  let paths='';
  c.geometry.curves.forEach(curve=>{
    if(curve.type==='circle')paths+='<circle class="contour" cx="'+curve.x+'" cy="'+curve.y+'" r="'+curve.r+'"/>';
    else{const nx=Math.cos(curve.angle),ny=Math.sin(curve.angle),t=Math.sqrt(Math.max(0,1-curve.c*curve.c));paths+='<line class="contour" x1="'+(nx*curve.c-ny*t)+'" y1="'+(ny*curve.c+nx*t)+'" x2="'+(nx*curve.c+ny*t)+'" y2="'+(ny*curve.c-nx*t)+'"/>'}
  });
  let nodes='';
  c.geometry.sites.forEach((p,i)=>{
    const index=inverse.get(i),node=scene.points[index],design=scene.blueprint.nodes.find(n=>n.id===node.id).design,f=c.settlements[sh].factors[i],values=c.settlements[sh].values[i];
    const laws=data.laws.flatMap((l,k)=>values[k]>0?[l.name+' '+fmt(values[k])]:[]).join('；');
    const title=node.id+' · '+(node.gen?'生成阵':'增幅阵')+'\n产出×'+fmt(f.gen)+'；倍率×'+fmt(f.m)+'；吞吐×'+fmt(f.T)+'\n'+laws;
    nodes+='<g class="node '+(node.gen?'gen':'amp')+(c.nodes[i].valid?'':' invalid')+'" transform="translate('+p.x+' '+p.y+')"><title>'+esc(title)+'</title><circle class="shell" r="'+rad+'"/><g transform="scale(1 -1)"><image class="native-art" x="'+(-rad*.845)+'" y="'+(-rad*.845)+'" width="'+(rad*1.69)+'" height="'+(rad*1.69)+'" href="../ley-external/thumbnails/'+design+'.png"/><text class="node-label" y="'+(rad+.032)+'">'+esc(node.id)+'</text></g></g>';
  });
  const faces=c.faces.map(f=>'<path fill-rule="evenodd" d="'+f.path+'"/>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.08 -1.08 2.16 2.16" role="img" aria-label="'+esc(structure(c))+'"><defs>'+defs+'</defs><g transform="scale(1 -1)"><circle class="mother" r="1"/><g clip-path="url(#'+prefix+'-clip)"><g class="faces">'+faces+'</g>'+paths+'</g>'+nodes+'</g></svg>';
}
function lawLine(c,sh){return data.laws.filter((l,k)=>c.settlements[sh].values.some(v=>v[k]>0)).map(l=>l.name).join(' · ')}
function card(id,title,sh=schemeId,sc=scenarioId){
  const c=byId.get(id),v=value(id,sc,sh),n=native(id,sc,sh),r=data.runs.find(r=>r.scenario===sc&&r.scheme===sh),factor=Math.exp(v.score),factors=c.settlements[sh].factors;
  return '<article class="card" data-candidate="'+id+'"><div class="card-head"><b>'+title+'</b><span>'+esc(structure(c))+'</span></div>'+svg(c,sh,sc)+'<div class="card-body"><div class="result">×'+fmt(factor)+'<small>相对本生产配置无外部加成</small></div><p class="stats">'+c.budget+' / 18 绘制预算 · '+c.valid+' / 20 有效阵位 · '+c.overlaps+' 对重叠<br>距本组最佳 '+fmt(v.ratioToBest*100)+'%</p><p class="law-list">'+lawLine(c,sh)+'</p><details><summary>数据与候选来源 · '+id+'</summary><p>起始种子：'+esc(c.geometry.family)+'。这是起点记录，最终几何可能已改变。</p><p>魔力增益：'+(n?'×'+fmt(n.manaRatio):'未单独保存原生复算')+'<br>以太增益：'+(n?'×'+fmt(n.aetherRatio):'未单独保存原生复算')+'</p>'+(n?'<p>魔力 / 秒：'+n.rates.mana+'<br>以太 / 秒：'+n.rates.aether+'</p>':'')+'<p><a href="layouts/'+id+'.json" download>下载实验坐标</a></p></details></div></article>';
}
function render(){
  $('context').textContent=scenario().name+'：'+scenario().generators+' 个生成阵，'+scenario().lanes+' 路 × '+scenario().depth+' 级增幅。每组比较均固定内部阵图、角色数量、设施连接和投资。';
  const r=run();$('scheme-note').textContent=scheme().description;
  $('stages').innerHTML=card(r.naive,'朴素：完整单环')+card(r.optimized,'模板与位置分配优化')+card(r.crossWinner,'自由搜索及交叉复算赢家');
  $('schemes').innerHTML=data.schemes.map(s=>card(run(scenarioId,s.id).crossWinner,s.name,s.id)).join('');
  const ranking=r.ranking,options=[];const seen=new Set();
  for(const v of ranking){const c=byId.get(v.candidate),key=c.geometry.family;if(!seen.has(key)){seen.add(key);options.push(v)}}
  $('candidate').innerHTML=options.map(v=>{const c=byId.get(v.candidate);return '<option value="'+c.id+'">'+esc(c.geometry.family)+' · '+fmt(v.ratioToBest*100)+'% 最佳 · '+c.id+'</option>'}).join('');
  $('near').innerHTML=options.map(v=>{const c=byId.get(v.candidate);return '<tr><td>'+esc(c.geometry.family)+'</td><td>'+esc(structure(c))+'</td><td>'+fmt(v.ratioToBest*100)+'%</td><td>'+c.budget+'</td></tr>'}).join('');
  $('matrix').innerHTML=data.scenarios.map(s=>'<tr><th>'+s.name+'</th>'+data.schemes.map(sh=>{const rr=run(s.id,sh.id),c=byId.get(rr.crossWinner);return '<td>'+esc(structure(c))+'<br><span>×'+fmt(Math.exp(rr.crossScore))+' · '+c.budget+'/18</span></td>'}).join('')+'</tr>').join('');
  $('law-table').innerHTML=data.laws.map(l=>{const w=scheme().weights?.[l.id]??[l.g,l.m,l.T];return '<tr><th>'+l.name+'</th><td>'+l.condition+'</td><td>+'+w[0]+'</td><td>+'+w[1]+'</td><td>+'+w[2]+'</td></tr>'}).join('');
  $('candidate').value=r.crossWinner;
  if(!$('candidate').value)$('candidate').value=options[0].candidate;
  renderCandidate();apply();
}
function renderCandidate(){const id=$('candidate').value;$('candidate-card').innerHTML=card(id,'该起始家族的实际最高收益');const c=byId.get(id),scene=scenario(),inverse=new Map(c.permutation.map((s,i)=>[s,i]));
  $('node-table').innerHTML=c.geometry.sites.map((p,i)=>{const n=scene.points[inverse.get(i)],f=c.settlements[schemeId].factors[i];return '<tr><th>'+n.id+'</th><td>'+(n.gen?'生成':'增幅')+'</td><td>'+fmt(f.gen)+'</td><td>'+fmt(f.m)+'</td><td>'+fmt(f.T)+'</td></tr>'}).join('');apply()}
function apply(){document.body.classList.toggle('show-faces',$('faces').checked);document.body.classList.toggle('show-labels',$('labels').checked);document.body.classList.toggle('hide-native',!$('native').checked)}
$('scenario').innerHTML=data.scenarios.map(s=>'<option value="'+s.id+'">'+s.name+'</option>').join('');$('scenario').value=scenarioId;
$('scheme').innerHTML=data.schemes.map(s=>'<option value="'+s.id+'">'+s.name+'</option>').join('');$('scheme').value=schemeId;
$('scenario').onchange=()=>{scenarioId=$('scenario').value;render()};$('scheme').onchange=()=>{schemeId=$('scheme').value;render()};$('candidate').onchange=renderCandidate;
for(const id of ['faces','labels','native'])$(id).onchange=apply;
render();window.auditGallery={data,structure,svg};
`
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>阵位图 · 阵律组合与构图搜索</title>
<!-- Existing project visual language. All visible geometry is an actual retained candidate; no beauty score is used by the search. The page is a local experiment, not released gameplay. -->
<style>
:root{color-scheme:dark;--bg:#0a121c;--panel:#111e2b;--ink:#e0e6ec;--muted:#9dadba;--gold:#dec48d;--line:#2a3a49}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 system-ui,"Microsoft Yahei",sans-serif}main{max-width:1600px;margin:auto;padding:44px 30px 70px}.eyebrow{font-size:12px;letter-spacing:.12em;color:#8ca9b8}h1{font:500 34px/1.35 Georgia,"Microsoft Yahei",serif;color:var(--gold);margin:12px 0 18px}h2{font-size:22px;font-weight:500;color:var(--gold);margin:38px 0 15px}p{max-width:1100px;margin:10px 0}.lead{font-size:19px;line-height:1.9}.muted{color:var(--muted)}.scope{padding:16px 0;margin:20px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);font-size:13px;color:#aabcc9}.toolbar{display:flex;flex-wrap:wrap;gap:14px;align-items:center;position:sticky;top:0;z-index:5;background:#0a121cf8;padding:14px 0;border-bottom:1px solid var(--line)}label{display:flex;gap:7px;align-items:center;font-size:13px}select{font:inherit;background:#152532;color:var(--ink);border:1px solid #415564;border-radius:4px;padding:8px 11px;max-width:100%}.toolbar>label:first-child{min-width:250px}.toolbar select{width:100%}a{color:#99c4d5}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.schemes{grid-template-columns:repeat(${report.schemes.length},minmax(0,1fr))}.card{min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:5px;overflow:hidden}.card-head{padding:16px 17px;min-height:82px;display:flex;flex-direction:column;gap:4px}.card-head b{font-size:16px;font-weight:500;color:#e7d0a3}.card-head span{font-size:12px;color:var(--muted)}.card svg{width:100%;height:auto;display:block;background:#0b1421}.mother{fill:none;stroke:#ad9460;stroke-width:.004}.contour{fill:none;stroke:#6b98ad;stroke-width:.0035;opacity:.78}.faces{fill:#85b4b8;fill-opacity:.13;display:none}.show-faces .faces{display:block}.shell{fill:#10202b;stroke-width:.004}.gen .shell{stroke:#8ac6d2}.amp .shell{stroke:#d9bd81}.invalid .shell{stroke:#e08070;stroke-dasharray:.014 .014}.native-art{opacity:.88}.hide-native .native-art{display:none}.node-label{display:none;fill:#d6e2e9;font:.025px system-ui;text-anchor:middle;paint-order:stroke;stroke:#101e2b;stroke-width:.006}.show-labels .node-label{display:block}.card-body{padding:14px 17px}.result{font-size:28px;color:#e5cc95;line-height:1.25;font-variant-numeric:tabular-nums}.result small{display:block;color:#9aacbb;font-size:11px;margin-top:7px}.stats,.law-list{font-size:12px;color:#b3c6d1}.law-list{min-height:52px;color:#bcae92}.card details{font-size:11px;border-top:1px solid var(--line);padding-top:10px;overflow-wrap:anywhere}summary{cursor:pointer;color:#a6bcc8}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:11px 12px;border-bottom:1px solid #263643;text-align:left;vertical-align:top}th{font-weight:500}thead{color:var(--gold)}td span{color:#9cabb8;font-size:12px}.table-scroll{overflow:auto}.compare{display:grid;grid-template-columns:minmax(300px,450px) minmax(280px,1fr);gap:26px;align-items:start}.compare .table-scroll{max-height:680px}.meta{font-size:12px;color:#9bb0bd}.footer{margin-top:40px;padding-top:18px;border-top:1px solid var(--line);font-size:12px;color:#97a9b8}.evidence{font-variant-numeric:tabular-nums}.scheme-description{font-size:14px;color:#c1b394}@media(max-width:1150px){.schemes{grid-template-columns:repeat(2,minmax(0,1fr))}.grid:not(.schemes){grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:680px){main{padding:25px 14px 50px}h1{font-size:27px}.lead{font-size:17px}.toolbar{position:static;gap:10px}.toolbar>label{flex-wrap:wrap}.toolbar>label:first-child{min-width:0}.grid,.grid:not(.schemes),.schemes,.compare{grid-template-columns:1fr}.card-head{min-height:70px}.table-scroll table{min-width:620px}.compare .table-scroll table{min-width:400px}}
</style><main><div class="eyebrow">SIGILWRIGHT / EXTERIOR LAWS / 2026.10.22</div><h1>更多阵律，会把最优构筑带向哪里？</h1>
<p class="lead">十五条外部关系，多个生产需求，同一份阵位与绘制预算。这里展示实际产出赢家，以及优化之后留下的额外轮廓。</p>
<p class="muted">完整组能组织出清晰骨架，但“阵律更多”不自动等于“有效路线更多”。请同时比较外观、收益与各需求是否收敛到同一个模板。</p>
<div class="scope"><b>隔离实验：</b>正式游戏与玩家存档未修改。20处阵位，统一占位半径 ${report.radius}；直线1预算、整圆2预算，总计18。各组均为满研究／满阵律强度；终局配置保留实际购买的无限升级。倍率以各自生产配置的“无外部加成”为分母，不是通关提速，也不是跨版本平衡结论。</div>
<div class="toolbar"><label>生产需求<select id="scenario" aria-label="生产需求"></select></label><label>阵律方案<select id="scheme" aria-label="阵律方案"></select></label><label><input type="checkbox" id="native" checked>原生阵图</label><label><input type="checkbox" id="faces">实际入驻面</label><label><input type="checkbox" id="labels">阵位编号</label></div>
<p id="context" class="meta"></p><p id="scheme-note" class="scheme-description"></p>
<h2>从朴素布局到实际赢家</h2><div id="stages" class="grid"></div>
<h2>相同生产需求下的规则比较</h2><div id="schemes" class="grid schemes"></div>
<h2>其他构筑还有多少竞争力？</h2><p class="meta">每个起始家族保留真实最高收益成员；家族标签只记录种子，最终结构由图形与检测结果判断。没有把旋转或更换阵位分配直接算成新流派。</p><div class="table-scroll"><table><thead><tr><th>起始家族</th><th>实际检测的结构</th><th>相对最佳</th><th>预算</th></tr></thead><tbody id="near"></tbody></table></div>
<p><label>浏览家族赢家<select id="candidate" aria-label="浏览候选"></select></label></p><div class="compare"><div id="candidate-card"></div><div class="table-scroll"><table><thead><tr><th>设施</th><th>类型</th><th>产出因子</th><th>倍率因子</th><th>吞吐因子</th></tr></thead><tbody id="node-table"></tbody></table></div></div>
<h2>不同需求会改变构图吗？</h2><div class="table-scroll"><table><thead><tr><th>生产条件</th>${report.schemes.map(s=>`<th>${s.name}</th>`).join('')}</tr></thead><tbody id="matrix"></tbody></table></div>
<h2>当前所选方案的完整阵律</h2><p class="meta">每条阵律、每个参与阵位只取自己最强的一份证明，不逐组无限叠乘。产出因子＝1＋各项产出贡献之和；倍率和吞吐同理。A允许局部关系；B／D要求完整条件；C另乘参与规模权重。所有判定只读取外部位置、圆形占位、直线和整圆。</p><div class="table-scroll"><table><thead><tr><th>阵律</th><th>几何条件</th><th>产出</th><th>倍率</th><th>吞吐</th></tr></thead><tbody id="law-table"></tbody></table></div>
<div class="footer"><p class="evidence">${report.evaluations.toLocaleString('zh-CN')} 次生产候选评估 · ${report.geometryEvaluations.toLocaleString('zh-CN')} 次几何计算 · ${report.candidates.length} 个保留候选 · ${report.nativeChecks} 次原生完整蓝图复算 · ${report.gameRateChecks} 个 Game.rate 读数。</p><p>搜索包含模板参数、位置分配、自由坐标、加减／移动轮廓、随机点云与旧版赢家。只优化实际生产；数值相同时优先节省绘制预算。它是有界多起点搜索，没有证明全局最优，也未进行新的完整付费战役。</p><p><a href="README.md">实验说明</a> · <a href="summary.json">搜索摘要</a> · <a href="search.json.gz">完整压缩记录</a> · <a href="checks.json">独立验证</a> · <a href="browser.json">浏览器验证</a></p></div></main>
<script>const data=${JSON.stringify(data).replaceAll('<','\\u003c')};${app}</script></html>`
writeFileSync(resolve(dir,'gallery.html'),html.replace('</style>','.toolbar label{white-space:nowrap}.toolbar select{width:auto;min-width:0}.toolbar>label:first-child{min-width:0}</style>'))
for(const c of report.candidates)writeFileSync(resolve(dir,'layouts',`${c.id}.json`),JSON.stringify({scope:'Experimental coordinates only. Not a released game save or native import.',geometry:c.geometry,assignment:c.permutation,foundIn:c.foundIn},null,2)+'\n')
console.log(`Gallery: ${dir}/gallery.html; ${report.candidates.length} coordinate exports`)
