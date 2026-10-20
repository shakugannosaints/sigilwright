/**
 * Reproducible bounded search using the production geometry and node solvers.
 * node tools/audits/amplifier-structure-search.mjs [output-directory] [random-trials=2400]
 * Budget is actual settled load, including intersections; never object count.
 */
import { createServer } from 'vite'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const output = resolve(process.argv[2] ?? resolve(root, 'docs/reviews/2026-10-20/amplifier-structure'))
const trials = Number(process.argv[3] ?? 2400)
const server = await createServer({ root, configFile: false,
  cacheDir: process.env.TEMP ? 'F:/temp/codex/amplifier-structure-search/vite-cache' : '/tmp/amplifier-structure-search',
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom',
  esbuild: { jsx: 'automatic', jsxImportSource: 'react' } })
const seed = 20261020
let rng = seed
const random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32)
const pick = xs => xs[Math.floor(random() * xs.length)]
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const sha = path => createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { analyze, defaultContext } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { amplifierStructure, AMP_STRUCTURE } = await server.ssrLoadModule('/src/core/sigil/amplifier-structure.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { buildDesignPackage, exportDesignPackage, readDesignShare } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { SigilVector } = await server.ssrLoadModule('/src/ui/sigil/render.tsx')
  const context = defaultContext({ capacity: 24, precision: .02, symCap: 12, wardTier: 6 })
  const budgets = [24, 60]
  const circle = (doc, x, y, r) => r > 1e-4 ? addShape(doc, 'circle', { cx: x, cy: y, r }).doc : doc
  const ray = (doc, d, a) => addShape(doc, 'ray', { x: d * Math.cos(a), y: d * Math.sin(a), a }).doc
  const orbit = (doc, n, d, r, phase, ports) => {
    for (let i = 0; i < n; i++) {
      const a = phase + i * 2 * Math.PI / n
      doc = circle(doc, d * Math.cos(a), d * Math.sin(a), r)
      if (ports) doc = ray(doc, d + r, a)
    }
    return doc
  }
  const make = p => {
    let doc = emptyDoc()
    if (p.family === 'stack') {
      for (let i = 0; i < p.n; i++) doc = circle(doc, 0, 0, .06 + .9 * i / Math.max(1, p.n - 1))
      for (let i = 0; i < p.rays; i++) doc = ray(doc, p.rayStart ?? 0, i * 2 * Math.PI / p.rays)
      return doc
    }
    const q = p.family === 'tangent' ? Math.sin(Math.PI / p.n) : p.q
    const d = p.extent / (1 + q), r = d * q
    doc = orbit(doc, p.n, d, r, 0, p.ports)
    let hole = d - r
    if (p.layers) {
      const di = d / p.ratio, ri = r / p.ratio
      doc = orbit(doc, p.n, di, ri, p.phase * Math.PI / p.n, false)
      hole = di - ri
    }
    if (p.frames & 1) doc = circle(doc, 0, 0, hole)
    if (p.frames & 2) doc = circle(doc, 0, 0, p.extent)
    for (let i = 0; i < (p.filler ?? 0); i++) doc = circle(doc, 0, 0, hole * (.08 + .84 * i / Math.max(1, p.filler - 1)))
    for (let i = 0; i < (p.extraRays ?? 0); i++) doc = ray(doc, p.extent + .005, (i + .173) * 2 * Math.PI / p.extraRays)
    if (p.intruder) doc = circle(doc, d, 0, r * p.intruder)
    return doc
  }
  const stats = new Game().stats
  const flowType = R.nodes.must('sigil')
  const node = { id: 'audit', type: 'sigil', x: 0, y: 0 }
  const stages = ['naive', 'optimized', 'extreme']
  const objectives = ['low', 'medium', 'high']
  const counters = Object.fromEntries(stages.map(s => [s, { evaluated: 0, legal24: 0, legal60: 0 }]))
  const winners = new Map(), familyWinners = new Map(), summaries = [], seen = new Map()
  let serial = 0
  function evaluate(doc, p, stage, label) {
    const key = JSON.stringify(doc.shapes.map(s => [s.prim, s.p]))
    let base = seen.get(key)
    if (!base) {
      const a = analyze(doc, context, { namedFilter: () => false })
      const facts = amplifierStructure(a.features)
      base = { doc, p, id: ++serial, label, load: a.load, weight: a.weight, S: a.factors.amp,
        B: (a.factors.structureWeight ?? 0) / 24,
        U: (a.factors.structureThroughput ?? 0) / (2 * 24 * a.eta),
        tMul: a.factors.throughput, laws: a.lines.filter(l => l.rule.startsWith('amp.') && l.active)
          .map(l => ({ id: l.rule, q: l.value })),
        kind: a.kind, active: a.shapesActive, symmetry: { n: a.symmetry.n, mirror: a.symmetry.mirror },
        wheels: facts.wheels.length }
      seen.set(key, base)
    }
    counters[stage].evaluated++
    if (base.kind !== 'amplifier') return []
    const results = []
    for (const C of budgets) {
      if (base.load > C + 1e-9) continue
      counters[stage][`legal${C}`]++
      // Exact unpainted, default-tuning form. Finalists are rechecked through
      // analyze(C) and real node solving (including Decimal + chain accounting).
      const m = 1 + .3 * (base.weight + C * base.B) * base.S
      const T = 2 * base.tMul + 2 * C * base.U
      const input = { low: 1, medium: 2 * C, high: 20 * C }
      const gains = Object.fromEntries(objectives.map(o => [o, (m - 1) * Math.min(input[o], T)]))
      const candidate = { ...base, stage, C, m, T, input, gains }
      for (const objective of objectives) {
        const k = `${stage}/${C}/${objective}`, fk = `${C}/${p.family}/${objective}`
        if ((winners.get(k)?.gains[objective] ?? -1) < gains[objective]) winners.set(k, candidate)
        if ((familyWinners.get(fk)?.gains[objective] ?? -1) < gains[objective]) familyWinners.set(fk, candidate)
      }
      results.push(candidate)
    }
    return results
  }
  function submit(p, stage, label) { return evaluate(make(p), p, stage, label ?? p.family) }
  // Deliberately simple, independently selected examples, before optimization.
  const naive = [
    { family: 'stack', n: 12, rays: 8 },
    { family: 'tangent', n: 6, extent: .9, ports: true, frames: 1 },
    { family: 'petals', n: 6, q: .7, extent: .9, ports: true, frames: 1 },
    { family: 'layers', n: 8, q: .28, extent: .9, layers: true, ratio: 2.3, phase: 1, frames: 1, ports: true },
  ]
  for (const p of naive) for (const r of submit(p, 'naive', p.family)) summaries.push({ ...r, doc: undefined })
  // Old strategy baseline: every integer circle/ray allocation; center and rim origins.
  for (let n = 1; n <= 60; n++) {
    for (let rays = 0; rays <= 2 * (60 - n); rays += 4)
      for (const rayStart of [0, .98]) submit({ family: 'stack', n, rays, rayStart }, 'optimized')
    if (n % 10 === 0) console.log(`baseline circle count ${n}/60`)
  }
  console.log('baseline complete', counters.optimized)
  // Grid spans 3..16 lobes, single and homologous double layers, free space,
  // external/inner frames and complete exit groups. No requirement to spend budget.
  for (let n = 3; n <= 16; n++) {
   for (const extent of [.65, .82, .94, 1]) {
    for (const ports of [false, true]) for (const frames of [0, 1, 2, 3]) {
      submit({ family: 'tangent', n, extent, ports, frames }, 'optimized')
      for (const factor of [1.08, 1.2, 1.35, 1.5, 1.65]) {
        const q = Math.min(.94, Math.sin(Math.PI / n) * factor)
        submit({ family: 'petals', n, extent, q, ports, frames }, 'optimized')
      }
      for (const q of [.18, .28, .38]) for (const ratio of [1.8, 2.3, 2.9])
        submit({ family: 'layers', n, extent, q, layers: true, ratio, phase: 1, ports, frames }, 'optimized')
    }
   }
   console.log(`grid order ${n}/16`)
  }
  console.log('grid complete', counters.optimized)
  // Carry forward legal grid seeds; stochastic search can improve but never lose them.
  const pool = [...new Set([...winners.values(), ...familyWinners.values()].filter(x => x.stage === 'optimized'))]
  for (const c of pool) evaluate(c.doc, c.p, 'extreme', c.label)
  for (let i = 0; i < trials; i++) {
    const c = pick([...winners.values()].filter(x => x.stage === 'extreme' && x.p.family !== 'stack'))
    const p = { ...c.p }
    if (i % 5 === 0) {
      p.n = 3 + Math.floor(random() * 38)
      p.extent = .1 + random() * .9; p.q = .08 + random() * .86
      p.ratio = 1.35 + random() * 1.65; p.family = pick(['petals', 'tangent', 'layers'])
      p.layers = p.family === 'layers'; p.ports = random() < .5; p.frames = pick([0, 1, 2, 3])
    } else {
      const k = pick(['n', 'extent', 'q', 'ratio', 'frames', 'ports', 'phase'])
      if (k === 'n') p.n = clamp(p.n + pick([-2, -1, 1, 2]), 3, 48)
      if (k === 'extent') p.extent = clamp(p.extent + (random() - .5) * .18, .02, 1)
      if (k === 'q') p.q = clamp((p.q ?? Math.sin(Math.PI / p.n)) + (random() - .5) * .14, .05, .98)
      if (k === 'ratio') p.ratio = clamp((p.ratio ?? 2.3) + (random() - .5) * .4, 1.35, 3)
      if (k === 'frames') p.frames = pick([0, 1, 2, 3])
      if (k === 'ports') p.ports = !p.ports
      if (k === 'phase') p.phase = pick([0, 1, .13, .5, 1.4])
    }
    submit(p, 'extreme')
    if (i % 400 === 399) console.log(`random ${i + 1}/${trials}`, counters.extreme)
  }
  // Deterministic polishing of the constraint boundaries that random steps can
  // miss: tangency, 4% non-neighbour clearance and the closest legal second layer.
  for (let n = 3; n <= 32; n++) {
    const tangent = Math.sin(Math.PI / n), limit = Math.min(.98, Math.sin(2 * Math.PI / n) / 1.02)
    for (const q of [tangent, limit * .99, limit, limit + .0005]) for (const ports of [false, true]) for (const frames of [0, 1, 3]) {
      submit({ family: q === tangent ? 'tangent' : 'petals', n, extent: 1, q, ports, frames }, 'extreme', 'clearance boundary')
      const closest = (1 + 1.04 * q) / (1 - q)
      for (const ratio of [closest + .002, 2.3, 3]) if (ratio >= 1.35 && ratio <= 3)
        for (const phase of [0, 1]) submit({ family: 'layers', n, extent: 1, q, ports, frames, layers: true, ratio, phase }, 'extreme', 'layer boundary')
    }
  }
  console.log('constraint boundaries complete', counters.extreme)
  const preAttack = [...new Set([...winners.values(), ...familyWinners.values()])].filter(x => x.p.family !== 'stack')
  const attacks = []
  for (const c of preAttack) {
    for (const filler of [1, 2, 4, 8, 16, 32, 48]) {
      const p = { ...c.p, filler }
      for (const r of submit(p, 'extreme', 'concentric filler')) if (r.C === c.C)
        attacks.push({ type: 'filler', C: r.C, from: c.id, id: r.id, ratio: r.gains.high / c.gains.high })
    }
    for (const extraRays of [1, 4, 8, 16, 32, 64]) submit({ ...c.p, extraRays }, 'extreme', 'unrelated rays')
    for (const scale of [.01, .04, .1, .25]) submit({ ...c.p, extent: c.p.extent * scale, filler: 12 }, 'extreme', 'miniature and filler')
    for (const intruder of [.1, .7, .95]) submit({ ...c.p, intruder }, 'extreme', 'intruding circle')
    // Unconstrained local edits: remove/add a primitive, jitter single members,
    // and break radial symmetry. Aesthetic criteria are never used as objectives.
    for (let j = 0; j < 14; j++) {
      let doc = structuredClone(c.doc)
      if (j < 5) doc.shapes.splice(Math.floor(random() * doc.shapes.length), 1)
      else if (j < 10) {
        const s = pick(doc.shapes)
        if (s.prim === 'circle') s.p.cx += (random() - .5) * .15
        else s.p.a += (random() - .5) * .3
      } else doc = circle(doc, (random() - .5) * .9, (random() - .5) * .9, .01 + random() * .15)
      evaluate(doc, { ...c.p, family: 'mutated' }, 'extreme', 'free primitive mutation')
    }
  }
  // Historical failure family: concentric micro stacks on a high-order anchor.
  for (const n of [4, 6, 8, 12, 16, 24, 48]) for (const rings of [1, 2, 3, 4]) for (const scale of [.015, .04, .08]) {
    let doc = circle(emptyDoc(), 0, 0, .8)
    for (let k = 1; k <= rings; k++) doc = orbit(doc, n, .8, scale * k / rings, 0, false)
    evaluate(doc, { family: 'microstack', n, rings, scale }, 'extreme', 'micro stacks on anchor')
  }
  mkdirSync(output, { recursive: true })
  const finalists = [...new Map([...winners.values(), ...familyWinners.values(), ...summaries]
    .map(c => [c.id + '/' + c.C, c])).values()]
  const exports = []
  let maxNativeError = 0
  for (const c of finalists) {
    const doc = c.doc ?? [...seen.values()].find(x => x.id === c.id).doc
    const a = analyze(doc, { ...context, capacity: c.C }, { namedFilter: () => false })
    assert.equal(a.kind, 'amplifier'); assert.ok(a.load <= c.C + 1e-9)
    assert.ok(Math.abs(a.m - c.m) < 1e-7 && Math.abs(a.T - c.T) < 1e-7)
    const runtime = {}
    for (const [objective, input] of Object.entries(c.input)) {
      const result = flowType.solve(node, { in: { ...zeroFlow(), fire: input } },
        { stats, analysis: a, k: 1, unit: stats.getD('output.mul'), inv: 1 })
      const out = Number(result.info.total.toString())
      const expected = input + c.gains[objective], error = Math.abs(out - expected) / Math.max(1, expected)
      maxNativeError = Math.max(maxNativeError, error)
      assert.ok(error < 1e-10)
      runtime[objective] = { input, output: out, effectiveM: out / input }
    }
    const id = `c${c.C}-${c.id}`
    const svg = renderToStaticMarkup(React.createElement(SigilVector, { doc, analysis: a, size: 380, stroke: 1.25 }))
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" style="--gold:#e8c47a;--ley:#9bcae3;background:#11161b" ')
    writeFileSync(resolve(output, `${id}.svg`), svg)
    exports.push({ ...c, doc, svg: `${id}.svg`, runtime })
  }
  const designs = Object.fromEntries(exports.map((c, i) => [`d${i + 1}`, { name: `${c.C}负载 ${c.stage} ${c.label} #${c.id}`, doc: c.doc }]))
  const pkg = buildDesignPackage({ designs }, Object.keys(designs), '增幅构筑固定负载实验', 'folder')
  const code = exportDesignPackage(pkg)
  const imported = readDesignShare(code)
  assert.equal(imported.bundle.designs.length, exports.length)
  for (const [i, design] of imported.bundle.designs.entries()) {
    const expected = exports[i]
    const restored = analyze(design.doc, { ...context, capacity: expected.C }, { namedFilter: () => false })
    assert.ok(Math.abs(restored.load - expected.load) < 1e-9)
    assert.ok(Math.abs(restored.m - expected.m) < 1e-7 && Math.abs(restored.T - expected.T) < 1e-7)
  }
  writeFileSync(resolve(output, 'designs.txt'), code)
  const select = (map) => Object.fromEntries([...map].map(([k, c]) => [k, `c${c.C}-${c.id}`]))
  const report = { seed, trials, uniqueCandidates: serial, counters, context: { capacity: budgets, precision: .02, symCap: 12,
    wardTier: 6, rules: 'all mastered', tuning: 'defaults', paint: 'none', inscription: 'none', economicMultipliers: 1,
    note: 'Controlled geometry experiment, not an earned campaign save. Search domain is finite, not a global optimality proof.' },
    coefficients: AMP_STRUCTURE, winners: select(winners), familyWinners: select(familyWinners), naive: summaries,
    finalists: exports, attacks, maxNativeError, fingerprints: Object.fromEntries([
      'src/core/sigil/amplifier-structure.ts', 'src/core/sigil/analyze.ts', 'src/content/economy/nodes.ts',
      'tools/audits/amplifier-structure-search.mjs'].map(p => [p, sha(p)])) }
  writeFileSync(resolve(output, 'search.json'), JSON.stringify(report, null, 2))
  const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  const names = {stack:'同心圆／射线',petals:'合瓣花冠',tangent:'环切圆链',layers:'双层轮列',microstack:'微缩圆堆',mutated:'自由变异'}
  const stageNames = {naive:'朴素构筑',optimized:'网格优化',extreme:'极限搜索'}
  const cards = exports.sort((a,b)=>a.C-b.C||stages.indexOf(a.stage)-stages.indexOf(b.stage)).map(c => `<article data-id="c${c.C}-${c.id}" data-budget="${c.C}"><img src="${c.svg}" alt="${esc(c.label)}">
    <h2>${names[c.p.family]} · C${c.C} · #${c.id}</h2><p>${stageNames[c.stage]} · 负载 ${c.load.toFixed(2)} / ${c.C}</p>
    <p>m ${c.m.toFixed(2)} · T ${c.T.toFixed(2)}</p><p>饱和增量 ${c.gains.high.toFixed(1)}</p>
    <small>${c.laws.map(x => `${x.id} ${x.q.toFixed(3)}`).join(' · ') || '旧规则'}</small></article>`).join('')
  writeFileSync(resolve(output, 'gallery.html'), `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>增幅构筑搜索</title>
    <style>body{background:#11161b;color:#e4e0d6;font:16px system-ui;margin:28px}h1{font-size:24px}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:20px}
    article{border:1px solid #39434a;padding:16px;border-radius:10px}img{width:100%;max-width:380px;display:block;margin:auto}
    h2{font-size:18px}p{margin:8px 0}small{color:#b4c2ce;line-height:1.6}button,select{font:inherit;padding:8px;margin:4px;background:#23313d;color:inherit;border:1px solid #65727c}
    </style><h1>固定负载构筑搜索 · 原生渲染</h1><p>${serial} 个不同候选；种子 ${seed}。只优化数值，图形在搜索后检查。</p>
    <select id="view"><option value="main">三阶段主结果</option><option value="all">全部候选与风格分支</option></select>
    <select id="budget"><option value="24">负载上限 24</option><option value="60">负载上限 60</option></select>
    <div class="grid">${cards}</div><script>const ids=${JSON.stringify([...new Set(winners.values())].map(c => `c${c.C}-${c.id}`))};
    function update(){document.querySelectorAll('article').forEach(e=>e.hidden=(view.value==='main'&&!ids.includes(e.dataset.id))||e.dataset.budget!==budget.value)}
    view.onchange=budget.onchange=update;update();</script></html>`)
  console.log(JSON.stringify({ output, uniqueCandidates: serial, counters, winners: Object.fromEntries([...winners].map(([k, c]) =>
    [k, { id:c.id, family:c.p.family, load:c.load, m:c.m, T:c.T, gains:c.gains, parameters:c.p }])), maxNativeError }, null, 2))
} finally {
  await server.close()
}
