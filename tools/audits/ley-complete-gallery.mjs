/** Exact-coordinate figures and an offline ablation explorer. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
const out = path.resolve('docs/reviews/2026-10-23/ley-structure-experiment')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const names = { 'classic-quad': '完全四线形', 'classic-grid': '井田', 'classic-pappus': '帕普斯', 'classic-desargues': '德萨格',
  beams: '贯切束印', orbits: '三层开放弧轨', junctions: '交点承位', combined: '弧轨与束印', 'orbits-9': '双层四向', 'orbits-17': '双层八向' }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const pct = n => `${(100 * n).toFixed(n < .01 ? 3 : 1)}%`
const layoutMap = Object.fromEntries(data.layouts.map(l => [l.id, l]))
const graphic = (l, profile, attrs = '') => `<svg ${attrs} viewBox="-1.08 -1.08 2.16 2.16" aria-label="${esc(l.id)}"><circle r="1" fill="#101a20" stroke="#344a52" stroke-width=".004"/><g transform="scale(1,-1)"><g fill="none" stroke="#d9bd83" stroke-width=".005">${l.paths.map(d => `<path d="${d}"/>`).join('')}</g>${l.points.map((p, i) => {
  const added = l.analysis[profile].whole.mul[i] > l.analysis[profile].local.mul[i] + 1e-8
  return `<circle cx="${p.x}" cy="${p.y}" r=".052" fill="${added ? '#284744' : '#192b34'}" stroke="${added ? '#b1e2d2' : '#78939e'}" stroke-width=".006"/>`
}).join('')}</g></svg>`
const payload = { names, layouts: data.layouts.map(l => ({ id: l.id, points: l.points, lines: l.lines, paths: l.paths, analysis: l.analysis })),
  normal: data.normal, results: data.results, core: data.core, stress: data.stress }
const script = `const D=${JSON.stringify(payload).replace(/</g, '\\u003c')};
const Q=id=>document.getElementById(id), E=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P=n=>(n*100).toFixed(n<.01?3:1)+'%', F=n=>n.toFixed(3), L=Object.fromEntries(D.layouts.map(l=>[l.id,l]));
const draw=${graphic.toString().replace(/esc\(/g, 'E(')};
function render(){const p=Q('profile').value,a=Q('amp').value,x=Q('input').value,flow=Q('flow').value;
const get=(id,g,f)=>D.normal.find(r=>r.example===id&&r.profile===p&&r.amp===a&&r.input===x&&r.variant===g+'/'+f&&r.depth===L[id].points.length-1);
Q('normal').innerHTML=Object.keys(D.names).filter(id=>id.startsWith('classic')).map(id=>'<article><h2>'+D.names[id]+'</h2>'+draw(L[id],p,'class="plot"')+'<table><tr><td>现行几何 + 原链</td><td>100%</td></tr><tr><td>局部关系 + '+(flow==='native'?'原链':'累计')+'</td><td>'+P(get(id,'local',flow).newOverCurrent)+'</td></tr><tr class="accent"><td>完整结构 + '+(flow==='native'?'原链':'累计')+'</td><td>'+P(get(id,'whole',flow).newOverCurrent)+'</td></tr><tr><td>现行几何 + 累计</td><td>'+P(get(id,'current','cumulative').newOverCurrent)+'</td></tr></table></article>').join('');
const example=Q('example').value, row=D.results.find(r=>r.example===example&&r.profile===p&&r.amp===a&&r.input===x&&r.variant==='whole/'+flow&&r.depth===L[example].points.length-1);
const labels={plain:'疏排搜索赢家',dense:'重叠搜索赢家',crafted:'原几何样例'};
Q('comparison').innerHTML=['plain','dense','crafted'].map(k=>{const w=row.winners[k],l=L[w.layout];return '<article><h2>'+labels[k]+'</h2>'+draw(l,p,'class="plot"')+'<strong>'+F(w.value/row.winners.plain.value)+' ×</strong><p>相对疏排赢家 · '+l.points.length+' 阵 / '+l.lines.length+' 笔</p><code>'+E(l.id)+'</code></article>';}).join('');
Q('ratio').textContent='样例 / 重叠赢家：'+F(row.craftedToDense)+' ×';
Q('core').innerHTML=D.core.filter(r=>r.profile===p&&r.amp===a&&r.variant==='whole/'+flow).map(r=>'<article><h2>'+D.names[r.core]+' · 编排 / 密集 '+F(r.arrangedToDense)+' ×</h2><div class="pair">'+draw(L[r.dense.layout],p,'class="plot"')+draw(L[r.arranged.layout],p,'class="plot"')+'</div><p>左：密集尾部　右：编排尾部 · '+L[r.dense.layout].points.length+' 阵 / '+L[r.dense.layout].lines.length+' 笔</p></article>').join('');return row;}
Q('example').innerHTML=Object.entries(D.names).filter(([id])=>!id.startsWith('classic')).map(([id,n])=>'<option value="'+id+'">'+n+'</option>').join('');Q('example').value='orbits-9';
for(const id of ['profile','amp','input','flow','example'])Q(id).addEventListener('change',render);render();
`
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>完整结构与链路分离验证</title><style>
*{box-sizing:border-box}body{margin:0;background:#111a1f;color:#e9e6dd;font:16px/1.7 "Microsoft YaHei",sans-serif}main{max-width:1550px;margin:auto;padding:32px}h1{font-size:31px;font-weight:500}h2{font-size:19px;font-weight:500;margin:0}p{color:#afbec2}a{color:#e0c389}.top{color:#d9bd83;font-size:13px;letter-spacing:.12em}.controls{display:flex;gap:20px;flex-wrap:wrap;margin:24px 0}label{display:grid;gap:6px;font-size:14px;color:#acbec4}select{font:inherit;background:#20303a;color:#eae7de;border:1px solid #4c6872;border-radius:3px;padding:8px 12px}.normal{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}article{background:#1a2830;border:1px solid #344b55;border-radius:4px;padding:16px}.plot{width:100%;height:auto;display:block}table{width:100%;border-collapse:collapse;font-size:13px}td{padding:8px 0;border-top:1px solid #334b54}td:last-child{text-align:right;color:#e6ce9c}.accent{font-weight:700}.comparison{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.pair{display:grid;grid-template-columns:1fr 1fr}#core{display:grid;grid-template-columns:1fr 1fr;gap:16px}section{margin-top:36px}strong{font-size:27px;color:#e6ce9c}code{font-size:11px;color:#8ca2ac;overflow-wrap:anywhere}.notice{border-left:3px solid #b19b6e;padding:12px 18px;background:#213038}@media(max-width:1050px){.normal{grid-template-columns:1fr 1fr}}@media(max-width:700px){main{padding:18px}.normal,.comparison,#core{grid-template-columns:1fr}}
</style><main><div class="top">SIGILWRIGHT / COMPLETE STRUCTURES / 2026.10.23</div><h1>完整结构保留价值，几何与链路分别验证</h1><p>具名构型按完整点线关联生成关系证明，与贯切、弧轨共同结算。浅绿色阵图表示完整结构带来了实际增益。</p><p><a href="README.md">实验报告</a> · <a href="comparison.png">静态对照</a> · <a href="summary.json">数据摘要</a></p>
<div class="controls"><label>成长<select id="profile"><option value="full">齐备成长</option><option value="base">基础成长</option></select></label><label>增幅阵<select id="amp"><option value="reference">归档增幅阵</option><option value="optimized">已有优化增幅阵</option></select></label><label>源量 / 吞吐<select id="input"><option value="actual">实际归档</option><option value="low">1e-36</option><option value="capacity">1</option><option value="saturated">1e6</option></select></label><label>链路结算<select id="flow"><option value="native">原链式结算</option><option value="cumulative">平方根累计</option></select></label></div>
<div class="notice">每个构型使用一座源阵、其余全部为增幅阵，比较同一预算下的完整链。百分比以该构型的现行原链产出为 100%。完整结构权重在基础成长档按平均点位倍率校准，其他条件独立检验。</div>
<div id="normal" class="normal"></div><section><h2>同预算的实际搜索赢家</h2><div class="controls"><label>构造预算<select id="example"></select></label></div><p id="ratio"></p><div id="comparison" class="comparison"></div><p>疏排与重叠按占位距离分组；实际赢家可能包含完整井田等结构，图形与收益一起判断。</p></section>
<section><h2>固定具名核心，比较两种尾部</h2><p>以下对照使用实际归档源量；两侧均追加本轮 40 次笔画替换搜索。核心点线固定。</p><div id="core"></div></section><p>隔离实验 · 正式玩法保持当前版本 · 页面已作离线 DOM 检查，浏览器交互另行验证。</p></main><script>${script}</script></html>`
await fs.writeFile(path.join(out, 'gallery.html'), html)
let shapes = '', labels = ''
const text = (x, y, size, s, color = '#e9e6dd') => { labels += `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${esc(s)}</text>` }
text(44, 46, 14, 'SIGILWRIGHT / COMPLETE STRUCTURES / 2026.10.23', '#d9bd83')
text(44, 92, 32, '保留完整结构后，正常构型的收益恢复了多少？')
text(44, 126, 18, '齐备成长 · 归档增幅阵 · 实际输入 · 使用全部增幅阵', '#afbec2')
for (const [i, id] of Object.keys(names).filter(id => id.startsWith('classic')).entries()) {
  const x = 44 + i % 2 * 698, y = 158 + Math.floor(i / 2) * 497, l = layoutMap[id]
  const row = variant => data.normal.find(r => r.example === id && r.profile === 'full' && r.amp === 'reference' && r.input === 'actual' && r.variant === variant && r.depth === l.points.length - 1)
  shapes += `<rect x="${x}" y="${y}" width="675" height="475" fill="#1a2830" stroke="#344b55" rx="4"/>${graphic(l, 'full', `x="${x + 34}" y="${y + 63}" width="288" height="300"`)}`
  text(x + 22, y + 36, 23, names[id], '#d9bd83')
  text(x + 350, y + 100, 17, '现行总产出', '#afbec2'); text(x + 350, y + 138, 28, '100%')
  text(x + 350, y + 187, 17, '局部关系 + 原链', '#afbec2'); text(x + 350, y + 225, 28, pct(row('local/native').newOverCurrent))
  text(x + 350, y + 274, 17, '完整结构 + 原链', '#afbec2'); text(x + 350, y + 312, 30, pct(row('whole/native').newOverCurrent), '#b1e2d2')
  text(x + 22, y + 405, 17, `保持现行几何，仅换累计：${pct(row('current/cumulative').newOverCurrent)}`, '#afbec2')
  text(x + 22, y + 444, 17, `完整结构也换累计：${pct(row('whole/cumulative').newOverCurrent)}`, '#afbec2')
}
text(44, 1188, 18, '整体结构奖励进入共同支撑规则；累计方式作为独立实验。浅绿色点表示整体关系提供了实际收益。', '#afbec2')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1462" height="1220"><rect width="1462" height="1220" fill="#111a1f"/><g font-family="Microsoft YaHei,sans-serif">${shapes}${labels}</g></svg>`
await fs.writeFile(path.join(out, 'comparison.svg'), svg)
const sharp = createRequire(import.meta.url)('sharp')
await sharp(Buffer.from(svg)).png().toFile(path.join(out, 'comparison.png'))
console.log(JSON.stringify({ gallery: path.join(out, 'gallery.html'), figure: path.join(out, 'comparison.png') }))
