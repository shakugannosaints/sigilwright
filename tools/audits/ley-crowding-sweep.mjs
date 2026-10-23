/** Occupancy-only sweep with frozen structure weights, allocation and native chain rules. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createServer } from 'vite'
import { makeUnifiedAnalyzer, fieldMultiplier } from './ley-unified-rules.mjs'
import { incidenceGraph, makeStructureProvider } from './ley-complete-rules.mjs'
import { inputCases, sampleDepths, range, bestLayout } from './ley-reward-fixtures.mjs'
import { CROWDING_VARIANTS, crowdingAt, scoreCrowding, minGap } from './ley-crowding-rules.mjs'

const previousPath = 'docs/reviews/2026-10-23/ley-reward-calibration/audit.json.gz'
const previousBytes = await fs.readFile(previousPath), old = JSON.parse(gunzipSync(previousBytes).toString())
const out = path.resolve('docs/reviews/2026-10-23/ley-crowding-sweep')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const fingerprints = { ...old.fingerprints }
for (const [file, hash] of Object.entries(fingerprints)) assert.equal(sha(await fs.readFile(file)), hash, file)
fingerprints['tools/audits/ley-reward-fixtures.mjs'] = sha(await fs.readFile('tools/audits/ley-reward-fixtures.mjs'))
const cacheDir = `F:/temp/codex/ley-crowding-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const close = (a, b) => assert(Math.abs(a - b) < 1e-10 * Math.max(1, Math.abs(b)), `${a} != ${b}`)
try {
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const { chord } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const provider = makeStructureProvider(old.patterns.map(p => ({ id: p.id, graph: incidenceGraph(p.pointCount, p.memberships) })), old.weights)
  const analyzer = makeUnifiedAnalyzer(geo, chord, [provider.provider])
  const variants = CROWDING_VARIANTS, baseline = variants[0].id
  const layouts = old.layouts.map(l => ({ id: l.id, points: l.points, lines: l.lines, paths: l.paths, category: l.category,
    origin: l.origin, reference: l.reference, minGap: minGap(l.points), analysis: {}, relations: {} }))
  // Uniformly expand real compact counterexamples near and beyond the tested occupancy ranges.
  // Their actual geometric relationships are detected afresh at each spacing.
  for (const originalId of ['4/8/mixed-search/4', '9/10/dense/23']) {
    const original = layouts.find(l => l.id === originalId)
    for (const spacing of [.105, .107, .110, .115, .116, .120, .130, .150]) {
      const scale = spacing / original.minGap
      const transform = p => ({ ...p, x: p.x * scale, y: p.y * scale })
      const points = original.points.map(transform), lines = original.lines.map(l => ({ ...l, a: transform(l.a), b: transform(l.b) }))
      layouts.push({ id: `${originalId}/spacing-${spacing.toFixed(3)}`, points, lines, paths: lines.map(geo.strokePath), category: 'spacing-probe',
        origin: 'spacing-probe', reference: originalId, minGap: minGap(points), analysis: {}, relations: {} })
    }
  }
  let baselineChecks = 0, normalStates = 0, separatedStates = 0
  for (const [i, layout] of layouts.entries()) {
    for (const p of old.profiles) {
      const features = analyzer.features(layout.points, layout.lines, old.coefficients[p.id])
      crowdingAt(layout.points, .107).forEach((n, j) => close(n, features.crowding[j]))
      layout.relations[p.id] = features.relationCounts
      layout.analysis[p.id] = Object.fromEntries(variants.map(v => {
        const scores = scoreCrowding(analyzer, features, layout.points, v, old.field)
        return [v.id, { mul: scores.map(s => fieldMultiplier(s, old.field)), scores }]
      }))
      const reference = layout.analysis[p.id][baseline]
      if (i < old.layouts.length) {
        reference.mul.forEach((n, j) => close(n, old.layouts[i].analysis[p.id].after.mul[j])); baselineChecks++
        assert.deepEqual(features.relationCounts, old.layouts[i].analysis[p.id].after.counts)
      }
      for (const v of variants) {
        const values = layout.analysis[p.id][v.id].mul
        values.forEach((n, j) => assert(n <= reference.mul[j] + 1e-9))
        if (layout.category === 'classic' || layout.minGap >= .115) {
          values.forEach((n, j) => close(n, reference.mul[j])); separatedStates++
          if (layout.category === 'classic') normalStates++
        }
      }
    }
    if (i % 150 === 0) console.log(JSON.stringify({ phase: 'geometry', completed: i + 1, ...provider.stats }))
  }
  const results = [], core = [], stress = [], spacing = [], normal = []
  const examples = layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')
  const pairs = old.core.filter(r => r.profile === 'base' && r.amp === 'reference' && r.variant === 'after' &&
    r.depth === layouts.find(l => l.id === r.arranged.layout).points.length - 1)
  for (const p of old.profiles) for (const amp of p.amps) {
    for (const example of examples) {
      const pool = layouts.filter(l => l.points.length === example.points.length && l.lines.length === example.lines.length && l.category !== 'spacing-probe')
      const groups = { crafted: [example], plain: pool.filter(l => l.category === 'plain'), dense: pool.filter(l => l.category === 'dense') }
      for (const depth of sampleDepths(example.points.length)) for (const input of inputCases(amp)) for (const v of variants) {
        const winners = Object.fromEntries(Object.entries(groups).map(([key, ls]) => [key, bestLayout(ls, p, amp, depth, input.x, v.id)]))
        results.push({ profile: p.id, amp: amp.id, example: example.id, variant: v.id, depth, input: input.id, x: input.x,
          winners, craftedToDense: winners.crafted.value / winners.dense.value, plainToDense: winners.plain.value / winners.dense.value })
        if (depth === example.points.length - 1) {
          const profile = { ...p, stats: { ...p.stats, 'amp.fullDepth': 16 } }
          const high = Object.fromEntries(Object.entries(groups).map(([key, ls]) => [key, bestLayout(ls, profile, amp, depth, input.x, v.id)]))
          stress.push({ profile: p.id, amp: amp.id, example: example.id, variant: v.id, depth, input: input.id, x: input.x,
            winners: high, craftedToDense: high.crafted.value / high.dense.value })
        }
      }
    }
    for (const pair of pairs) {
      const arranged = layouts.find(l => l.id === pair.arranged.layout), dense = layouts.find(l => l.id === pair.dense.layout)
      for (const depth of sampleDepths(arranged.points.length)) for (const v of variants) {
        const a = bestLayout([arranged], p, amp, depth, amp.sourceRatio, v.id), b = bestLayout([dense], p, amp, depth, amp.sourceRatio, v.id)
        core.push({ profile: p.id, amp: amp.id, core: pair.core, variant: v.id, depth, x: amp.sourceRatio,
          arranged: a, dense: b, arrangedToDense: a.value / b.value })
      }
    }
    for (const probe of layouts.filter(l => l.category === 'spacing-probe')) for (const v of variants) {
      const depth = probe.points.length - 1, plan = bestLayout([probe], p, amp, depth, amp.sourceRatio, v.id)
      const reference = layouts.find(l => l.id === probe.reference), original = bestLayout([reference], p, amp, depth, amp.sourceRatio, v.id)
      const previous = bestLayout([probe], p, amp, depth, amp.sourceRatio, baseline)
      spacing.push({ profile: p.id, amp: amp.id, example: probe.id, reference: probe.reference, variant: v.id, depth, x: amp.sourceRatio,
        minGap: probe.minGap, plan, sameGeometryRetained: plan.value / previous.value, overCompact: plan.value / original.value })
    }
    for (const row of old.normal.filter(r => r.profile === p.id && r.amp === amp.id)) {
      const layout = layouts.find(l => l.id === row.example)
      const plan = bestLayout([layout], p, amp, row.depth, row.x, baseline)
      close(plan.value, row.plans.after.value)
      normal.push({ ...row, plans: { current: row.plans.current, baseline: plan }, preservedAcrossVariants: true })
    }
    console.log(JSON.stringify({ phase: 'chains', profile: p.id, amp: amp.id, results: results.length }))
  }
  const resultKey = r => [r.profile, r.amp, r.example, r.depth, r.input].join('/')
  const baselineRows = new Map(results.filter(r => r.variant === baseline).map(r => [resultKey(r), r]))
  const summary = { layouts: layouts.length, frozenLayouts: old.layouts.length, baselineChecks, normalStates, separatedStates,
    normalCases: normal.length, weights: old.weights, variants: variants.map(v => {
      const rows = results.filter(r => r.variant === v.id), cores = core.filter(r => r.variant === v.id)
      const highlights = rows.filter(r => r.profile === 'full' && r.amp === 'reference' && r.input === 'actual' &&
        r.depth === layouts.find(l => l.id === r.example).points.length - 1)
      return { ...v, cases: rows.length, denseWins: rows.filter(r => r.craftedToDense < 1 - 1e-9).length,
        denseToCrafted: range(rows.map(r => 1 / r.craftedToDense)), plainToDense: range(rows.map(r => r.plainToDense)),
        denseRetained: range(rows.map(r => r.winners.dense.value / baselineRows.get(resultKey(r)).winners.dense.value)),
        coreWins: cores.filter(r => r.arrangedToDense > 1 + 1e-9).length, coreCases: cores.length, coreRatio: range(cores.map(r => r.arrangedToDense)),
        coreFull: cores.filter(r => r.profile === 'full' && r.amp === 'reference' && r.depth === layouts.find(l => l.id === r.arranged.layout).points.length - 1)
          .map(r => ({ core: r.core, arrays: r.depth + 1, ratio: r.arrangedToDense })),
        highlights: highlights.map(r => ({ example: r.example, craftedToDense: r.craftedToDense, plainToDense: r.plainToDense,
          denseRetained: r.winners.dense.value / baselineRows.get(resultKey(r)).winners.dense.value,
          dense: r.winners.dense.layout, plain: r.winners.plain.layout })),
        stress: range(stress.filter(r => r.variant === v.id).map(r => r.craftedToDense)) }
    }), matcher: provider.stats }
  assert.equal(provider.stats.exhausted, 0)
  const data = { previousPath, previousSha256: sha(previousBytes), source: old.source, sourceSha256: old.sourceSha256, fingerprints,
    profiles: old.profiles, coefficients: old.coefficients, field: old.field, patterns: old.patterns, weights: old.weights,
    variants, baseline, layouts, results, core, stress, spacing, normal, summary }
  await fs.mkdir(out, { recursive: true })
  await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify(data)))
  await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify({ phase: 'complete', baselineChecks, normalStates, variants: summary.variants.map(v => ({
    id: v.id, denseWins: v.denseWins, coreWins: v.coreWins, denseRetained: v.denseRetained,
    grid9: v.highlights.find(h => h.example === 'orbits-9'), coreFullWins: v.coreFull.filter(r => r.ratio > 1).length })) }))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
