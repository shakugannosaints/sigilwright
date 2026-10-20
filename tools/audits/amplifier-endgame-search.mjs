/**
 * Native endgame search. No beauty term, no changes to production coefficients.
 * node tools/audits/amplifier-endgame-search.mjs [output-dir] [random-trials=1800]
 * Scores use the exact single-channel formula; all exported winners are re-solved
 * with native inscriptions, painting, Decimal throughput and chain provenance.
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { endgameProfile } from './amplifier-endgame-profile.mjs'

const root = process.cwd(), output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-20/amplifier-endgame')
const trials = Number(process.argv[3] ?? 1800), seed = 20261021, smoke = process.argv.includes('--smoke')
let rng = seed
const random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32)
const pick = xs => xs[Math.floor(random() * xs.length)]
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const server = await createServer({ root, configFile: false, cacheDir: 'F:/temp/codex/amplifier-endgame/vite',
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: 'custom', esbuild: { jsx: 'automatic', jsxImportSource: 'react' } })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { game, context, summary } = await endgameProfile(server, root)
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { evalInscription, transliterate } = await server.ssrLoadModule('/src/core/sigil/inscription.ts')
  const { settleEconomy } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { zeroFlow, layeredFlow, amplifierChainWeight } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { generatorRates, amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const { paintCoefficient } = await server.ssrLoadModule('/src/core/paint/types.ts')
  const { buildDesignPackage, exportDesignPackage, readDesignShare } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { SigilVector } = await server.ssrLoadModule('/src/ui/sigil/render.tsx')
  const D = game.state.res.mana.constructor
  const C = context.capacity, stats = game.stats, scale = stats.getD('output.mul').mul(stats.getD('ampT.mul'))
  const unit = game.flowUnit().unit, node = { id: 'audit', type: 'sigil', x: 0, y: 0 }, flowType = R.nodes.must('sigil')
  const env = { stats, k: stats.get('k'), ...game.flowUnit() }
  const follow = stats.get('amp.follow'), objectives = ['first', 'middle', 'last'], depths = { first: 0, middle: 7, last: 15 }
  const weights = Object.fromEntries(objectives.map(o => [o, amplifierChainWeight(depths[o], stats.get('amp.efficiency'), stats.get('amp.fullDepth'))]))
  const sourceNode = { ...node, design: 'd852' }, sourceEnv = game.nodeEnv(sourceNode)
  const source = generatorRates(sourceEnv), referenceAmp = game.productionShape('d617')
  // A real single fire outlet from the archived generator. Its minor water
  // outlet is not connected. One generator + 16 amplifiers fits this profile.
  assert.ok(stats.get('slots') >= 17 && stats.get('amp.chain') >= 16)
  let referenceFlow = { ...zeroFlow(), fire: source.fire }
  const inputs = {}, referenceChain = []
  for (let depth = 0; depth < 16; depth++) {
    const raw = unit.mul(referenceFlow.fire)
    for (const o of objectives) if (depths[o] === depth) inputs[o] = { raw: raw.toString(), normalized: raw.div(scale).toNumber(), depth }
    const solved = flowType.solve(node, { in: referenceFlow }, { ...env, analysis: referenceAmp })
    referenceChain.push({ stage: depth + 1, input: raw.toString(), output: unit.mul(solved.out.out.fire).toString() })
    referenceFlow = solved.out.out
  }
  summary.referenceSupply = { design: 'd852', name: game.state.designs.d852.name, channel: 'fire', ley: sourceEnv.ley ?? 1,
    inputPerSecond: unit.mul(source.fire).toString(), referenceAmplifier: 'd617', chain: referenceChain }
  summary.throughputUnitPerSecond = scale.toString()
  summary.fixedLoadLimit = C
  summary.inputs = inputs
  mkdirSync(output, { recursive: true })
  writeFileSync(resolve(output, 'profile.json'), JSON.stringify(summary, null, 2))
  console.log(JSON.stringify({ profile: { capacity: C, inscription: context.ins, stats: summary.stats }, inputs }))

  const circle = (doc, x, y, r) => r > .0001 ? addShape(doc, 'circle', { cx: x, cy: y, r }).doc : doc
  const ray = (doc, d, a) => addShape(doc, 'ray', { x: d * Math.cos(a), y: d * Math.sin(a), a }).doc
  const orbit = (doc, n, d, r, phase, ports) => {
    for (let i = 0; i < n; i++) {
      const a = phase + i * 2 * Math.PI / n
      doc = circle(doc, d * Math.cos(a), d * Math.sin(a), r)
      if (ports) doc = ray(doc, d + r, a)
    }
    return doc
  }
  function make(p) {
    let doc = emptyDoc()
    if (p.family === 'stack') {
      for (let i = 0; i < p.n; i++) doc = circle(doc, 0, 0, .025 + .95 * i / Math.max(1, p.n - 1))
      for (let i = 0; i < p.rays; i++) doc = ray(doc, p.rayStart ?? 0, i * 2 * Math.PI / p.rays)
      return doc
    }
    if (p.family === 'microstack') {
      doc = circle(doc, 0, 0, p.anchor ?? .8)
      for (let i = 1; i <= p.rings; i++) doc = orbit(doc, p.n, p.anchor ?? .8, p.scale * i / p.rings, 0, false)
      return doc
    }
    const q = p.family === 'tangent' ? Math.sin(Math.PI / p.n) : p.q
    const d = p.extent / (1 + q), r = d * q
    doc = orbit(doc, p.n, d, r, 0, p.ports)
    let hole = d - r
    if (p.layers) {
      doc = orbit(doc, p.n, d / p.ratio, r / p.ratio, p.phase * Math.PI / p.n, false)
      hole /= p.ratio
    }
    if (p.frames & 1) doc = circle(doc, 0, 0, hole)
    if (p.frames & 2) doc = circle(doc, 0, 0, p.extent)
    for (let i = 0; i < (p.filler ?? 0); i++) doc = circle(doc, 0, 0, hole * (.08 + .84 * i / Math.max(1, p.filler - 1)))
    for (let i = 0; i < (p.extraRays ?? 0); i++) doc = ray(doc, .98, (i + .173) * 2 * Math.PI / p.extraRays)
    if (p.paintRings) for (const r of [.026, .048, .07]) doc = circle(doc, 0, 0, r)
    return doc
  }
  const slots = Math.min(72, context.ins.slots), word = (a, b, z, n) => n < 3 ? b.repeat(n) : a + b.repeat(n - 2) + z
  const texts = new Set(['', word('T', 'U', 'W', slots)])
  for (let b = 3; b <= slots; b += 1) {
    const a = slots - b
    texts.add([word('T', 'U', 'W', a), word('X', 'Y', 'Z', b)].filter(Boolean).join(' '))
    if (a >= 6) texts.add([word('T', 'U', 'W', Math.floor(a / 2)), word('X', 'Y', 'Z', b), word('T', 'U', 'W', Math.ceil(a / 2))].join(' '))
  }
  for (let n = 2; n <= 20; n++) if (n * 3 <= slots) texts.add(Array(n).fill('TUW').join(' '))
  const textList = [...texts], inscriptions = new Map()
  function insOptions(symmetry) {
    const key = `${symmetry.n}/${symmetry.mirror}`
    if (!inscriptions.has(key)) inscriptions.set(key, textList.map((text, i) => {
      if (!text) return { text, i, capacity: C, amp: 1 }
      const { result } = evalInscription(transliterate(text), context.ins, context, { symmetry, kind: 'amplifier' },
        h => ['amp', 'capacity'].includes(h.target.kind))
      return { text, i, capacity: C * result.capacityMul, amp: result.houses.find(h => h.house === 'amp')?.eff ?? 1 }
    }))
    return inscriptions.get(key)
  }
  const paintMax = { capacity: 1 + paintCoefficient(context.paint, 'ampCapacity'), follow: paintCoefficient(context.paint, 'ampFollow') }
  const stages = ['naive', 'optimized', 'extreme'], counters = Object.fromEntries(stages.map(s => [s, { attempts: 0, legal: 0 }]))
  const seen = new Map(), winners = new Map(), familyWinners = new Map(), archive = new Map(), attacks = []
  let serial = 0, scored = 0
  function evaluate(doc, p, stage, label = p.family) {
    counters[stage].attempts++
    const key = JSON.stringify(doc.shapes.map(s => [s.prim, s.p]))
    let b = seen.get(key)
    if (!b) {
      const a = analyze(doc, context, { namedFilter: () => false })
      b = { id: ++serial, doc, p, label, load: a.load, weight: a.weight, kind: a.kind, S: a.factors.amp,
        B: (a.factors.structureWeight ?? 0) / C, U: (a.factors.structureThroughput ?? 0) / (context.tune('amp.T', 2) * C * a.eta),
        tMul: a.factors.throughput, symmetry: { n: a.symmetry.n, mirror: a.symmetry.mirror },
        laws: a.lines.filter(l => l.rule.startsWith('amp.') && l.active).map(l => ({ id: l.rule, q: l.value })),
        central: a.features.circles.filter(c => Math.hypot(c.c.x, c.c.y) <= a.features.tol && a.features.active.some(s => s.id === c.id))
          .sort((a, b) => a.r - b.r).filter((c, i, xs) => !i || c.r - xs[i - 1].r > a.features.tol).map(c => c.id) }
      seen.set(key, b)
    }
    if (b.kind !== 'amplifier' || b.load > C + 1e-9) return []
    counters[stage].legal++
    const paints = [{ kind: 'none', capacity: 1, follow: 0 }]
    if (b.central.length >= 2) paints.push({ kind: 'same', capacity: paintMax.capacity, follow: 0 }, { kind: 'different', capacity: 1, follow: paintMax.follow })
    if (b.central.length >= 3) paints.push({ kind: 'both', ...paintMax })
    const local = new Map()
    for (const ins of insOptions(b.symmetry)) for (const paint of paints) {
      scored++
      const m = 1 + context.tune('amp.k', .3) * (b.weight + ins.capacity * b.B) * b.S * ins.amp
      const T = context.tune('amp.T', 2) * (b.tMul + ins.capacity * b.U)
      const gains = Object.fromEntries(objectives.map(o => {
        const I = inputs[o].normalized
        // Existing earned legacy following and one shared new paint budget.
        const added = Math.min(I, T * paint.capacity + I * (follow + paint.follow / Math.max(1, m - 1))) * (m - 1)
        // Chain efficiency attenuates log(multiplier), not the linear gain.
        return [o, I * Math.expm1(Math.log1p(added / I) * weights[o])]
      }))
      const id = `${b.id}-${ins.i}-${paint.kind}`, c = { ...b, p, label, id, geometryId: b.id, C, stage, m, T, ins, paint, gains }
      for (const o of objectives) if ((local.get(o)?.gains[o] ?? -1) < gains[o]) local.set(o, c)
    }
    for (const [o, c] of local) {
      const k = `${stage}/${o}`, fk = `${p.family}/${o}`
      if ((winners.get(k)?.gains[o] ?? -1) < c.gains[o]) { winners.set(k, c); archive.set(c.id, c) }
      if ((familyWinners.get(fk)?.gains[o] ?? -1) < c.gains[o]) { familyWinners.set(fk, c); archive.set(c.id, c) }
    }
    return [...local.values()]
  }
  let lowerBoundPruned = 0
  const submit = (p, stage, label) => {
    // These concentric radii have no center anchors; .98 ray origins are also
    // outside every circle. Even before intersection costs this is over budget.
    if (p.family === 'stack' && p.n + .5 * p.rays > C + 1e-9) { lowerBoundPruned++; return [] }
    return evaluate(make(p), p, stage, label)
  }
  const naive = [
    { family: 'stack', n: 12, rays: 8 }, { family: 'tangent', n: 6, extent: .9, ports: true, frames: 1 },
    { family: 'petals', n: 6, q: .7, extent: .9, ports: true, frames: 1 },
    { family: 'layers', n: 8, q: .28, extent: .9, layers: true, ratio: 2.3, phase: 1, frames: 1, ports: true },
    { family: 'stack', n: Math.floor(C), rays: 0 },
    { family: 'stack', n: Math.floor(C - 15), rays: 30, rayStart: .98 },
  ]
  const naiveRows = naive.flatMap(p => submit(p, 'naive'))
  const counts = smoke ? [6, 12] : [1, 2, 3, 6, 12, 24, 30, 48, 60, 90, 120, 180, 240, 300, 355]
  for (const n of counts) {
    for (const rays of smoke ? [0, 12] : [0, 12, 24, 30, 60, 120]) for (const rayStart of rays ? (rays <= 60 ? [0, .98] : [.98]) : [0])
      if (n + rays * .5 <= C * 1.5) submit({ family: 'stack', n, rays, rayStart }, 'optimized')
    console.log(`baseline ${n}, unique ${serial}`)
  }
  for (const n of smoke ? [6] : [3, 4, 5, 6, 7, 8, 10, 12, 15, 16, 20, 24, 30, 40, 60, 90, 120]) {
    for (const extent of [.82, 1]) for (const ports of [false, true]) for (const frames of [0, 1, 3]) for (const paintRings of [false, true]) {
      submit({ family: 'tangent', n, extent, ports, frames, paintRings }, 'optimized')
      for (const f of [1.2, 1.65]) submit({ family: 'petals', n, extent, ports, frames, paintRings, q: Math.min(.94, Math.sin(Math.PI / n) * f) }, 'optimized')
      for (const q of n <= 24 ? [.18, .28, .38] : [1, 1.4, 1.8].map(f => Math.sin(Math.PI / n) * f)) for (const ratio of [2.3, 2.9])
        submit({ family: 'layers', n, extent, q, layers: true, ratio, phase: 1, ports, frames, paintRings }, 'optimized')
    }
    console.log(`grid order ${n}, unique ${serial}`)
  }
  for (const c of [...winners.values(), ...familyWinners.values()]) if (c.stage === 'optimized') evaluate(c.doc, c.p, 'extreme')
  for (let i = 0; i < trials; i++) {
    const c = pick([...winners.values()].filter(x => x.stage === 'extreme')), p = { ...c.p }
    if (i % 5 === 0) {
      p.family = pick(['tangent', 'petals', 'layers', 'stack'])
      p.n = 3 + Math.floor(random() * (p.family === 'stack' ? 353 : 46))
      p.extent = .15 + random() * .85; p.q = .06 + random() * .88; p.ratio = 1.35 + random() * 1.65
      p.layers = p.family === 'layers'; p.phase = pick([0, 1]); p.rays = pick([0, 12, 30, 60, 120]); p.rayStart = .98
      p.ports = random() < .5; p.frames = pick([0, 1, 2, 3]); p.paintRings = random() < .5
    } else {
      const k = pick(['n', 'extent', 'q', 'ratio', 'frames', 'ports', 'phase', 'filler', 'rays', 'paintRings'])
      if (k === 'n') p.n = clamp(p.n + pick([-10, -2, -1, 1, 2, 10]), 3, p.family === 'stack' ? 400 : 160)
      if (k === 'extent') p.extent = clamp((p.extent ?? 1) + (random() - .5) * .2, .02, 1)
      if (k === 'q') p.q = clamp((p.q ?? Math.sin(Math.PI / p.n)) + (random() - .5) * .15, .02, .98)
      if (k === 'ratio') p.ratio = clamp((p.ratio ?? 2.3) + (random() - .5) * .5, 1.35, 3)
      if (k === 'frames') p.frames = pick([0, 1, 2, 3])
      if (k === 'ports' || k === 'paintRings') p[k] = !p[k]
      if (k === 'phase') p.phase = pick([0, 1, .13, .5, 1.4])
      if (k === 'filler') p.filler = pick([0, 3, 12, 60, 120, 240])
      if (k === 'rays') p.rays = clamp((p.rays ?? 0) + pick([-12, -2, 2, 12]), 0, 160)
    }
    submit(p, 'extreme')
    if (i % 300 === 299) console.log(`random ${i + 1}/${trials}, unique ${serial}`)
  }
  for (let n = 3; n <= (smoke ? 6 : 48); n++) {
    const tangent = Math.sin(Math.PI / n), limit = Math.min(.98, Math.sin(2 * Math.PI / n) / 1.02)
    for (const q of [tangent, limit, limit + .0005]) for (const ports of [false, true]) for (const paintRings of [false, true]) {
      submit({ family: q === tangent ? 'tangent' : 'petals', n, extent: 1, q, ports, frames: 1, paintRings }, 'extreme', 'clearance boundary')
      const closest = (1 + 1.04 * q) / (1 - q)
      for (const ratio of [closest + .002, 3]) if (ratio >= 1.35 && ratio <= 3)
        for (const phase of [0, 1]) submit({ family: 'layers', n, extent: 1, q, ports, frames: 1, paintRings, layers: true, ratio, phase }, 'extreme', 'layer boundary')
    }
  }
  console.log(`boundaries complete, unique ${serial}`)
  const attackSeeds = [...new Map([...winners.values(), ...familyWinners.values()].map(c => [c.geometryId, c])).values()]
  for (const c of attackSeeds) {
    if (['stack', 'microstack'].includes(c.p.family)) continue
    for (const filler of [1, 3, 6, 12, 24, 60, 120, 240]) for (const r of submit({ ...c.p, filler }, 'extreme', 'concentric filler'))
      attacks.push({ type: 'filler', from: c.id, id: r.id, lastRatio: r.gains.last / c.gains.last })
    for (const extraRays of [12, 30, 60, 120]) submit({ ...c.p, extraRays }, 'extreme', 'unrelated rays')
    for (const scale of [.04, .1, .25]) submit({ ...c.p, extent: c.p.extent * scale, filler: 60 }, 'extreme', 'miniature and filler')
    for (let i = 0; i < 12; i++) {
      let doc = structuredClone(c.doc)
      if (i < 4) doc.shapes.splice(Math.floor(random() * doc.shapes.length), 1)
      else if (i < 8) { const s = pick(doc.shapes); if (s.prim === 'circle') s.p.cx += (random() - .5) * .12; else s.p.a += .1 }
      else doc = circle(doc, (random() - .5) * .8, (random() - .5) * .8, .03 + random() * .2)
      evaluate(doc, { family: 'mutated', source: c.id, n: doc.shapes.length }, 'extreme', 'free primitive mutation')
    }
  }
  for (const n of smoke ? [6] : [6, 12, 24, 30, 48, 60, 90, 120]) for (const rings of [1, 2, 3, 4, 6]) for (const scale of [.04, .08, .16])
    if (n * rings <= 440) submit({ family: 'microstack', n, rings, scale }, 'extreme', 'micro stacks on anchor')
  // Refine integer allocations around the best old-style result as well.
  for (const c of [...familyWinners.values()].filter(c => c.p.family === 'stack')) {
    for (let n = Math.max(1, c.p.n - 12); n <= c.p.n + 12; n++)
      for (const rays of [...new Set([0, ...[-12, -4, -2, 0, 2, 4, 12].map(x => Math.max(0, c.p.rays + x))])])
        submit({ ...c.p, n, rays }, 'extreme', 'old-style integer polishing')
  }
  // Re-evaluate every previous-round winner under the same endgame context.
  const previous = JSON.parse(readFileSync(resolve(root, 'docs/reviews/2026-10-20/amplifier-structure/search.json'), 'utf8'))
  const previousRows = []
  for (const c of previous.finalists) if (Object.values(previous.winners).includes(`c${c.C}-${c.id}`))
    previousRows.push(...evaluate(c.doc, { ...c.p, family: 'previous', previousId: `c${c.C}-${c.id}` }, 'extreme', 'previous default-context winner'))

  function materialize(c) {
    const doc = structuredClone(c.doc)
    doc.ins = { text: c.ins.text, layout: 'ring' }
    if (c.paint.kind !== 'none') {
      const colors = c.paint.kind === 'same' ? ['fire', 'fire'] : c.paint.kind === 'different' ? ['fire', 'water'] : ['fire', 'fire', 'water']
      colors.forEach((color, i) => { doc.shapes.find(s => s.id === c.central[i]).paint = [{ from: 0, to: 1, color, strength: 1 }] })
    }
    return doc
  }
  const finalists = [...new Map([...winners.values(), ...familyWinners.values(), ...naiveRows, ...previousRows].map(c => [c.id, c])).values()]
  const exported = []
  let maxNativeError = 0
  for (const c of finalists) {
    const doc = materialize(c), a = analyze(doc, context, { namedFilter: () => false })
    const economy = settleEconomy(a, context, undefined, true, undefined, doc).economy
    const shape = { ...a, economy }
    assert.equal(a.kind, 'amplifier')
    assert.ok(a.load <= C + 1e-9)
    assert.ok(Math.abs(a.m / c.m - 1) < 1e-10 && Math.abs(a.T / c.T - 1) < 1e-10, `inscription mismatch ${c.id}`)
    const runtime = {}
    for (const o of objectives) {
      const I = new D(inputs[o].raw), inFlow = layeredFlow(new Map([[depths[o], { ...zeroFlow(), fire: I.div(unit) }]]))
      const result = flowType.solve(node, { in: inFlow }, { ...env, analysis: shape })
      const out = unit.mul(result.out.out.fire), expected = I.add(scale.mul(c.gains[o]))
      const error = Math.abs(out.div(expected).toNumber() - 1)
      maxNativeError = Math.max(maxNativeError, error)
      assert.ok(error < 1e-9, `native mismatch ${c.id}/${o} ${error}; ${JSON.stringify(economy.paint?.amplifier)}`)
      runtime[o] = { input: I.toString(), output: out.toString(), added: scale.mul(c.gains[o]).toString(), effectiveM: out.div(I).toNumber() }
    }
    const svg = renderToStaticMarkup(React.createElement(SigilVector, { doc, analysis: a, size: 440, stroke: 1.25 }))
      .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" style="--gold:#e8c47a;--ley:#9bcae3;background:#11161b" ')
    writeFileSync(resolve(output, `${c.id}.svg`), svg)
    exported.push({ ...c, doc, svg: `${c.id}.svg`, runtime, effectiveCapacity: a.capacity, throughputPerSecond: amplifierCapacity({ stats, analysis: shape }).toString(),
      paintEvidence: economy.paint && { complete: economy.paint.complete, used: economy.paint.used, budget: economy.paint.budget, amplifier: economy.paint.amplifier } })
  }
  const designs = Object.fromEntries(exported.map((c, i) => [`d${i + 1}`, { name: `终局 ${c.stage} ${c.label} #${c.id}`, doc: c.doc }]))
  const code = exportDesignPackage(buildDesignPackage({ designs }, Object.keys(designs), '终局增幅构筑比较', 'folder'))
  const imported = readDesignShare(code)
  assert.equal(imported.bundle.designs.length, exported.length)
  for (const [i, d] of imported.bundle.designs.entries()) {
    const a = analyze(d.doc, context, { namedFilter: () => false }), c = exported[i]
    assert.ok(Math.abs(a.m / c.m - 1) < 1e-10 && Math.abs(a.load - c.load) < 1e-9)
  }
  writeFileSync(resolve(output, 'designs.txt'), code)
  const select = m => Object.fromEntries([...m].map(([k, c]) => [k, c.id]))
  const report = { seed, trials, smoke, uniqueCandidates: serial, scoredVariants: scored, lowerBoundPruned, counters, profile: summary,
    objectives, winners: select(winners), familyWinners: select(familyWinners), finalists: exported, attacks, maxNativeError,
    nativeChecks: exported.length * objectives.length, importedDesigns: exported.length,
    fingerprints: Object.fromEntries(['tools/audits/amplifier-endgame-search.mjs', 'tools/audits/amplifier-endgame-profile.mjs',
      'src/core/sigil/amplifier-structure.ts', 'src/core/sigil/analyze.ts', 'src/content/economy/nodes.ts', 'src/core/paint/amplifier.ts']
      .map(p => [p, createHash('sha256').update(readFileSync(resolve(root, p))).digest('hex')])) }
  writeFileSync(resolve(output, 'search.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ output, uniqueCandidates: serial, scoredVariants: scored, counters, maxNativeError,
    winners: Object.fromEntries([...winners].map(([k, c]) => [k, { id: c.id, p: c.p, load: c.load, m: c.m, T: c.T, ins: c.ins, paint: c.paint, gains: c.gains }])) }, null, 2))
} finally { await server.close() }
