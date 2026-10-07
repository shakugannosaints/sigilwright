// node tools/audits/save-startup-audit.mjs <output-directory>
// Read-only audit: synthetic states and an existing historical audit save, never player storage.
import { createServer } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'

const output = resolve(process.argv[2] ?? 'F:/temp/codex/sigilwright-startup-audit-20261007')
mkdirSync(output, { recursive: true })
const server = await createServer({ root: process.cwd(), configFile: false, cacheDir: join(output, 'vite'),
  appType: 'custom', server: { middlewareMode: true, ws: false, hmr: false, watch: null } })
const results = []
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { serialize, deserialize, importSave, importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { validateSaveData, validateSynchronousMigration } = await server.ssrLoadModule('/src/core/save/validate.ts')
  const { SavePartsBuilder, joinSave } = await server.ssrLoadModule('/src/core/save/parts.ts')
  const dense = importDesign(readFileSync('tests/fixtures/complex-player-code.txt', 'utf8').trim())
  const timed = (row, name, run) => {
    const start = performance.now(), value = run()
    row[name] = +(performance.now() - start).toFixed(2)
    console.log(JSON.stringify({ case: row.case, phase: name, ms: row[name] }))
    return value
  }
  const synthetic = (complex = false) => {
    const g = new Game()
    const doc = complex ? dense.doc : { shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .65, rot: 0 } }], nextSeq: 2 }
    if (complex) {
      g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
      for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
      g.state.life.precisionBest = .02
    }
    g.state.designs.d2 = { id: 'd2', name: complex ? dense.name : 'Audit triangle', doc, rev: 1, created: 1, updated: 1, history: [] }
    g.state.designOrder = ['d2']; g.state.nextId = 3
    g.state.blueprint.nodes.push({ id: 'n2', type: 'sigil', design: 'd2', x: 120, y: 220, cfg: { combined: 1 } })
    g.state.blueprint.links.push({ id: 'l1', from: 'n2', fromPort: 'out', to: 'n1', toPort: 'in' })
    g.state.flags.started = 1
    return serialize(g.state)
  }
  const profile = (name, raw, seconds) => {
    const row = { case: name, bytes: Buffer.byteLength(raw), offlineSeconds: seconds }
    const state = timed(row, 'deserializeMs', () => deserialize(raw))
    const g = timed(row, 'constructMs', () => new Game(state))
    row.designs = state.designOrder.length
    row.shapes = Object.values(state.designs).reduce((n, d) => n + d.doc.shapes.length, 0)
    const image = timed(row, 'primeMs', () => ({ ...new SavePartsBuilder().capture(state), seq: 1 }))
    timed(row, 'joinMs', () => joinSave(image))
    const calls = {}; const traces = []
    for (const method of ['analysisFor', 'analyzeDoc', 'curveQuality', 'bestCurveP', 'runFamiliars', 'checkUnlocks']) {
      const original = g[method].bind(g)
      g[method] = (...args) => {
        const start = performance.now()
        try { return original(...args) }
        finally {
          const ms = performance.now() - start
          const item = calls[method] ??= { count: 0, totalMs: 0, maxMs: 0 }
          item.count++; item.totalMs += ms; item.maxMs = Math.max(item.maxMs, ms)
          if (ms > 100 && traces.length < 20) traces.push({ method, ms: +ms.toFixed(2), args: args.filter(x => typeof x === 'string'), stack: new Error().stack })
        }
      }
    }
    timed(row, seconds ? 'offlineMs' : 'firstTickMs', () => seconds ? g.simulate(seconds) : g.tick(.1))
    timed(row, 'warmTickMs', () => g.tick(.1))
    row.calls = calls; row.traces = traces
    results.push(row)
    writeFileSync(join(output, 'cpu-results.json'), JSON.stringify(results, null, 2))
  }
  profile('small-recent', synthetic(), 0)
  profile('small-offline-eight-hours', synthetic(), 8 * 3600)
  profile('dense-recent', synthetic(true), 0)
  profile('dense-offline-eight-hours', synthetic(true), 8 * 3600)
  const historicalPath = 'docs/reviews/2026-10-05/subarray-extreme-v4/data/ordinary-final/ending-before-extra-design-search.txt.gz'
  const historicalCode = gunzipSync(readFileSync(historicalPath)).toString('utf8').trim()
  const historical = serialize(new Game(importSave(historicalCode)).state)
  profile('historical-graduated-eight-hours', historical, 8 * 3600)
  const malformed = JSON.parse(synthetic())
  malformed.designs.d2.doc.shapes = [{ id: 's1', seq: 1, prim: 'cycloid', p: { cx: 0, cy: 0, R: .5, rot: 0, n: 1_000_000_000 } }]
  for (const validate of [validateSaveData, validateSynchronousMigration]) {
    let accepted = true, error
    try { validate(malformed) } catch (e) { accepted = false; error = String(e) }
    results.push({ case: 'malformed-cycloid-count', validator: validate.name, accepted, error, attemptedGeometry: false })
  }
  writeFileSync(join(output, 'cpu-results.json'), JSON.stringify(results, null, 2))
  writeFileSync(join(output, 'source.json'), JSON.stringify({ head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    historicalPath, historicalSHA256: createHash('sha256').update(historicalCode).digest('hex'),
    files: Object.fromEntries(['src/ui/runtime.ts', 'src/ui/saveLoader.ts', 'src/core/save/validate.ts', 'src/core/economy/game.ts'].map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')])) }, null, 2))
} finally { await server.close() }
