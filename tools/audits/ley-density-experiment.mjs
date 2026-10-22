import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createServer } from 'vite'
import { DENSITY_VARIANTS, makeDensityAnalyzer, applyDensityRule, bestChain } from './ley-density-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-density-experiment')
const old = JSON.parse(gunzipSync(await fs.readFile('docs/reviews/2026-10-23/ley-amplifier-balance/audit.json.gz')).toString())
const cacheDir = `F:/temp/codex/ley-density-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { analyzeLey, buildLeyModel } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { validStroke, strokePath, tangentStroke, polar } = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const templatesModule = await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const templates = ['quad', 'grid', 'pappus', 'desargues'].map(id => templatesModule[`${id}Layout`]())
  const analyzer = makeDensityAnalyzer({ analyzeLey, buildLeyModel, rules: R.leyRules.all(), named: R.leyNamed.all(), templates })
  const save = gunzipSync(await fs.readFile(old.source)).toString(), profiles = []
  for (const meta of old.profiles) {
    const game = new Game(deserialize(save))
    game.state.research.push('r.ley.tangent', 'r.ley.orbit', 'r.ley.junction')
    if (meta.id === 'full') {
      game.state.research.push('r.d.ley.spellcraft'); game.state.researchLv['r.d.ley.spellcraft'] = 5
      game.state.upgrades['rw.spellcraft'] = 3
      for (const family of ['tangent', 'orbit', 'junction']) game.state.stars.push(`s5.spellcraft.${family}`)
    }
    for (const n of R.leyNamed.all()) game.state.flags[`ley.${n.id}`] = 1
    game.invalidate(); profiles.push({ ...meta, game, ctx: game.leyCtx() })
  }
  const examples = old.layouts.filter(l => !l.id.includes('/'))
  const layouts = old.layouts.map(l => ({ ...l, originalAnalysis: l.analysis, analysis: {}, features: {}, origin: 'previous-search',
    category: l.id.includes('/plain/') ? 'plain' : l.id.includes('/dense/') ? 'dense' : 'crafted' }))
  let rng = 2026102307
  const random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  const minGap = points => Math.min(...points.flatMap((p, i) => points.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y))))
  const chosenVariant = DENSITY_VARIANTS.find(v => v.id === 'soft-6')
  function linePool(points) {
    const seen = new Set(), pool = []
    function add(a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy)
      if (len < 1e-6) return
      let nx = -dy / len, ny = dx / len, d = nx * a.x + ny * a.y
      if (nx < -1e-8 || Math.abs(nx) < 1e-8 && ny < 0) { nx *= -1; ny *= -1; d *= -1 }
      const key = [nx, ny, d].map(x => x.toFixed(7)).join(',')
      if (!seen.has(key)) { seen.add(key); pool.push({ id: `r${pool.length}`, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } }) }
    }
    points.forEach((a, i) => points.slice(i + 1).forEach(b => add(a, b)))
    for (let i = 0; i < 24; i++) { const p = points[i % points.length], angle = i * Math.PI / 24; add(polar(p, .02, angle), polar(p, .02, angle + Math.PI)) }
    return pool
  }
  function optimize(points, budget, id, mode) {
    const pool = linePool(points), selected = [], ctx = { ...profiles[0].ctx, spellcraft: undefined }
    function score(lines) {
      const f = analyzer.features({ points, lines }, ctx, { checkNamed: false })
      const values = applyDensityRule(f, chosenVariant).mul.sort((a, b) => b - a)
      return values.reduce((n, m, i) => n + (mode === 0 ? Math.log(m) : mode === 1 ? m : Math.log(m) * (i < 4 ? 2 : .5)), 0)
    }
    for (let step = 0; step < budget; step++) {
      let best, bestScore = -Infinity
      for (const line of pool) if (!selected.includes(line)) {
        const value = score([...selected, line])
        if (value > bestScore + 1e-12) { best = line; bestScore = value }
      }
      assert(best); selected.push(best)
    }
    // One coordinate-ascent pass permits replacing an early greedy choice.
    let bestScore = score(selected)
    for (let i = 0; i < selected.length; i++) {
      const initial = selected[i]; let best = initial
      for (const line of pool) if (!selected.includes(line)) {
        selected[i] = line; const value = score(selected); selected[i] = initial
        if (value > bestScore + 1e-12) { best = line; bestScore = value }
      }
      selected[i] = best
    }
    return { id, points, lines: selected, category: minGap(points) < .107 ? 'dense' : 'plain', origin: 'reoptimized', analysis: {}, features: {} }
  }
  if (!process.argv.includes('--fixed-only')) for (const key of [...new Set(examples.map(e => `${e.points.length}/${e.lines.length}`))]) {
    const [n, budget] = key.split('/').map(Number)
    const previous = layouts.filter(l => l.id.startsWith(`${key}/`))
    const pointSets = previous.filter((_, i) => i % 2 === 0).map(l => l.points)
    for (let trial = 0; trial < 24; trial++) {
      const spread = trial < 12 ? [.018, .04, .08, .13, .22, .36][trial % 6] : .88
      const points = []
      for (let i = 0; i < n; i++) {
        let p
        for (let tries = 0; tries < 10000; tries++) {
          const r = spread * Math.sqrt(random()), angle = random() * Math.PI * 2
          p = { id: `p${i}`, x: r * Math.cos(angle), y: r * Math.sin(angle), gen: i === 0 }
          if (points.every(q => Math.hypot(p.x - q.x, p.y - q.y) > (trial < 12 ? 1e-4 : .108))) break
        }
        points.push(p)
      }
      pointSets.push(points)
    }
    pointSets.forEach((points, i) => layouts.push(optimize(points, budget, `${key}/reoptimized/${i}`, i % 3)))
    console.log(JSON.stringify({ phase: 'reoptimize', key, candidates: pointSets.length, calls: analyzer.stats().featureCalls }))
  }
  // Held-out geometric variants retain the original node and stroke budgets.
  const holdouts = []
  for (const e of examples) {
    for (const [angle, dx, dy] of [[.37, 0, 0], [-.24, .02, -.015]]) {
      const transform = p => ({ ...p, x: p.x * Math.cos(angle) - p.y * Math.sin(angle) + dx, y: p.x * Math.sin(angle) + p.y * Math.cos(angle) + dy })
      const l = { id: `${e.id}/transform/${angle}`, reference: e.id, points: e.points.map(transform),
        lines: e.lines.map(l => ({ ...l, a: transform(l.a), b: transform(l.b) })), category: 'crafted', origin: 'holdout', analysis: {}, features: {} }
      if (l.lines.every(line => validStroke(line))) holdouts.push(l)
    }
    // A small position error tests sensitivity without changing the stroke budget.
    holdouts.push({ id: `${e.id}/jitter`, reference: e.id, points: e.points.map(p => ({ ...p, x: p.x + (random() - .5) * .001, y: p.y + (random() - .5) * .001 })),
      lines: e.lines, category: 'crafted', origin: 'holdout', analysis: {}, features: {} })
  }
  const classic = templates.map(t => ({ id: `classic-${t.id}`, points: t.pts.map((p, i) => ({ ...p, id: `p${i}`, gen: i === 0 })), lines: t.lines,
    origin: 'classic-control', category: 'classic', analysis: {}, features: {} }))
  for (const l of [...holdouts, ...classic]) layouts.push(l)
  // Challenge the rules with smaller motifs and genuine old configurations
  // surrounded by a crowded tail. Keep these separately identifiable in reports.
  const probes = []
  const addProbe = l => {
    assert(l.lines.every(line => validStroke(line)), l.id)
    probes.push({ ...l, origin: 'adversarial-control', category: 'probe', analysis: {}, features: {} })
  }
  for (const e of examples) for (const scale of [.2, .45, .7]) {
    const transform = p => ({ ...p, x: p.x * scale, y: p.y * scale })
    addProbe({ id: `${e.id}/shrink/${scale}`, reference: e.id, probeType: 'shrink',
      points: e.points.map(transform), lines: e.lines.map(l => ({ ...l, a: transform(l.a), b: transform(l.b) })) })
  }
  for (const e of examples) {
    const points = e.points.map(p => ({ ...p })), lines = [], used = new Set()
    const pairs = points.flatMap((a, i) => points.slice(i + 1).map((b, j) => ({ i, j: i + 1 + j, d: Math.hypot(a.x - b.x, a.y - b.y) }))).sort((a, b) => a.d - b.d)
    for (const { i, j } of pairs) if (!used.has(i) && !used.has(j)) {
      const strokes = [[i, j], [j, i]].flatMap(([a, b]) => [1, -1].map(side => tangentStroke(`pair${lines.length}:${a}:${side}`, points[a], points[b], side)))
      if (strokes.every(Boolean) && lines.length + 4 <= e.lines.length) { lines.push(...strokes); used.add(i); used.add(j) }
    }
    const pool = linePool(points)
    while (lines.length < e.lines.length) lines.push({ ...pool[lines.length % pool.length], id: `filler${lines.length}` })
    addProbe({ id: `${e.id}/local-pairs`, reference: e.id, probeType: 'local-pairs', points, lines })
  }
  for (const e of examples) for (const c of classic) if (c.points.length <= e.points.length - 2 && c.lines.length <= e.lines.length) {
    const points = c.points.map(p => ({ ...p }))
    while (points.length < e.points.length) {
      const i = points.length, a = i * 2.3999632297, r = .01 * Math.sqrt(i - c.points.length + 1)
      points.push({ id: `p${i}`, x: r * Math.cos(a), y: r * Math.sin(a), gen: false })
    }
    const lines = [...c.lines]
    const pool = linePool(points.slice(c.points.length))
    while (lines.length < e.lines.length) lines.push({ ...pool[(lines.length - c.lines.length) % pool.length], id: `tail${lines.length}` })
    addProbe({ id: `${e.id}/${c.id}-tail`, reference: e.id, probeType: 'named-tail', points, lines })
  }
  layouts.push(...probes)
  const increments = []
  for (const e of examples) for (let i = 0; i <= e.lines.length; i++) increments.push({ id: `${e.id}/step/${i}`, reference: e.id,
    points: e.points, lines: e.lines.slice(0, i), category: 'crafted', origin: 'increment', analysis: {}, features: {} })
  const analyzeLayouts = [...layouts, ...increments]
  for (const l of analyzeLayouts) for (const p of profiles) {
    const f = analyzer.features(l, p.ctx); l.features[p.id] = { ...f, original: undefined }
    l.analysis[p.id] = Object.fromEntries(DENSITY_VARIANTS.map(v => {
      const a = applyDensityRule(f, v)
      return [v.id, a]
    }))
  }
  console.log(JSON.stringify({ phase: 'features', ...analyzer.stats() }))
  const results = []
  for (const p of profiles) for (const amp of p.amps) for (const source of examples) {
    const e = layouts.find(l => l.id === source.id)
    const pool = layouts.filter(l => l.points.length === e.points.length && l.lines.length === e.lines.length)
    const depths = [...new Set([1, 2, 4, 8, 16].map(d => Math.min(d, e.points.length - 1)))]
    for (const input of [{ id: 'actual', x: amp.sourceRatio }, { id: 'low', x: 1e-36 }, { id: 'capacity', x: 1 }, { id: 'saturated', x: 1e6 }]) for (const depth of depths) {
      for (const v of DENSITY_VARIANTS) {
        const winners = Object.fromEntries(Object.entries({ crafted: [e], plain: pool.filter(l => l.category === 'plain'), dense: pool.filter(l => l.category === 'dense') })
          .map(([cat, candidates]) => [cat, bestChain(candidates, p, amp, depth, input.x, v)]))
        results.push({ profile: p.id, amplifier: amp.id, example: e.id, nodes: e.points.length, strokes: e.lines.length, depth, input: input.id,
          sourceOverCapacity: input.x, variant: v.id, winners,
          craftedToPlain: winners.crafted.value / winners.plain.value, craftedToDense: winners.crafted.value / winners.dense.value,
          denseToPlain: winners.dense.value / winners.plain.value })
      }
    }
  }
  const holdoutResults = []
  for (const p of profiles) for (const amp of p.amps) for (const l of holdouts) {
    const depth = l.points.length - 1, pool = layouts.filter(q => q.category === 'dense' && q.points.length === l.points.length && q.lines.length === l.lines.length)
    const crafted = bestChain([l], p, amp, depth, amp.sourceRatio, chosenVariant)
    const dense = bestChain(pool, p, amp, depth, amp.sourceRatio, chosenVariant)
    holdoutResults.push({ layout: l.id, profile: p.id, amplifier: amp.id, depth, craftedToDense: crafted.value / dense.value })
  }
  // Existing saves can retain a larger full-strength depth. This isolates the
  // new geometry comparison under that entitlement while keeping its value.
  const legacyDepthResults = []
  for (const profile of profiles) for (const amp of profile.amps) for (const source of examples) {
    const p = { ...profile, stats: { ...profile.stats, 'amp.fullDepth': 16 } }
    const e = layouts.find(l => l.id === source.id), depth = e.points.length - 1
    const pool = layouts.filter(l => l.points.length === e.points.length && l.lines.length === e.lines.length)
    for (const input of [{ id: 'actual', x: amp.sourceRatio }, { id: 'low', x: 1e-36 }, { id: 'capacity', x: 1 }, { id: 'saturated', x: 1e6 }]) {
      const winners = Object.fromEntries(Object.entries({ crafted: [e], plain: pool.filter(l => l.category === 'plain'), dense: pool.filter(l => l.category === 'dense') })
        .map(([category, candidates]) => [category, bestChain(candidates, p, amp, depth, input.x, chosenVariant)]))
      legacyDepthResults.push({ profile: p.id, amplifier: amp.id, example: e.id, depth, fullDepth: 16, input: input.id,
        craftedToDense: winners.crafted.value / winners.dense.value, denseToPlain: winners.dense.value / winners.plain.value })
    }
  }
  const probeResults = []
  for (const p of profiles) for (const amp of p.amps) for (const probe of probes) {
    const e = layouts.find(l => l.id === probe.reference), depth = e.points.length - 1
    for (const v of DENSITY_VARIANTS.filter(v => ['soft-6', 'named-after'].includes(v.id))) {
      const crafted = bestChain([e], p, amp, depth, amp.sourceRatio, v)
      const challenger = bestChain([probe], p, amp, depth, amp.sourceRatio, v)
      probeResults.push({ layout: probe.id, reference: e.id, profile: p.id, amplifier: amp.id, variant: v.id, depth,
        minGap: minGap(probe.points), probeToCrafted: challenger.value / crafted.value, challenger, crafted })
    }
  }
  const steps = []
  for (const p of profiles) for (const source of examples) {
    const amp = p.amps[0], depth = source.points.length - 1
    for (const l of increments.filter(l => l.reference === source.id)) {
      const winner = bestChain([l], p, amp, depth, amp.sourceRatio, chosenVariant)
      steps.push({ profile: p.id, example: source.id, step: l.lines.length, outputOverSource: winner.value / amp.sourceRatio,
        mul: l.analysis[p.id][chosenVariant.id].mul, source: winner.source })
    }
  }
  const summary = DENSITY_VARIANTS.map(v => {
    const rows = results.filter(r => r.variant === v.id), actual = rows.filter(r => r.profile === 'full' && r.amplifier === 'reference' && r.input === 'actual')
    return { ...v, violations: rows.filter(r => r.craftedToDense < 1 - 1e-9).length,
      min: Math.min(...rows.map(r => r.craftedToDense)), max: Math.max(...rows.map(r => r.craftedToDense)),
      denseToPlain: [Math.min(...rows.map(r => r.denseToPlain)), Math.max(...rows.map(r => r.denseToPlain))],
      actual: actual.filter(r => r.depth === 1 || r.depth === r.nodes - 1).map(({ winners, ...r }) => r) }
  })
  assert.equal(analyzer.stats().witnessExhausted, 0)
  for (const l of analyzeLayouts) for (const p of profiles) for (const a of Object.values(l.analysis[p.id])) delete a.plans
  for (const l of layouts) { l.path = l.lines.map(strokePath); l.minGap = minGap(l.points) }
  await fs.mkdir(out, { recursive: true })
  await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify({ variants: DENSITY_VARIANTS,
    profiles: old.profiles, layouts, results, holdoutResults, legacyDepthResults, probeResults, steps, checks: analyzer.stats(), source: old.source, sourceSha256: old.sourceSha256, fingerprints: old.fingerprints })))
  await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify(summary.map(({ actual, ...s }) => s)))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
