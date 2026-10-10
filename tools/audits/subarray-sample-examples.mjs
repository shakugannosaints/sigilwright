/** Extract the constructions actually used by the ordinary v6 run. No simulation.
 * node tools/audits/subarray-sample-examples.mjs [OUTPUT_DIRECTORY] */
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'

const base = 'docs/reviews/2026-10-05/subarray-curve-v6'
const out = resolve(process.argv[2] ?? `${base}/examples`)
mkdirSync(out, { recursive: true })
const read = file => JSON.parse(gunzipSync(readFileSync(file)))
const run = read(`${base}/data/ordinary-result.json.gz`)
for (const [file, expected] of Object.entries(run.sourceSHA256)) {
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex')
  if (actual !== expected) throw Error(`Archived rule version differs from current source: ${file}`)
}
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
const colors = { gold: '#e8c47a', ley: '#6fe3ff', aether: '#cfc6f2' }
const labels = { 'just-sub': '第三章 · 子阵初学', 'chapter3-end': '第三章 · 章末', ward5: '第五章 · 入口', ward6: '第六章 · 入口', work6: '七件作品完成' }
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { inkColor } = await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const { INK_IDS } = await server.ssrLoadModule('/src/core/ink/types.ts')
  for (const id of INK_IDS) colors[id] = inkColor(id)
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { buildDesignPackage, exportDesignPackage, importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { SigilVector, setDesignLookup } = await server.ssrLoadModule('/src/ui/sigil/render.tsx')
  const rows = [], images = []
  function svg(g, id, file) {
    setDesignLookup(key => g.state.designs[key]?.doc)
    let markup = renderToStaticMarkup(createElement(SigilVector, { doc: g.state.designs[id].doc, analysis: g.analysisFor(id), size: 480, stroke: .8 }))
    markup = markup.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    for (const [key, color] of Object.entries(colors)) markup = markup.replaceAll(`var(--${key})`, color)
    writeFileSync(join(out, file), markup + '\n')
  }
  for (const [label, title] of Object.entries(labels)) {
    const file = `${base}/data/ordinary/${label}.txt.gz`, raw = readFileSync(file)
    const g = new Game(deserialize(gunzipSync(raw).toString())), s = g.state
    const cp = run.checkpoints.find(c => c.label === label)
    const source = run.events.filter(e => e.kind === 'drawing-change' && e.t <= cp.t).at(-1).sources
    const active = s.blueprint.nodes.filter(n => n.type === 'sigil')
    const amp = active.find(n => n.id.startsWith('amp')).design
    const roots = [source.fire, source.aether, amp]
    const counts = id => s.designs[id].doc.shapes.reduce((acc, shape) => { acc[shape.prim] = (acc[shape.prim] ?? 0) + 1; return acc }, {})
    const leaf = id => { const sub = s.designs[id].doc.shapes.find(sh => sh.prim === 'sub'); return sub ? leaf(`d${sub.p.did}`) : id }
    const rootsSummary = roots.map(id => ({ id, name: s.designs[id].name, primitives: counts(id), inscription: s.designs[id].doc.ins?.text ?? '', leaf: leaf(id) }))
    const bundle = buildDesignPackage(s, roots, `普通模板 · ${title}`, 'folder')
    const code = exportDesignPackage(bundle), imported = importDesignPackage(code)
    if (JSON.stringify(imported) !== JSON.stringify(bundle)) throw Error(`Package round trip ${label}`)
    // Import into an isolated copy and check the remapped references deliver the same output.
    const copy = new Game(deserialize(serialize(s))), inserted = copy.importDesignBundle(imported)
    for (let i = 0; i < roots.length; i++) {
      const a = g.productionShape(roots[i]), b = copy.productionShape(inserted.roots[i])
      if (i < 2 && a.economy.total.sub(b.economy.total).abs().div(a.economy.total.max(1)).gt(1e-10)) throw Error(`Imported production ${label}/${i}`)
      if (i === 2 && (a.m !== b.m || a.T !== b.T)) throw Error(`Imported amplifier ${label}`)
    }
    const share = `${label}-folder.txt`
    writeFileSync(join(out, share), code + '\n')
    svg(g, amp, `${label}-amplifier.svg`)
    if (label === 'just-sub') for (const [id, name, title] of [
      [leaf(source.fire), 'fire-leaf', '炎系内核'], [source.fire, 'fire-root', '炎系母体 · 12 个引用'],
      [leaf(source.aether), 'aether-leaf', '玄质内核'], [source.aether, 'aether-root', '玄质母体 · 12 个引用'],
    ]) { svg(g, id, `${name}.svg`); images.push({ file: `${name}.svg`, title, primitives: counts(id) }) }
    const ampShape = g.productionShape(amp)
    rows.push({ label, title, seconds: s.life.playTime, depth: g.economicSubDepth(), capacity: g.stats.get('capacity'),
      generators: active.filter(n => n.id.startsWith('s')).length, amplifiers: active.filter(n => n.id.startsWith('amp')).length,
      amplifierCircles: counts(amp).circle, amplifierM: ampShape.m, amplifierT: String(ampShape.T),
      source: rootsSummary, share, packageDesigns: bundle.designs.length, blueprint: s.blueprint, ley: s.ley,
      separateModeRates: cp.rates, checkpoint: file, checkpointSHA256: createHash('sha256').update(raw).digest('hex') })
  }
  const result = { sourceVersion: 'd80c22d', policy: run.strategy, rows, images,
    note: 'Checkpoint blueprints are the actual aether configuration retained after a three-currency diagnostic. Mana and insight rates are separate configurations, not simultaneous output. The diagram groups identical serial amplifiers; JSON retains every original node, link and ley position. No save resources or progression are included in the share packages.' }
  writeFileSync(join(out, 'examples.json'), JSON.stringify(result, null, 2) + '\n')
  const cards = images.map(i => `<figure><img src="${i.file}" alt="${i.title}"><figcaption>${i.title}</figcaption></figure>`).join('')
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>普通公开样机 · 实际构筑</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1020;color:#ede7d8;font:16px/1.7 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1240px;margin:auto;padding:26px 24px 40px}h1{font-size:28px;margin:0;color:#e8c47a}p{margin:8px 0;color:#bdc2d2}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:20px 0}figure{margin:0;border:1px solid #e8c47a36;border-radius:10px;background:#11192b;padding:10px;text-align:center}img{display:block;width:100%;height:auto}figcaption{font-size:15px;color:#e8c47a}nav{display:flex;flex-wrap:wrap;gap:8px;margin:22px 0 14px}button,a{color:#e8c47a}button{background:#172036;border:1px solid #e8c47a55;border-radius:6px;padding:9px 14px;cursor:pointer;font:inherit}button[aria-pressed=true]{background:#e8c47a;color:#111827}.detail{display:grid;grid-template-columns:265px 1fr;gap:22px;padding:18px;border:1px solid #e8c47a36;border-radius:10px}.detail figure{border:0;padding:0}h2{font-size:21px;color:#e8c47a;margin:0 0 10px}.flow{display:flex;align-items:center;gap:10px;margin:14px 0}.box{padding:16px;border:1px solid #8798b45c;border-radius:7px;background:#172239;text-align:center}.arrow{color:#e8c47a}.small{font-size:13px;color:#aab3c7}code{color:#cfc6f2;overflow-wrap:anywhere}a{display:inline-block;margin:6px 18px 0 0}@media(max-width:750px){.cards{grid-template-columns:repeat(2,1fr)}.detail{grid-template-columns:1fr}.detail figure{max-width:280px}.flow{flex-wrap:wrap}}</style>
<main><h1>“普通公开样机”到底用了什么？</h1><p>普通只指每层 12 个子阵引用；它仍配合满承载同心圆、长链增幅、铭文和主动投资优化。</p>
<div class="cards">${cards}</div><p class="small">以上直接使用归档阵图与游戏原生矢量绘图器。12 个子阵同心叠放，按固定角度错开；并非分散的 12 个小房间。</p>
<nav>${rows.map((r, i) => `<button data-stage="${i}" aria-pressed="${i === 0}">${r.title}</button>`).join('')}</nav>
<section class="detail"><figure><img id="amp" alt="该阶段实际使用的同心圆增幅阵"><figcaption id="amp-caption"></figcaption></figure><div><h2 id="title"></h2><p id="stats"></p><div class="flow"><div class="box" id="source"></div><span class="arrow">→</span><div class="box" id="chain"></div><span class="arrow">→</span><div class="box">玄质入库</div></div><p class="small">上图将重复的串联节点合并显示；法力 / 灵感模式改用炎核源阵，并在末端接凝华器 / 灵感石台。</p><p id="ins"></p><p id="ley"></p><a id="share" download>下载该阶段阵图分享包</a><a href="examples.json">查看原始蓝图节点、连线与参数</a></div></section>
<p class="small">分享包包含炎系源阵、玄质源阵、增幅阵及完整子阵依赖，只导入阵图。能力和产出由接收存档决定。模拟记录中的资源速率分别来自单独产线，不能同时相加。</p>
<p>因此，18.21 小时应理解为“普通模板＋积极经济优化”的理想经济时间，不能代表未掌握这些配置的普通玩家。</p></main>
<script>const rows=${JSON.stringify(rows).replaceAll('<', '\\u003c')};function choose(i){const r=rows[i];document.querySelectorAll('nav button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));document.querySelector('#amp').src=r.label+'-amplifier.svg';document.querySelector('#amp-caption').textContent=r.amplifierCircles+' 个同心圆的增幅阵';document.querySelector('#title').textContent=r.title;document.querySelector('#stats').textContent='累计经济时间 '+(r.seconds/3600).toFixed(2)+' 小时 · '+r.depth+' 层子阵 · '+r.capacity+' 点基础绘图预算';document.querySelector('#source').textContent=r.generators+' 个玄质源阵（'+r.depth+' 层）';document.querySelector('#chain').textContent=r.amplifiers+' 个相同增幅阵串联';document.querySelector('#ins').textContent='增幅阵铭文：'+(r.source[2].inscription||'尚未开启');document.querySelector('#ley').textContent=r.ley.lines.length?'地脉生产配置：全部节点轮流放在同一直线的三个位置上。':'此检查点尚未启用地脉生产配置。';document.querySelector('#share').href=r.share;}document.querySelectorAll('nav button').forEach((b,i)=>b.addEventListener('click',()=>choose(i)));choose(0);</script></html>`
  writeFileSync(join(out, 'index.html'), html)
  console.log(JSON.stringify(rows.map(({ title, depth, amplifierCircles, amplifiers, packageDesigns }) => ({ title, depth, amplifierCircles, amplifiers, packageDesigns })), null, 2))
} finally { await server.close() }
