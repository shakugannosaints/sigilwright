/** Review tables and exact-geometry diagrams for the coefficient calibration. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'

const out = path.resolve('docs/reviews/2026-10-23/ley-reward-calibration')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const validation = JSON.parse(await fs.readFile(path.join(out, 'validation.json'), 'utf8'))
const names = { 'classic-quad': '完全四线形', 'classic-grid': '井田', 'classic-pappus': '帕普斯', 'classic-desargues': '德萨格',
  beams: '贯切束印', orbits: '三层开放弧轨', junctions: '交点承位', combined: '弧轨与束印', 'orbits-9': '双层四向', 'orbits-17': '双层八向' }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const pct = n => `${(n * 100).toFixed(1)}%`, ratio = n => n.toFixed(3), band = xs => xs.map(pct).join('–')
const layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
const graphic = (layout, profile, attrs = '') => `<svg ${attrs} viewBox="-1.08 -1.08 2.16 2.16" aria-label="${esc(layout.id)}"><circle r="1" fill="#101a20" stroke="#344a52" stroke-width=".004"/><g transform="scale(1,-1)"><g fill="none" stroke="#d9bd83" stroke-width=".005">${layout.paths.map(d => `<path d="${d}"/>`).join('')}</g>${layout.points.map((p, i) => {
  const changed = layout.analysis[profile].after.mul[i] > layout.analysis[profile].before.mul[i] + 1e-8
  return `<circle cx="${p.x}" cy="${p.y}" r=".052" fill="${changed ? '#284744' : '#192b34'}" stroke="${changed ? '#b1e2d2' : '#78939e'}" stroke-width=".006"/>`
}).join('')}</g></svg>`
const coreRows = data.core.filter(r => r.profile === 'full' && r.amp === 'reference' && r.variant === 'after' && r.depth === layouts[r.arranged.layout].points.length - 1)
const comparisonRows = data.results.filter(r => r.profile === 'full' && r.amp === 'reference' && r.input === 'actual' && r.variant === 'after' && r.depth === layouts[r.example].points.length - 1)
const beforeCore = r => data.core.find(b => b.variant === 'before' && b.profile === r.profile && b.amp === r.amp && b.depth === r.depth && b.arranged.layout === r.arranged.layout)
const beforeComparison = r => data.results.find(b => b.variant === 'before' && b.profile === r.profile && b.amp === r.amp && b.input === r.input && b.depth === r.depth && b.example === r.example)
const affected = data.summary.normal.filter(r => /grid|desargues/.test(r.example))
const stageNames = Object.fromEntries(data.profiles.map(p => [p.id, p.growth.name]))
const weightRows = data.calibration.map(c => `| ${names[`classic-${c.rule}`]} | ${c.beforeWeight.toFixed(5)} | ${c.weight.toFixed(5)} | +${pct(c.factor - 1)} |`).join('\n')
const normalRows = affected.map(r => `| ${names[r.example]} | ${stageNames[r.profile]} | ${band(r.actualReference.before)} | **${band(r.actualReference.after)}** | ${band(r.all.after)} |`).join('\n')
const fullRows = data.normal.filter(r => r.profile === 'full' && r.amp === 'reference' && r.input === 'actual' && r.depth === layouts[r.example].points.length - 1)
const readme = `# 井田与德萨格的基础奖励校准

本轮只调整井田、德萨格的完整结构基础权重。结构识别、实际参与者、支撑分配、去重、拥挤折减、分数换算及原增幅链全部沿用上轮代码。正式玩法与存档保持当前版本。

[交互对照](gallery.html) · [同预算构图](comparison.png) · [数据摘要](summary.json) · [原生验证](validation.json)

## 结果

提高基础奖励可以明显恢复正常具名构筑的实际收益。德萨格的常规输入恢复较好；井田在成长阶段、链长和输入量之间仍有较大差异。相同具名核心的尾部编排优势基本保留，包含井田的疏排和紧凑构筑同时取得更高收益。

| 结构 | 上轮基础权重 | 本轮基础权重 | 调整幅度 |
|---|---:|---:|---:|
${weightRows}

基础权重是进入共同结算的内容系数；最终产出还经过支撑递减、点位换算和增幅链。四线形与帕普斯的权重保持原值。

归档增幅阵、实际源量、固定全部阵图预算下，各最大链深的产出范围如下。每个测试点以现行正式规则在相同条件下的产出为 100%。

| 结构 | 精构成长 | 调整前 | 调整后 | 两种增幅阵、四种输入的调整后范围 |
|---|---|---:|---:|---:|
${normalRows}

齐备成长、归档增幅阵、实际输入、使用完整单链时：

| 构型 | 调整前 | 调整后 |
|---|---:|---:|
${fullRows.map(r => `| ${names[r.example]} | ${pct(r.beforeOverCurrent)} | ${pct(r.afterOverCurrent)} |`).join('\n')}

中段成长是独立保留样本：精构深研 2/5、改写 1/3、精构星图 0 项，强度为 1.13。基础为 1，齐备为 1.35 并带三项精构星图。三个档位共用归档的基础经济、增幅能力和全部具名收录；本轮“成长”指精构研究／改写／星图成长，完整章节进度另有验证范围。

## 校准方法与边界

两个权重分别独立校准。校准集使用基础与齐备成长、归档增幅阵、实际源量，以及正常井田的 1–8 级和德萨格的 1–9 级最大链深，共 34 个条件。选择使最大对数产出误差最小的固定权重，即平衡最高与最低的新旧产出比。两个权重随后固定应用于全部布局。

每个条件使用一座源阵和其余全部增幅阵。最大链深较小时，原生分流器按等份供给多个分支；一座阵图只出现在一个分支。链路搜索沿用全部源位与四种确定性排序，属于有限路线搜索。

中段成长、另一种已有增幅阵、极低／吞吐等量／高饱和输入，以及缩放、旋转、仿射构型用于独立检验。正常井田和德萨格共有 374 个独立检验条件，其中 ${data.summary.heldOut.within10} 个落在旧版产出的 90%–110%。整体范围为 ${band(data.summary.heldOut.after)}。

井田最低值 ${pct(data.summary.normal.find(r => r.example === 'classic-grid' && r.profile === 'base').all.after[0])} 出现在基础成长、归档增幅阵、输入等于吞吐量、最大链深 5。其最高值 ${pct(data.summary.normal.find(r => r.example === 'classic-grid' && r.profile === 'full').all.after[1])} 出现在齐备成长、已有优化增幅阵、实际输入、完整 8 级链。这说明固定基础奖励的补偿效果仍受输入和链路影响。

本轮还记录了选定权重上下 5% 的敏感性。井田权重下调 5% 时，校准集为 ${band(data.calibration[0].sensitivity[0].limits)}；上调 5% 时为 ${band(data.calibration[0].sensitivity[2].limits)}。单纯继续上调会同步提高已有较强场景。

## 同预算构筑差距

复用同一批 662 个布局及相同路线搜索，比较调整前后。齐备成长、归档增幅阵、实际输入、完整单链下：

| 几何样例 | 调整前：样例 / 密集赢家 | 调整后：样例 / 密集赢家 |
|---|---:|---:|
${comparisonRows.map(r => `| ${names[r.example]} | ${ratio(beforeComparison(r).craftedToDense)} | ${ratio(r.craftedToDense)} |`).join('\n')}

每个版本有 576 组对照，密集赢家均领先原几何样例 246 组。变化主要集中在包含井田的组合。这里的疏排／密集是位置间距分类，完整几何关系以实际识别结果为准。

9 阵／10 笔的三个构图见 comparison.png：原开放弧轨样例、疏排井田和紧凑井田。后两者各有一份完整井田证明，基础奖励同时提高。齐备成长完整链中，紧凑井田由弧轨样例的约 1.270 倍升到 1.740 倍，疏排井田由 1.225 倍升到 1.667 倍；紧凑井田约领先疏排井田 4.35%。紧凑井田最小中心间距为 0.104，阵图直径为 0.104，属于相贴的规则网格。这组差距同时反映结构类型和排列方式的价值。

固定同一个完整核心、相同总阵图数与笔画数，比较编排尾部与密集尾部：

| 核心与总预算 | 调整前：编排 / 密集 | 调整后：编排 / 密集 |
|---|---:|---:|
${coreRows.map(r => `| ${names[r.core]}，${layouts[r.arranged.layout].points.length} 阵 / ${layouts[r.arranged.layout].lines.length} 笔 | ${ratio(beforeCore(r).arrangedToDense)} | ${ratio(r.arrangedToDense)} |`).join('\n')}

完整链仍为 5 组编排领先、1 组密集领先。三个成长档、两个增幅阵和多个链深的 174 个配对条件中，调整前后都为编排领先 150 个。井田、德萨格的两侧均获益，编排优势略微收窄。

保留旧档 16 级完整增幅的压力组中，样例 / 密集赢家范围从 ${data.summary.stress[0].range.map(ratio).join('–')} 变为 ${data.summary.stress[1].range.map(ratio).join('–')}；实际输入范围为 ${data.summary.stress[1].actual.map(ratio).join('–')}。链路放大差距的现象继续存在。

## 判断

本轮支持通过基础奖励校准来恢复正常具名构筑收益，德萨格恢复尤其明显。井田仍需要明确接受的产出偏差范围；其收益跨输入、成长和链长的分布较宽。提高基础奖励同时改变了井田与弧轨等结构之间的相对强度，精心编排稳定领先密集构筑的目标仍需后续验证。

这些是固定候选集合的对照结果。每一侧在相同规则下重新选择源位与路线，追加布局优化及真人审美评估属于后续范围。

## 验证与复现

- 720 个正常构型条件，每个条件分别比较现行规则、调整前和调整后；1152 个样例／疏排／密集结果、348 个固定核心结果、288 个旧档压力结果、120 个几何变换结果。
- 1324 个基础／齐备分析状态与上轮归档逐点一致；1773 个仅使用其他关系的布局成长状态保持原值；全部布局的关系证明计数保持一致。
- ${validation.nativeStages} 次正式增幅阶段复算、${validation.nativeGraphs} 次原生 Game 蓝图，其中 ${validation.branchedGraphs} 次包含实际分流器树、${validation.legacyGraphs} 次使用旧档完整增幅。最大相对误差 ${validation.maxRelativeError.toExponential(3)}。
- ${validation.sourceFingerprints} 个生产与共同规则文件的指纹保持一致。单一火通道、归档经济夹具与有限布局共同界定本轮验证范围。
- 5 个脚本通过 TypeScript checkJs 与未使用项检查；图集通过 144 个选择状态的离线 DOM 检查。构图 PNG 由实际坐标生成，已作目视检查。浏览器交互与完整游戏进度有独立验证范围。

`
await fs.writeFile(path.join(out, 'README.md'), readme + '```powershell\nnode tools/audits/ley-reward-calibration.mjs\nnode tools/audits/ley-reward-verify.mjs\nnode tools/audits/ley-reward-report.mjs\nnode tools/audits/ley-reward-checks.mjs\n```\n\n报告中的 PNG 使用本机已有 sharp；运行时可通过 `load_workspace_dependencies` 查询，并在当前进程设置 `NODE_PATH`。\n')

const used = new Set([...data.results.flatMap(r => Object.values(r.winners).map(w => w.layout)), ...data.core.flatMap(r => [r.arranged.layout, r.dense.layout])])
const payload = { names, profiles: data.profiles.map(p => ({ id: p.id, name: p.growth.name })), normal: data.normal,
  results: data.results, core: data.core, layouts: data.layouts.filter(l => used.has(l.id)), weights: data.calibration }
const script = `const D=${JSON.stringify(payload).replace(/</g, '\\u003c')};
const Q=id=>document.getElementById(id), E=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P=n=>(100*n).toFixed(1)+'%', F=n=>n.toFixed(3), L=Object.fromEntries(D.layouts.map(l=>[l.id,l]));
const draw=${graphic.toString().replace(/esc\(/g, 'E(')};
function render(){const p=Q('profile').value,a=Q('amp').value,x=Q('input').value,e=Q('example').value;
Q('normal').innerHTML=['classic-grid','classic-desargues'].map(id=>{const rows=D.normal.filter(r=>r.example===id&&r.amp===a&&r.input===x),depths=[...new Set(rows.map(r=>r.depth))];return '<article><h2>'+D.names[id]+'</h2><table><thead><tr><th>最大链深</th>'+D.profiles.map(s=>'<th>'+s.name+'</th>').join('')+'</tr></thead><tbody>'+depths.map(depth=>'<tr><td>'+depth+'</td>'+D.profiles.map(s=>{const r=rows.find(r=>r.profile===s.id&&r.depth===depth);return '<td><small>'+P(r.beforeOverCurrent)+'</small> → <b class="'+(r.afterOverCurrent>=.9&&r.afterOverCurrent<=1.1?'good':'edge')+'">'+P(r.afterOverCurrent)+'</b></td>';}).join('')+'</tr>').join('')+'</tbody></table></article>';}).join('');
const selected=D.results.filter(r=>r.example===e&&r.profile===p&&r.amp===a&&r.input===x),depth=Math.max(...selected.map(r=>r.depth)),before=selected.find(r=>r.depth===depth&&r.variant==='before'),after=selected.find(r=>r.depth===depth&&r.variant==='after');
Q('comparison').innerHTML=['crafted','plain','dense'].map(k=>{const w=after.winners[k],l=L[w.layout],old=before.winners[k];return '<article><h2>'+({crafted:'原几何样例',plain:'疏排搜索赢家',dense:'密集搜索赢家'}[k])+'</h2>'+draw(l,p,'class="plot"')+'<p>调整前 '+F(old.value/before.winners.crafted.value)+' × → 调整后 <b>'+F(w.value/after.winners.crafted.value)+' ×</b></p><p>'+l.points.length+' 阵 / '+l.lines.length+' 笔 · 井田 '+(l.analysis[p].after.counts['structure:grid']||0)+' · 德萨格 '+(l.analysis[p].after.counts['structure:desargues']||0)+'</p></article>';}).join('');
Q('ratio').textContent='完整链 · 样例 / 密集：'+F(before.craftedToDense)+' → '+F(after.craftedToDense)+'；疏排 / 密集：'+F(after.winners.plain.value/after.winners.dense.value);
Q('core').innerHTML=D.core.filter(r=>r.profile===p&&r.amp===a&&r.variant==='after'&&r.depth===L[r.arranged.layout].points.length-1).map(r=>{const b=D.core.find(b=>b.profile===p&&b.amp===a&&b.variant==='before'&&b.depth===r.depth&&b.arranged.layout===r.arranged.layout);return '<article><h2>'+D.names[r.core]+' · '+(r.depth+1)+' 阵</h2><div class="pair">'+draw(L[r.arranged.layout],p,'class="plot"')+draw(L[r.dense.layout],p,'class="plot"')+'</div><p>编排 / 密集：'+F(b.arrangedToDense)+' → <b>'+F(r.arrangedToDense)+'</b></p></article>';}).join('');return {profile:p,amp:a,input:x,example:e};}
for(const id of ['profile','amp','input','example'])Q(id).addEventListener('change',render);render();`
const options = entries => entries.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>具名基础奖励校准</title><style>
*{box-sizing:border-box}body{margin:0;background:#111a1f;color:#e9e6dd;font:16px/1.7 "Microsoft YaHei",sans-serif}main{max-width:1500px;margin:auto;padding:32px}h1{font-size:30px;font-weight:500}h2{font-size:20px;font-weight:500;margin:0}p,small{color:#aebdc1}a{color:#b1e2d2}.controls{display:flex;flex-wrap:wrap;gap:22px;margin:22px 0}label{display:grid;gap:5px;font-size:14px;color:#d9bd83}select{font:inherit;background:#1a2830;color:#e9e6dd;border:1px solid #42606c;padding:8px 12px}.normal,.core{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.comparison{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}article{padding:20px;background:#1a2830;border:1px solid #344b55;border-radius:4px}.plot{display:block;width:100%;max-height:340px}.pair{display:flex}.pair .plot{width:50%}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid #344b55;padding:9px 5px;text-align:right}th:first-child,td:first-child{text-align:left}small{font-size:12px}.good,b{color:#b1e2d2}.edge{color:#e6c188}section{margin-top:34px}.notice{padding:15px 20px;border-left:3px solid #b1e2d2;background:#17242a}@media(max-width:900px){.normal,.core,.comparison{grid-template-columns:1fr}main{padding:18px}td{font-size:13px}}
</style><main><p>SIGILWRIGHT / REWARD CALIBRATION / 2026.10.23</p><h1>提高基础奖励，正常构筑恢复了多少？</h1><p>井田 +${pct(data.calibration[0].factor - 1)} · 德萨格 +${pct(data.calibration[1].factor - 1)} · 共同结算、分配与原增幅链保持相同</p><a href="README.md">实验方法与完整结果</a>
<div class="controls"><label>增幅阵<select id="amp">${options([['reference','归档增幅阵'],['optimized','已有优化增幅阵']])}</select></label><label>源量 / 吞吐<select id="input">${options([['actual','实际归档'],['low','极低 1e-36'],['capacity','等于吞吐 1'],['saturated','高饱和 1e6']])}</select></label></div>
<div class="notice">表格显示“调整前 → 调整后”，以同条件现行产出为 100%。绿色为 90%–110%，金色为区间外。最大链深较小时，全部增幅阵通过实际分流器组成并联分支。三个成长档共用基础经济，分别配置精构研究、改写和星图。</div><div id="normal" class="normal"></div>
<section><h2>同预算构筑：实际搜索赢家</h2><div class="controls"><label>精构成长<select id="profile">${options([['full','齐备'],['middle','中段'],['base','基础']])}</select></label><label>样例预算<select id="example">${options([['orbits-9','双层四向 · 9 阵 / 10 笔'],['orbits-17','双层八向 · 17 阵 / 14 笔'],['beams','贯切束印'],['orbits','三层开放弧轨'],['junctions','交点承位'],['combined','弧轨与束印']])}</select></label></div><p id="ratio"></p><p>各列以同版本的原几何样例为 1。疏排／密集按占位分类；实际赢家的完整关系同时列出。浅绿色点表示本次提高基础奖励带来的点位增益。</p><div id="comparison" class="comparison"></div></section>
<section><h2>固定同一核心：左为编排尾部，右为密集尾部</h2><p>本组使用实际归档输入与完整单链，随成长和增幅阵选择变化。</p><div id="core" class="core"></div></section><p>固定 662 个候选布局 · 原生 Game 已验证分流与增幅链 · 图集采用离线 DOM 检查</p></main><script>${script}</script></html>`
await fs.writeFile(path.join(out, 'gallery.html'), html)

const after = comparisonRows.find(r => r.example === 'orbits-9'), before = beforeComparison(after)
let svgBody = ''
const text = (x, y, size, s, color = '#e9e6dd') => { svgBody += `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${esc(s)}</text>` }
text(36, 43, 14, 'SIGILWRIGHT / COEFFICIENT-ONLY / 2026.10.23', '#d9bd83')
text(36, 88, 30, '井田奖励上调，疏排与紧凑井田同步获益')
text(36, 122, 17, '齐备成长 · 归档增幅阵 · 实际输入 · 9 阵 / 10 笔 · 完整 8 级链', '#afbec2')
for (const [i, key] of ['crafted', 'plain', 'dense'].entries()) {
  const x = 36 + i * 456, layout = layouts[after.winners[key].layout]
  svgBody += `<rect x="${x}" y="151" width="434" height="480" rx="4" fill="#1a2830" stroke="#344b55"/>`
  text(x + 20, 187, 22, { crafted: '开放弧轨样例', plain: '疏排井田', dense: '紧凑井田' }[key], '#d9bd83')
  svgBody += graphic(layout, 'full', `x="${x + 33}" y="203" width="368" height="328"`)
  text(x + 20, 563, 17, `调整前 ${ratio(before.winners[key].value / before.winners.crafted.value)} ×`, '#afbec2')
  text(x + 20, 603, 25, `调整后 ${ratio(after.winners[key].value / after.winners.crafted.value)} ×`, '#b1e2d2')
}
text(36, 675, 17, '以开放弧轨样例的产出为 1；疏排与紧凑井田各有一份完整证明。紧凑井田约领先疏排井田 4.35%。', '#afbec2')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="710"><rect width="1440" height="710" fill="#111a1f"/><g font-family="Microsoft YaHei,sans-serif">${svgBody}</g></svg>`
await fs.writeFile(path.join(out, 'comparison.svg'), svg)
await createRequire(import.meta.url)('sharp')(Buffer.from(svg)).png().toFile(path.join(out, 'comparison.png'))
console.log(JSON.stringify({ report: path.join(out, 'README.md'), gallery: path.join(out, 'gallery.html'), figure: path.join(out, 'comparison.png') }))
