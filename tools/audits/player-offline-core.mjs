// Private input stays outside the repo: <save file> <output directory> <skip|full|solve> [offline seconds] [baseline regions.ts or source directory]
import { createServer } from 'vite'
import { readFileSync, mkdirSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
const [source, destination, mode = 'skip', seconds = '9585.783', baseline] = process.argv.slice(2)
if (!source || !destination || !['skip', 'full', 'solve'].includes(mode)) throw new Error('Pass a save, output directory and skip/full/solve')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), output = resolve(destination)
mkdirSync(output, { recursive: true })
let usedBaseline = false
const baselineDirectory = baseline && statSync(baseline).isDirectory()
const plugins = baseline ? [{ name: 'baseline-regions', enforce: 'pre', load(id) {
  if (baselineDirectory && !id.startsWith('\0')) {
    const path = relative(root, id)
    if (!path.startsWith('..')) {
      const source = resolve(baseline, path)
      if (existsSync(source)) { usedBaseline = true; return readFileSync(source, 'utf8') }
    }
  }
  else if (id.replaceAll('\\', '/').endsWith('/src/core/geometry/regions.ts')) { usedBaseline = true; return readFileSync(baseline, 'utf8') }
} }] : []
const server = await createServer({ root, configFile: false, plugins, cacheDir: resolve(output, 'vite'),
  optimizeDeps: { noDiscovery: true }, appType: 'custom', server: { middlewareMode: true, ws: false, hmr: false, watch: null } })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  if (baseline) assert(usedBaseline, 'The requested baseline module must be loaded')
  const { Game, completeDesignSolve, designDependenciesReady } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave, serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { SaveSimulationEngine, adoptSimulation } = await server.ssrLoadModule('/src/ui/saveSimulation.ts')
  const { summariesFor } = await server.ssrLoadModule('/src/ui/blueprint/librarySummaries.ts')
  const { economicDetail } = await server.ssrLoadModule('/src/ui/sigil/economicPreview.ts')
  const { solvedProduction } = await server.ssrLoadModule('/src/ui/studio/metrics.ts')
  const code = readFileSync(source, 'utf8').trim(), initial = new Game(importSave(code)), raw = serialize(initial.state)
  const now = initial.state.lastSeen + Number(seconds) * 1000, phases = [], calls = []
  let phase = 'load'
  const geometry = Game.prototype.geometryAnalysis
  Game.prototype.geometryAnalysis = function (doc, id) {
    const start = performance.now()
    console.log(JSON.stringify({ phase, solving: id, shapes: doc.shapes.length }))
    try { return geometry.call(this, doc, id) }
    finally { calls.push({ phase, id, ms: performance.now() - start }) }
  }
  const unready = g => g.state.designOrder.filter(id => !g.designReady(id))
  const before = { designs: initial.state.designOrder.length, unready: unready(initial),
    unresolved: initial.state.designOrder.filter(id => initial.state.designs[id].unresolved), draft: initial.state.studioDraft?.solveEnabled,
    shapes: initial.state.designOrder.reduce((n, id) => n + initial.state.designs[id].doc.shapes.length, 0) }
  const start = performance.now()
  let final
  if (mode === 'solve') {
    const g = initial
    // Only certify real results, in dependency order, on this isolated copy.
    for (const id of before.unresolved) {
      const doc = g.state.designs[id].doc, context = g.geometryContextKey(), version = g.designsKey()
      assert(designDependenciesReady(g, doc, id), `Unsolved dependency for ${id}`)
      phase = id
      const t = performance.now(), analysis = g.analyzeDoc(doc, id), detail = economicDetail(g, doc, id)
      assert(completeDesignSolve(g, id, doc, analysis, context, version, solvedProduction(analysis, detail)))
      const row = { id, name: g.state.designs[id].name, ms: performance.now() - t, ready: g.designReady(id) }
      phases.push(row); console.log(JSON.stringify(row))
    }
    assert.deepEqual(unready(g), [])
    const held = g.state.blueprint.nodes.filter(n => n.cfg?.solveHeld === 1)
    assert(held.every(n => !g.generatorEnabled(n)), 'Existing held cards must remain off')
    const nodes = before.unresolved.map(id => ({ id, node: g.addNode(g.designNodeType(id), 0, 0, id) }))
    assert(nodes.every(row => row.node), 'Certified drawings can be placed')
    final = { unready: unready(g), held: held.map(n => n.id), placed: nodes, draft: g.state.studioDraft?.solveEnabled }
  } else {
    const engine = new SaveSimulationEngine()
    let sequence = 0, reply
    const run = (kind, extra = {}) => {
      phase = kind
      const t = performance.now()
      reply = engine.compute({ id: ++sequence, kind, now, ...extra })
      const row = { kind, ms: performance.now() - t, progress: reply.progress, report: reply.report }
      phases.push(row); console.log(JSON.stringify(row))
      writeFileSync(resolve(output, 'partial.json'), JSON.stringify({ before, phases, calls }, null, 2))
      return reply
    }
    run('begin', { raw, offline: true })
    if (mode === 'skip') {
      const expected = new Game(deserialize(reply.raw))
      adoptSimulation(expected, reply)
      expected.settleAtCurrentRates(expected.state.offlineProgress.remaining)
      delete expected.state.offlineProgress
      const cold = calls.length
      run('skip', { raw: reply.raw })
      assert.equal(calls.length, cold, 'Skip must retain valid analysis caches')
      assert.deepEqual(JSON.parse(reply.raw), JSON.parse(serialize(expected.state)), 'Skip preserves snapshot-rate semantics')
    } else while (reply.progress) run('advance')
    run('handoff')
    const g = new Game(deserialize(reply.raw)), t = performance.now(), cold = calls.length
    phase = 'adopt'; adoptSimulation(g, reply)
    phases.push({ kind: 'adopt', ms: performance.now() - t })
    assert.equal(calls.length, cold, 'Adoption must not solve on the UI thread')
    for (const row of reply.geometry) assert(summariesFor(g).current(g, row.id), `Warm library row ${row.id}`)
    assert.deepEqual(unready(g), before.unready, 'Offline settlement never unpauses saved drawings')
    writeFileSync(resolve(output, 'settled-state.json'), reply.raw)
    writeFileSync(resolve(output, 'production.json'), JSON.stringify(reply.production))
    phase = 'live'; const live = performance.now(); g.tick(.1)
    phases.push({ kind: 'first-live-tick', ms: performance.now() - live })
    final = { unready: unready(g), pending: !!g.state.offlineProgress, coldAfterAdoption: calls.length - cold,
      curves: reply.curves.length, production: reply.production.length, geometry: reply.geometry.length }
  }
  const result = { mode, sourceSHA256: createHash('sha256').update(code).digest('hex'), offlineSeconds: Number(seconds),
    baseline: !!baseline, before, phases, calls, final, totalMs: performance.now() - start }
  writeFileSync(resolve(output, 'result.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ done: true, mode, totalMs: result.totalMs, final }))
} finally { await server.close() }
