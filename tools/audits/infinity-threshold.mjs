/** Re-evaluate paid graduation checkpoints with live code; no grants or investments.
 * node tools/audits/infinity-threshold.mjs [output.json]
 * Only reallocates existing sources/amplifiers, then measures sequential funding.
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
const root = 'docs/reviews/2026-10-06/economy-v11-campaign'
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { 'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'), fflate: fileURLToPath(import.meta.resolve('fflate')) } },
  server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { unlockInfinity, editInfinity } = await server.ssrLoadModule('/src/core/infinity/progression.ts')
  const { THRESHOLD_RESEARCH, researchThreshold, analyzeThreshold, enterN0 } = await server.ssrLoadModule('/src/core/infinity/threshold.ts')
  const { seedProgram } = await server.ssrLoadModule('/src/core/infinity/model.ts')
  const Decimal = (await server.ssrLoadModule('break_eternity.js')).default
  const sourceFiles = ['tools/audits/infinity-threshold.mjs', 'src/content/economy/balance.ts', 'src/core/infinity/threshold.ts', 'src/core/infinity/model.ts', 'src/core/infinity/analysis.ts', 'src/core/infinity/progression.ts', 'src/core/economy/game.ts']
  const report = { scope: 'Live-rule continuation from paid ordinary/skilled/dense graduation snapshots. Existing drawings and investments retained; source allocation searched. Frozen investment, instant configuration, no player drawing time.',
    sourceSha256NormalizedLF: Object.fromEntries(sourceFiles.map(path => [path, createHash('sha256').update(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')).digest('hex')])),
    prices: THRESHOLD_RESEARCH, rows: [] }
  for (const name of ['ordinary', 'skilled', 'dense']) {
    const path = `${root}/${name}/work6.txt.gz`, bytes = readFileSync(path)
    const g = new Game(deserialize(gunzipSync(bytes).toString())), s = g.state
    s.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
    s.automation.supply = false
    if (!s.flags.ending) throw new Error(`${name}: checkpoint has not graduated`)
    const trajectory = JSON.parse(gunzipSync(readFileSync(`${root}/${name}/result.json.gz`)).toString())
    const sources = trajectory.events.filter(e => e.kind === 'drawing-change' && e.t <= s.life.playTime && Object.values(e.sources).every(id => id in s.designs)).at(-1).sources
    const amp = s.blueprint.nodes.find(n => n.design && g.productionShape(n.design)?.kind === 'amplifier').design
    const row = { name, input: path, sha256: createHash('sha256').update(bytes).digest('hex'), wallets: { insight: s.res.insight.toString(), aether: s.res.aether.toString() }, rates: {}, plans: {} }
    for (const currency of ['insight', 'aether']) {
      let best
      for (let count = 1; count <= g.slotsMax(); count++) {
        const nodes = [], links = [], active = []
        const add = (id, type, design) => { nodes.push({ id, type, ...(design ? { design, cfg: { combined: 1 } } : {}), x: nodes.length * 160, y: 0 }); if (design) active.push(id) }
        const wire = (a, b) => links.push({ id: `l${links.length}`, from: a, fromPort: 'out', to: b, toPort: 'in' })
        for (let i = 0; i < count; i++) add(`s${i}`, 'sigil', sources[currency === 'aether' ? 'aether' : 'fire'])
        let tail = 's0'
        if (count > 1) { add('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
        for (let i = 0; i < Math.min(g.slotsMax() - count, Math.floor(g.stats.get('amp.chain'))); i++) { add(`a${i}`, 'sigil', amp); wire(tail, `a${i}`); tail = `a${i}` }
        if (currency === 'insight') { add('sink', 'altar'); wire(tail, 'sink') }
        const blueprint = { nodes, links }, ley = { pos: Object.fromEntries(active.map((id, i) => [id, { x: (i % 3 - 1) * .6, y: 0 }])), lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] }
        g.setBlueprint(blueprint); g.setLey(ley)
        const rate = g.rate(currency)
        if (!best || rate.gt(best.rate)) best = { count, rate, blueprint, ley }
      }
      row.rates[currency] = best.rate.toString()
      row.plans[currency] = { generators: best.count, blueprint: best.blueprint, ley: best.ley }
    }
    unlockInfinity(g)
    const start = s.life.playTime
    row.purchases = []
    for (const r of THRESHOLD_RESEARCH) {
      const phases = []
      for (const [currency, cost] of Object.entries(r.cost)) {
        const missing = new Decimal(cost).sub(s.res[currency])
        if (missing.lte(0)) continue
        const plan = row.plans[currency]
        g.setBlueprint(plan.blueprint); g.setLey(plan.ley)
        const rate = g.rate(currency), seconds = missing.div(rate).toNumber() * 1.00000001 + .001
        if (!Number.isFinite(seconds) || seconds > 3600) throw new Error(`${name}: invalid funding phase`)
        g.tick(seconds)
        phases.push({ currency, seconds, rate: rate.toString() })
      }
      if (!researchThreshold(g, r.id)) throw new Error(`${name}: purchase failed for ${r.id}`)
      row.purchases.push({ id: r.id, elapsed: s.life.playTime - start, phases })
    }
    row.fundingSeconds = s.life.playTime - start
    row.fundedWithoutGrants = true
    editInfinity(g, seedProgram())
    row.certificate = analyzeThreshold(g).ready
    row.entered = enterN0(g)
    row.postTransition = { ink: s.infinity.ink.toString(), researchCount: s.research.length, blueprint: s.blueprint, allWalletsFinite: Object.values(s.res).every(d => d.isFinite()), pendingRite: s.infinity.n0RitePending }
    if (!row.entered || !row.postTransition.allWalletsFinite) throw new Error(`${name}: transition failed`)
    report.rows.push(row)
    console.log(JSON.stringify({ name, fundingSeconds: row.fundingSeconds, purchases: row.purchases.map(p => [p.id, p.elapsed]), rates: row.rates, entered: row.entered }))
  }
  if (process.argv[2]) { mkdirSync(dirname(process.argv[2]), { recursive: true }); writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n') }
} finally { await server.close() }
