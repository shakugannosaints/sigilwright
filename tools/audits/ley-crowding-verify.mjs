/** Verify occupancy in isolation, then replay archived routes through the native game. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { applyGrowth } from './ley-reward-fixtures.mjs'
import { evaluateChain } from './ley-density-rules.mjs'
import { makeUnifiedAnalyzer, fieldMultiplier } from './ley-unified-rules.mjs'
import { incidenceGraph, makeStructureProvider } from './ley-complete-rules.mjs'
import { crowdingAt, scoreCrowding } from './ley-crowding-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-crowding-sweep')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const previous = await fs.readFile(data.previousPath)
assert.equal(hash(previous), data.previousSha256)
assert.deepEqual(data.weights, JSON.parse(gunzipSync(previous).toString()).weights)
const source = await fs.readFile(data.source); assert.equal(hash(source), data.sourceSha256)
for (const [file, value] of Object.entries(data.fingerprints)) assert.equal(hash(await fs.readFile(file)), value, file)
const cacheDir = `F:/temp/codex/ley-crowding-verify-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const checks = { geometry: 0, independentScores: 0, rolePermutations: 0, nativeStages: 0, nativeGraphs: 0,
  branchedGraphs: 0, legacyGraphs: 0, maxRelativeError: 0 }
const close = (a, b, label = '') => {
  const error = Math.abs(a - b) / Math.max(1e-30, Math.abs(b)); checks.maxRelativeError = Math.max(checks.maxRelativeError, error)
  assert(error < 1e-8, `${label}: ${a} != ${b} (${error})`)
}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const { chord } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const provider = makeStructureProvider(data.patterns.map(p => ({ id: p.id, graph: incidenceGraph(p.pointCount, p.memberships) })), data.weights)
  const analyzer = makeUnifiedAnalyzer(geo, chord, [provider.provider])
  const layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
  const selected = data.layouts.filter(l => l.category === 'classic' || l.origin === 'structure-search' || l.category === 'spacing-probe' ||
    ['4/8/mixed-search/4', '9/10/dense/23', '9/10/mixed-search/13'].includes(l.id))
  for (const layout of selected) for (const p of data.profiles) {
    const features = analyzer.features(layout.points, layout.lines, data.coefficients[p.id])
    assert.deepEqual(features.relationCounts, layout.relations[p.id])
    const relabeled = analyzer.features(layout.points.map((q, i) => ({ ...q, id: `role-${i}`, gen: !q.gen })), layout.lines, data.coefficients[p.id])
    assert.deepEqual(relabeled, features); checks.rolePermutations++
    for (const variant of data.variants) {
      const scores = scoreCrowding(analyzer, features, layout.points, variant, data.field)
      // Pairwise symmetric accumulation is independent of the production-style reduce implementation.
      const occupancy = Array(layout.points.length).fill(1)
      for (let i = 0; i < occupancy.length; i++) for (let j = i + 1; j < occupancy.length; j++) {
        const a = layout.points[i], b = layout.points[j], squaredDistance = (a.x - b.x) ** 2 + (a.y - b.y) ** 2
        const amount = squaredDistance < variant.radius ** 2 ? (1 - squaredDistance / variant.radius ** 2) ** 2 : 0
        occupancy[i] += amount; occupancy[j] += amount
      }
      crowdingAt(layout.points, variant.radius).forEach((x, i) => close(x, occupancy[i], 'independent occupancy'))
      for (let i = 0; i < scores.length; i++) {
        let score = 0
        for (let j = 0; j < scores.length; j++) score += features.pairs[i][j] / (occupancy[i] * occupancy[j]) ** variant.overlap
        close(score, scores[i], 'independent settlement')
        close(fieldMultiplier(score, data.field), layout.analysis[p.id][variant.id].mul[i], 'archived multiplier')
        checks.independentScores++
      }
      checks.geometry++
    }
  }
  const oldSearch = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const optimized = oldSearch.finalists.find(c => c.id === oldSearch.winners['optimized/middle'])
  const nativeVariants = ['r107-p35', 'r110-p75', 'r115-p35', 'r115-p100']
  for (const p of data.profiles) {
    const game = new Game(deserialize(gunzipSync(source).toString())); applyGrowth(game, p.growth, R)
    const optimizedId = game.createDesign('Audit crowding: optimized amplifier', optimized.doc)
    game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] })
    const nativeLey = game.ley.bind(game); let injected = null
    game.ley = () => injected ?? nativeLey()
    for (const amp of p.amps) for (const legacy of [false, true]) {
      injected = null; game.state.flags['legacy.ampFullDepth'] = legacy ? 16 : 3
      game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] }); game.invalidate()
      const profile = { ...p, stats: { ...p.stats, 'amp.fullDepth': legacy ? 16 : 3 } }
      const design = amp.id === 'optimized' ? optimizedId : amp.design
      const env = game.nodeEnv({ id: 'amp', type: 'sigil', design, x: 0, y: 0 }), capacity = amplifierCapacity(env), unit = game.flowUnit().unit
      close(env.analysis.m, amp.m); close(game.stats.get('amp.fullDepth'), profile.stats['amp.fullDepth'])
      const jobs = []
      if (!legacy) {
        for (const row of data.normal.filter(r => r.profile === p.id && r.amp === amp.id)) {
          jobs.push({ plan: row.plans.baseline, variant: data.baseline, x: row.x,
            graph: row.input === 'actual' && (row.depth === 1 || row.depth === layouts[row.example].points.length - 1) })
        }
        for (const row of data.core.filter(r => r.profile === p.id && r.amp === amp.id && nativeVariants.includes(r.variant) &&
          (r.depth === 1 || r.depth === layouts[r.arranged.layout].points.length - 1))) {
          for (const plan of [row.arranged, row.dense]) jobs.push({ plan, variant: row.variant, x: row.x, graph: true })
        }
        for (const row of data.spacing.filter(r => r.profile === p.id && r.amp === amp.id && nativeVariants.includes(r.variant))) {
          jobs.push({ plan: row.plan, variant: row.variant, x: row.x, graph: /spacing-0\.(110|115|116)$/.test(row.example) })
        }
      }
      for (const row of (legacy ? data.stress : data.results).filter(r => r.profile === p.id && r.amp === amp.id && nativeVariants.includes(r.variant) &&
        (r.depth === 1 || r.depth === layouts[r.example].points.length - 1))) {
        for (const plan of Object.values(row.winners)) jobs.push({ plan, variant: row.variant, x: row.x,
          graph: row.input === 'actual' && ['beams', 'orbits-9', 'orbits-17'].includes(row.example) })
      }
      for (const job of jobs) {
        const { plan, variant, x } = job, layout = layouts[plan.layout], mul = layout.analysis[p.id][variant].mul
        close(evaluateChain(mul, plan, x, profile, amp), plan.value, 'archived route')
        let total = 0
        for (const group of plan.groups) {
          let input = { ...zeroFlow(), fire: capacity.mul(x * mul[plan.source] / plan.groups.length).div(unit) }
          for (const i of group) {
            input = R.nodes.must('sigil').solve({ id: `p${i}`, type: 'sigil', x: 0, y: 0 }, { in: input },
              { ...env, analysis: { ...env.analysis, m: amp.m * mul[i] } }).out.out
            checks.nativeStages++
          }
          total += unit.mul(input.fire).div(capacity).toNumber()
        }
        close(total, plan.value, 'native stages')
        if (!job.graph) continue
        const points = layout.points.map((q, i) => ({ ...q, id: `p${i}`, gen: i === plan.source }))
        const nodes = points.map((q, i) => ({ id: q.id, type: 'sigil', design: i === plan.source ? p.sourceDesign : design, x: i * 120, y: 0, cfg: {} }))
        const links = [], link = (from, fromPort, to, toPort = 'in') => links.push({ id: `l${links.length}`, from, fromPort, to, toPort })
        let feed = `p${plan.source}`, port = 'fire'
        for (let g = 0; g < plan.groups.length; g++) {
          const group = plan.groups[g], remaining = plan.groups.length - g
          if (remaining > 1) {
            const splitter = `split${g}`
            nodes.push({ id: splitter, type: 'splitter', design: undefined, x: -120, y: g * 100, cfg: { n: 2, w1: 1, w2: remaining - 1 } })
            link(feed, port, splitter); link(splitter, 'o1', `p${group[0]}`); feed = splitter; port = 'o2'
          } else link(feed, port, `p${group[0]}`)
          for (let i = 1; i < group.length; i++) link(`p${group[i - 1]}`, 'out', `p${group[i]}`)
        }
        injected = { ...nativeLey(), mul: Object.fromEntries(points.map((q, i) => [q.id, mul[i]])), mean: mul[plan.source] }
        game.setBlueprint({ nodes, links }); game.setLey({ pos: Object.fromEntries(points.map(q => [q.id, { x: q.x, y: q.y }])), lines: layout.lines })
        assert.equal(game.activeSigilNodes().size, points.length)
        close(unit.mul(game.flow.stored.fire).div(capacity).toNumber(), plan.value, 'native blueprint')
        checks.nativeGraphs++; checks.branchedGraphs += Number(plan.groups.length > 1); checks.legacyGraphs += Number(legacy)
      }
    }
    console.log(JSON.stringify({ profile: p.id, ...checks }))
  }
  assert.equal(provider.stats.exhausted, 0)
  const result = { ...checks, sourceFingerprints: Object.keys(data.fingerprints).length, baselineStates: data.summary.baselineChecks,
    normalStates: data.summary.normalStates, nativeVariants, fixedWeights: data.weights,
    scope: 'Experimental per-array multipliers injected into native Game; weighted splitter trees and native amplifier saturation/depth rules. Single fire channel, archived economy, three spellcraft growth stages.' }
  await fs.writeFile(path.join(out, 'validation.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
