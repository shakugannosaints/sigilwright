/** Native stage and real branched-blueprint verification of the isolated coefficients. */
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

const out = path.resolve('docs/reviews/2026-10-23/ley-reward-calibration')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
assert.equal(hash(await fs.readFile(data.previousPath)), data.previousSha256)
const source = await fs.readFile(data.source); assert.equal(hash(source), data.sourceSha256)
for (const [file, value] of Object.entries(data.fingerprints)) assert.equal(hash(await fs.readFile(file)), value, file)
assert.deepEqual(Object.keys(data.weights).filter(id => data.weights[id] !== data.beforeWeights[id]).sort(), ['desargues', 'grid'])
const cacheDir = `F:/temp/codex/ley-reward-verify-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const checks = { geometry: 0, nativeStages: 0, nativeGraphs: 0, branchedGraphs: 0, legacyGraphs: 0, maxRelativeError: 0 }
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
  const weights = { ...data.weights }, provider = makeStructureProvider(data.patterns.map(p => ({ id: p.id, graph: incidenceGraph(p.pointCount, p.memberships) })), weights)
  const analyzer = makeUnifiedAnalyzer(geo, chord, [provider.provider])
  const layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
  const selected = data.layouts.filter(l => l.category === 'classic' || l.origin === 'structure-search' || l.id === '9/10/dense/23')
  for (const layout of selected) for (const p of data.profiles) for (const variant of ['before', 'after']) {
    Object.assign(weights, variant === 'after' ? data.weights : data.beforeWeights)
    const scores = analyzer.score(analyzer.features(layout.points, layout.lines, data.coefficients[p.id]), data.field)
    scores.forEach((s, i) => close(fieldMultiplier(s, data.field), layout.analysis[p.id][variant].mul[i])); checks.geometry++
  }
  const oldSearch = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const optimized = oldSearch.finalists.find(c => c.id === oldSearch.winners['optimized/middle'])
  for (const p of data.profiles) {
    const game = new Game(deserialize(gunzipSync(source).toString())); applyGrowth(game, p.growth, R)
    const optimizedId = game.createDesign('Audit reward: optimized amplifier', optimized.doc)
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
        for (const row of data.normal.filter(r => r.profile === p.id && r.amp === amp.id)) for (const variant of ['current', 'before', 'after']) {
          const changed = /grid|desargues/.test(row.example), full = row.depth === layouts[row.example].points.length - 1
          jobs.push({ plan: row.plans[variant], variant, x: row.x, graph: row.input === 'actual' &&
            (variant === 'after' && (changed || full) || variant === 'before' && changed && (full || row.depth === 1)) })
        }
        for (const row of data.core.filter(r => r.profile === p.id && r.amp === amp.id && r.variant === 'after' &&
          r.depth === layouts[r.arranged.layout].points.length - 1)) for (const plan of [row.arranged, row.dense]) jobs.push({ plan, variant: 'after', x: row.x, graph: true })
      }
      for (const row of (legacy ? data.stress : data.results).filter(r => r.profile === p.id && r.amp === amp.id && r.variant === 'after' &&
        r.depth === layouts[r.example].points.length - 1)) for (const plan of Object.values(row.winners)) {
        jobs.push({ plan, variant: 'after', x: row.x, graph: row.input === 'actual' && ['orbits-9', 'orbits-17'].includes(row.example) })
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
  const result = { ...checks, sourceFingerprints: Object.keys(data.fingerprints).length, baselineLayouts: data.summary.baselineChecks,
    unchangedLayouts: data.summary.unchangedLayouts, changedWeights: ['grid', 'desargues'],
    scope: 'Native stages and Game blueprints including real weighted splitter trees. Single fire channel; fixed archived economy with three spellcraft growth stages.' }
  await fs.writeFile(path.join(out, 'validation.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
