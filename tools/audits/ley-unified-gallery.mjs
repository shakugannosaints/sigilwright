/** Offline visual evidence, generated from the exact scored coordinates. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
const out = path.resolve('docs/reviews/2026-10-23/ley-unified-experiment')
const d = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))))
const names = { beams: '贯切束印', orbits: '三层开放弧轨', junctions: '交点承位', combined: '弧轨与束印', 'orbits-9': '双层四向', 'orbits-17': '双层八向' }
const categories = { plain: '疏排搜索赢家', dense: '重叠搜索赢家', crafted: '原几何样例' }
const layouts = Object.fromEntries(d.layouts.map(l => [l.id, l]))
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const format = n => n.toLocaleString('zh-CN', { maximumFractionDigits: 3 })
const drawing = (l, source = -1, attrs = '') => `<svg ${attrs} viewBox="-1.08 -1.08 2.16 2.16" aria-label="${esc(l.id)}"><circle r="1" fill="#101a1f" stroke="#3a4d52" stroke-width=".004"/><g transform="scale(1,-1)"><g fill="none" stroke="#d8b979" stroke-width=".005">${l.paths.map(p => `<path d="${p}"/>`).join('')}</g>${l.points.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r=".052" fill="${i === source ? '#5c4829' : '#12282d'}" fill-opacity=".8" stroke="${i === source ? '#edd3a3' : '#9ed2cd'}" stroke-width=".005"/>`).join('')}</g></svg>`
const payload = { variants: d.variants,
  rows: d.results.map(r => ({ ...r, winners: Object.fromEntries(Object.entries(r.winners).map(([k, w]) => [k, { layout: w.layout, value: w.value, source: w.source }])) })),
  layouts: d.layouts.map(l => ({ id: l.id, points: l.points, lines: l.lines, paths: l.paths, overlapFraction: l.overlapFraction })),
  steps: d.steps, core: d.coreResults, legacy: d.legacy, names, categories }
const script = `const D=${JSON.stringify(payload).replace(/</g, '\\u003c')};
const Q=id=>document.getElementById(id), E=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const F=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:3});
const L=Object.fromEntries(D.layouts.map(l=>[l.id,l]));
const draw=${drawing.toString().replace(/esc\(/g, 'E(')};
function select(id,items,value){Q(id).innerHTML=items.map(([v,t])=>'<option value="'+E(v)+'">'+E(t)+'</option>').join('');Q(id).value=value;}
select('example',Object.entries(D.names),'orbits-17');select('variant',D.variants.map(v=>[v.id,v.name]),'root');
function render(){const example=Q('example').value, max=L[example].points.length-1;
const depth=Math.min(Number(Q('depth').value)||max,max);select('depth',[...new Set([1,2,4,8,16].map(x=>Math.min(x,max)))].map(x=>[x,x+' 级']),String(depth));
const row=D.rows.find(r=>r.example===example&&r.variant===Q('variant').value&&r.depth===depth&&r.profile===Q('profile').value&&r.amp===Q('amp').value&&r.input===Q('input').value);
if(!row)throw Error('Missing comparison state');
Q('cards').innerHTML=['plain','dense','crafted'].map(k=>{const w=row.winners[k],l=L[w.layout];return '<article><h2>'+D.categories[k]+'</h2>'+draw(l,w.source,'class="plot"')+'<strong>'+F(w.value/row.winners.plain.value)+' ×</strong><p>相对疏排赢家产出 · '+l.points.length+' 阵 / '+l.lines.length+' 笔</p><p>占位相交：'+F(l.overlapFraction*100)+'% 阵图</p><code>'+E(l.id)+'</code></article>';}).join('');
Q('ratio').textContent='样例 / 重叠赢家：'+F(row.craftedToDense)+' ×　　重叠 / 疏排：'+F(row.denseToPlain)+' ×';
const old=D.legacy.find(r=>r.example===example&&r.depth===depth&&r.profile===row.profile&&r.amp===row.amp);
Q('legacy').textContent='实际归档输入时，原样例的新总产出 / 现行总产出：'+(old?old.newOverCurrent.toExponential(3):'—');
const steps=D.steps.filter(r=>r.example===example&&r.profile===row.profile);
Q('steps').innerHTML=steps.map(s=>'<tr><td>'+s.step+'</td><td>'+F(s.multiplier)+'</td><td>'+F(s.scores.reduce((a,b)=>a+b,0))+'</td></tr>').join('');
return row;}
for(const id of ['example','variant','depth','profile','amp','input'])Q(id).addEventListener('change',render);render();
Q('core').innerHTML=D.core.filter(c=>c.profile==='full'&&c.arranged).map(c=>'<article><h2>'+E(c.core)+' · '+F(c.arrangedToDense)+' ×</h2><div class="pair">'+draw(L[c.dense],-1,'class="plot"')+draw(L[c.arranged],-1,'class="plot"')+'</div><p>左：密集尾部　右：两层弧轨尾部。比值为同核心、同阵数、同笔画下的右 / 左。</p></article>').join('');
`
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>地脉统一规则实验</title><style>
*{box-sizing:border-box}body{margin:0;background:#11191d;color:#e9e6dd;font:16px/1.7 "Microsoft YaHei",sans-serif}main{max-width:1500px;margin:auto;padding:36px}h1{font-size:32px;margin:4px 0}h2{font-size:19px;font-weight:500;margin:0}p{color:#b6c1c1;margin:8px 0}a{color:#dfc48f}header{border-bottom:1px solid #34464b;padding-bottom:24px}.eyebrow{color:#d8b979;letter-spacing:.12em;font-size:13px}.controls{display:flex;flex-wrap:wrap;gap:15px;padding:24px 0}label{display:grid;gap:5px;color:#bdc9c8;font-size:14px}select{font:inherit;background:#1c2c33;border:1px solid #566a70;color:#f0e7d7;padding:9px 12px;border-radius:3px}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}article{background:#18252b;border:1px solid #34494f;padding:20px;border-radius:4px}.plot{width:100%;height:auto;display:block}strong{font-size:29px;color:#dfc48f}code{font-size:11px;overflow-wrap:anywhere;color:#829a9f}.note{padding:18px;background:#202d31;border-left:3px solid #a49a74}.section{margin-top:30px}.pair{display:grid;grid-template-columns:1fr 1fr}#core{display:grid;grid-template-columns:1fr 1fr;gap:18px}table{border-collapse:collapse;margin-top:14px;width:100%}th,td{text-align:left;padding:8px 16px;border-bottom:1px solid #34464b}summary{cursor:pointer;color:#dfc48f}@media(max-width:850px){main{padding:20px}.cards,#core{grid-template-columns:1fr}}
</style><main><header><div class="eyebrow">SIGILWRIGHT / UNIVERSAL RULE EXPERIMENT / 2026.10.23</div><h1>相同几何依据，相同收益规则</h1><p>具名构型通过共线、间距、交汇等实际关系计分。每种阵图贡献相同的支撑分；每条灵流累计一次地脉收益。</p><p><a href="README.md">实验报告</a> · <a href="comparison.png">静态对照图</a> · <a href="summary.json">数值摘要</a></p></header>
<div class="controls"><label>构造预算<select id="example"></select></label><label>累计方式<select id="variant"></select></label><label>成长<select id="profile"><option value="full">齐备精构成长</option><option value="base">基础精构成长</option></select></label><label>增幅阵<select id="amp"><option value="reference">归档增幅阵</option><option value="optimized">已有优化增幅阵</option></select></label><label>最大链深<select id="depth"><option value="16">16</option></select></label><label>源量 / 吞吐<select id="input"><option value="actual">实际归档</option><option value="low">1e-36</option><option value="capacity">1</option><option value="saturated">1e6</option></select></label></div>
<div class="note"><div id="ratio"></div><p>疏排与重叠按阵图占位分组，搜索允许直线、贯切与弧轨。“赢家”表示有限候选池中的最高产出。</p></div><div id="cards" class="cards section"></div>
<p id="legacy"></p><p>显示的产出由正式游戏的基础灵流与实验累计层合成。正式游戏、存档与付费进度保持当前版本。</p>
<details class="section"><summary>原样例的逐笔收益 · 平方根累计</summary><table><thead><tr><th>笔画</th><th>完整路径地脉倍率</th><th>支撑分合计</th></tr></thead><tbody id="steps"></tbody></table></details>
<section class="section"><h2>同一个具名核心，比较两种尾部</h2><p>核心点线固定，额外阵位与笔画预算相同；使用平方根累计和齐备成长。</p><div id="core"></div></section>
<p class="section">结论范围：630 个候选布局、单一炎通道、相同阵图预算。页面交互采用离线 DOM 检查；浏览器实际交互另行验证。</p></main><script>${script}</script></html>`
await fs.writeFile(path.join(out, 'gallery.html'), html)

let cards = '', texts = ''
const text = (x, y, size, value, color = '#e9e6dd') => { texts += `<text x="${x}" y="${y}" font-size="${size}" fill="${color}">${esc(value)}</text>` }
text(48, 48, 14, 'SIGILWRIGHT  /  UNIVERSAL RULE EXPERIMENT', '#d8b979')
text(48, 94, 31, '统一规则的实际赢家与原几何样例')
text(48, 128, 17, '平方根累计 · 齐备成长 · 同一源阵、增幅阵与笔画预算', '#b6c1c1')
for (const [j, example] of ['beams', 'orbits-17'].entries()) {
  const row = d.results.find(r => r.example === example && r.variant === 'root' && r.profile === 'full' && r.amp === 'reference' && r.input === 'actual' && r.depth === layouts[example].points.length - 1)
  const top = 175 + j * 470
  text(48, top, 22, `${names[example]} · ${layouts[example].points.length} 阵 / ${layouts[example].lines.length} 笔`, '#d8b979')
  for (const [i, cat] of ['plain', 'dense', 'crafted'].entries()) {
    const x = 48 + i * 472, y = top + 18, w = row.winners[cat], l = layouts[w.layout]
    cards += `<rect x="${x}" y="${y}" width="450" height="410" rx="4" fill="#18252b" stroke="#34494f"/>${drawing(l, w.source, `x="${x + 64}" y="${y + 40}" width="322" height="296"`)}`
    text(x + 18, y + 30, 19, categories[cat])
    text(x + 18, y + 365, 26, `${format(w.value / row.winners.plain.value)} ×`)
    text(x + 18, y + 392, 15, `相对疏排产出 · 占位相交 ${format(l.overlapFraction * 100)}%`, '#b6c1c1')
  }
}
text(48, 1110, 17, '金色点为生成阵，青色点为增幅阵；搜索分组表示占位情况，图形美感由实际构图判断。', '#b6c1c1')
text(48, 1142, 17, '长链差距受控；小预算搜索赢家仍超过原样例。统一规则尚需改善局部关系的计分。', '#b6c1c1')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1512" height="1180"><rect width="1512" height="1180" fill="#11191d"/><g font-family="Microsoft YaHei, sans-serif">${cards}${texts}</g></svg>`
await fs.writeFile(path.join(out, 'comparison.svg'), svg)
const sharp = createRequire(import.meta.url)('sharp')
await sharp(Buffer.from(svg)).png().toFile(path.join(out, 'comparison.png'))
console.log(JSON.stringify({ html: path.join(out, 'gallery.html'), image: path.join(out, 'comparison.png') }))
