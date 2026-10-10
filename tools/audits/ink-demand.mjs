/** Read-only ink calibration from the actual graduation documents and a captured
 * developed economy. Paint cases are free static previews, never player saves. */
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-10/ink-balance-v2/results.json')
const referencePath = 'docs/reviews/2026-10-10/graduation-unity/results.json'
const previousPath = 'docs/reviews/2026-10-10/ink-calibration/results.json'
const previous = JSON.parse(readFileSync(previousPath, 'utf8'))
const reference = JSON.parse(readFileSync(referencePath, 'utf8')), mature = reference.rows.at(-1)
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-ink-balance-v2/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, n]) => [id, n.toString()]))
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { EconomicSigils } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { shapePaths } = await server.ssrLoadModule('/src/core/ink/paths.ts')
  const { paintInterval, inkBill, colorAffinity } = await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const { compressedInkFeed, INK_FEED_RATE, INK_IDLE_RATE } = await server.ssrLoadModule('/src/core/ink/production.ts')
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const g = new Game()
  // Use Game's constructor: Vite's direct package load can create a second
  // Decimal class whose instances the runtime arithmetic does not recognize.
  const Decimal = g.state.res.mana.constructor
  assert.equal(executeTestCode(g, 'whosyourdaddy'), true)
  // Reconstruct only the recorded production investment levels, then require
  // every current resource rate to match the prior measured snapshot.
  g.state.upgrades = { ...mature.beforeUnity.upgrades }
  g.state.life.sealTotal = new Decimal(mature.beforeUnity.lifetimeSeals)
  g.invalidate()
  const rates = g.produce
  for (const [id, expected] of Object.entries(mature.finalRates))
    assert.ok(rates[id].div(expected).sub(1).abs().lt(1e-6), `Reference rate mismatch: ${id}`)
  const gift = key => 'd' + g.state.flags[`testing.production.${key}`]
  const documents = []
  for (const element of ['fire', 'earth', 'water', 'wind', 'aether']) for (let depth = 0; depth <= 10; depth++)
    documents.push({ id: gift(`${element}.${depth}`), element, depth, role: depth === 0 ? 'leaf' : depth === 10 ? 'root' : 'chamber' })
  documents.push({ id: gift('amplifier'), role: 'amplifier' })
  assert.equal(new Set(documents.map(x => x.id)).size, 56)
  const shapeLength = shape => shapePaths(shape)[0]?.total ?? 0
  const length = doc => doc.shapes.reduce((n, shape) => n + shapeLength(shape), 0)
  const measured = documents.map(meta => {
    const saved = g.state.designs[meta.id], a = g.analysisFor(meta.id)
    const active = new Set(a.features.active.map(s => s.id))
    return { ...meta, name: saved.name, shapes: saved.doc.shapes.length,
      paintableShapes: saved.doc.shapes.filter(s => shapeLength(s) > 0).length,
      localLength: length(saved.doc), activeLocalLength: length({ ...saved.doc, shapes: saved.doc.shapes.filter(s => active.has(s.id)) }),
      references: saved.doc.shapes.filter(s => s.prim === 'sub').length,
      oneLayerInkAtBaseCoverage: length(saved.doc) / .1,
      oneLayerInkAtMaxCoverage: length(saved.doc) / .4 }
  })
  const totals = Object.fromEntries(['leaf', 'chamber', 'root', 'amplifier'].map(role => {
    const rows = measured.filter(x => x.role === role)
    return [role, { documents: rows.length, length: rows.reduce((n, x) => n + x.localLength, 0),
      activeLength: rows.reduce((n, x) => n + x.activeLocalLength, 0), ink: rows.reduce((n, x) => n + x.oneLayerInkAtBaseCoverage, 0) }]
  }))
  totals.all = { documents: measured.length, length: measured.reduce((n, x) => n + x.localLength, 0),
    ink: measured.reduce((n, x) => n + x.oneLayerInkAtBaseCoverage, 0) }
  const realFlow = flow => Object.fromEntries(ELEMENTS.map(id => [id, new Decimal(flow?.[id] ?? 0).mul(id === 'aether' ? g.flowUnit().aetherUnit : g.flowUnit().unit)]))
  const amplifierStream = realFlow(g.flow.nodes.get('gp-amp-10').out.out)
  assert.ok(amplifierStream.fire.gt(0), 'Amplifier input units must resolve to a real element stream')
  const currentRate = feed => compressedInkFeed(new Decimal(feed)).mul(INK_FEED_RATE).add(INK_IDLE_RATE).mul(60).toNumber()
  const priceTotals = R.research.all().filter(r => r.branch === 'ink' && !r.disabled).map(r => {
    const levels = r.levels ?? 1, total = {}
    for (let level = 0; level < levels; level++) for (const [id, n] of Object.entries(g.researchCostAt(r.id, level)))
      total[id] = (total[id] ?? new Decimal(0)).add(n)
    for (const [id, n] of Object.entries(g.researchCostAt(r.id, levels - 1))) assert.ok(total[id].gte(n))
    return { id: r.id, levels, first: amounts(g.researchCostAt(r.id, 0)), last: amounts(g.researchCostAt(r.id, levels - 1)), total: amounts(total) }
  })
  const context = { ...g.ctx(), ink: { coverage: .1, power: 1, similar: false, opposite: false } }
  const engine = new EconomicSigils(g.state.designs, context, g.economicSubDepth(), g.stats.get('sub.cycles') >= 1, g.subTransfer())
  const originalDocs = g.state.designs
  const evaluate = (target, id, doc) => {
    engine.updateDocuments(doc ? { ...originalDocs, [id]: { doc } } : originalDocs)
    return engine.evaluate(target).economy
  }
  const inkColorFor = element => element === 'aether' ? 'wind' : element
  const spread = (doc, ink, color) => {
    const total = length(doc), fraction = Math.min(1, ink * .1 / total)
    return { ...doc, shapes: doc.shapes.map(s => shapeLength(s) > 0
      ? paintInterval(s, 0, fraction, { [color]: ink * shapeLength(s) / total }) : s) }
  }
  const paintCases = []
  for (const element of ['fire', 'earth', 'water', 'wind', 'aether']) {
    const root = gift(`${element}.10`), leaf = gift(`${element}.0`), color = inkColorFor(element)
    const baseline = evaluate(root).output[element]
    for (const ink of [1, 10, 30, 100]) {
      const before = originalDocs[leaf].doc, distributed = spread(before, ink, color)
      const distributedRatio = evaluate(root, leaf, distributed).output[element].div(baseline).toNumber()
      let best = { ratio: 1 }
      for (const s of before.shapes.filter(s => shapeLength(s) > 0 && s.prim !== 'ray')) {
        // Repeated overlays can retain this entire dose on a short existing path.
        const fraction = Math.min(1, ink * .1 / shapeLength(s)), from = (1 - fraction) / 2
        const candidate = { ...before, shapes: before.shapes.map(shape => shape.id === s.id
          ? paintInterval(shape, from, from + fraction, { [color]: ink }) : shape) }
        const ratio = evaluate(root, leaf, candidate).output[element].div(baseline).toNumber()
        if (ratio > best.ratio) best = { ratio, shapeId: s.id, prim: s.prim, pathLength: shapeLength(s),
          overlayCount: Math.ceil(ink * .1 / shapeLength(s)), bill: inkBill(before, candidate) }
      }
      const outer = originalDocs[root].doc, outerPaint = spread(outer, ink, color)
      const outerRatio = evaluate(root, root, outerPaint).output[element].div(baseline).toNumber()
      assert.ok(Math.abs((inkBill(before, distributed)[`ink.${color}`] ?? 0) - ink) < 1e-6)
      paintCases.push({ element, color, ink, baselineOutput: baseline.toString(),
        leafDistributedMultiplier: distributedRatio, bestExistingLeafPath: best, outerOnlyMultiplier: outerRatio })
    }
  }
  const amp = gift('amplifier'), ampDoc = originalDocs[amp].doc
  const ampBefore = engine.evaluate(amp).analysis.m
  engine.updateDocuments({ ...originalDocs, [amp]: { doc: spread(ampDoc, 100, 'wind') } })
  const ampAfter = engine.evaluate(amp).analysis.m
  assert.equal(ampAfter, ampBefore)
  engine.updateDocuments(originalDocs)
  const relationCases = []
  for (const mode of ['none', 'similar', 'opposite']) {
    const relationContext = { ...context, ink: { ...context.ink, similar: mode === 'similar', opposite: mode === 'opposite' } }
    const relationEngine = new EconomicSigils(originalDocs, relationContext, g.economicSubDepth(), g.stats.get('sub.cycles') >= 1, g.subTransfer())
    const root = gift('fire.10'), baseline = relationEngine.evaluate(root).economy.output.fire
    for (const parents of [0, 1, 3, 10]) {
      const painted = { ...originalDocs }
      for (let depth = 0; depth <= parents; depth++) {
        const id = gift(`fire.${depth}`), color = mode === 'opposite' && depth % 2 === 1 ? 'water' : 'fire'
        const doc = spread(originalDocs[id].doc, 20, color)
        painted[id] = { doc: mode === 'opposite' ? { ...doc, shapes: doc.shapes.map(s => s.prim === 'sub'
          ? { ...s, p: { ...s.p, inkPhase: 1 } } : s) } : doc }
      }
      relationEngine.updateDocuments(painted)
      relationCases.push({ mode, parents, ink: (parents + 1) * 20,
        multiplier: relationEngine.evaluate(root).economy.output.fire.div(baseline).toString() })
    }
  }
  const rateSamples = ['1e17', '1e18', '1e30', '1e60', '1e100', '1e150', '1e200', '1e250', '1e273', '1e300'].map(feed =>
    ({ feed, inkPerMinute: currentRate(feed) }))
  for (const row of paintCases.filter(x => x.element === 'fire')) {
    const old = previous.paintCases.find(x => x.element === row.element && x.ink === row.ink)
    assert.ok(Math.abs(row.leafDistributedMultiplier - (1 + (old.leafDistributedMultiplier - 1) / 10)) < 1e-6)
  }
  for (const row of relationCases.filter(x => x.parents === 10 && x.mode !== 'none'))
    assert.ok(new Decimal(row.multiplier).gte(60) && new Decimal(row.multiplier).lt(65), 'Unupgraded family relations exceed the calibrated range')
  const researchInkTotal = priceTotals.reduce((total, x) => total + Object.entries(x.total)
    .filter(([id]) => id.startsWith('ink.')).reduce((n, [, value]) => n + new Decimal(value).toNumber(), 0), 0)
  assert.equal(researchInkTotal, 2457)
  const researchInkTimes = priceTotals.filter(x => Object.keys(x.total).some(id => id.startsWith('ink.'))).map(x => ({ id: x.id,
    minutesAtUnupgradedFireStream: Object.fromEntries(Object.entries(x.total).filter(([id]) => id.startsWith('ink.')).map(([id, n]) =>
      [id, new Decimal(n).div(currentRate(mature.finalRates.fire)).toString()])) }))
  // Observe the real two-device N0 reset, then explicitly place and connect a
  // retained source as the player can. No ordinary research is regranted.
  const retainedSource = g.state.blueprint.nodes.find(n => n.type === 'sigil' && n.design && g.productionShape(n.design)?.kind === 'generator').design
  const initialDoc = { shapes: [{ id: 's1', prim: 'tri', p: { cx: 0, cy: 0, R: .4, rot: Math.PI / 2 } }], nextSeq: 2 }
  const self = g.createDesign('墨量核验·突破', initialDoc)
  assert.equal(g.saveDesign(self, { shapes: [...initialDoc.shapes,
    { id: 's2', prim: 'sub', p: { did: Number(self.slice(1)), cx: 0, cy: 0, r: .25, rot: 0 } }], nextSeq: 3 }), true)
  assert.ok(g.state.inkWorld)
  assert.deepEqual(g.state.blueprint.nodes.map(n => n.type), ['condenser', 'ink-source'])
  assert.ok(g.rate('mana').eq(0))
  const placedSource = g.addNode('sigil', 160, 160, retainedSource, { combined: 1 })
  assert.ok(g.connect(placedSource, 'out', 'n1', 'in'))
  const sourceNode = g.state.blueprint.nodes.find(n => n.id === placedSource)
  const resetStream = realFlow(g.flow.nodes.get(sourceNode.id).out.out)
  assert.ok(resetStream.fire.gt(0), 'Retained source must have real element output')
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    reference: { path: referencePath, sha256: hash(referencePath), round: mature.round, productionMatches: true, rates: amounts(rates), amplifierOutput: amounts(amplifierStream) },
    sources: Object.fromEntries(['src/content/testing/productionPresets.ts', 'src/core/ink/paths.ts', 'src/core/ink/pigment.ts',
      'src/core/ink/production.ts', 'src/core/ink/progression.ts', 'src/content/economy/ink.ts'].map(path => [path, hash(path)])),
    documents: measured, totals, paintCases, amplifierPaint: { ink: 100, before: ampBefore, after: ampAfter },
    relationCases,
    currentCurve: { rateSamples, unupgradedFireStreamPerMinute: currentRate(mature.finalRates.fire),
      wholeLibraryMinutesAtUnupgradedFireStream: totals.all.ink / currentRate(mature.finalRates.fire) },
    research: priceTotals, researchInkTimes,
    balance: { formula: '0.01 + 0.01*x + 0.00005*x^2 per minute; x=log10(1+F/1e18); multiply only the feed term by research efficiency',
      restoredFireStreamWithoutResearchPerMinute: currentRate(mature.finalRates.fire),
      amplifierFireStreamWithoutResearchPerMinute: currentRate(amplifierStream.fire),
      rootBudgetForFiveFamiliesAtBaseCoverage: (totals.leaf.ink + totals.chamber.ink + totals.root.ink),
      rootBudgetForFiveFamiliesAtMaxCoverage: (totals.leaf.ink + totals.chamber.ink + totals.root.ink) / 4,
      researchInkTotal,
      colorStrength: .2, relationStrength: .2,
      maxResearchCapacityAtRestoredFireStreamPerMinute: {
        singleColorProcessor: .01 + 4 * (currentRate(mature.finalRates.fire) - .01),
        rawSingleElement: .01 + 5 * (currentRate(mature.finalRates.fire) - .01),
        rawBalancedFourElementsAtSameTotalInput: .01 + 5 * (1 + .01 * 16 * 3) * (currentRate(mature.finalRates.fire) - .01),
      },
      firePreviews: paintCases.filter(x => x.element === 'fire').map(x => ({ ink: x.ink,
        distributedMultiplier: x.leafDistributedMultiplier,
        selectedPathMultiplier: x.bestExistingLeafPath.ratio })) },
    previousBalance: { path: previousPath, sha256: hash(previousPath), revision: previous.revision,
      fireInkPerMinute: previous.currentCurve.unupgradedFireStreamPerMinute, relationCases: previous.relationCases },
    reset: { initialNodes: ['condenser', 'ink-source'], initialManaRate: '0', sourcePlacedManually: true,
      ordinaryResearchCount: g.state.research.length, manaRate: g.rate('mana').toString(),
      source: sourceNode.design, sourceStream: amounts(resetStream), rawGift: g.state.res['ink.raw'].toString(),
      hypotheticalFedRawPerMinute: currentRate(g.flowTotalD(g.flow.nodes.get(sourceNode.id).out.out)) },
    limitations: 'Document costs count unique editable originals, not every nested or blueprint instance. Paint previews use restored ordinary investment levels, no ink research bonuses, and no purchases or time advancement. Concentrated cases are finite existing-path candidates, not a global optimum; spread cases are one legal partial coat per path. Raw-stream speeds are separate formula capacities, not simultaneously attainable end-to-end ink throughput. No ordinary replay or player-save edits.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, measuredDocuments: measured.length,
    generatorInk: result.balance.rootBudgetForFiveFamiliesAtBaseCoverage,
    generatorInkAtMaxCoverage: result.balance.rootBudgetForFiveFamiliesAtMaxCoverage,
    currentFireInkPerMinute: result.currentCurve.unupgradedFireStreamPerMinute,
    previousFireInkPerMinute: result.previousBalance.fireInkPerMinute,
    researchInkTotal,
    resetResearch: result.reset.ordinaryResearchCount, rawGift: result.reset.rawGift,
    paintCases: paintCases.length, relationCases: relationCases.length }, null, 2))
} finally { await server.close() }
