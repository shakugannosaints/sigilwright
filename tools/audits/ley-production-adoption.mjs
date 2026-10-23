/** Compare the production analyzer and native blueprints with the accepted experiment. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { applyGrowth } from './ley-reward-fixtures.mjs'

const archive = 'docs/reviews/2026-10-23/ley-crowding-sweep/audit.json.gz'
const bytes = await fs.readFile(archive), data = JSON.parse(gunzipSync(bytes).toString()), variant = 'r115-p35'
const out = path.resolve('docs/reviews/2026-10-23/ley-production-adoption')
const cacheDir = `F:/temp/codex/ley-adoption-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const checks = { layouts: 0, points: 0, nativeGraphs: 0, branchedGraphs: 0, legacyGraphs: 0, maxRelativeError: 0, maxAnalysisMs: 0 }
const close = (a, b, label) => {
  const error = Math.abs(a - b) / Math.max(1e-30, Math.abs(b)); checks.maxRelativeError = Math.max(checks.maxRelativeError, error)
  assert(error < 1e-8, `${label}: ${a} != ${b} (${error})`)
}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const source = gunzipSync(await fs.readFile(data.source)).toString(), layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
  const oldSearch = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const optimized = oldSearch.finalists.find(c => c.id === oldSearch.winners['optimized/middle'])
  for (const p of data.profiles) {
    const game = new Game(deserialize(source)); applyGrowth(game, p.growth, R)
    const context = game.leyCtx()
    for (const layout of data.layouts) {
      const start = performance.now(), analysis = analyzeLey(layout.points, layout.lines, { ...context, maxLines: layout.lines.length }, R.leyRules.all(), R.leyNamed.all())
      checks.maxAnalysisMs = Math.max(checks.maxAnalysisMs, performance.now() - start)
      layout.points.forEach((q, i) => { close(analysis.mul[q.id], layout.analysis[p.id][variant].mul[i], `${p.id}/${layout.id}/${q.id}`); checks.points++ })
      for (const [id, count] of Object.entries(layout.relations[p.id]).filter(([id]) => id.startsWith('structure:'))) {
        assert(count > 0 && analysis.named.includes(id.slice(10)), `${layout.id}/${id}`)
      }
      checks.layouts++
    }
    console.log(JSON.stringify({ phase: 'geometry', profile: p.id, ...checks }))
    const optimizedId = game.createDesign('Audit adopted ley: optimized amplifier', optimized.doc)
    for (const amp of p.amps) for (const legacy of [false, true]) {
      game.state.flags['legacy.ampFullDepth'] = legacy ? 16 : 3
      game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] }); game.invalidate()
      const design = amp.id === 'optimized' ? optimizedId : amp.design
      const env = game.nodeEnv({ id: 'amp', type: 'sigil', design, x: 0, y: 0 }), capacity = amplifierCapacity(env), unit = game.flowUnit().unit
      close(env.analysis.m, amp.m, 'intrinsic amplifier')
      const jobs = []
      for (const row of (legacy ? data.stress : data.results).filter(r => r.profile === p.id && r.amp === amp.id && r.variant === variant && r.input === 'actual' &&
        (r.depth === 1 || r.depth === layouts[r.example].points.length - 1))) jobs.push(...Object.values(row.winners))
      if (!legacy) {
        for (const row of data.core.filter(r => r.profile === p.id && r.amp === amp.id && r.variant === variant && r.depth === layouts[r.arranged.layout].points.length - 1)) jobs.push(row.arranged, row.dense)
        for (const row of data.spacing.filter(r => r.profile === p.id && r.amp === amp.id && r.variant === variant)) jobs.push(row.plan)
        for (const row of data.normal.filter(r => r.profile === p.id && r.amp === amp.id && r.input === 'actual' && (r.depth === 1 || r.depth === layouts[r.example].points.length - 1))) jobs.push(row.plans.baseline)
      }
      for (const plan of jobs) {
        const layout = layouts[plan.layout], points = layout.points.map((q, i) => ({ ...q, id: `p${i}`, gen: i === plan.source }))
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
        game.setBlueprint({ nodes, links }); game.setLey({ pos: Object.fromEntries(points.map(q => [q.id, { x: q.x, y: q.y }])), lines: layout.lines })
        assert.equal(game.activeSigilNodes().size, points.length)
        close(unit.mul(game.flow.stored.fire).div(capacity).toNumber(), plan.value, `native ${p.id}/${amp.id}/${layout.id}/${legacy}`)
        checks.nativeGraphs++; checks.branchedGraphs += Number(plan.groups.length > 1); checks.legacyGraphs += Number(legacy)
      }
    }
    console.log(JSON.stringify({ phase: 'native', profile: p.id, ...checks }))
  }
  await fs.mkdir(out, { recursive: true })
  await fs.writeFile(path.join(out, 'validation.json'), JSON.stringify({ ...checks, variant, archive,
    archiveSha256: createHash('sha256').update(bytes).digest('hex'),
    scope: 'Production analysis and native Game flow, with actual ley multipliers and weighted splitter trees. Three spellcraft growth stages in the archived economy; actual-input graphs.' }, null, 2) + '\n')
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
