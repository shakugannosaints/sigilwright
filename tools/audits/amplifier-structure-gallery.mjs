/** Render the recorded native search results; never chooses prettier substitutes. */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const dir = resolve(process.argv[2] ?? 'docs/reviews/2026-10-20/amplifier-structure')
const report = JSON.parse(readFileSync(resolve(dir, 'search.json'), 'utf8'))
const data = {
  candidates: report.finalists.map(({ doc, ...c }) => c),
  winners: report.winners, families: report.familyWinners,
  count: report.uniqueCandidates, seed: report.seed,
}
writeFileSync(resolve(dir, 'gallery.html'), `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>增幅阵 · 固定负载搜索</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{background:#11161b;color:#e5e1d8;font:15px/1.5 system-ui;margin:24px}
header{display:flex;gap:16px;align-items:start;justify-content:space-between;flex-wrap:wrap}h1{font-size:23px;margin:0}
p{margin:5px 0;color:#b4c1cc}select{font:inherit;padding:8px;margin:3px;background:#20303c;color:inherit;border:1px solid #566573;border-radius:5px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:16px}
article{border:1px solid #39434a;padding:15px;border-radius:9px;min-width:0}article img{width:100%;max-width:350px;display:block;margin:auto}
h2{font-size:18px;font-weight:500;margin:5px 0}.stage{color:#e8c47a;font-size:13px;letter-spacing:1px}
.nums{font-variant-numeric:tabular-nums;display:flex;gap:12px;flex-wrap:wrap;color:#e5e1d8}
.metric{font-size:20px;color:#e8c47a}.detail{font-size:12px;line-height:1.6;color:#94a7b6}
.baseline{padding:9px 12px;border-left:2px solid #798792;margin-top:12px;font-size:13px}
footer{margin-top:16px;font-size:12px;color:#95a6b4}
@media(max-width:780px){.grid{grid-template-columns:1fr}body{margin:16px}}
</style>
<header><div><h1>增幅阵 · 固定负载搜索</h1><p>只按产出选择候选，再检查图形。图案由游戏原生组件绘制。</p></div>
<div><select id="budget" aria-label="负载上限"><option value="24">负载上限 24</option><option value="60">负载上限 60</option></select>
<select id="objective" aria-label="输入规模"><option value="low">低输入</option><option value="medium">中输入</option><option value="high" selected>大流量</option></select>
<select id="view" aria-label="展示范围"><option value="main">三个搜索阶段</option><option value="all">全部分支与对抗候选</option></select></div></header>
<div class="baseline" id="baseline"></div><main class="grid" id="grid"></main>
<footer>${report.uniqueCandidates.toLocaleString('en-US')} 个不同候选 · 随机种子 ${report.seed} · 全规则掌握，精度 0.02，对称阶上限 12；调谐默认，染色／铭文为空，经济倍率为 1。
“极限搜索”表示本次搜索所得最好结果，不代表所有自由画法的全局最优。负载计入交点。</footer>
<script>
const data=${JSON.stringify(data).replaceAll('<','\\u003c')};
const stages={naive:'朴素构筑',optimized:'优化构筑',extreme:'极限搜索'};
const id=c=>'c'+c.C+'-'+c.id;
const byId=new Map(data.candidates.map(c=>[id(c),c]));
const f=x=>x.toLocaleString('zh-CN',{maximumFractionDigits:2});
function shapeName(c){
 const has=law=>c.laws.some(l=>l.id==='amp.'+law);
 if(has('align'))return has('tangent')?'双层环切':has('petals')?'双层花冠':'双层轮列';
 if(has('tangent'))return '环切圆链';
 if(has('petals'))return '合瓣花冠';
 if(c.p.family==='stack')return '同心圆与射线';
 if(c.p.family==='microstack')return '微缩圆堆';
 return '轮列构筑';
}
function card(c,stage){
 const flow=c.runtime[objective.value];
 return '<article><div class="stage">'+stages[stage]+'</div><img src="'+c.svg+'" alt="'+shapeName(c)+'"><h2>'+shapeName(c)+' · '+c.p.n+' 圆'+(c.p.layers?' × 2 层':'')+'</h2>'+
 '<p class="nums"><span>负载 '+f(c.load)+' / '+c.C+'</span><span>m '+f(c.m)+'</span><span>T '+f(c.T)+'</span></p>'+
 '<p class="metric">实际输出 '+f(flow.output)+'</p><p>相对输入 ×'+f(flow.effectiveM)+'</p>'+
 '<div class="detail">候选 #'+c.id+(c.p.ports?' · 完整径向出口':'')+
 (c.p.layers?' · '+(c.p.phase===0?'两层对齐':'层间错位'):'')+
 (c.p.filler?' · '+c.p.filler+' 个填充圆':'')+'</div></article>';
}
function update(){
 const C=Number(budget.value),o=objective.value;
 const old=byId.get(data.families[C+'/stack/'+o]);
 baseline.textContent='输入 I = '+f(o==='low'?1:o==='medium'?2*C:20*C)+
 '。同条件下搜索到的最佳旧式圆／射线构筑：输出 '+f(old.runtime[o].output)+'，倍率 ×'+f(old.runtime[o].effectiveM)+'，负载 '+f(old.load)+'。';
 grid.innerHTML=view.value==='main'
  ? Object.keys(stages).map(s=>card(byId.get(data.winners[s+'/'+C+'/'+o]),s)).join('')
  : data.candidates.filter(c=>c.C===C).sort((a,b)=>b.gains[o]-a.gains[o]).map(c=>card(c,c.stage)).join('');
}
budget.onchange=objective.onchange=view.onchange=update;update();
</script></html>`)
console.log(resolve(dir, 'gallery.html'))
