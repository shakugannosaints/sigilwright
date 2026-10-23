/** Exact-layout review of common occupancy parameters and spacing responses. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'

const out = path.resolve('docs/reviews/2026-10-23/ley-crowding-sweep')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const validation = JSON.parse(await fs.readFile(path.join(out, 'validation.json'), 'utf8'))
const names = { 'classic-quad': '完全四线形', 'classic-grid': '井田', 'classic-pappus': '帕普斯', 'classic-desargues': '德萨格',
  beams: '贯切束印', orbits: '三层开放弧轨', junctions: '交点承位', combined: '弧轨与束印', 'orbits-9': '双层四向', 'orbits-17': '双层八向' }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const pct = n => `${(n * 100).toFixed(1)}%`, ratio = n => n.toFixed(3), band = xs => xs.map(pct).join('–')
const layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
const selected = ['r107-p35', 'r115-p35', 'r110-p75', 'r115-p100']
const main = data.results.filter(r => r.profile === 'full' && r.amp === 'reference' && r.input === 'actual' && r.depth === layouts[r.example].points.length - 1)
const getMain = (variant, example) => main.find(r => r.variant === variant && r.example === example)
const getSpacing = (variant, ref, gap) => data.spacing.find(r => r.profile === 'full' && r.amp === 'reference' && r.variant === variant && r.example === `${ref}/spacing-${gap}`)
const counts = l => `井田 ${l.relations.full['structure:grid'] ?? 0} · 切触 ${l.relations.full.tangent ?? 0}`
const graphic = (layout, attrs = '') => `<svg ${attrs} viewBox="-1.08 -1.08 2.16 2.16" aria-label="${esc(layout.id)}"><circle r="1" fill="#101a20" stroke="#344a52" stroke-width=".004"/><g transform="scale(1,-1)"><g fill="none" stroke="#d9bd83" stroke-width=".005">${layout.paths.map(d => `<path d="${d}"/>`).join('')}</g>${layout.points.map(p => `<circle cx="${p.x}" cy="${p.y}" r=".052" fill="#21383d" stroke="#b1e2d2" stroke-width=".006"/>`).join('')}</g></svg>`
const variantTable = data.summary.variants.map(v => `| ${v.radius.toFixed(3)} / ${v.overlap.toFixed(2)} | 100% | ${v.coreWins}/174 | ${v.denseWins}/576 | ${band(v.denseRetained)} | ${ratio(1 / v.highlights.find(h => h.example === 'orbits-9').plainToDense)} |`).join('\n')
const classic = data.layouts.filter(l => l.category === 'classic')
const regularRows = classic.map(l => {
  const rows = data.normal.filter(r => r.example === l.id && r.amp === 'reference' && r.input === 'actual')
  const values = rows.map(r => r.plans.baseline.value / r.plans.current.value)
  return `| ${names[l.id]} | ${l.minGap.toFixed(5)} | 100% | ${band([Math.min(...values), Math.max(...values)])} |`
}).join('\n')
const coreGroups = data.summary.variants[0].coreFull
const spacingRef = '9/10/dense/23', gentle = 'r115-p35'
const readme = `# 地脉共同拥挤参数试验

结论：共同占位折减能温和调整相贴构筑，并保持本轮四个正常具名模板的产出。较强折减能使固定同核心样本全部由编排侧领先，同时扩大大规模构筑与长链的差距。间距响应检查发现，紧凑井田稍微拉开后仍保留主要关系并重新领先疏排井田，因此本轮结果适合作为占位参数依据，整体构筑平衡仍需继续处理链路重复放大。

[交互图集](gallery.html) · [真实构图](spacing.png) · [数据摘要](summary.json) · [原生验证](validation.json)

## 只改变共同占位参数

沿用上一轮固定权重：四线形 ${data.weights.quad.toFixed(8)}、井田 ${data.weights.grid.toFixed(8)}、帕普斯 ${data.weights.pappus.toFixed(8)}、德萨格 ${data.weights.desargues.toFixed(8)}。完整结构证明、实际参与者、支撑分配、最强解释去重、支撑递减和分数换算保持相同。生成阵、增幅阵共用点位结算。

每个点的拥挤量为 Cᵢ = 1 + Σ max(0, 1 − (dᵢⱼ / r)²)²，自由度为 Cᵢ⁻ᵖ；一份已分配的点对支撑乘以双方自由度。r 表示发生占位影响的中心间距，p 控制折减强度。扫描 r = 0.107 / 0.110 / 0.115，p = 0.35 / 0.50 / 0.75 / 1.00，共 12 组。

实验基线是上一轮奖励校准版的 r=0.107、p=0.35。共心弧轨识别也使用 0.107；本轮通过独立的拥挤量覆盖值调整占位，几何识别容差沿用归档值。所有结构按共同距离规则处理。

## 正常构型保持多少

| 模板 | 最小中心间距 | 本轮 12 组参数的产出保留率 | 相对正式规则的实际输入产出范围 |
|---|---:|---:|---:|
${regularRows}

144 个模板／成长／参数分析状态完全一致，720 个正常构型收益条件沿用上轮产出。表中“本轮保留率”相对奖励校准版；最后一列相对正式规则，覆盖三档精构成长、归档增幅阵、实际输入及各最大链深。四个模板均自然处于拥挤半径外，结果来自共同规则。其几何变形和玩家自建变体仍按各自真实间距结算。

## 参数全表

| r / p | 正常模板保留 | 同核心编排领先 | 密集领先原样例 | 密集赢家产出保留范围 | 紧凑井田 / 疏排井田 |
|---|---:|---:|---:|---:|---:|
${variantTable}

前两个领先计数分别覆盖 174 个固定同核心条件、576 个原样例对照条件。密集保留范围覆盖三档精构成长、两种增幅阵、四种输入和采样链深；每侧均重新选择源位和链路。最后一列固定齐备成长、归档增幅阵、实际输入和完整单链。疏排与密集按位置分类，搜索赢家可以同时拥有完整具名结构和精构关系；“疏排搜索赢家”代表这一候选池的最优结果。

r=0.115、p=0.35 是本轮较温和的候选：密集赢家保留 72.9%–98.8% 产出，紧凑井田相对疏排井田从 1.044 倍变成 0.968 倍；同核心的 24 个原落后条件依然落后。r=0.110、p=0.75 将同核心领先条件增至 171/174；剩余三项均为优化增幅阵、最大链深 4 的九阵四线形尾部。p=1.00 在三个半径下均实现固定核心 174/174 领先，但强惩罚的构筑代价需要与收益差距一起衡量。

齐备成长、归档增幅阵、实际输入、完整单链的同核心配对：

| 核心与预算 | 基线 | 0.115 / 0.35 | 0.110 / 0.75 | 0.115 / 1.00 |
|---|---:|---:|---:|---:|
${coreGroups.map((r, i) => `| ${names[r.core]} · ${r.arrays} 阵 | ${selected.map(id => ratio(data.summary.variants.find(v => v.id === id).coreFull[i].ratio)).join(' | ')} |`).join('\n')}

各列均为编排 / 密集。最强参数下，17 阵四线形一组达到 8.436 倍，而基线为 2.727 倍；17 阵原样例对照中的密集赢家保留约 34.6% 产出。这表明提高胜出率与保留密集流派竞争力需要同时评估。

## 玩家稍微拉开后的结果

在原 662 个固定候选之外，对两组实际紧凑赢家统一缩放点位和笔画，加入最小间距 0.105、0.107、0.110、0.115、0.116、0.120、0.130、0.150 的 16 个独立响应样本。每次缩放重新识别几何关系、重新分配支撑和搜索源位／路线。响应样本单独列示，固定候选的胜出计数仍使用原集合。

九阵十笔井田在齐备成长、归档增幅阵、实际输入、完整链下：

| 构图 | 最小中心间距 | 完整井田 / 切触 | 基线：相对疏排井田 | 0.115 / 0.35：相对疏排井田 |
|---|---:|---:|---:|---:|
| 相贴原图 | 0.104 | 1 / 4 | ${ratio(1 / getMain(data.baseline, 'orbits-9').plainToDense)} | ${ratio(1 / getMain(gentle, 'orbits-9').plainToDense)} |
${['0.110', '0.115', '0.116'].map(gap => {
  const l = layouts[`${spacingRef}/spacing-${gap}`]
  return `| 拉开至 ${gap} | ${l.minGap.toFixed(3)} | ${l.relations.full['structure:grid'] ?? 0} / ${l.relations.full.tangent ?? 0} | ${ratio(getSpacing(data.baseline, spacingRef, gap).plan.value / getMain(data.baseline, 'orbits-9').winners.plain.value)} | ${ratio(getSpacing(gentle, spacingRef, gap).plan.value / getMain(gentle, 'orbits-9').winners.plain.value)} |`
}).join('\n')}

0.115 间距在全部 12 组参数下都得到相同产出，约为疏排井田的 1.052 倍。它保留完整井田和四组已识别切触，并自然处于本轮占位范围之外。继续拉到 0.116 时，切触计数变为零，井田本体继续成立。这反映几何识别容差与占位范围的共同影响。四阵八笔的另一紧凑样本拉到 0.115 时也提高了收益，并从 19 组交汇变成 22 组；应把关系变化和占位变化分别解释。

这些紧凑井田本身具有规则结构，作为高收益紧凑流派有合理性。图集按实际坐标展示整个布局。判定编排质量还需结合线条组织、关系分布与绘制体验，最小间距只能衡量占位。

## 长链与成长

本轮链路沿用正式增幅器的吞吐、跟随与逐级衰减。固定全部阵图预算，最大链深较短时通过真实加权分流器组成并联分支。全部源位与四种确定性排序组成有限路线搜索。

| r / p | 旧档 16 级完整增幅，实际输入的样例 / 密集范围 | 四种输入的范围 |
|---|---:|---:|
${selected.map(id => {
  const rows = data.stress.filter(r => r.variant === id && r.input === 'actual'), values = rows.map(r => r.craftedToDense), s = data.summary.variants.find(v => v.id === id)
  return `| ${s.name} | ${[Math.min(...values), Math.max(...values)].map(ratio).join('–')} | ${s.stress.map(ratio).join('–')} |`
}).join('\n')}

占位折减改变局部倍率，增幅链继续累计这些差异。更强折减能扩大精构优势，也会扩大已有较强样例的领先。整体目标应把温和占位参数和链路重复放大分别验证；本轮建议保留 0.115 / 0.35 作为占位候选，并优先验证链路收益的统一约束，再决定最终参数。

基础／中段／齐备分别配置精构研究 0/2/5、改写 0/1/3 和星图 0/0/3，强度 1/1.13/1.35，基础经济沿用同一份归档。完整章节进度与其他元素通道属于后续验证范围。每组几何样例只代表一种具体绘法，固定候选最优与全局构筑最优有不同验证范围。

## 验证与复现

- 678 个布局；1986 个原布局／成长状态逐点复现上轮奖励校准版，关系计数完全相同。
- ${data.results.length} 个样例对照、${data.core.length} 个同核心条件、${data.spacing.length} 个间距响应条件、${data.stress.length} 个旧档压力条件与 ${data.normal.length} 个正常构型条件。
- ${validation.independentScores} 个点位分数通过独立成对累加复算；${validation.rolePermutations} 个布局／成长状态交换生成角色和点位名称，结算一致。
- ${validation.nativeStages} 次正式增幅阶段复算、${validation.nativeGraphs} 次原生 Game 蓝图，其中 ${validation.branchedGraphs} 次含真实分流器树，${validation.legacyGraphs} 次使用旧档完整增幅。最大相对误差 ${validation.maxRelativeError.toExponential(3)}。
- ${validation.sourceFingerprints} 个生产与共同结算文件指纹保持相同。实验通过每点倍率注入原生结算，正式参数与玩家存档沿用当前版本。
- 脚本静态检查和图集离线 DOM 检查结果记录在 [offline-checks.json](offline-checks.json)。PNG 使用实际坐标生成；完整浏览器交互另有验证范围。

\`\`\`powershell
node tools/audits/ley-crowding-sweep.mjs
node tools/audits/ley-crowding-verify.mjs
node tools/audits/ley-crowding-report.mjs
node tools/audits/ley-crowding-checks.mjs
\`\`\`

PNG 生成使用本机已有 sharp，运行时可通过 load_workspace_dependencies 查找，并在当前进程设置 NODE_PATH。
`
await fs.writeFile(path.join(out, 'README.md'), readme)

const trimPlan = p => ({ layout: p.layout, value: p.value })
const used = new Set([...data.results.flatMap(r => Object.values(r.winners).map(w => w.layout)), ...data.core.flatMap(r => [r.arranged.layout, r.dense.layout]),
  ...data.spacing.flatMap(r => [r.reference, r.example]), ...classic.map(l => l.id)])
const payload = { names, variants: data.variants, baseline: data.baseline, summary: data.summary.variants,
  layouts: data.layouts.filter(l => used.has(l.id)).map(l => ({ id: l.id, points: l.points, paths: l.paths, minGap: l.minGap, lineCount: l.lines.length, relations: l.relations })),
  normal: data.normal.map(r => ({ profile: r.profile, amp: r.amp, example: r.example, input: r.input, depth: r.depth, overCurrent: r.plans.baseline.value / r.plans.current.value })),
  results: data.results.map(r => ({ ...r, winners: Object.fromEntries(Object.entries(r.winners).map(([k, p]) => [k, trimPlan(p)])) })),
  core: data.core.map(r => ({ ...r, arranged: trimPlan(r.arranged), dense: trimPlan(r.dense) })), spacing: data.spacing.map(r => ({ ...r, plan: trimPlan(r.plan) })) }
const script = `const D=${JSON.stringify(payload).replace(/</g, '\\u003c')};
const Q=id=>document.getElementById(id),E=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P=n=>(100*n).toFixed(1)+'%',F=n=>n.toFixed(3),L=Object.fromEntries(D.layouts.map(l=>[l.id,l]));
const draw=${graphic.toString().replace(/esc\(/g, 'E(')};
function render(){const p=Q('profile').value,a=Q('amp').value,x=Q('input').value,e=Q('example').value,v=Q('variant').value,requested=Q('depth').value;
const depth=requested==='full'?L[e].points.length-1:Math.min(Number(requested),L[e].points.length-1);
const rows=D.results.filter(r=>r.profile===p&&r.amp===a&&r.input===x&&r.example===e),r=rows.find(r=>r.variant===v&&r.depth===depth),b=rows.find(r=>r.variant===D.baseline&&r.depth===depth);
Q('comparison').innerHTML=['crafted','plain','dense'].map(k=>{const w=r.winners[k],l=L[w.layout];return '<article><h2>'+({crafted:'原几何样例',plain:'疏排搜索赢家',dense:'密集搜索赢家'}[k])+'</h2>'+draw(l,'class="plot"')+'<p>相对本条件原样例 <b>'+F(w.value/r.winners.crafted.value)+' ×</b></p><p>产出保留 '+P(w.value/b.winners[k].value)+' · '+l.points.length+' 阵 / '+l.lineCount+' 笔</p><p>井田 '+(l.relations[p]['structure:grid']||0)+' · 德萨格 '+(l.relations[p]['structure:desargues']||0)+' · 最小间距 '+F(l.minGap)+'</p></article>';}).join('');
Q('ratio').textContent='最大链深 '+depth+' · 样例 / 密集：'+F(b.craftedToDense)+' → '+F(r.craftedToDense)+'；疏排 / 密集：'+F(r.plainToDense);
Q('chains').innerHTML='<table><tr><th>最大链深</th><th>基线：样例 / 密集</th><th>当前：样例 / 密集</th><th>当前：疏排 / 密集</th><th>密集保留</th></tr>'+rows.filter(q=>q.variant===v).map(q=>{const old=rows.find(o=>o.variant===D.baseline&&o.depth===q.depth);return '<tr><td>'+q.depth+'</td><td>'+F(old.craftedToDense)+'</td><td>'+F(q.craftedToDense)+'</td><td>'+F(q.plainToDense)+'</td><td>'+P(q.winners.dense.value/old.winners.dense.value)+'</td></tr>';}).join('')+'</table>';
Q('normal').innerHTML='<table><tr><th>正常模板</th><th>最小间距</th><th>本轮保留</th><th>相对正式规则</th></tr>'+['classic-quad','classic-grid','classic-pappus','classic-desargues'].map(id=>{const ld=requested==='full'?L[id].points.length-1:Math.min(Number(requested),L[id].points.length-1),n=D.normal.find(n=>n.profile===p&&n.amp===a&&n.input===x&&n.example===id&&n.depth===ld);return '<tr><td>'+D.names[id]+' · 深 '+ld+'</td><td>'+F(L[id].minGap)+'</td><td>100.0%</td><td>'+P(n.overCurrent)+'</td></tr>';}).join('')+'</table>';
const s=D.summary.find(q=>q.id===v);Q('summary').textContent='全部矩阵：正常模板保留 100% · 同核心编排领先 '+s.coreWins+'/174 · 密集领先原样例 '+s.denseWins+'/576 · 密集产出保留 '+s.denseRetained.map(P).join('–');
Q('core').innerHTML=D.core.filter(q=>q.profile===p&&q.amp===a&&q.variant===v&&q.depth===L[q.arranged.layout].points.length-1).map(q=>{const old=D.core.find(o=>o.profile===p&&o.amp===a&&o.variant===D.baseline&&o.depth===q.depth&&o.arranged.layout===q.arranged.layout);return '<article><h2>'+D.names[q.core]+' · '+(q.depth+1)+' 阵 / '+L[q.arranged.layout].lineCount+' 笔</h2><div class="pair">'+draw(L[q.arranged.layout],'class="plot"')+draw(L[q.dense.layout],'class="plot"')+'</div><p>编排 / 密集：'+F(old.arrangedToDense)+' → <b>'+F(q.arrangedToDense)+'</b></p></article>';}).join('');
const full=D.results.find(q=>q.profile===p&&q.amp===a&&q.input==='actual'&&q.example==='orbits-9'&&q.variant===v&&q.depth===8),sp=D.spacing.filter(q=>q.profile===p&&q.amp===a&&q.variant===v&&q.reference==='9/10/dense/23');
Q('spacing').innerHTML='<table><tr><th>最小间距</th><th>井田 / 切触</th><th>同一几何的产出保留</th><th>相对疏排井田</th></tr>'+sp.map(q=>{const l=L[q.example];return '<tr><td>'+F(q.minGap)+'</td><td>'+(l.relations[p]['structure:grid']||0)+' / '+(l.relations[p].tangent||0)+'</td><td>'+P(q.sameGeometryRetained)+'</td><td>'+F(q.plan.value/full.winners.plain.value)+' ×</td></tr>';}).join('')+'</table>';
return {profile:p,amp:a,input:x,example:e,variant:v,depth};}
for(const id of ['profile','amp','input','example','variant','depth'])Q(id).addEventListener('change',render);render();`
const options = entries => entries.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')
const table = `<table><tr><th>r / p</th><th>同核心领先</th><th>密集领先样例</th><th>密集保留范围</th><th>紧凑井田 / 疏排</th></tr>${data.summary.variants.map(v => `<tr><td>${v.name}</td><td>${v.coreWins}/174</td><td>${v.denseWins}/576</td><td>${band(v.denseRetained)}</td><td>${ratio(1 / v.highlights.find(h => h.example === 'orbits-9').plainToDense)}</td></tr>`).join('')}</table>`
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>共同拥挤参数试验</title><style>
*{box-sizing:border-box}body{margin:0;background:#111a1f;color:#e9e6dd;font:16px/1.7 "Microsoft YaHei",sans-serif}main{max-width:1500px;margin:auto;padding:32px}h1{font-size:30px;font-weight:500}h2{font-size:20px;font-weight:500;margin:0}p,small{color:#aebdc1}a{color:#b1e2d2}.controls{display:flex;flex-wrap:wrap;gap:18px;margin:22px 0}label{display:grid;gap:5px;font-size:14px;color:#d9bd83}select{font:inherit;background:#1a2830;color:#e9e6dd;border:1px solid #42606c;padding:8px 12px}.core{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.comparison{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}article{padding:18px;background:#1a2830;border:1px solid #344b55;border-radius:4px}.plot{display:block;width:100%;max-height:330px}.pair{display:flex}.pair .plot{width:50%}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid #344b55;padding:9px 7px;text-align:right}th:first-child,td:first-child{text-align:left}.scroll{overflow-x:auto}b{color:#b1e2d2}section{margin-top:34px}.notice{padding:15px 20px;border-left:3px solid #b1e2d2;background:#17242a}img{width:100%;height:auto}details{margin:24px 0}summary{cursor:pointer;color:#d9bd83}@media(max-width:900px){.core,.comparison{grid-template-columns:1fr}main{padding:18px}td{font-size:13px}}
</style><main><p>SIGILWRIGHT / COMMON OCCUPANCY / 2026.10.23</p><h1>相贴收益能调低，间距响应与长链仍需一起看</h1><p>固定井田与德萨格的新奖励 · 12 组共同占位参数 · 662 个原布局 + 16 个间距响应样本</p><a href="README.md">完整方法、结果与复现</a><div class="notice">正常具名模板在本轮全部参数下保持产出。紧凑井田拉开到 0.115 后仍保留主要关系，约领先疏排井田 5.2%。较强折减提高固定样本胜出率，同时扩大部分长链差距。</div>
<details><summary>展开全部参数的矩阵结果</summary><p>最后一列为齐备成长、归档增幅阵、实际输入、完整链；其他列覆盖完整测试矩阵。</p><div class="scroll">${table}</div></details>
<div class="controls"><label>占位半径 r / 强度 p<select id="variant">${options([data.variants.find(v => v.id === gentle), ...data.variants.filter(v => v.id !== gentle)].map(v => [v.id, v.name]))}</select></label><label>精构成长<select id="profile">${options([['full','齐备'],['middle','中段'],['base','基础']])}</select></label><label>增幅阵<select id="amp">${options([['reference','归档增幅阵'],['optimized','已有优化增幅阵']])}</select></label><label>源量 / 吞吐<select id="input">${options([['actual','实际归档'],['low','极低 1e-36'],['capacity','等于吞吐 1'],['saturated','高饱和 1e6']])}</select></label><label>样例预算<select id="example">${options([['orbits-9','双层四向 · 9 阵 / 10 笔'],['orbits-17','双层八向 · 17 阵 / 14 笔'],['beams','贯切束印 · 4 阵 / 8 笔'],['orbits','三层开放弧轨 · 10 阵 / 6 笔'],['junctions','交点承位 · 4 阵 / 8 笔'],['combined','弧轨与束印 · 6 阵 / 7 笔']])}</select></label><label>最大链深<select id="depth">${options([['full','完整单链'],['1','1'],['2','2'],['4','4'],['8','8'],['16','16']])}</select></label></div>
<p id="summary"></p><section><h2>正常模板：本轮保留与历史校准偏差</h2><p>基线为上一轮奖励校准版。正式规则为当前游戏版本。较短最大链深仍使用全部阵图预算，通过分流器组成并联分支。</p><div id="normal" class="scroll"></div></section>
<section><h2>同预算实际搜索赢家</h2><p>疏排／密集是占位分类，实际构图可能同时包含具名与精构关系。原样例代表特定画法，搜索赢家代表该固定候选池的结果。</p><p id="ratio"></p><div id="comparison" class="comparison"></div><div id="chains" class="scroll"></div></section>
<section><h2>同一完整核心：左为编排尾部，右为密集尾部</h2><p>这组固定实际源量与完整单链，随成长、增幅阵和占位参数变化。</p><div id="core" class="core"></div></section>
<section><h2>稍微拉开后的九阵井田</h2><p>固定实际源量与完整链。每个间距都重新识别关系并优化源位／路线。“同一几何保留”比较同一个间距在当前参数与基线参数下的收益；右列使用当前参数下的疏排赢家。</p><div id="spacing" class="scroll"></div><img src="spacing.png" alt="齐备成长下，相贴井田、拉开间距后的井田和疏排井田的真实坐标对照"></section><p>${validation.nativeGraphs} 次原生 Game 蓝图与 ${validation.nativeStages} 次正式增幅阶段验证 · 图集采用离线 DOM 检查 · 三个成长档共用归档基础经济</p></main><script>${script}</script></html>`
await fs.writeFile(path.join(out, 'gallery.html'), html)

let svgBody = ''
const text = (x, y, size, s, color = '#e9e6dd') => { svgBody += `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${esc(s)}</text>` }
text(36, 43, 14, 'SIGILWRIGHT / SPACING RESPONSE / 2026.10.23', '#d9bd83')
text(36, 88, 30, '相贴收益下降；稍微拉开，完整关系仍然成立')
text(36, 122, 17, '齐备成长 · 归档增幅阵 · 实际输入 · 9 阵 / 10 笔 · 完整 8 级链', '#afbec2')
const compact = getMain(gentle, 'orbits-9'), refValue = compact.winners.plain.value
const diagrams = [
  { title: '相贴井田', layout: layouts[spacingRef], value: compact.winners.dense.value, note: '共同占位参数 0.115 / 0.35' },
  { title: '拉开至 0.115', layout: layouts[`${spacingRef}/spacing-0.115`], value: getSpacing(gentle, spacingRef, '0.115').plan.value, note: '12 组参数下均为同一产出' },
  { title: '疏排井田', layout: layouts[compact.winners.plain.layout], value: refValue, note: '相同阵图数与笔画数' },
]
for (const [i, d] of diagrams.entries()) {
  const x = 36 + i * 456
  svgBody += `<rect x="${x}" y="151" width="434" height="524" rx="4" fill="#1a2830" stroke="#344b55"/>`
  text(x + 20, 187, 22, d.title, '#d9bd83')
  svgBody += graphic(d.layout, `x="${x + 23}" y="203" width="388" height="330"`)
  text(x + 20, 551, 17, `间距 ${d.layout.minGap.toFixed(3)} · ${counts(d.layout)}`, '#afbec2')
  text(x + 20, 590, 24, `相对疏排 ${ratio(d.value / refValue)} ×`, '#b1e2d2')
  text(x + 20, 631, 16, d.note, '#afbec2')
}
text(36, 722, 18, '占位参数改变相贴代价；关系识别容差决定拉开后能保留哪些收益。', '#d9bd83')
text(36, 755, 16, '图形使用真实坐标和相同缩放。间距 0.116 的井田保留完整核心，已识别切触由 4 组变为 0 组。', '#afbec2')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="795" viewBox="0 0 1440 795"><rect width="1440" height="795" fill="#111a1f"/><g font-family="Microsoft YaHei, sans-serif">${svgBody}</g></svg>`
await fs.writeFile(path.join(out, 'spacing.svg'), svg)
const loadModule = createRequire(import.meta.url), sharp = loadModule('sharp')
await sharp(Buffer.from(svg)).png().toFile(path.join(out, 'spacing.png'))
console.log(JSON.stringify({ out, files: ['README.md', 'gallery.html', 'spacing.svg', 'spacing.png'] }))
