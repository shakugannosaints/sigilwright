/** Equal paid ink comparisons on the recorded mature graduation economy.
 * This checkpoint removes recovery time; it is not a natural playthrough. */
import { createServer } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-11/ink-processing/results.json')
const reference = JSON.parse(readFileSync('docs/reviews/2026-10-10/graduation-unity/results.json', 'utf8')).rows.at(-1).beforeUnity
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-processing/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { shapePaths } = await server.ssrLoadModule('/src/core/ink/paths.ts')
  const { paintInterval } = await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const { inkCoverage } = await server.ssrLoadModule('/src/core/ink/progression.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { analyzeProcessing, PROCESSING } = await server.ssrLoadModule('/src/core/ink/processing.ts')
  const { processingExamples } = await server.ssrLoadModule('/tests/fixtures/processingExamples.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const g = new Game(), Decimal = g.state.res.mana.constructor
  executeTestCode(g, 'whosyourdaddy')
  g.state.upgrades = { ...reference.upgrades }; g.state.life.sealTotal = new Decimal(reference.lifetimeSeals)
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.flags['ink.0'] = 1
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(id.startsWith('ink.') ? 100000 : '1e500')
  g.invalidate()
  for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'processing']) assert.ok(g.research(`r.ink.${id}`), id)
  const dyer = g.addNode('ink-dyer', 1960, 120), mixer = g.addNode('ink-mixer', 1960, 380)
  const split = g.addNode('splitter', 1560, 120), fusion = g.addNode('fusion', 1760, 380), source = g.addNode('ink-source', 1760, 650)
  const last = g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-amp-')).at(-1)
  g.setNodeCfg(split, { n: 3 }); g.setNodeCfg(fusion, { recipe: 0 })
  g.setNodeCfg(dyer, { color: 0, auto: 1 }); g.setNodeCfg(mixer, { color: 4, auto: 0 })
  for (const [from, port, to] of [[last.id, 'out', split], [split, 'o1', dyer], [split, 'o2', fusion], [fusion, 'out', mixer], [split, 'o3', source]])
    assert.ok(g.connect(from, port, to, 'in'))
  const status = id => {
    const s = g.productionFor().devices.get(id)
    return { feed: s.feed.toString(), capacityPerMinute: s.capacity.mul(60).toNumber(), ratePerMinute: s.rate.mul(60).toNumber(), limitedBy: s.limitedBy }
  }
  const builtIn = status(dyer), cases = [], ids = {}
  // A lower dose covers a shorter legal interval, never a free full coating.
  const legal = doc => ({ ...doc, shapes: doc.shapes.map(s => ({ ...s, ink: s.ink?.map(b => ({ ...b,
    to: Math.min(b.to, b.from + Object.values(b.amounts).reduce((a, n) => a + n, 0) * inkCoverage(g) / (shapePaths(s)[0]?.total ?? 1)) })) })) })
  const record = (name, doc, recipe, dose) => {
    const bill = g.inkEditBill(emptyDoc(), doc), ink = Object.values(bill).reduce((a, n) => a + n, 0)
    assert.ok(Math.abs(ink - dose) < 1e-6, name)
    const saved = g.createDesign(name, doc), id = recipe === 'steam' ? mixer : dyer
    ids[name] = saved
    g.setNodeCfg(dyer, { auto: id === dyer ? 1 : 0 }); g.setNodeCfg(mixer, { auto: id === mixer ? 1 : 0 })
    assert.ok(g.setInkProcessingDesign(id, saved))
    const a = analyzeProcessing(g.state.designs[saved].doc, recipe), rates = status(id), initial = g.state.res[`ink.${recipe}`]
    g.simulate(60)
    const produced = g.state.res[`ink.${recipe}`].sub(initial).toNumber()
    assert.ok(Math.abs(produced - rates.ratePerMinute) < 1e-7, name)
    const reload = new Game(deserialize(serialize(g.state)))
    assert.ok(reload.rate(`ink.${recipe}`).div(g.rate(`ink.${recipe}`).max(1e-20)).sub(g.rate(`ink.${recipe}`).gt(0) ? 1 : 0).abs().lt(1e-8))
    cases.push({ name, recipe, dose, bill, factor: a.factor, transport: a.transport, completion: a.completion, balance: a.balance,
      crowding: a.crowding, length: a.length, warning: a.warning, ...rates, producedIn60Seconds: produced })
  }
  for (const dose of [20, 50, 100]) for (const [name, doc] of Object.entries(processingExamples(dose))) {
    if (name === 'unpainted') continue
    record(`${name}-${dose}`, legal(doc), ['mixer', 'separate'].includes(name) ? 'steam' : 'fire', dose)
  }
  for (const role of ['amplifier', 'fire.0']) {
    const original = g.state.designs['d' + g.state.flags[`testing.production.${role}`]].doc
    const total = original.shapes.reduce((n, s) => n + (shapePaths(s)[0]?.total ?? 0), 0)
    const doc = { ...original, shapes: original.shapes.map(s => {
      const length = shapePaths(s)[0]?.total ?? 0
      return length > 0 ? paintInterval(s, 0, 1, { fire: 100 * length / total }) : s
    }) }
    record(`graduation-${role}-100`, legal(doc), 'fire', 100)
  }
  g.setNodeCfg(dyer, { auto: 1 }); g.setNodeCfg(mixer, { auto: 0 })
  g.setInkProcessingDesign(dyer, ids['parallel-100']); g.state.res['ink.raw'] = new Decimal(0)
  const constrained = { rawSourcePerMinute: status(source).ratePerMinute, dyer: status(dyer) }
  const budget = R.research.all().filter(r => r.branch === 'ink').reduce((sum, r) => sum + Array.from({ length: r.levels ?? 1 }, (_, i) =>
    Object.entries(g.researchCostAt(r.id, i)).filter(([key]) => key.startsWith('ink.')).reduce((n, [, cost]) => n + cost.toNumber(), 0)).reduce((a, b) => a + b, 0), 0)
  const docs = processingExamples(), fresh = []
  for (let i = 0; i < 30; i++) { const start = performance.now(); analyzeProcessing(JSON.parse(JSON.stringify(docs.mixer)), 'steam'); fresh.push(performance.now() - start) }
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify({ limitation: 'Static mature ordinary checkpoint; granted ink stocks and ordinary wallets remove funding waits. Real graduation sources, routing, fusion, paid research and drawings, 60-second settlements and reloads. Not a natural recovery run, an optimal diagram search or elapsed player pacing.',
    constants: PROCESSING, builtIn, cases, constrained, inkResearchBudget: budget,
    performance: { environment: 'Node SSR; 30 fresh mixer docs, cache misses', meanMs: fresh.reduce((a, b) => a + b, 0) / fresh.length, maxMs: Math.max(...fresh) } }, null, 2) + '\n')
  console.log(JSON.stringify({ cases: cases.length, builtIn, equal100: cases.filter(x => x.dose === 100).map(x => ({ name: x.name, factor: x.factor, actual: x.ratePerMinute, warning: x.warning })), constrained, budget }))
} finally { await server.close() }
