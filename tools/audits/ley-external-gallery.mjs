/** Render the actual efficiency winners, including unattractive counterexamples. */
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {facePolygon} from './ley-external-rules.mjs'
const dir=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-external')
const r=JSON.parse(readFileSync(resolve(dir,'search.json'),'utf8'))
const fixture=JSON.parse(readFileSync(resolve(dir,'fixture.json'),'utf8'))
const thumbs=existsSync(resolve(dir,'thumbnails.json'))?JSON.parse(readFileSync(resolve(dir,'thumbnails.json'),'utf8')):{}
const earned=existsSync(resolve(dir,'earned.json'))?JSON.parse(readFileSync(resolve(dir,'earned.json'),'utf8')):null
const families={'gift-line':'赠送的一排布局','square-centres':'穿心方格','square-cells':'内接方格','square-mixed':'方格与穿心线混合',
  'triangular-packing':'三角密排','triangular-faces':'内接三角面','ring':'单环','double-ring':'双环','desargues':'旧德萨格布局',
  'concentrated-grid':'旧集中格点','random':'随机分布','compressed-random':'压缩随机分布','near-parallel-fan':'近似平行线束','coincident':'重合阵位'}
const byId=new Map(r.finalists.map(c=>[c.id,c]))
const visible=new Set(Object.values(r.winners)),familySeen=new Set()
for(const c of [...r.finalists].sort((a,b)=>b.score-a.score))if(c.tag.startsWith('family/')&&!familySeen.has(`${c.profile}/${c.family}`)){
  familySeen.add(`${c.profile}/${c.family}`);visible.add(c.id)
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const fmt=n=>n<.01||n>=1e6?n.toExponential(2):n.toLocaleString('zh-CN',{maximumFractionDigits:2})
function svg(c,assetPrefix='',standalone=false){
  const profile=r.profiles.find(p=>p.id===c.profile),radius=profile.radius
  const nodes=fixture.points.map((q,i)=>({...q,...c.geometry.sites[i],...c.external.detail[i],gen:q.gen}))
  const thumbIds=new Map(),images=new Map()
  // Gifted roots can have byte-identical native previews at this resolution.
  // Share those pixels as well as repeated instances of one document.
  for(const id of new Set(fixture.blueprint.nodes.flatMap(n=>n.design?[n.design]:[]))){
    const thumb=thumbs[id];if(!thumb)continue
    if(!images.has(thumb.href))images.set(thumb.href,{key:`${c.id}-thumb-${id}`,thumb})
    thumbIds.set(id,images.get(thumb.href).key)
  }
  const definitions=[...images.values()].map(({key,thumb})=>`<image id="${key}" x="${-radius*.846}" y="${-radius*.846}" width="${radius*1.692}" height="${radius*1.692}" href="${standalone?thumb.href:assetPrefix+thumb.file}"/>`).join('')
  const faceSeen=new Set(),faceShapes=[]
  for(const q of nodes.filter(p=>p.face>0)){
    if(faceSeen.has(q.signature))continue;faceSeen.add(q.signature)
    const poly=facePolygon(q,c.external.normals)
    faceShapes.push(`<polygon points="${poly.map(p=>`${p.x},${p.y}`).join(' ')}"/>`)
  }
  const styles=`.map-bg{fill:#0b1421}.disk{fill:none;stroke:#af945f;stroke-width:.005}.ticks{stroke:#9b855d;stroke-width:.003;opacity:.5}.ley-line{stroke:#557a91;stroke-width:.0035;opacity:.65}.active{stroke:#82bdd1;opacity:.85}.face-layer{fill:#79a9ac;fill-opacity:.085;stroke:none}.node .shell{fill:#101e2b;stroke-width:.004}.node.gen .shell{stroke:#8ac6d2}.node.amp .shell{stroke:#d9bd81}.node.overlap .shell{stroke:#dc7d6f;stroke-opacity:.8}.art{opacity:.85}.label{fill:#dce3e8;font: .029px system-ui;text-anchor:middle;paint-order:stroke;stroke:#101e2b;stroke-width:.006}.labels{display:none}.simple-art{display:none}.relations{display:none;stroke:#d9bd81;stroke-width:.005;stroke-dasharray:.012 .012;opacity:.8}.legend-text{fill:#9eafbd;font: .028px system-ui}`
  const chords=c.geometry.lines.map(l=>{
    const dx=l.b.x-l.a.x,dy=l.b.y-l.a.y,len=Math.hypot(dx,dy);if(!len)return''
    const nx=-dy/len,ny=dx/len,cc=nx*l.a.x+ny*l.a.y;if(Math.abs(cc)>=1)return''
    const t=Math.sqrt(1-cc*cc),active=c.external.activeTangents.includes(l.id)
    return `<line class="ley-line${active?' active':''}" x1="${nx*cc-ny*t}" y1="${ny*cc+nx*t}" x2="${nx*cc+ny*t}" y2="${ny*cc-nx*t}"/>`
  }).join('')
  const relations=[]
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)if(nodes[i].valid&&nodes[j].valid&&Math.abs(Math.hypot(nodes[i].x-nodes[j].x,nodes[i].y-nodes[j].y)-2*radius)<=radius*.04)
    relations.push(`<line x1="${nodes[i].x}" y1="${nodes[i].y}" x2="${nodes[j].x}" y2="${nodes[j].y}"/>`)
  const actual=nodes.map(q=>{
    const n=fixture.blueprint.nodes.find(n=>n.id===q.id),thumb=thumbs[n.design]
    const index=q.id.split('-').at(-1),title=`${q.gen?'生成阵':'增幅阵'} ${index} · ${fixture.designs[n.design].name}\n旧判定倍率 ${c.legacyMultipliers?.[q.id]?.toFixed(2)??c.oldMultipliers[q.id]?.toFixed(2)}\n相切线 ${q.tangents} · 相邻阵图 ${q.neighbours} · 内接边 ${q.faceContacts}\n结构值 S=${q.s.toFixed(3)}${q.overlap?' · 与其他阵位重叠':''}`
    return `<g class="node ${q.gen?'gen':'amp'}${q.overlap?' overlap':''}" transform="translate(${q.x} ${q.y})"><title>${esc(title)}</title><circle class="shell" r="${radius}"/>${thumb?`<use class="art" transform="scale(1 -1)" href="#${thumbIds.get(n.design)}"/>`:''}<g class="simple-art" fill="none" stroke="${q.gen?'#83bacd':'#d6b77b'}" stroke-width=".003"><circle r="${radius*.7}"/><path d="M ${-radius*.65} 0 L ${radius*.65} 0 M 0 ${-radius*.65} L 0 ${radius*.65}"/></g><g transform="scale(1 -1)" class="labels"><text class="label" y="${radius+.035}">${q.gen?'生':'增'}${index}</text></g></g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.12 -1.12 2.24 2.24" role="img" aria-label="${esc(families[c.family]??c.family)}"><style>${styles}</style><defs>${definitions}</defs><rect class="map-bg" x="-1.12" y="-1.12" width="2.24" height="2.24" rx=".035"/><g transform="scale(1 -1)"><circle class="disk" r="1"/><g class="ticks">${Array.from({length:24},(_,i)=>{const a=Math.PI*i/12;return`<line x1="${.975*Math.cos(a)}" y1="${.975*Math.sin(a)}" x2="${Math.cos(a)}" y2="${Math.sin(a)}"/>`}).join('')}</g><g class="face-layer">${faceShapes.join('')}</g>${chords}<g class="relations">${relations.join('')}</g>${actual}</g></svg>`
}
mkdirSync(resolve(dir,'layouts'),{recursive:true})
for(const c of r.finalists){
  if(visible.has(c.id)){
    writeFileSync(resolve(dir,'layouts',`${c.id}.svg`),svg(c,'',true))
    writeFileSync(resolve(dir,'layouts',`${c.id}.json`),JSON.stringify({profile:c.profile,geometry:c.geometry,layout:c.layout},null,2)+'\n')
  }
}
const data={...r,earned:earned?{stats:earned.stats,winners:earned.winners,evaluatedCandidates:earned.evaluatedCandidates}:null,
  fixture: {points:fixture.points,blueprint:fixture.blueprint,designs:Object.fromEntries(Object.entries(fixture.designs).map(([k,v])=>[k,{name:v.name}]))},families}
// Browser-side maps reuse generated, deterministic SVG strings. Keep the raw
// search/fixture separately so the page does not need fetch or a dev runtime.
data.finalists=data.finalists.filter(c=>visible.has(c.id)).map(c=>({id:c.id,profile:c.profile,stage:c.stage,tag:c.tag,family:c.family,params:c.params,
  score:c.score,balancedRatio:c.balancedRatio,nativeRelative:c.nativeRelative,rates:c.native.rates,
  oldActiveLines:c.oldActiveLines,oldMean:c.oldMean,oldNamed:c.oldNamed,lineCount:c.geometry.lines.length,
  overlaps:c.external.overlaps,faceNodes:c.external.faceNodes,tangentPairs:c.external.tangentPairs,
  cycleNodes:c.external.cycleNodes,occupiedFaces:c.external.occupiedFaces,svg:svg(c),
  maxS:Math.max(...c.external.detail.map(d=>d.s)),meanS:c.external.detail.reduce((s,d)=>s+d.s,0)/20}))
delete data.crossMatrix
const main=String.raw`const data=REPORT;const byId=new Map(data.finalists.map(c=>[c.id,c]));
const $=id=>document.getElementById(id);const fmt=n=>n<.01||n>=1e6?n.toExponential(2):n.toLocaleString('zh-CN',{maximumFractionDigits:2});
function card(c,title,extra=''){
return '<article class="card" data-id="'+c.id+'"><div class="card-title"><b>'+title+'</b><span>'+data.families[c.family]+'</span></div>'+c.svg+
'<div class="numbers"><strong>×'+fmt(c.balancedRatio)+'</strong><span>均衡产出指数 · 相对原始赠送布局</span></div><div class="stats"><span>魔力 ×'+fmt(c.nativeRelative.mana)+'</span><span>以太 ×'+fmt(c.nativeRelative.aether)+'</span><span>灵感 ×'+fmt(c.nativeRelative.insight)+'</span><span>'+c.lineCount+' / 18 条线 · '+c.oldActiveLines+' 条旧判定生效</span><span>'+c.faceNodes+' 个内接阵位 · '+c.occupiedFaces+' 个已用内接面</span><span>'+c.overlaps+' 对重叠 · '+c.tangentPairs+' 对相切</span></div>'+
(extra?'<p class="annotation">'+extra+'</p>':'')+'<details><summary>产出与搜索结果</summary><p>魔力 / 秒：'+c.rates.mana+'<br>灵感 / 秒：'+c.rates.insight+'<br>以太 / 秒：'+c.rates.aether+'</p><p>候选 '+c.id+' · 起始参数 '+JSON.stringify(c.params)+'</p><a download href="layouts/'+c.id+'.json">布局数据</a> · <a target="_blank" rel="noopener" href="layouts/'+c.id+'.svg">打开完整图</a></details></article>';
}
const commentary={existing:'现行计分的实际赢家。集中重叠仍可获得大量旧地脉收益。',additive:'加入相切和面奖励后，最高收益仍来自旧规则挤点；这个赢家没有取得外部奖励。','spaced-small':'重叠阵位不计结构收益后挤点失效，但穿心线仍占优，内接面仍未进入赢家。',spaced:'增大外圈后更容易辨认阵图，最高产出仍是一张密集穿心线网。',shared:'线结构与内接面共用封顶基础收益后，完整内接格进入赢家。请同时判断它是否符合你要的魔法阵风格。'};
function apply(){document.body.classList.toggle('show-labels',$('labels').checked);document.body.classList.toggle('hide-art',!$('art').checked);document.body.classList.toggle('hide-faces',!$('faces').checked);document.body.classList.toggle('show-relations',$('relations').checked)}
function render(){const id=$('profile').value,p=data.profiles.find(p=>p.id===id);$('profile-note').textContent=commentary[id]+' 外圈半径 '+p.radius+'；20 个阵位，最多 18 条线。';
const stages=[['simple','朴素：方格内接'],['optimized','模板与分配优化'],['extreme','自由坐标极限搜索']];
$('stages').innerHTML=stages.map(([stage,title])=>{const c=byId.get(data.winners[id+'/'+stage]),same=stage==='extreme'&&data.winners[id+'/optimized']===c.id;return card(c,title,same?'自由坐标搜索未找到收益更高的替代构筑。':'')}).join('');
const seen=new Set(),all=data.finalists.filter(c=>c.profile===id&&c.tag.startsWith('family/')).sort((a,b)=>b.score-a.score).filter(c=>{if(seen.has(c.family))return false;seen.add(c.family);return true});$('family').innerHTML=all.map(c=>'<option value="'+c.id+'">'+data.families[c.family]+' · ×'+fmt(c.balancedRatio)+'</option>').join('');renderFamily();apply()}
function renderFamily(){const c=byId.get($('family').value);$('family-card').innerHTML=c?card(c,'该家族的最高收益'):'暂无';apply()}
$('profile').innerHTML=data.profiles.map(p=>'<option value="'+p.id+'">'+p.title+'</option>').join('');$('profile').value='shared';$('profile').onchange=render;$('family').onchange=renderFamily;for(const id of['labels','art','faces','relations'])$(id).onchange=apply;
$('overview').innerHTML=['existing','additive','spaced','shared'].map(id=>card(byId.get(data.winners[id+'/extreme']),data.profiles.find(p=>p.id===id).title)).join('');
$('reference').innerHTML=card(byId.get(data.winners['existing/naive']),'原始赠送布局 · 统一比较基准','这条直线是作弊码实际安装的布局。后续比较保留其全部阵图、研究、升级、设施与连接，只更换外部位置与地脉线。');
$('summary-table').innerHTML=data.profiles.map(p=>{const a=byId.get(data.winners[p.id+'/simple']),b=byId.get(data.winners[p.id+'/optimized']),c=byId.get(data.winners[p.id+'/extreme']);return'<tr><th>'+p.title+'</th><td>'+p.radius+'</td><td>×'+fmt(a.balancedRatio)+'</td><td>×'+fmt(b.balancedRatio)+'</td><td>×'+fmt(c.balancedRatio)+'</td><td>'+c.overlaps+'</td><td>'+c.faceNodes+'</td></tr>'}).join('');
$('sensitivity-table').innerHTML=data.sensitivity.rows.filter(row=>row.objective==='balanced').map(row=>'<tr><th>'+data.profiles.find(p=>p.id===row.profile).title+'</th><td>+'+row.deltaAmpTLevels+'</td><td>'+data.families[row.family]+'</td><td>×'+fmt(row.balancedRatio)+'</td><td>'+row.overlaps+'</td><td>'+row.faceNodes+'</td></tr>').join('');
if(data.earned)$('earned-table').innerHTML=data.earned.winners.filter(row=>row.objective==='balanced').map(row=>'<tr><th>'+data.profiles.find(p=>p.id===row.profile).title+'</th><td>'+data.families[row.family]+'</td><td>×'+fmt(row.balancedRatio)+'</td><td>'+row.overlaps+'</td><td>'+row.faceNodes+'</td></tr>').join('');
render();`
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='6' fill='none' stroke='%23dec48d'/%3E%3C/svg%3E"><title>阵位图 · 外部结构效率实验</title><style>
:root{color-scheme:dark;--bg:#0a121c;--panel:#111e2b;--ink:#e0e6ec;--muted:#9dadba;--gold:#dec48d;--line:#2a3a49}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.65 system-ui,"Microsoft Yahei",sans-serif}main{max-width:1440px;margin:auto;padding:48px 32px 80px}h1{font:500 34px/1.3 Georgia,"Microsoft Yahei",serif;color:var(--gold);margin:8px 0 20px}h2{font-size:22px;font-weight:500;color:var(--gold);margin:42px 0 16px}p{max-width:1000px;margin:10px 0}.kicker{font-size:12px;letter-spacing:.16em;color:#7b9aa9}.lead{font-size:19px;line-height:1.8}.muted{color:var(--muted)}.notice{padding:14px 18px;background:#18232b;border-left:3px solid #c4a979;margin:24px 0}.toolbar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:16px;align-items:center;background:#0a121cf2;border-bottom:1px solid var(--line);padding:14px 0}.toolbar label{display:flex;align-items:center;gap:7px;font-size:13px}select{font:inherit;padding:8px 12px;color:var(--ink);background:#172634;border:1px solid #3a4f5d;border-radius:4px;max-width:100%}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.overview{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.card{min-width:0;border:1px solid var(--line);border-radius:6px;background:var(--panel);overflow:hidden}.card-title{min-height:78px;padding:15px 16px;display:flex;flex-direction:column;gap:4px}.card-title b{font-size:16px;font-weight:500;color:#e8d3aa}.card-title span{font-size:12px;color:var(--muted)}.card svg{display:block;width:100%;height:auto}.numbers{padding:12px 16px 6px}.numbers strong{display:block;font-size:25px;font-weight:500;color:#e7ce97;font-variant-numeric:tabular-nums}.numbers>span{font-size:11px;color:var(--muted)}.stats{display:grid;grid-template-columns:1fr;padding:4px 16px 16px;gap:2px;font-size:12px;color:#afc1cd}.annotation{font-size:12px;color:#e1cba8;padding:0 16px}.card details{border-top:1px solid #263542;font-size:11px;padding:10px 16px;overflow-wrap:anywhere}.card details p{margin:8px 0}a{color:#98c6d4}summary{cursor:pointer;color:#9fb7c4}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:12px 14px;border-bottom:1px solid #243340}thead{color:var(--gold)}tbody th{font-weight:400}td{font-variant-numeric:tabular-nums}.table-scroll{overflow:auto}.details-grid{display:grid;grid-template-columns:1fr 1fr;gap:30px}.rules{padding:20px;border:1px solid var(--line);border-radius:5px;background:#111d29}code{color:#d8c79f;background:#1a2835;padding:2px 5px;border-radius:3px}.single{max-width:450px}.show-labels .labels{display:block}.hide-art .art{display:none}.hide-art .simple-art{display:block}.hide-faces .face-layer{display:none}.show-relations .relations{display:block}.body-note{font-size:13px;color:#a5b6c3}footer{margin-top:48px;color:#8da1b2;font-size:12px;border-top:1px solid var(--line);padding-top:20px}@media(max-width:1100px){.overview{grid-template-columns:repeat(2,minmax(0,1fr))}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.details-grid{grid-template-columns:1fr}}@media(max-width:650px){main{padding:25px 14px 60px}h1{font-size:28px}.overview,.grid{grid-template-columns:1fr}.lead{font-size:17px}.toolbar{gap:10px}}
</style><main><div class="kicker">SIGILWRIGHT / GEOMETRY & EFFICIENCY / 2026.10.22</div><h1>阵位图：优化效率会画出什么？</h1>
<p class="lead">直接叠加奖励仍然导向挤点。让线与面共用收益上限后，完整的外部格构进入最高收益方案；其构筑多样性仍需判断。</p>
<p class="muted">实际执行 whosyourdaddy，固定 10 个生成阵、10 个串联增幅阵与原连接。全部内部阵图保持原样。${r.evaluations.toLocaleString('zh-CN')} 次候选评估；没有使用美观或对称度评分。</p>
<div class="notice">这是隔离的规则实验。主线游戏和玩家存档均未修改。所有收益以同一套赠送阵图、同一设施连接测量，不能解释为完整战役的通关速度。不同试验版的外圈半径、重叠处理和收益结算均在下方明确列出。</div>
<div class="toolbar"><label><input id="art" type="checkbox" checked>原生阵图缩略图</label><label><input id="faces" type="checkbox" checked>内接面</label><label><input id="labels" type="checkbox">阵位编号</label><label><input id="relations" type="checkbox">相切拓扑</label></div>
<h2>四种规则下的实际搜索赢家</h2><p class="body-note">金色外圈为增幅阵，蓝色为生成阵；红色表示重叠。外圈与内部缩略图均按真实试验坐标显示，不把挤点布局放大成正常排布。</p><div id="overview" class="grid overview"></div>
<h2>按规则查看朴素、优化与极限构筑</h2><select id="profile" aria-label="规则版本"></select><p id="profile-note" class="body-note"></p><div id="stages" class="grid"></div>
<h2>完整数据对照</h2><p class="body-note">均衡指数 = √（魔力产出比 × 以太产出比）。灵感另列在卡片中；它不是阵位图平均倍率。统一基准为现行规则下的原始赠送直线布局。</p><div class="table-scroll"><table><thead><tr><th>规则</th><th>外圈半径</th><th>朴素方格</th><th>模板优化</th><th>极限搜索</th><th>重叠对数</th><th>内接阵位</th></tr></thead><tbody id="summary-table"></tbody></table></div>
<div class="details-grid"><section><h2>规则与取巧防护</h2><div class="rules"><p>母阵半径为 1。原尺寸试验的外圈采用当前页面的 <code>0.052</code>；另测试 <code>0.12</code>。相切容差为外圈半径的 4%，旧穿心判定仍使用原来的 <code>0.02</code>。</p><p>外部初版：相切线每条 +0.25，最多 3 条；相切阵图每个 +0.15，最多 3 个；内接两边 +0.35，闭合内接面 +0.70；处于相切闭环 +0.30。</p><p>初版结构值 S：生成产出 ×(1+S)，增幅倍率 ×(1+0.4S)，吞吐 ×(1+S)。这些值再乘现有地脉收益。</p><p>共同上限版：线结构基础值 = min(1, log₁₆(旧判定倍率))；内接两边 0.5，闭合内接面 1；两者取较大值，再加相切线、相切阵图和闭环项。S ≤ 2.5。</p><p>共同上限版：生成产出与增幅倍率 ×(1+12S)，吞吐 ×(1+S)。旧地脉倍率已折入基础值，不再次乘入。31 倍的单阵几何上限用于对齐现有终局合法线网的量级，不是正式平衡结果。</p><p>重叠超出容差的阵位不获得新关系收益。统一阵位版进一步使它们不参与旧结构收益。只有被全部地脉线切出的基本面可算内接；穿过外圈的线会使内接失效。重画线不会反复计奖，空面不计奖。</p></div></section><section><h2>为什么还不能直接上线</h2><div class="rules"><p>现行收益随共线数量累加，且判定容差固定。把大量阵位挤在容差附近，就能让 18 条不同成员集的线同时生效；再串联增幅后优势被放大。直接增加面奖励没有修复这个激励。</p><p>扩大外圈只能改善显示。统一重叠处理能阻止挤点，但保留原结算时，内接面依然输给穿心线网。</p><p>共同上限版已搜到所推导产出上界的 ${(100*byId.get(r.winners['shared/extreme']).balancedRatio/r.upperBound.sharedBalancedRatio).toFixed(3)}%，但朴素方格优化后只提升约 ${(100*(byId.get(r.winners['shared/extreme']).balancedRatio/byId.get(r.winners['shared/simple']).balancedRatio-1)).toFixed(2)}%。规则更容易导向整齐外形，也更容易收敛为一个通用模板。三角面分支接近赢家，圆环分支仍明显落后。</p><p>这一版还改变了现有收益结算、阵位占地和旧布局兼容性。需要继续判断不同外部结构能否提供值得取舍的收益，才能确定是否适合落地。</p><p>理论上界与搜索值记录于 <a href="search.json">search.json</a>；上界只约束收益，不证明每个高分解都好看。本次结果为多起点有界搜索所得，不宣称全局最优。</p></div></section></div>
<h2>更多构筑家族</h2><p class="body-note">这里保留每个家族的最高收益结果，包括丑图和失败分支。起始参数只是种子，极限搜索可以自由移动阵位和线。</p><select id="family" aria-label="构筑家族"></select><div id="family-card" class="single" style="margin-top:16px"></div>
<h2>吞吐投资与目标敏感性</h2><p class="body-note">在已保留候选池内分别增加 0 / 120 / 180 级吞吐升级，重新用真实节点求解器验证。下表展示均衡目标；纯魔力、纯以太的完整结果在数据文件。这不是重新搜索，更不是花费或战役进度验证。</p><div class="table-scroll"><table><thead><tr><th>规则</th><th>增加吞吐等级</th><th>池内赢家</th><th>均衡指数</th><th>重叠对数</th><th>内接阵位</th></tr></thead><tbody id="sensitivity-table"></tbody></table></div>
${earned?`<h2>实际终局投资复核</h2><p class="body-note">另用上一轮战役测试的终局投资档：吞吐升级 ${earned.upgrades['u.ampT']} 级、绘制升级 ${earned.upgrades['u.ink']} 级等实际购买等级，补满当前研究与有界升级，替换为同一组赠送阵图和同一蓝图。在 ${earned.evaluatedCandidates} 个保留候选中重新计算真实产出，排名结论一致。完整资源与升级见 <a href="earned.json">earned.json</a>；这仍是池内复核。</p><div class="table-scroll"><table><thead><tr><th>规则</th><th>池内赢家</th><th>均衡指数</th><th>重叠对数</th><th>内接阵位</th></tr></thead><tbody id="earned-table"></tbody></table></div>`:''}
<h2>原始赠送布局</h2><div id="reference" class="single"></div>
<footer>${r.validation.cases} 次完整原生蓝图交叉验证，最大相对误差 ${r.validation.maxRelativeError.toExponential(2)}。研究与升级来自真实作弊码安装结果；未把无限升级设成“满级”。<br><a href="README.md">实验说明</a> · <a href="search.json">完整搜索数据</a> · <a href="fixture.json">阵图与设施快照</a></footer></main><script>${main.replace('REPORT',JSON.stringify(data).replaceAll('</script','<\\/script'))}</script></html>`
writeFileSync(resolve(dir,'gallery.html'),html)
console.log(JSON.stringify({gallery:resolve(dir,'gallery.html'),bytes:Buffer.byteLength(html),thumbnails:Object.keys(thumbs).length}))
