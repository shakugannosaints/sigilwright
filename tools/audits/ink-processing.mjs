/** Recorded mature ordinary checkpoint; real native feeds, purchases and
 * settlements. Granted inventories remove waiting: this is not player pacing. */
import { createServer } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'
const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-11/ink-regions/results.json')
const reference = JSON.parse(readFileSync('docs/reviews/2026-10-10/graduation-unity/results.json', 'utf8')).rows.at(-1).beforeUnity
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-regions-v2/vite', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts'), { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts'), { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { analyzeProcessing, PROCESSING } = await server.ssrLoadModule('/src/core/ink/processing.ts')
  const { processingExamples, coat } = await server.ssrLoadModule('/tests/fixtures/processingExamples.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const g = new Game(), Decimal = g.state.res.mana.constructor
  executeTestCode(g, 'whosyourdaddy')
  console.log('Loaded native graduation drawings')
  g.state.upgrades = { ...reference.upgrades }; g.state.life.sealTotal = new Decimal(reference.lifetimeSeals)
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(), usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.flags['ink.0'] = 1; g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(id.startsWith('ink.') ? 100000 : '1e500')
  g.invalidate()
  for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'similar', 'opposite', 'processing']) assert.ok(g.research(`r.ink.${id}`), id)
  console.log('Paid processing and phase research')
  const dyer = g.addNode('ink-dyer', 2320, 0), mixer = g.addNode('ink-mixer', 2700, 0), split = g.addNode('splitter', 1950, 100), fusion = g.addNode('fusion', 1950, 520), source = g.addNode('ink-source', 1950, 850)
  const last = g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-amp-')).at(-1)
  g.setNodeCfg(split, { n: 3 }); g.setNodeCfg(fusion, { recipe: 0 }); g.setNodeCfg(dyer, { color: 0, auto: 1 }); g.setNodeCfg(mixer, { color: 4, auto: 0 })
  for (const [from, port, to] of [[last.id, 'out', split], [split, 'o1', dyer], [split, 'o2', fusion], [fusion, 'out', mixer], [split, 'o3', source]]) assert.ok(g.connect(from, port, to, 'in'))
  const status = id => { const s = g.productionFor().devices.get(id); return { feed: s.feed.toString(), capacityPerMinute: s.capacity.mul(60).toNumber(), ratePerMinute: s.rate.mul(60).toNumber(), limitedBy: s.limitedBy } }
  const start = performance.now(), builtIn = status(dyer), initialBlueprintMs = performance.now() - start
  console.log('Settled graduation blueprint', initialBlueprintMs.toFixed(1), 'ms (warm geometry)')
  const cases = [], ids = {}, docs = processingExamples(220)
  for (const role of ['amplifier', 'fire.0']) { const original = g.state.designs['d' + g.state.flags[`testing.production.${role}`]].doc; docs[`graduation-${role}`] = coat(original, 220) }
  for (const [name, doc] of Object.entries(docs)) {
    const recipe = ['mixer', 'separate'].includes(name) ? 'steam' : name === 'closed' ? 'wind' : 'fire'
    const actualRecipe = recipe, device = recipe === 'steam' ? mixer : dyer
    const paintBefore = Object.fromEntries(Object.entries(g.state.res).filter(([id]) => id.startsWith('ink.')).map(([id, n]) => [id, n]))
    const bill = g.inkEditBill(emptyDoc(), doc), design = g.createDesign(name, doc); ids[name] = design
    for (const [res, n] of Object.entries(bill)) assert.ok(paintBefore[res].sub(g.state.res[res]).sub(n).abs().lt(1e-7))
    g.setNodeCfg(dyer, { auto: device === dyer ? 1 : 0, color: recipe === 'wind' ? 3 : 0 }); g.setNodeCfg(mixer, { auto: device === mixer ? 1 : 0 }); assert.ok(g.setInkProcessingDesign(device, design))
    const t = performance.now(), a = analyzeProcessing(g.state.designs[design].doc, recipe, g.ctx()), rates = status(device)
    const inkBefore = g.state.res[`ink.${actualRecipe}`]; g.simulate(60)
    const produced = g.state.res[`ink.${actualRecipe}`].sub(inkBefore).toNumber(); assert.ok(Math.abs(produced - rates.ratePerMinute) < 1e-6, name)
    const reload = new Game(deserialize(serialize(g.state))); assert.ok(reload.rate(`ink.${actualRecipe}`).div(g.rate(`ink.${actualRecipe}`).max(1e-30)).sub(1).abs().lt(1e-8), name)
    cases.push({ name, recipe, actualRecipe, bill, area: a.area, factor: a.factor, structure: a.structure, color: a.color, eta: a.eta, load: a.load,
      regions: a.geometry.regions.length, relations: a.relations, warning: a.warning, ...rates, producedIn60Seconds: produced, elapsedMs: performance.now() - t })
    console.log(name, a.factor.toFixed(3), 'capacity', rates.capacityPerMinute.toFixed(3), 'actual', produced.toFixed(3))
  }
  g.setNodeCfg(dyer, { auto: 1 }); g.setNodeCfg(mixer, { auto: 0 }); g.setInkProcessingDesign(dyer, ids.parallel); g.state.res['ink.raw'] = new Decimal(0)
  const constrained = { rawSourcePerMinute: status(source).ratePerMinute, dyer: status(dyer) }
  const budget = R.research.all().filter(r => r.branch === 'ink').reduce((sum, r) => sum + Array.from({ length: r.levels ?? 1 }, (_, i) => Object.entries(g.researchCostAt(r.id, i)).filter(([id]) => id.startsWith('ink.')).reduce((n, [, c]) => n + c.toNumber(), 0)).reduce((a, b) => a + b, 0), 0)
  const fresh = []; for (let i = 0; i < 20; i++) { const t = performance.now(); analyzeProcessing(JSON.parse(JSON.stringify(docs.parallel)), 'fire', g.ctx()); fresh.push(performance.now() - t) }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify({ limitation: 'Recorded mature ordinary checkpoint; granted wallets and ink stocks. Native graduation drawings, routing, paid research, paid pigments, 60-second production and reloads. Not a complete playthrough, an optimization proof or player elapsed time.', constants: PROCESSING, builtIn, cases, constrained, inkResearchBudget: budget, performance: { warmBlueprintMs: initialBlueprintMs, freshMeanMs: fresh.reduce((a,b)=>a+b,0)/fresh.length, freshMaxMs: Math.max(...fresh) } }, null, 2) + '\n')
  console.log('Verified', cases.length, 'settlements; research pigment budget', budget)
} finally { await server.close() }
