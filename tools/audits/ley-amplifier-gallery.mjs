/** Standalone viewer for the equal-ink native amplifier audit. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
const out = path.resolve(process.argv[2] ?? 'docs/reviews/2026-10-23/ley-amplifier-balance')
const audit = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const used = new Set(audit.results.flatMap(r => Object.values(r.winners).map(w => w.layout)))
const data = { ...audit, layouts: audit.layouts.filter(l => used.has(l.id)) }
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>精构与增幅链 · 等笔画收益核查</title><style>
:root{color-scheme:dark;--bg:#111719;--paper:#182125;--ink:#e9e7df;--dim:#a6b3b5;--gold:#dfbb78;--cyan:#8ed8d2;--red:#e5a1a0;--edge:#304044}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1440px;margin:auto;padding:40px 28px}h1{font:500 clamp(25px,3vw,39px)/1.4 Georgia,"Noto Serif SC",serif;margin:8px 0 16px}h2{font-size:19px;font-weight:500;margin:0 0 14px}p{margin:8px 0}.kicker{letter-spacing:.16em;color:var(--gold);font-size:12px}.dim{color:var(--dim)}a{color:var(--cyan)}.intro{max-width:1080px}.controls{display:flex;flex-wrap:wrap;gap:14px;margin:26px 0 20px;padding:18px;border:1px solid var(--edge);background:var(--paper)}label{display:grid;gap:5px;font-size:12px;color:var(--dim)}select,button{font:inherit;background:#10191d;color:var(--ink);border:1px solid #475354;padding:9px 12px;border-radius:3px}button{cursor:pointer}select:focus-visible,button:focus-visible{outline:2px solid var(--cyan)}.results{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.card{background:var(--paper);border:1px solid var(--edge);padding:20px;min-width:0}.card svg{display:block;width:100%;height:auto;background:#111a1d;margin:12px 0}.category{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--gold);font-size:18px}.value{font-size:27px;line-height:1.5;font-variant-numeric:tabular-nums}.fact{display:grid;grid-template-columns:1fr auto;gap:4px 10px;font-size:13px}.fact b{font-weight:400;color:var(--ink);font-variant-numeric:tabular-nums}.summary{padding:17px 20px;background:#202c2e;border-left:3px solid var(--gold);margin:16px 0 22px;font-size:17px}.charts{display:grid;grid-template-columns:1fr 1.3fr;gap:18px;margin:24px 0}.chart{width:100%;background:#151f22;border:1px solid var(--edge)}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;font-size:13px}th,td{padding:9px 11px;text-align:right;border-bottom:1px solid var(--edge);font-variant-numeric:tabular-nums}th:first-child,td:first-child{text-align:left}th{font-weight:500;color:var(--dim)}tr.selected{background:#2a3637}.details{padding:24px;border:1px solid var(--edge);margin:22px 0}details{margin-top:12px}summary{cursor:pointer;color:var(--cyan)}.warn{color:var(--red)}.ok{color:var(--cyan)}.legend{font-size:13px;margin-bottom:7px}.g{color:var(--gold)}.c{color:var(--cyan)}footer{border-top:1px solid var(--edge);padding-top:20px;color:var(--dim);font-size:12px}@media(max-width:950px){.results{grid-template-columns:1fr}.charts{grid-template-columns:1fr}.card svg{max-width:480px;margin:12px auto}.controls label{flex:1 1 160px}main{padding:22px 16px}}
</style><main><div class="kicker">SIGILWRIGHT · 2026 / 10 / 23 · READ-ONLY BALANCE AUDIT</div>
<h1>同样的笔画，进入增幅链后会怎样？</h1>
<p class="intro">用同一份毕业后归档的源阵、成长和增幅阵，比较精构示例、留出阵图间距的朴素直线、密集占位的原贯盘直线。每组阵图数与笔画数相同，所有增幅阵均投入生产；同一最大串联深度下，三类使用相同支链数，源阵等分供给。各类独立搜索支链长度与阵位顺序。</p>
<p class="dim intro">“精构基础”与“精构齐备”只改变新增精构成长；两者的原地脉研究和经济均已发展。隔离副本统一将地脉具名构型设为已收录。朴素与密集各搜索 24 个布局，每个布局逐笔选线，再搜索源阵位置和四种增幅顺序。</p>
<div class="controls"><label>精构成长<select id="profile"><option value="full">精构齐备</option><option value="base">精构基础</option></select></label>
<label>增幅阵样本<select id="amplifier"><option value="reference">存档中的增幅阵</option><option value="optimized">较高吞吐的几何样本</option></select></label>
<label>阵图与笔画预算<select id="example"><option value="beams">贯切束印 · 4 阵 / 8 笔</option><option value="orbits">三层开放弧轨 · 10 阵 / 6 笔</option><option value="junctions">交点承位 · 4 阵 / 8 笔</option><option value="combined">弧轨与束印 · 6 阵 / 7 笔</option><option value="orbits-9">双层四向 · 9 阵 / 10 笔</option><option value="orbits-17">双层八向 · 17 阵 / 14 笔</option></select></label>
<label>源阵输入<select id="input"><option value="actual">存档源阵实际产出</option><option value="low">低流量边界 · 吞吐的 10⁻³⁶</option><option value="capacity">输入等于吞吐</option><option value="saturated">饱和边界 · 吞吐的 10⁶</option></select></label>
<label>最大串联深度<select id="depth"></select></label></div>
<div id="summary" class="summary"></div><div id="cards" class="results"></div>
<div class="charts"><div><h2>差距随串联深度变化</h2><div class="legend"><span class="g">● 精构 / 朴素</span>　<span class="c">● 精构 / 高密度</span>　纵轴为对数</div><svg id="chart" class="chart" viewBox="0 0 520 290"></svg></div><div><h2>同一预算下的串并联对照</h2><div class="table-wrap"><table><thead><tr><th>最大串联深度</th><th>精构 / 朴素</th><th>精构 / 密集</th><th>增幅阵接入贡献*</th></tr></thead><tbody id="rows"></tbody></table></div><p class="dim">* 固定当前精构布局与接线，对比“仅生成阵获得精构加成”的反事实。它表示新增加成进入增幅阵后的贡献。各支链的实际级数显示在上方三张卡片中。</p></div></div>
<div class="details"><h2>如何读这份结果</h2><p>当前源阵与各级增幅阵都获得自己的点位倍率。前三个增幅级保留完整效果，从第四级起，每级实际倍率按 <code>0.67^(级数 − 3)</code> 取幂。吞吐、0.18% 跟随吞吐、涂色预算和串联履历均由正式求解器处理。</p><p>高密度组最小中心间距小于 0.107，包含相互重叠的阵图占位；它使用原贯盘直线、原共线／交汇／间距和具名构型。精构组使用同一套现行规则。图中的金点为源阵，青点为增幅阵，编号对应点位。</p><p class="dim">这是有限候选搜索和既有源阵的单一火通道对照。源阵的其他通道保持独立存储。四种输入中的“存档实际产出”经过完整 Game 蓝图复算，其余输入用于吞吐敏感性验证。这里的分类描述构造方式；视觉效果由实际图形供人判断。</p><p id="checks" class="dim"></p></div>
<footer><a href="README.md">阅读完整方法与结论</a> · <a href="summary.json">摘要数据</a> · <a href="audit.json.gz">完整审计数据</a><br>本轮保留正式玩法、系数、价格与玩家存档。源代码版本：${audit.sourceCommit.slice(0, 8)}。</footer>
</main><script>const data=${JSON.stringify(data).replace(/</g, '\\u003c')};
const $=id=>document.getElementById(id), layouts=Object.fromEntries(data.layouts.map(l=>[l.id,l]));
const names={crafted:'精心构筑',plain:'朴素构筑 · 候选最佳',dense:'高密度构筑 · 候选最佳'};
const fmt=n=>n>=1e5||n<.001?Number(n).toExponential(2):Number(n).toLocaleString('zh-CN',{maximumFractionDigits:n<10?3:2});
const raw=s=>{const n=Number(s);return Number.isFinite(n)?n.toExponential(3):s};
let zoomed=new Set();
function selection(){return data.results.filter(r=>r.profile===$('profile').value&&r.amplifier===$('amplifier').value&&r.example===$('example').value&&r.input===$('input').value)}
function picture(layout,w,zoom){
 const extent=zoom?Math.min(1.08,Math.max(...layout.points.map(p=>Math.hypot(p.x,p.y)))+.08):1.08;
 const stroke=.0035*extent, r=.052;
 return '<svg viewBox="'+[-extent,-extent,2*extent,2*extent].join(' ')+'" role="img" aria-label="阵图点位与实际线路"><circle cx="0" cy="0" r="1" fill="none" stroke="#34474b" stroke-width="'+stroke+'"/><g transform="scale(1,-1)" fill="none" stroke="#dfbb78" stroke-width="'+stroke+'">'+layout.path.map(d=>'<path d="'+d+'"/>').join('')+'</g>'+layout.points.map((p,i)=>'<g><circle cx="'+p.x+'" cy="'+(-p.y)+'" r="'+r+'" fill="'+(i===w.source?'#584627':'#192b2f')+'" fill-opacity=".75" stroke="'+(i===w.source?'#dfbb78':'#8ed8d2')+'" stroke-width="'+stroke+'"/><text x="'+p.x+'" y="'+(-p.y+.012)+'" fill="'+(i===w.source?'#f5ddb0':'#b2e5df')+'" font-size=".031" text-anchor="middle">'+(i===w.source?'G':i)+'</text><title>点位 '+i+' · 地脉倍率 '+layout.analysis[$('profile').value].mul[i].toFixed(3)+'</title></g>').join('')+'</svg>';
}
function render(reset=false){
 const list=selection();if(reset||!list.some(r=>r.depth===Number($('depth').value)))$('depth').innerHTML=list.map(r=>'<option value="'+r.depth+'">'+r.depth+' 级</option>').join('');
 const row=list.find(r=>r.depth===Number($('depth').value))||list[0];
 $('summary').innerHTML='当前精构是朴素的 <b>'+fmt(row.craftedToPlain)+' 倍</b>，是高密度的 <b class="'+(row.craftedToDense<1?'warn':'ok')+'">'+fmt(row.craftedToDense)+' 倍</b>。'+(row.craftedToDense<1?'高密度产出为精构的 '+fmt(1/row.craftedToDense)+' 倍。':'');
 $('cards').innerHTML=Object.entries(row.winners).map(([category,w])=>{
 const l=layouts[w.layout],a=l.analysis[row.profile],values=a.mul;
 return '<article class="card"><div class="category"><span>'+names[category]+'</span><button data-zoom="'+category+'">'+(zoomed.has(category)?'全盘':'放大')+'</button></div>'+picture(l,w,zoomed.has(category))+'<div class="dim">火通道最终产出 / 秒</div><div class="value">'+raw(w.output)+'</div><div class="fact"><span>相对朴素</span><b>'+fmt(w.factor/row.winners.plain.factor)+'×</b><span>阵图 / 笔画</span><b>'+row.nodes+' / '+row.strokes+'</b><span>最小中心间距</span><b>'+l.minGap.toFixed(4)+'</b><span>点位倍率范围</span><b>'+fmt(Math.min(...values))+'–'+fmt(Math.max(...values))+'×</b><span>原直线生效 / 精构关系</span><b>'+a.activeOldLines+' / '+a.relationCount+'</b><span>各支链级数</span><b>'+w.groups.map(g=>g.length).join(' + ')+'</b></div><details><summary>逐级实际收益</summary><div class="table-wrap"><table><thead><tr><th>点位</th><th>级</th><th>输入 / 吞吐</th><th>实际增幅</th></tr></thead><tbody>'+w.rows.map(s=>'<tr><td>'+s.point+'</td><td>'+s.depth+'</td><td>'+fmt(s.inputOverCapacity)+'</td><td>'+fmt(s.effectiveM)+'×</td></tr>').join('')+'</tbody></table></div></details></article>';
 }).join('');
 document.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>{const id=b.dataset.zoom;zoomed.has(id)?zoomed.delete(id):zoomed.add(id);render()});
 $('rows').innerHTML=list.map(r=>'<tr class="'+(r.depth===row.depth?'selected':'')+'"><td>'+r.depth+' 级</td><td>'+fmt(r.craftedToPlain)+'×</td><td class="'+(r.craftedToDense<1?'warn':'ok')+'">'+fmt(r.craftedToDense)+'×</td><td>'+fmt(r.winners.crafted.amplifierExtensionFactor)+'×</td></tr>').join('');
 const vals=list.flatMap(r=>[Math.log10(r.craftedToPlain),Math.log10(r.craftedToDense)]),lo=Math.floor(Math.min(0,...vals)),hi=Math.max(lo+1,Math.ceil(Math.max(...vals))),maxD=Math.max(...list.map(r=>r.depth));
 const X=d=>55+(d-1)/Math.max(1,maxD-1)*435,Y=v=>245-(v-lo)/(hi-lo)*215;
 let svg='';for(let p=lo;p<=hi;p++)svg+='<line x1="55" x2="490" y1="'+Y(p)+'" y2="'+Y(p)+'" stroke="'+(p===0?'#7d8a87':'#2d3d41')+'" stroke-dasharray="4 4"/><text x="45" y="'+(Y(p)+4)+'" fill="#a6b3b5" text-anchor="end" font-size="12">'+(p===0?'1×':'10^'+p)+'</text>';
 for(const [key,color] of [['craftedToPlain','#dfbb78'],['craftedToDense','#8ed8d2']]) {svg+='<polyline fill="none" stroke="'+color+'" stroke-width="2.5" points="'+list.map(r=>X(r.depth)+','+Y(Math.log10(r[key]))).join(' ')+'"/>';svg+=list.map(r=>'<circle cx="'+X(r.depth)+'" cy="'+Y(Math.log10(r[key]))+'" r="4" fill="'+color+'"><title>'+r.depth+' 级：'+fmt(r[key])+' 倍</title></circle>').join('')}
 svg+=list.map(r=>'<text x="'+X(r.depth)+'" y="268" text-anchor="middle" fill="#a6b3b5" font-size="12">'+r.depth+' 级</text>').join('');$('chart').innerHTML=svg;
}
for(const id of ['profile','amplifier','example','input'])$(id).onchange=()=>render(true);$('depth').onchange=()=>render();
$('checks').textContent=data.checks.geometryCalls.toLocaleString()+' 次几何结算 · '+data.results.length+' 组对照 · '+data.checks.nativeCalls.toLocaleString()+' 次原生增幅结算 · '+data.checks.graphChecks+' 次完整 Game 蓝图复算 · 最大相对误差 '+data.checks.maxRelativeError.toExponential(2)+'。';
render(true);</script></html>`
await fs.writeFile(path.join(out, 'gallery.html'), html)
console.log(JSON.stringify({ gallery: path.join(out, 'gallery.html'), layouts: data.layouts.length, cases: data.results.length }))
