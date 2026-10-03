import { createServer } from 'vite'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'

// Read-only checkpoints and synthetic copies; no runtime / player storage imports.
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { summariesFor, computeSummary } = await server.ssrLoadModule('/src/ui/blueprint/librarySummaries.ts')
  // Use the same Decimal constructor as Game; SSR and Node package entrypoints
  // can otherwise create different instanceof identities.
  const Decimal = new Game().state.res.mana.constructor
  let calls = 0
  const originals = R.rules.all().map(r => [r, r.evaluate])
  for (const [r, evaluate] of originals) r.evaluate = function(...args) { calls++; return evaluate.apply(this, args) }
  const records = []
  const measure = (name, fn) => {
    const before = calls, t = performance.now(), value = fn()
    return { name, ms: +(performance.now() - t).toFixed(3), ruleEvaluations: calls - before, ...(typeof value === 'boolean' ? { success: value } : {}) }
  }
  const run = (name, g) => {
    const rows = [], summaries = summariesFor(g), candidate = process.env.AUDIT_LIBRARY_SUMMARY === '1'
    const background = () => {
      for (const request of summaries.pending(g)) summaries.accept(g,computeSummary(g,request))
    }
    const library = () => candidate ? summaries.pending(g) : g.state.designOrder.forEach(id => g.analysisFor(id))
    if (candidate) rows.push(measure('background-summary-initial',background))
    rows.push(measure('warm-flow', () => g.produce), measure('warm-library', library), measure('warm-library-again', library))
    rows.push(measure('ascend', () => g.ascend().gt(0)))
    rows.push(measure('post-ascend-flow', () => g.produce), measure('post-ascend-library', library))
    if (candidate) rows.push(measure('background-summary-ascend',background))
    for (const id of ['u.ink', 'u.condense', 'u.capacity']) {
      const u = R.upgrades.must(id)
      if (!u.visible(g.state) || g.upgradeMaxed(id)) { rows.push({ name: `buy:${id}`, skipped: 'hidden or maxed' }); continue }
      g.state.res[u.currency] = new Decimal('1e100') // isolate CPU cost from waiting for funds
      rows.push(measure(`buy:${id}`, () => g.buyUpgradeN(id, 1) > 0))
      if (!rows.at(-1).success) throw new Error(`Purchase did not execute: ${name}/${id}`)
      rows.push(measure(`flow:${id}`, () => g.produce), measure(`library:${id}`, library), measure(`library-again:${id}`, library))
      if (candidate) rows.push(measure(`background-summary:${id}`,background))
    }
    records.push({ name, summaryCache: candidate, designs: g.state.designOrder.length, nodes: g.state.blueprint.nodes.length, ascensions: g.state.life.ascensions, rows })
    console.log(JSON.stringify(records.at(-1)))
  }
  for (const name of ['before-ascend', 'ward4']) {
    const path = `docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints/${name}.txt.gz`
    run(`historical:${name}`, new Game(deserialize(gunzipSync(readFileSync(path)).toString())))
  }
  const sample = importDesign(readFileSync('tests/fixtures/center-zoom-code.txt', 'utf8'))
  for (const count of [8, 80]) {
    const g = new Game()
    g.state.ward = 4; g.state.research = R.research.all().filter(r => (r.tier ?? 1) <= 4).map(r => r.id)
    for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
    g.state.run.manaTotal = new Decimal('1e30'); g.state.life.manaTotal = new Decimal('1e30')
    g.state.stars.push('s2.gate')
    for (let i = 0; i < count; i++) g.createDesign(`pressure-${i}`, structuredClone(sample.doc))
    const id = g.addNode('sigil', 0, 0, g.state.designOrder[0])
    const sink = g.addNode('condenser', 200, 0)
    if (id && sink) g.connect(id, 'fire', sink, 'in')
    run(`synthetic-136-shapes-x${count}`, g)
  }
  for (const [r, evaluate] of originals) r.evaluate = evaluate
  const output = resolve(process.env.AUDIT_OUT ?? 'F:/temp/codex/sigilwright-upgrade-latency')
  mkdirSync(output, { recursive: true }); writeFileSync(`${output}/result.json`, JSON.stringify(records, null, 2))
  console.log(`Audit written to ${output}/result.json`)
} finally { await server.close() }
