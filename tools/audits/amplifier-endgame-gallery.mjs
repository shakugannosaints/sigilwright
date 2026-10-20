/** Show numeric winners verbatim, including dense or irregular constructions. */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const dir = resolve(process.argv[2] ?? 'docs/reviews/2026-10-20/amplifier-endgame')
const r = JSON.parse(readFileSync(resolve(dir, 'search.json'), 'utf8'))
const chain = JSON.parse(readFileSync(resolve(dir, 'chain.json'), 'utf8'))
const data = { ...r, finalists: r.finalists.map(({ doc, ...c }) => ({ ...c,
  drawnCircles: doc.shapes.filter(s => s.prim === 'circle').length, drawnRays: doc.shapes.filter(s => s.prim === 'ray').length })) }
const stages = { old: '最佳旧式', naive: '朴素池', optimized: '优化池', extreme: '极限池' }
const table = Object.entries(chain.results).map(([k, v]) => `<tr><td>${stages[k]}</td><td>${Number(v.output).toExponential(4)}/s</td><td>×${chain.relativeToOld[k].toFixed(2)}</td></tr>`).join('')
writeFileSync(resolve(dir, 'gallery.html'), `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>终局增幅阵 · 355 负载对比</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{background:#11161b;color:#e5e1d8;font:14px/1.6 system-ui;margin:24px}
header{display:flex;gap:20px;align-items:start;justify-content:space-between;flex-wrap:wrap}h1{font-size:24px;margin:0;font-weight:550}
p{margin:5px 0;color:#afbdc9}select{font:inherit;padding:8px;margin:3px;background:#20303c;color:inherit;border:1px solid #566573;border-radius:5px}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:16px}article{border:1px solid #39434a;padding:12px;border-radius:8px;min-width:0}
article img{width:100%;display:block}h2{font-size:17px;margin:8px 0}.stage{color:#e8c47a;font-size:13px}
.metric{font-size:20px;color:#e8c47a}.detail{font-size:12px;color:#94a7b6}.mono{font-variant-numeric:tabular-nums}
.context{padding:12px 16px;border-left:2px solid #798792;background:#182129;margin-top:15px}
.context strong{color:#e5e1d8;font-weight:500}a{color:#9bcae3}footer{margin-top:18px;color:#95a6b4;font-size:12px}
table{border-collapse:collapse;min-width:500px}td,th{padding:8px 18px;text-align:left;border-bottom:1px solid #39434a}.chain{margin-top:24px}
@media(max-width:950px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:550px){.grid{grid-template-columns:1fr}body{margin:12px}}
</style>
<header><div><h1>终局增幅阵 · 固定负载 ${r.profile.fixedLoadLimit}</h1>
<p>全部 ${r.profile.researchCount} 项当前普通研究满级；有限升级满级，无限升级沿用付费毕业后样本。</p></div>
<div><select id="objective" aria-label="增幅链位置"><option value="first">第 1 段 · 供给端</option><option value="middle" selected>第 8 段 · 链中</option><option value="last">第 16 段 · 链尾</option></select>
<select id="view" aria-label="展示范围"><option value="main">旧式与三阶段对比</option><option value="all">全部入选构筑</option><option value="previous">上轮方案终局重算</option></select></div></header>
<div class="context"><strong>研究深化、铭文、配色、吞吐投资、研究跟随和串联衰减均进入原生结算。</strong>
<p>对称上限 ${r.profile.symCap} · 交点上限 ${r.profile.junctionCap} · 精度 ${r.profile.precision} · 铭文 ${r.profile.inscription.slots} 格 · 吞吐升级 ${r.profile.upgrades['u.ampT']} 级</p>
<p id="input" class="mono"></p></div><main class="grid" id="grid"></main>
<section class="chain"><h2>完整 16 段链路</h2><p>同一生成阵炎出口；每段负载 ≤355；各阶段候选池逐段选择实际输出最大者。不是完整蓝图的全局最优证明。</p>
<table><tr><th>候选池</th><th>最终炎输出</th><th>相对旧式</th></tr>${table}</table>
<p>首段极限图案已密集到 98 圆×2 层：排列有序，但继续优化仍会增加重复单元。全链及升级敏感性详见 <a href="chain.json">原生链路数据</a>。</p></section>
<footer>${r.uniqueCandidates.toLocaleString('en-US')} 个几何候选，${r.scoredVariants.toLocaleString('en-US')} 次铭文／配色组合评分。只按数值选择结果；所有图形均为原生渲染。<br>
“极限搜索”指本次有限搜索找到的最好结果，不代表全局最优。每个候选都限制实际负载 ≤ ${r.profile.fixedLoadLimit}，允许留空；铭文的承载增益照常参与结构奖励。<br>
<a href="README.md">分析说明</a> · <a href="profile.json">完整终局配置</a> · <a href="search.json">全部结果</a> · <a href="designs.txt">导入设计包</a> · <a href="../amplifier-structure/gallery.html">上轮默认参数实验</a></footer>
<script>
const data=${JSON.stringify(data).replaceAll('<','\\u003c')};
const byId=new Map(data.finalists.map(c=>[c.id,c]));
const labels={old:'最佳旧式',naive:'朴素构筑',optimized:'优化构筑',extreme:'极限搜索'};
const f=x=>Number(x).toLocaleString('zh-CN',{maximumFractionDigits:2});
const fm=x=>x<2?Number(x).toFixed(5):f(x);
const sci=x=>Number(x).toExponential(3).replace('e+',' × 10^');
function name(c){
 if(c.p.family==='stack')return '同心圆／射线';
 if(c.p.family==='microstack')return '微缩同心圆堆';
 if(c.p.family==='mutated')return '自由笔画变异';
 const has=id=>c.laws.some(l=>l.id==='amp.'+id);
 if(has('align'))return has('tangent')?'双层环切':has('petals')?'双层花冠':'双层轮列';
 return has('tangent')?'环切圆链':has('petals')?'合瓣花冠':'圆组构筑';
}
function card(c,label){
 const o=objective.value,flow=c.runtime[o];
 return '<article><div class="stage">'+label+'</div><img src="'+c.svg+'" alt="'+name(c)+'"><h2>'+name(c)+'</h2>'+
 '<p class="mono">负载 '+f(c.load)+' / '+c.C+' · m '+f(c.m)+'</p><p class="metric">实际 ×'+fm(flow.effectiveM)+'</p>'+
 '<p class="mono">输出 '+sci(flow.output)+'/s<br>增加 '+sci(flow.added)+'/s</p>'+
 '<div class="detail">实际绘制 '+c.drawnCircles+' 圆 · '+c.drawnRays+' 射线'+
 '<br>吞吐 '+sci(c.throughputPerSecond)+'/s<br>铭文承载 '+f(c.effectiveCapacity)+
 ' · 染色吞吐 ×'+f(c.paint.capacity)+'<br>候选 #'+c.id+'</div></article>';
}
function update(){
 const o=objective.value,p=data.profile.inputs[o];
 input.textContent='固定输入 '+sci(p.raw)+'/s；资源已经过 '+p.depth+' 次增幅。图中“实际倍率”已包含本段吞吐限制与串联衰减。';
 const rows=view.value==='main'?[['old',data.familyWinners['stack/'+o]],...['naive','optimized','extreme'].map(s=>[s,data.winners[s+'/'+o]])]
  :data.finalists.filter(c=>view.value!=='previous'||c.p.family==='previous').sort((a,b)=>b.gains[o]-a.gains[o]).map(c=>[c.stage,c.id]);
 grid.innerHTML=rows.map(([s,id])=>card(byId.get(id),labels[s]||s)).join('');
}
objective.onchange=view.onchange=update;update();
</script></html>`)
console.log(resolve(dir, 'gallery.html'))
