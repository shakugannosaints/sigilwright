/** Actual paid and imported processing designs, native graduation feed,
 * 60-second settlements and reloads. Granted stocks remove accumulation. */
import { createServer } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const routes = process.argv.includes('--routes')
const out = resolve(process.argv[2] ?? 'docs/reviews/2026-10-11/processing-designs')
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-processing-designs/vite', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { analyzeProcessing } = await server.ssrLoadModule('/src/core/ink/processing.ts')
  const { shapePaths } = await server.ssrLoadModule('/src/core/ink/paths.ts')
  const { inkTotal, INK_IDS } = await server.ssrLoadModule('/src/core/ink/types.ts')
  const { exportDesignPackage, importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { processingShowcase } = await server.ssrLoadModule('/tests/fixtures/processingShowcase.ts')
  const { processingRoutes } = await server.ssrLoadModule('/tests/fixtures/processingRoutes.ts')
  const g = new Game(), Decimal = g.state.res.mana.constructor
  executeTestCode(g, 'whosyourdaddy')
  console.log('Loaded graduation drawings')
  const reference = JSON.parse(readFileSync('docs/reviews/2026-10-10/graduation-unity/results.json', 'utf8')).rows.at(-1).beforeUnity
  g.state.upgrades = { ...reference.upgrades }; g.state.life.sealTotal = new Decimal(reference.lifetimeSeals)
  g.state.flags['ink.0'] = 1
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(), usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(id.startsWith('ink.') ? 100000 : '1e500')
  g.invalidate()
  for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'processing', 'domains', 'coordination', 'similar', 'opposite']) assert.ok(g.research(`r.ink.${id}`), id)
  const dyer = g.addNode('ink-dyer', 2320, 0), mixer = g.addNode('ink-mixer', 2700, 0), split = g.addNode('splitter', 1950, 100), fusion = g.addNode('fusion', 1950, 520), source = g.addNode('ink-source', 1950, 850)
  const last = g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-amp-')).at(-1)
  g.setNodeCfg(split, { n: 3 }); g.setNodeCfg(fusion, { recipe: 0 })
  g.setNodeCfg(dyer, { color: 0, auto: 1 }); g.setNodeCfg(mixer, { color: 4, auto: 0 })
  for (const [from, port, to] of [[last.id, 'out', split], [split, 'o1', dyer], [split, 'o2', fusion], [fusion, 'out', mixer], [split, 'o3', source]]) assert.ok(g.connect(from, port, to, 'in'))
  g.removeNodes(g.state.blueprint.nodes.filter(n => n.id.startsWith('gp-') && n.type !== 'sigil' && n.id !== 'gp-merge').map(n => n.id))
  const ctx = g.ctx(), cases = [], ids = {}, schemes = routes ? processingRoutes() : processingShowcase()
  const status = id => { const s = g.productionFor().devices.get(id); return { feed: s.feed.toString(), capacityPerMinute: s.capacity.mul(60).toNumber(), ratePerMinute: s.rate.mul(60).toNumber(), limitedBy: s.limitedBy } }
  const exportCases = (keys, painted, kind = 'folder') => exportDesignPackage({ version: 1, kind, name: painted ? '加工阵方案与染色' : '加工阵几何原稿', roots: keys.map((_, i) => i + 1), designs: keys.map((key, i) => {
    const s = schemes[key], doc = painted ? s.doc : { ...s.doc, shapes: s.doc.shapes.map(({ ink: _ink, ...shape }) => shape) }
    return { id: i + 1, name: s.name, doc }
  }) })
  const selected = Object.keys(schemes).filter(key => schemes[key].role === 'scheme')
  mkdirSync(out, { recursive: true })
  writeFileSync(resolve(out, 'processing-schemes.txt'), exportCases(selected, true) + '\n')
  writeFileSync(resolve(out, 'processing-geometry.txt'), exportCases(selected, false) + '\n')
  for (const [key, s] of Object.entries(schemes)) {
    const coverage = ctx.ink.coverage
    for (const shape of s.doc.shapes) for (const band of shape.ink ?? []) {
      const paintedLength = shapePaths(shape)[0].total * (band.to - band.from)
      assert.ok(paintedLength <= inkTotal(band.amounts) * coverage + 1e-8, `${key}: legal pigment coverage`)
    }
    const before = Object.fromEntries(INK_IDS.map(id => [`ink.${id}`, g.state.res[`ink.${id}`]]))
    const bill = g.inkEditBill(emptyDoc(), s.doc)
    const imported = g.importDesignBundle(importDesignPackage(exportCases([key], true, 'design'))), design = imported.roots[0]
    ids[key] = design
    for (const [res, n] of Object.entries(bill)) assert.ok(before[res].sub(g.state.res[res]).sub(n).abs().lt(1e-7), `${key}: real import payment`)
    const device = s.recipe === 'steam' ? mixer : dyer
    g.setNodeCfg(dyer, { auto: device === dyer ? 1 : 0 }); g.setNodeCfg(mixer, { auto: device === mixer ? 1 : 0 })
    assert.ok(g.setInkProcessingDesign(device, design), `${key}: saved design assignment`)
    const a = analyzeProcessing(g.state.designs[design].doc, s.recipe, g.ctx()), rates = status(device), inkBefore = g.state.res[`ink.${s.recipe}`]
    const inputBefore = s.recipe === 'steam' ? [g.state.res['ink.fire'], g.state.res['ink.water']] : [g.state.res['ink.raw']]
    g.simulate(60)
    const produced = g.state.res[`ink.${s.recipe}`].sub(inkBefore).toNumber()
    assert.ok(Math.abs(produced - rates.ratePerMinute) < 1e-6, `${key}: actual production`)
    const reload = new Game(deserialize(serialize(g.state)))
    assert.ok(reload.rate(`ink.${s.recipe}`).div(g.rate(`ink.${s.recipe}`).max(1e-30)).sub(1).abs().lt(1e-8), `${key}: reload`)
    const materialAfter = s.recipe === 'steam' ? [g.state.res['ink.fire'], g.state.res['ink.water']] : [g.state.res['ink.raw']]
    const materialDelta = inputBefore.map((n, i) => n.sub(materialAfter[i]).toNumber())
    if (s.recipe === 'steam') for (const delta of materialDelta) assert.ok(Math.abs(delta - produced * .5 / a.yield) < 1e-6)
    cases.push({ key, name: s.name, recipe: s.recipe, role: s.role, bill, shapeCount: s.doc.shapes.length,
      length: s.doc.shapes.reduce((n, d) => n + shapePaths(d)[0].total, 0), factor: a.factor, materialYield: a.yield, roles: a.roles, area: a.area, structure: a.structure, color: a.color,
      load: a.load, eta: a.eta, regions: a.geometry.regions.length, relations: a.relations, warning: a.warning, ...rates, producedIn60Seconds: produced, materialDelta })
    console.log(key, a.factor.toFixed(3), 'actual/min', produced.toFixed(3))
  }
  const importedGeometry = g.importDesignBundle(importDesignPackage(exportCases(selected, false)))
  assert.equal(importedGeometry.count, selected.length)
  const sensitivity = []
  for (const amount of [0,40,100,220,500]) {
    const s = processingShowcase(amount)['show-flower'], a = analyzeProcessing(s.doc, s.recipe, g.ctx())
    sensitivity.push({ amount, factor: a.factor, structure: a.structure, color: a.color, load: a.load })
  }
  g.setNodeCfg(dyer, { auto: 1 }); g.setNodeCfg(mixer, { auto: 0 }); g.setInkProcessingDesign(dyer, ids['show-flower']); g.state.res['ink.raw'] = new Decimal(0)
  const constrained = { source: status(source), flower: status(dyer) }
  const constrainedCases = []
  for (const [key, s] of Object.entries(schemes)) if (s.recipe === 'fire') {
    g.setInkProcessingDesign(dyer, ids[key]); g.state.res['ink.raw'] = new Decimal(0)
    const rate = status(dyer), sourceRate = status(source).ratePerMinute
    const before = g.state.res['ink.fire']; g.simulate(60)
    assert.ok(Math.abs(g.state.res['ink.fire'].sub(before).toNumber() - rate.ratePerMinute) < 1e-6, key + ': material-limited actual settlement')
    const a = analyzeProcessing(s.doc, 'fire', ctx)
    assert.ok(Math.abs(rate.ratePerMinute - Math.min(rate.capacityPerMinute, sourceRate * a.yield)) < 1e-6)
    constrainedCases.push({ key, ...rate, sourceRate, materialYield: a.yield })
  }
  writeFileSync(resolve(out, 'results.json'), JSON.stringify({ limitation: 'Real native geometry, saved/imported and paid pigments, graduation feed, 60-second production, material consumption and reloads; granted inventories skip waiting. Bounded candidates, not global optimality or a full playthrough. Visual judgment is qualitative.', context: { capacity: ctx.capacity, precision: ctx.precision, ink: ctx.ink }, cases, sensitivity, constrained, constrainedCases, importedGeometryCount: importedGeometry.count }, null, 2) + '\n')
  // Comparisons are evidence for design review, not contracts that preserve an
  // exploit. Future geometry changes should be able to reverse these rankings.
  console.log('Verified', cases.length, 'paid imports, native settlements and reloads')
} finally { await server.close() }
