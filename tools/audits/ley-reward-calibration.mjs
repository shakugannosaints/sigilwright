/** Adjust two content coefficients; retain all matching, allocation and flow rules. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createServer } from 'vite'
import { makeUnifiedAnalyzer, fieldMultiplier } from './ley-unified-rules.mjs'
import { incidenceGraph, makeStructureProvider } from './ley-complete-rules.mjs'
import { growthStages, applyGrowth, coefficientsFor, inputCases, sampleDepths, allDepths, range, bestRoute, bestLayout } from './ley-reward-fixtures.mjs'

const previousPath = 'docs/reviews/2026-10-23/ley-structure-experiment/audit.json.gz'
const previousBytes = await fs.readFile(previousPath), previous = JSON.parse(gunzipSync(previousBytes).toString())
const out = path.resolve('docs/reviews/2026-10-23/ley-reward-calibration')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const fingerprints = { ...previous.fingerprints }
for (const [file, hash] of Object.entries(fingerprints)) assert.equal(sha(await fs.readFile(file)), hash, file)
for (const file of ['tools/audits/ley-unified-rules.mjs', 'tools/audits/ley-complete-rules.mjs', 'tools/audits/ley-density-rules.mjs']) fingerprints[file] = sha(await fs.readFile(file))
const cacheDir = `F:/temp/codex/ley-reward-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const close = (a, b) => assert(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} != ${b}`)
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { chord, analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const sourceBytes = await fs.readFile(previous.source), save = gunzipSync(sourceBytes).toString()
  assert.equal(sha(sourceBytes), previous.sourceSha256)
  const profiles = [], contexts = {}, coefficients = {}
  for (const stage of growthStages) {
    const game = new Game(deserialize(save)); applyGrowth(game, stage, R)
    const context = game.leyCtx(), profile = { ...previous.profiles[0], id: stage.id, growth: stage, spellcraft: context.spellcraft }
    for (const [stat, value] of Object.entries(profile.stats)) close(game.stats.get(stat), value)
    profiles.push(profile); contexts[stage.id] = context; coefficients[stage.id] = coefficientsFor(context.spellcraft)
    if (previous.coefficients[stage.id]) assert.deepEqual(coefficients[stage.id], previous.coefficients[stage.id])
  }
  const weights = { ...previous.weights }, patterns = previous.patterns.map(p => ({ id: p.id, graph: incidenceGraph(p.pointCount, p.memberships) }))
  const provider = makeStructureProvider(patterns, weights), analyzer = makeUnifiedAnalyzer(geo, chord, [provider.provider])
  const pointValues = (layout, profile) => {
    const features = analyzer.features(layout.points, layout.lines, coefficients[profile.id])
    const scores = analyzer.score(features, previous.field)
    return { mul: scores.map(s => fieldMultiplier(s, previous.field)), scores, counts: features.relationCounts }
  }
  const layouts = previous.layouts.map(l => ({ id: l.id, points: l.points, lines: l.lines, paths: l.paths, category: l.category,
    origin: l.origin, reference: l.reference, minGap: l.minGap, overlapFraction: l.overlapFraction, analysis: {} }))
  const classic = layouts.filter(l => l.category === 'classic'), calibration = []
  const current = (layout, profile) => {
    const analysis = analyzeLey(layout.points, layout.lines, contexts[profile.id], R.leyRules.all(), R.leyNamed.all())
    return { mul: layout.points.map(p => analysis.mul[p.id]) }
  }
  // Fit on both endpoint growth stages and every depth, using one archived amp and actual input.
  // The middle stage, second amp, other inputs and transformed geometry are held out.
  for (const id of ['grid', 'desargues']) {
    const layout = classic.find(l => l.id === `classic-${id}`), cases = []
    for (const p of profiles.filter(p => p.id !== 'middle')) {
      const amp = p.amps[0], mul = current(layout, p).mul
      for (const depth of allDepths(layout.points.length)) cases.push({ p, amp, depth,
        reference: bestRoute(mul, p, amp, depth, amp.sourceRatio).value })
    }
    const measure = weight => {
      weights[id] = weight
      const values = Object.fromEntries(profiles.filter(p => p.id !== 'middle').map(p => [p.id, pointValues(layout, p).mul]))
      const ratios = cases.map(c => bestRoute(values[c.p.id], c.p, c.amp, c.depth, c.amp.sourceRatio).value / c.reference)
      const limits = range(ratios)
      return { limits, imbalance: Math.log(limits[0]) + Math.log(limits[1]), maxLogError: Math.max(...limits.map(x => Math.abs(Math.log(x)))) }
    }
    let lo = previous.weights[id], hi = lo
    const before = measure(lo)
    while (measure(hi).imbalance < 0) { hi *= 1.5; assert(hi < previous.weights[id] * 100) }
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2
      if (measure(mid).imbalance < 0) lo = mid; else hi = mid
    }
    const weight = (lo + hi) / 2, fitted = measure(weight)
    calibration.push({ rule: id, beforeWeight: previous.weights[id], weight, factor: weight / previous.weights[id],
      cases: cases.length, before, fitted, sensitivity: [.95, 1, 1.05].map(factor => ({ factor, ...measure(weight * factor) })) })
    weights[id] = weight
    console.log(JSON.stringify({ phase: 'calibration', ...calibration.at(-1) }))
  }
  const chosen = { ...weights }
  for (const id of ['quad', 'pappus']) assert.equal(chosen[id], previous.weights[id])
  let baselineChecks = 0, unchangedLayouts = 0
  for (const [i, layout] of layouts.entries()) {
    const original = previous.layouts[i]
    for (const p of profiles) {
      Object.assign(weights, previous.weights); const before = pointValues(layout, p)
      Object.assign(weights, chosen); const after = pointValues(layout, p)
      assert.deepEqual(before.counts, after.counts)
      before.mul.forEach((m, j) => assert(after.mul[j] >= m - 1e-9))
      if (original.analysis[p.id]) {
        before.mul.forEach((m, j) => close(m, original.analysis[p.id].whole.mul[j])); baselineChecks++
      }
      if (!before.counts['structure:grid'] && !before.counts['structure:desargues']) {
        assert.deepEqual(before, after); unchangedLayouts++
      }
      layout.analysis[p.id] = { before, after, current: current(layout, p) }
    }
    if (i % 150 === 0) console.log(JSON.stringify({ phase: 'geometry', completed: i + 1, ...provider.stats }))
  }
  const normal = [], results = [], core = [], stress = [], holdouts = []
  const examples = layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')
  const pairs = previous.core.filter(r => r.profile === 'base' && r.amp === 'reference' && r.variant === 'whole/native')
  for (const p of profiles) for (const amp of p.amps) {
    for (const layout of classic) for (const depth of allDepths(layout.points.length)) for (const input of inputCases(amp)) {
      const plans = Object.fromEntries(['current', 'before', 'after'].map(v => [v, bestLayout([layout], p, amp, depth, input.x, v)]))
      normal.push({ profile: p.id, amp: amp.id, example: layout.id, depth, input: input.id, x: input.x, plans,
        beforeOverCurrent: plans.before.value / plans.current.value, afterOverCurrent: plans.after.value / plans.current.value,
        calibration: ['classic-grid', 'classic-desargues'].includes(layout.id) && p.id !== 'middle' && amp.id === 'reference' && input.id === 'actual' })
    }
    for (const example of examples) {
      const pool = layouts.filter(l => l.points.length === example.points.length && l.lines.length === example.lines.length)
      const groups = { crafted: [example], plain: pool.filter(l => l.category === 'plain'), dense: pool.filter(l => l.category === 'dense') }
      for (const depth of sampleDepths(example.points.length)) for (const input of inputCases(amp)) {
        for (const variant of ['before', 'after']) {
          const winners = Object.fromEntries(Object.entries(groups).map(([key, ls]) => [key, bestLayout(ls, p, amp, depth, input.x, variant)]))
          results.push({ profile: p.id, amp: amp.id, example: example.id, variant, depth, input: input.id, x: input.x,
            winners, craftedToDense: winners.crafted.value / winners.dense.value, denseToPlain: winners.dense.value / winners.plain.value })
          if (depth === example.points.length - 1) {
            const legacy = { ...p, stats: { ...p.stats, 'amp.fullDepth': 16 } }
            const high = Object.fromEntries(Object.entries(groups).map(([key, ls]) => [key, bestLayout(ls, legacy, amp, depth, input.x, variant)]))
            stress.push({ profile: p.id, amp: amp.id, example: example.id, variant, depth, input: input.id, x: input.x,
              winners: high, craftedToDense: high.crafted.value / high.dense.value })
          }
        }
      }
    }
    for (const pair of pairs) {
      const arranged = layouts.find(l => l.id === pair.arranged.layout), dense = layouts.find(l => l.id === pair.dense.layout)
      for (const depth of sampleDepths(arranged.points.length)) for (const variant of ['before', 'after']) {
        const a = bestLayout([arranged], p, amp, depth, amp.sourceRatio, variant), b = bestLayout([dense], p, amp, depth, amp.sourceRatio, variant)
        core.push({ profile: p.id, amp: amp.id, core: pair.core, variant, depth, x: amp.sourceRatio,
          arranged: a, dense: b, arrangedToDense: a.value / b.value })
      }
    }
    for (const layout of layouts.filter(l => l.origin === 'structure-holdout')) {
      const depth = layout.points.length - 1, plans = Object.fromEntries(['current', 'before', 'after'].map(v => [v, bestLayout([layout], p, amp, depth, amp.sourceRatio, v)]))
      holdouts.push({ profile: p.id, amp: amp.id, example: layout.id, depth, x: amp.sourceRatio, minGap: layout.minGap, plans,
        beforeOverCurrent: plans.before.value / plans.current.value, afterOverCurrent: plans.after.value / plans.current.value })
    }
    console.log(JSON.stringify({ phase: 'chains', profile: p.id, amp: amp.id, normal: normal.length, comparisons: results.length }))
  }
  const summarize = rows => ({ cases: rows.length, before: range(rows.map(r => r.beforeOverCurrent)), after: range(rows.map(r => r.afterOverCurrent)),
    within10: rows.filter(r => r.afterOverCurrent >= .9 && r.afterOverCurrent <= 1.1).length,
    worstLow: rows.reduce((a, b) => a.afterOverCurrent < b.afterOverCurrent ? a : b),
    worstHigh: rows.reduce((a, b) => a.afterOverCurrent > b.afterOverCurrent ? a : b) })
  const summary = { calibration, baselineChecks, unchangedLayouts, layouts: layouts.length,
    normal: classic.flatMap(l => profiles.map(p => ({ example: l.id, profile: p.id,
      actualReference: summarize(normal.filter(r => r.example === l.id && r.profile === p.id && r.amp === 'reference' && r.input === 'actual')),
      all: summarize(normal.filter(r => r.example === l.id && r.profile === p.id)) }))),
    heldOut: summarize(normal.filter(r => !r.calibration && ['classic-grid', 'classic-desargues'].includes(r.example))),
    comparisons: ['before', 'after'].map(variant => { const rows = results.filter(r => r.variant === variant); return {
      variant, cases: rows.length, craftedToDense: range(rows.map(r => r.craftedToDense)), denseWins: rows.filter(r => r.craftedToDense < 1 - 1e-9).length,
      denseToPlain: range(rows.map(r => r.denseToPlain)) } }),
    core: ['before', 'after'].map(variant => { const rows = core.filter(r => r.variant === variant); return { variant, cases: rows.length,
      range: range(rows.map(r => r.arrangedToDense)), arrangedWins: rows.filter(r => r.arrangedToDense > 1 + 1e-9).length } }),
    stress: ['before', 'after'].map(variant => ({ variant, range: range(stress.filter(r => r.variant === variant).map(r => r.craftedToDense)),
      actual: range(stress.filter(r => r.variant === variant && r.input === 'actual').map(r => r.craftedToDense)) })), matcher: provider.stats }
  assert.equal(provider.stats.exhausted, 0)
  const data = { previousPath, previousSha256: sha(previousBytes), source: previous.source, sourceSha256: previous.sourceSha256,
    fingerprints, profiles, coefficients, field: previous.field, patterns: previous.patterns,
    beforeWeights: previous.weights, weights: chosen, calibration, layouts, normal, results, core, stress, holdouts, summary }
  await fs.mkdir(out, { recursive: true })
  await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify(data)))
  await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify({ phase: 'complete', weights: chosen, comparisons: summary.comparisons, core: summary.core,
    heldOut: { before: summary.heldOut.before, after: summary.heldOut.after, cases: summary.heldOut.cases, within10: summary.heldOut.within10 } }))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
