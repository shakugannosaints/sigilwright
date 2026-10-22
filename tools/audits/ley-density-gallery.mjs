/** Offline viewer and report for the experimental density rules. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

const out = path.resolve('docs/reviews/2026-10-23/ley-density-experiment')
const audit = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))))
const summary = JSON.parse(await fs.readFile(path.join(out, 'summary.json'), 'utf8'))
const names = { beams: '贯切束印', orbits: '三层开放弧轨', junctions: '交点承位', combined: '弧轨与束印', 'orbits-9': '双层四向', 'orbits-17': '双层八向' }
const classicNames = { quad: '完全四线形', grid: '井田', pappus: '帕普斯构型', desargues: '德萨格构型' }
const examples = audit.layouts.filter(l => l.category === 'crafted' && l.origin === 'previous-search')
const used = new Set([...audit.results.flatMap(r => Object.values(r.winners).map(w => w.layout)),
  ...audit.probeResults.flatMap(r => [r.layout, r.reference]), ...audit.layouts.filter(l => l.category === 'classic').map(l => l.id)])
const data = { ...audit, layouts: audit.layouts.filter(l => used.has(l.id)).map(({ originalAnalysis, ...l }) => l), names, classicNames }
const options = (rows, name) => rows.map(r => `<option value="${r.id}">${name(r)}</option>`).join('')
const fixed = n => Number(n).toFixed(2)
const range = ns => `${fixed(Math.min(...ns))}–${fixed(Math.max(...ns))}`
const soft = summary.find(v => v.id === 'soft-6')
const legacyMax = Math.max(...audit.legacyDepthResults.map(r => r.craftedToDense))
const namedTail = audit.probeResults.find(r => r.layout === 'orbits-17/classic-desargues-tail' && r.variant === 'named-after' && r.profile === 'full' && r.amplifier === 'reference')
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>精构与密集 · 收益饱和实验</title><style>
:root{color-scheme:dark;--bg:#111719;--paper:#182125;--ink:#e9e7df;--dim:#a6b3b5;--gold:#dfbb78;--cyan:#8ed8d2;--red:#e5a1a0;--edge:#304044}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1440px;margin:auto;padding:36px 26px}h1{font:500 clamp(25px,3vw,38px)/1.4 Georgia,"Noto Serif SC",serif;margin:8px 0 16px}h2{font-size:20px;font-weight:500;margin:0 0 14px}p{margin:8px 0}.kicker{letter-spacing:.16em;color:var(--gold);font-size:12px}.dim{color:var(--dim)}a{color:var(--cyan)}.intro{max-width:1100px}.controls{display:flex;flex-wrap:wrap;gap:14px;margin:22px 0;padding:18px;border:1px solid var(--edge);background:var(--paper)}label{display:grid;gap:5px;font-size:12px;color:var(--dim)}select,button{font:inherit;background:#10191d;color:var(--ink);border:1px solid #475354;padding:9px 12px;border-radius:3px}button{cursor:pointer}select:focus-visible,button:focus-visible,input:focus-visible{outline:2px solid var(--cyan)}.results{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.card{background:var(--paper);border:1px solid var(--edge);padding:18px;min-width:0}.card svg{display:block;width:100%;height:auto;background:#111a1d;margin:12px 0}.category{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--gold);font-size:17px}.value{font-size:28px;font-variant-numeric:tabular-nums}.fact{display:grid;grid-template-columns:1fr auto;gap:4px 8px;font-size:13px}.fact b{font-weight:400;font-variant-numeric:tabular-nums}.summary{padding:17px 20px;background:#202c2e;border-left:3px solid var(--gold);margin:18px 0;font-size:17px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:26px 0}.chart{width:100%;background:#151f22;border:1px solid var(--edge)}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;white-space:nowrap;font-size:13px}th,td{padding:8px 10px;text-align:right;border-bottom:1px solid var(--edge);font-variant-numeric:tabular-nums}th:first-child,td:first-child{text-align:left}th{font-weight:500;color:var(--dim)}tr.selected{background:#2a3637}.panel{padding:24px;border:1px solid var(--edge);margin:24px 0}.warn{color:var(--red)}.ok{color:var(--cyan)}.g{color:var(--gold)}.c{color:var(--cyan)}.probe-pictures{display:grid;grid-template-columns:1fr 1fr;gap:18px}.probe-pictures svg{width:100%;max-height:360px;background:#111a1d}.step-picture svg{display:block;max-width:360px;width:100%;margin:auto}.step-controls{display:flex;gap:18px;align-items:center}.step-controls input{width:min(60%,430px)}footer{border-top:1px solid var(--edge);padding-top:20px;color:var(--dim);font-size:12px}@media(max-width:950px){.results,.columns,.probe-pictures{grid-template-columns:1fr}.card svg{max-width:480px;margin:12px auto}.controls label{flex:1 1 160px}main{padding:20px 14px}.panel{padding:18px}}
</style><main><div class="kicker">SIGILWRIGHT · 2026 / 10 / 23 · EXPERIMENT</div>
<h1>给密集路线保留强度，给精构留出优势</h1>
<p class="intro">候选规则把较高的旧点位倍率逐渐收拢，再用贯心相切、共心弧轨和交点承位补足基础收益、提供小幅精构奖励。生成阵与增幅阵使用相同的点位公式；增幅阵仍经过地镜与原有吞吐、串联结算。</p>
<p class="intro dim">本轮包含 ${audit.layouts.length} 个布局、6 套规则与 240 个重新选线的对照。常规链路的 ${audit.results.length / audit.variants.length} 组主比较中，“饱和上沿 6”的精构为密集的 ${fixed(soft.min)}–${fixed(soft.max)} 倍。正常具名构型和旧档长链的代价见下方边界检查。正式玩法保留当前版本。</p>
<div class="controls"><label>实验规则<select id="variant">${options([audit.variants.find(v => v.id === 'soft-6'), ...audit.variants.filter(v => v.id !== 'soft-6')], r => r.name)}</select></label>
<label>精构成长<select id="profile"><option value="full">精构齐备</option><option value="base">精构基础</option></select></label>
<label>增幅阵样本<select id="amplifier"><option value="reference">存档中的增幅阵</option><option value="optimized">较高吞吐的几何样本</option></select></label>
<label>预算与样例<select id="example">${options(examples, r => `${names[r.id]} · ${r.points.length} 阵 / ${r.lines.length} 笔`)}</select></label>
<label>输入<select id="input"><option value="actual">存档源阵实际产出</option><option value="low">低流量 · 吞吐的 10⁻³⁶</option><option value="capacity">输入等于吞吐</option><option value="saturated">饱和流量 · 吞吐的 10⁶</option></select></label>
<label>最大串联深度<select id="depth"></select></label></div>
<div id="summary" class="summary"></div><div id="cards" class="results"></div>
<div class="columns"><div><h2>差距随串联深度变化</h2><p class="dim"><span class="g">● 精构 / 疏排直线</span>　<span class="c">● 精构 / 密集</span>　纵轴为对数</p><svg id="chart" class="chart" viewBox="0 0 520 290"></svg></div><div><h2>各级链路</h2><div class="table-wrap"><table><thead><tr><th>最大深度</th><th>精构 / 疏排</th><th>精构 / 密集</th><th>密集 / 疏排</th></tr></thead><tbody id="rows"></tbody></table></div><p class="dim">同预算下，三类各自选择源阵位置、四种增幅排序与支链安排。源阵等分供给，各增幅阵均投入生产。</p><p id="legacy" class="warn"></p></div></div>
<div class="panel"><h2>逐笔构造</h2><p class="dim">这里使用“饱和上沿 6”、当前成长与存档增幅阵；完整图形使用当前预算中的全部阵图。收益是各前缀独立优化接线后的结果。</p><div class="step-controls"><label for="step">笔画</label><input id="step" type="range" min="0" max="8" value="8"><span id="stepLabel"></span></div><div class="columns"><div id="stepPicture" class="step-picture"></div><div id="stepNumbers"></div></div></div>
<div class="panel"><h2>保留正常的旧构型，需要付出多少？</h2><p>统一饱和会压低完整旧结构。把具名奖励放回饱和之后，可以减小降幅；同时，原具名规则把奖励送到全盘，旁边的密集堆叠也会获得这个乘数。</p><div class="table-wrap"><table><thead><tr><th>完整旧构型</th><th>原点位倍率</th><th>统一饱和 6</th><th>具名倍率置后</th></tr></thead><tbody id="classic"></tbody></table></div><p class="dim">“疏排直线”候选含规则网格。它们包含已有的编排价值；其胜出需要结合实际结构解读。</p></div>
<div class="panel"><h2>补充构造与反例</h2><p>检查局部贯切对、缩放后的结构，以及“真实具名核心 + 密集尾部”。下面始终采用当前成长与增幅样本的实际输入、最大串联深度。</p><div class="controls"><label>补充构造<select id="probe">${options([...audit.layouts.filter(l => l.id === 'orbits-17/classic-desargues-tail'), ...audit.layouts.filter(l => l.category === 'probe' && l.id !== 'orbits-17/classic-desargues-tail')], l => `${names[l.reference]} / ${l.probeType === 'named-tail' ? classicNames[l.id.split('classic-')[1].split('-tail')[0]] + ' + 密集尾部' : l.probeType === 'local-pairs' ? '局部贯切对' : '缩放 ' + l.id.split('/').at(-1)}`)}</select></label><label>对照规则<select id="probeRule"><option value="soft-6">饱和上沿 6</option><option value="named-after">具名倍率置后</option></select></label></div><div id="probeSummary" class="summary"></div><div id="probePictures" class="probe-pictures"></div></div>
<div class="panel"><h2>规则与验证范围</h2><p>旧点位倍率在 3 以内保留原值，超过 3 后逐渐接近 6。新关系按几何完成度补足同一份基础收益，再给出小幅奖励；本实验“精构齐备”的完整点位约为 7.12–7.22 倍。具名构型采用真实点线关系证明，参与证明的阵图保留完整间距。</p><p>主比较使用三级完整增幅，其后沿用每级 0.67 的指数衰减。额外的 16 级完整增幅压力测试中，精构 / 密集最高仍达 ${fixed(legacyMax)} 倍。旧档的这一权益需要独立处理新增溢价的累计方式。</p><p class="dim">朴素组沿用上一轮候选并补充疏排直线搜索；密集组最小中心间距小于 0.107。搜索按基础收益选线、再比较实际输出，范围为有限候选和既有源阵的火通道。图形用于人工比较，审美与完整通关节奏各有独立验证范围。</p><p id="checks" class="dim"></p></div>
<footer><a href="README.md">完整方法与结果</a> · <a href="comparison.png">静态对照图</a> · <a href="summary.json">主比较摘要</a> · <a href="validation.json">原生验证记录</a> · <a href="audit.json.gz">完整数据</a><br>独立实验产物。页面脚本和全部选择状态经过离线检查；浏览器渲染与实际交互待实机验收。</footer></main>
<script>const data=${JSON.stringify(data).replace(/</g, '\\u003c')};
const $=id=>document.getElementById(id), layouts=Object.fromEntries(data.layouts.map(l=>[l.id,l]));
const fmt=n=>n>=1e5||n<.001?Number(n).toExponential(2):Number(n).toLocaleString('zh-CN',{maximumFractionDigits:n<10?3:2});
const range=ns=>fmt(Math.min(...ns))+'–'+fmt(Math.max(...ns));
const categories={crafted:'精构示例',plain:'疏排直线 · 候选最佳',dense:'密集直线 · 候选最佳'};let zoomed=new Set();
function selection(){return data.results.filter(r=>['variant','profile','amplifier','example','input'].every(id=>r[id]===$(id).value))}
function picture(l,source,zoom=false,count=l.lines.length){
 const extent=zoom?Math.min(1.08,Math.max(...l.points.map(p=>Math.hypot(p.x,p.y)))+.08):1.08,s=.0035*extent;
 return '<svg viewBox="'+[-extent,-extent,2*extent,2*extent].join(' ')+'" role="img" aria-label="实际点位与线路"><circle cx="0" cy="0" r="1" fill="none" stroke="#34474b" stroke-width="'+s+'"/><g transform="scale(1,-1)" fill="none" stroke="#dfbb78" stroke-width="'+s+'">'+l.path.slice(0,count).map(d=>'<path d="'+d+'"/>').join('')+'</g>'+l.points.map((p,i)=>'<g><circle cx="'+p.x+'" cy="'+(-p.y)+'" r=".052" fill="'+(i===source?'#584627':'#192b2f')+'" fill-opacity=".75" stroke="'+(i===source?'#dfbb78':'#8ed8d2')+'" stroke-width="'+s+'"/><text x="'+p.x+'" y="'+(-p.y+.012)+'" fill="#c8ddda" font-size=".031" text-anchor="middle">'+(i===source?'G':i)+'</text></g>').join('')+'</svg>'
}
function renderStep(reset=false){
 const l=layouts[$('example').value];$('step').max=l.lines.length;if(reset)$('step').value=l.lines.length;
 const n=Math.min(l.lines.length,Number($('step').value)),r=data.steps.find(r=>r.profile===$('profile').value&&r.example===l.id&&r.step===n);
 $('stepLabel').textContent=n+' / '+l.lines.length+' 笔';$('stepPicture').innerHTML=picture(l,r.source,false,n);
 $('stepNumbers').innerHTML='<p>点位倍率：<b>'+range(r.mul)+'×</b></p><p>最终产出 / 原源阵产出：<b>'+fmt(r.outputOverSource)+'×</b></p><p class="dim">金色点位是当前前缀的源阵，其余点位均为增幅阵。</p>';
}
function renderProbe(){
 const r=data.probeResults.find(r=>r.layout===$('probe').value&&r.variant===$('probeRule').value&&r.profile===$('profile').value&&r.amplifier===$('amplifier').value);
 $('probeSummary').innerHTML='补充构造 / 对应精构示例：<b class="'+(r.probeToCrafted>1.000001?'warn':'ok')+'">'+fmt(r.probeToCrafted)+' 倍</b> · '+layouts[r.layout].points.length+' 阵 / '+layouts[r.layout].lines.length+' 笔 · '+r.depth+' 级链';
 $('probePictures').innerHTML=[['对应精构示例',r.crafted],['补充构造',r.challenger]].map(([name,w])=>'<div><p>'+name+'</p>'+picture(layouts[w.layout],w.source)+'<p class="dim">点位倍率 '+range(layouts[w.layout].analysis[r.profile][r.variant].mul)+'×</p></div>').join('');
}
function render(reset=false){
 const list=selection();if(reset||!list.some(r=>r.depth===Number($('depth').value)))$('depth').innerHTML=list.map(r=>'<option value="'+r.depth+'">'+r.depth+' 级</option>').join('');
 const row=list.find(r=>r.depth===Number($('depth').value))||list[0];
 $('summary').innerHTML='精构 / 密集：<b class="'+(row.craftedToDense<1?'warn':'ok')+'">'+fmt(row.craftedToDense)+'×</b>　密集 / 疏排直线：<b>'+fmt(row.denseToPlain)+'×</b>　精构 / 疏排直线：<b>'+fmt(row.craftedToPlain)+'×</b>';
 $('cards').innerHTML=Object.entries(row.winners).map(([category,w])=>{const l=layouts[w.layout],a=l.analysis[row.profile][row.variant],f=l.features[row.profile];return '<article class="card"><div class="category"><span>'+categories[category]+'</span><button data-zoom="'+category+'">'+(zoomed.has(category)?'全盘':'放大')+'</button></div>'+picture(l,w.source,zoomed.has(category))+'<div class="dim">最终火产出 / 疏排直线</div><div class="value">'+fmt(w.value/row.winners.plain.value)+'×</div><div class="fact"><span>阵图 / 笔画</span><b>'+row.nodes+' / '+row.strokes+'</b><span>最小中心间距</span><b>'+l.minGap.toFixed(4)+'</b><span>点位倍率</span><b>'+range(a.mul)+'×</b><span>真实具名结构</span><b>'+(f.strictNamed.map(id=>data.classicNames[id]).join('、')||'—')+'</b><span>各支链级数</span><b>'+w.groups.map(g=>g.length).join(' + ')+'</b></div></article>'}).join('');
 document.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>{const id=b.dataset.zoom;zoomed.has(id)?zoomed.delete(id):zoomed.add(id);render()});
 $('rows').innerHTML=list.map(r=>'<tr class="'+(r.depth===row.depth?'selected':'')+'"><td>'+r.depth+'</td><td>'+fmt(r.craftedToPlain)+'×</td><td>'+fmt(r.craftedToDense)+'×</td><td>'+fmt(r.denseToPlain)+'×</td></tr>').join('');
 const values=list.flatMap(r=>[Math.log10(r.craftedToPlain),Math.log10(r.craftedToDense)]),lo=Math.floor(Math.min(0,...values)),hi=Math.max(lo+1,Math.ceil(Math.max(...values))),maxD=Math.max(...list.map(r=>r.depth)),X=d=>55+(d-1)/Math.max(1,maxD-1)*435,Y=v=>245-(v-lo)/(hi-lo)*215;
 let svg='';for(let p=lo;p<=hi;p++)svg+='<line x1="55" x2="490" y1="'+Y(p)+'" y2="'+Y(p)+'" stroke="'+(p===0?'#778883':'#2d3d41')+'" stroke-dasharray="4 4"/><text x="45" y="'+(Y(p)+4)+'" fill="#a6b3b5" text-anchor="end" font-size="12">'+(p===0?'1×':'10^'+p)+'</text>';
 for(const [key,color] of [['craftedToPlain','#dfbb78'],['craftedToDense','#8ed8d2']]){svg+='<polyline fill="none" stroke="'+color+'" stroke-width="2.5" points="'+list.map(r=>X(r.depth)+','+Y(Math.log10(r[key]))).join(' ')+'"/>';svg+=list.map(r=>'<circle cx="'+X(r.depth)+'" cy="'+Y(Math.log10(r[key]))+'" r="4" fill="'+color+'"><title>'+r.depth+' 级：'+fmt(r[key])+' 倍</title></circle>').join('')}
 svg+=list.map(r=>'<text x="'+X(r.depth)+'" y="268" text-anchor="middle" fill="#a6b3b5" font-size="12">'+r.depth+' 级</text>').join('');$('chart').innerHTML=svg;
 const stress=data.legacyDepthResults.find(r=>r.profile===row.profile&&r.amplifier===row.amplifier&&r.example===row.example&&r.input===row.input);
 $('legacy').textContent='旧档 16 级完整增幅压力测试（饱和上沿 6、'+stress.depth+' 级链）：精构 / 密集 '+fmt(stress.craftedToDense)+' 倍。';
 renderStep(reset);renderProbe();
}
for(const id of ['variant','profile','amplifier','example','input'])$(id).onchange=()=>render(true);$('depth').onchange=()=>render();$('step').oninput=()=>renderStep();$('probe').onchange=renderProbe;$('probeRule').onchange=renderProbe;
$('classic').innerHTML=data.layouts.filter(l=>l.category==='classic').map(l=>'<tr><td>'+data.classicNames[l.id.slice(8)]+'</td><td>'+range(l.features.full.old)+'×</td><td>'+range(l.analysis.full['soft-6'].mul)+'×</td><td>'+range(l.analysis.full['named-after'].mul)+'×</td></tr>').join('');
$('checks').textContent=data.validation.nativeStages.toLocaleString()+' 次原生增幅结算，'+data.validation.nativeGraphs+' 次主比较与 '+data.validation.nativeProbeGraphs+' 次补充构造完整 Game 蓝图复算。最大相对误差 '+data.validation.maxRelativeError.toExponential(2)+'。48 项角色、顺序、重描与分段检查通过。';render(true);
</script></html>`
await fs.writeFile(path.join(out, 'gallery.html'), html)

const actualRows = soft.actual.filter(r => r.depth === r.nodes - 1)
const oldControls = audit.layouts.filter(l => l.category === 'classic')
const md = `# 精构与密集：收益饱和实验

本轮把用户的新要求作为目标：高密度仍是有力的选择，精心编排保留稳定优势。交付为隔离实验、实际赢家图与可复算数据。生产源码、研究价格、正式 Wiki 和玩家存档保留当前版本。

[交互对照页](gallery.html) · [静态对照图](comparison.png)

## 结果

“饱和上沿 6”在 384 组主比较中满足精构高于密集，精构 / 密集为 **${fixed(soft.min)}–${fixed(soft.max)} 倍**；密集 / 疏排直线为 **${fixed(soft.denseToPlain[0])}–${fixed(soft.denseToPlain[1])} 倍**。这是对本次候选池的结论，包含重新优化的密集构筑。

齐备精构成长、存档增幅阵、实际源阵、使用全部增幅阵时：

| 构型 | 阵 / 笔 | 最大链深 | 疏排直线 | 高密度 | 精构 | 精构 / 密集 |
|---|---:|---:|---:|---:|---:|---:|
${actualRows.map(r => `| ${names[r.example]} | ${r.nodes} / ${r.strokes} | ${r.depth} | 1 | ${fixed(r.denseToPlain)} | ${fixed(r.craftedToPlain)} | ${fixed(r.craftedToDense)} |`).join('\n')}

其中 17 阵 / 14 笔的精构从原规则的密集组约 0.28 倍，变为约 ${fixed(actualRows.find(r => r.example === 'orbits-17').craftedToDense)} 倍。4 阵 / 8 笔时，高密度仍约为疏排直线的 19.16 倍，保留了独立用途。

## 候选规则

1. 四个主要具名构型按项目既有模板证明点线关联，映射的阵图中心间距至少 0.107，关联容差 0.003；保留额外点线。最多 100000 次回溯访问，本批全部得到确定结果。
2. 对校正具名识别后的旧倍率 L 使用连续饱和函数：L ≤ 3 时保留 L，否则 S(L) = 3 + 3 × (1 − exp(−(L−3)/3))。高密度的基础收益逐渐接近 6。
3. 几何完成度 q 来自正式检测器选用的关系：贯切完成度 / 0.8，弧轨与径向完成度 / 1.75，交点完成度 / 0.35；最强家族加其余家族的 15%，上限为 1。新关系提供 B = max(S(L), 1 + 5 × min(1, 2q))。
4. 最终点位倍率为 B × (1 + min(0.25, 0.12 × q × 成长强度))。成长复用当前研究、星图与改写夹具。角色一致：生成阵获得产出倍率，增幅阵通过原地镜将该倍率用于 m。

这会调整新加成的数值表达：几何先补足同一份基础收益，再给小幅溢价。原增幅阵内部构造、吞吐、涂色、链权重和价格均沿用当前结算。

| 对照规则 | 精构 / 密集范围 | 密集 / 疏排范围 | 主比较中密集胜出 |
|---|---:|---:|---:|
${summary.map(s => `| ${s.name} | ${fixed(s.min)}–${fixed(s.max)} | ${fixed(s.denseToPlain[0])}–${fixed(s.denseToPlain[1])} | ${s.violations} / 384 |`).join('\n')}

硬合并把相互重叠的阵图合为一个占位，再重算旧规则。测试中密集全面落后疏排，和本轮目标冲突；柔和饱和保留了密集路线的产出。

## 两个需要继续解决的代价

### 正常的旧具名构型也受到压缩

| 正常构型 | 原点位倍率 | 统一饱和 6 | 具名倍率置后 |
|---|---:|---:|---:|
${oldControls.map(l => `| ${classicNames[l.id.slice(8)]} | ${range(l.features.full.old)} | ${range(l.analysis.full['soft-6'].mul)} | ${range(l.analysis.full['named-after'].mul)} |`).join('\n')}

统一饱和的点位降幅约 10%–72%，会经链路进一步影响生产。“保留原有正常构筑数值”在这一版只实现了低倍率区域，完整旧结构仍受影响。

把真实具名倍率放在饱和之后，能减轻降幅；真实井田等旧结构也会超过部分新弧轨样例。旧直线候选中的规则网格本身具有精心编排价值，因此其胜出应按实际结构解读。

但具名奖励沿用全盘发放时，“10 阵德萨格核心 + 7 阵密集尾部”的 17 阵 / 14 笔混合构筑，在齐备成长、存档增幅阵、实际输入下达到弧轨样例的 **${fixed(namedTail.probeToCrafted)} 倍**（基础精构成长下约 48.01 倍）。这一反例经过完整 Game 蓝图复算。统一饱和版则约为弧轨的 0.50 倍。

后续应优先验证：把旧结构的保留额度绑定到实际参与其几何证明的点位与支撑，限制具名核心对密集尾部的全盘外溢。这样有机会同时保留正常旧精构的价值和密集路线的合理强度。

### 长链的新增溢价仍会逐级累乘

主样本为前三个增幅级保留完整倍率，后续级数按 0.67^(级数−3) 取幂。在保留旧档 16 级完整增幅的压力测试中，17 阵齐备弧轨 / 密集在实际源阵下达到 10.44–12.15 倍，四种输入最高 **${fixed(legacyMax)} 倍**。这部分是独立公式的敏感性结果，主验证的原生复算使用实际归档的三级完整增幅。

因而统一压小每点溢价能缓和常规链差距，却仍需要针对新增溢价的链内累计预算。后续可以保留每级的旧基础倍率，让所有阵图的新增溢价进入同一条流的累计池；加入几何更好的增幅阵继续提高该池，累计收益逐渐饱和。分流与合流时需要保留原有生产与链履历语义。

## 方法与范围

- 复用上一轮 246 个布局；5 个预算分别追加 48 个固定种子点集和重新选线结果，共 240 个。候选线覆盖所有点对与 24 个额外方向，先逐笔贪心，再做一轮替换。点集为有限采样；选线目标为对数和、倍率和、前四点加权三种基础收益目标。源位与接线排序在此后独立比较。
- 两个精构成长档、两个增幅阵、六个精构例子、多种深度和四种输入，每条候选规则 384 组对照，六条规则共 ${audit.results.length} 组。
- 18 个旋转／平移／微扰保留样本，产生 72 组最大链深复核，统一饱和版仍领先密集。
- 四个正常具名构型；30 个补充布局，含 18 个缩放、6 个局部贯切对、6 个具名核心加密集尾部。两条候选规则产生 240 组补充比较。
- 6 个精构样例、2 个成长档的全部笔画前缀，共 ${audit.steps.length} 个结果。按每个前缀重新选源位与接线后，产出随笔画数保持单调。局部贯切对在 4 阵 / 8 笔预算下可与束印同收益；这种局部符印构造符合“魔法感”可由局部关系形成的目标。缩放时阵图占位半径固定，贯切关系需要重新作图，缩放后的损失主要来自相切关系与占位间距的变化。
- 所有对照使用相同阵图数、笔画数、源阵、增幅阵和成长；每组一座生成阵、其余全为增幅阵。相同最大深度下支链数相同，等分供给；遍历全部源位和四种确定性排列。朴素／密集分组按中心间距 0.107 划分，主对照使用旧贯盘直线。补充布局单列，便于检查原分组遗漏的混合构筑。
- 隔离夹具主动解锁新增几何研究；齐备档附加深化 5 级、改写 3 级与三颗星。所有具名收录在夹具中统一激活。原档付费进度和玩家实时存档各自保留。
- 原源阵为 d852，火产出 4.4683473343676665e163/s；增幅样本和归档 SHA 继承上一轮审计。火通道以外的产出保持独立。当前证据属于有限搜索，独立审美评价和完整通关时长仍需另外验证。

## 已执行验证

- ${audit.validation.nativeStages} 次正式增幅结算；${audit.validation.nativeGraphs} 次主比较完整 Game 蓝图、${audit.validation.nativeProbeGraphs} 次补充构造完整蓝图。实验点位倍率注入隔离 Game，后续使用原生产求解器；这项验证覆盖公式与正式链路的一致性。
- 最大相对误差 ${audit.validation.maxRelativeError.toExponential(3)}。
- 48 项角色互换、绘制顺序、重复笔画、分段检查；角色和顺序保持结果，重描和分段收益保持原值或降低。
- 归档及 7 个生产源码指纹核对。新脚本仅被审计工具导入。
- HTML 脚本与选择状态由离线最小 DOM 验证；浏览器排版、指针操作和实际游戏 UI 各有独立验收范围。
- 静态 PNG 从审计几何数据直接生成并人工查看，包含 4 阵 / 8 笔与 17 阵 / 14 笔两组实际赢家；SVG 源图同时保存。

## 复现

在仓库根目录按顺序执行：

\x60\x60\x60powershell
node tools/audits/ley-density-experiment.mjs
node tools/audits/ley-density-verify.mjs
node tools/audits/ley-density-gallery.mjs
node tools/audits/ley-density-checks.mjs
\x60\x60\x60

静态图使用已有的 sharp。将 NODE_PATH 指向本机桌面运行时提供的 node_modules 后，执行 \x60node tools/audits/ley-density-figure.mjs\x60；具体运行时位置以当前 load_workspace_dependencies 返回值为准。

临时 Vite SSR 缓存使用本轮创建的 F:/temp/codex/ley-density-* 目录，完成后仅清理本次进程创建的缓存。完整数据以 audit.json.gz 保存；summary.json 只统计主比较，混合构筑反例记录在完整数据的 probeResults。

建议采用柔和饱和作为继续试验的基础；下一版先保护正常旧结构、约束具名奖励外溢和长链新增溢价，再评估生产接入。
`
await fs.writeFile(path.join(out, 'README.md'), md)
console.log(JSON.stringify({ gallery: path.join(out, 'gallery.html'), cases: audit.results.length, layouts: data.layouts.length, report: path.join(out, 'README.md') }))
