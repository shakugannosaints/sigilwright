/** Native timing breakdown for the unchanged player Pan regression scenario. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createServer } from 'vite'

const base = process.platform === 'win32' ? 'F:/temp/codex' : tmpdir()
const output = resolve(process.argv[2] ?? `${base}/sigilwright-pan-timing/result.json`)
const runs = Number(process.argv[3] ?? 3)
assert(Number.isSafeInteger(runs) && runs > 0 && runs <= 20)
mkdirSync(dirname(output), { recursive: true })
const sha = value => createHash('sha256').update(value).digest('hex')
// An optional Git ref replaces only the two preset installers for an A/B run.
const presetRef = process.argv[4]
const sources = new Map(['src/content/testing/cheats.ts', 'src/content/testing/productionPresets.ts'].map(path =>
  [path, presetRef ? execFileSync('git', ['show', `${presetRef}:${path}`], { encoding: 'utf8' }) : readFileSync(path, 'utf8')]))
const report = { commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  presetRef: presetRef ?? 'working-tree', presetSources: Object.fromEntries([...sources].map(([path, code]) => [path, sha(code.replaceAll('\r\n', '\n'))])),
  fixtureSha256: sha(readFileSync('tests/fixtures/player-pan.swdp.txt')),
  note: 'Native SSR, fixed Date.now, independent Games, shared realm caches across runs; method timings are inclusive.', runs: [] }
const server = await createServer({ configFile: false, cacheDir: `${base}/sigilwright-pan-timing/vite`,
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [{ name: 'pan-preset-comparison', enforce: 'pre', load(id) {
    if (presetRef) for (const [path, code] of sources) if (id.replaceAll('\\', '/').endsWith('/' + path)) return code
  } }],
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const share = readFileSync('tests/fixtures/player-pan.swdp.txt', 'utf8').trim()
  let phase, calls
  const originals = new Map()
  for (const name of ['setBlueprint', 'setLey', 'nodeEnv', 'productionShape', 'geometryAnalysis', 'leyPoints']) {
    const original = Game.prototype[name]
    originals.set(name, original)
    Game.prototype[name] = function (...args) {
      const start = performance.now()
      try { return original.apply(this, args) }
      finally {
        const key = `${phase}:${name}`, row = calls[key] ??= { calls: 0, ms: 0 }
        row.calls++; row.ms += performance.now() - start
      }
    }
  }
  const realDate = Date.now
  Date.now = () => 1700000000000
  try {
    for (let run = 0; run < runs; run++) {
      const stages = {}, start = performance.now()
      calls = {}
      const step = (name, fn) => {
        phase = name
        const began = performance.now()
        try { return fn() } finally { stages[name] = performance.now() - began }
      }
      const g = step('constructor', () => new Game())
      step('unlock', () => assert(executeTestCode(g, 'whosyourdaddy')))
      const unlockedSha256 = sha(serialize(g.state))
      const id = step('import', () => g.importDesignBundle(importDesignPackage(share)).roots[0])
      const doc = g.state.designs[id].doc
      const a = step('analysis', () => g.analysisFor(id))
      const economic = step('economy', () => g.economicForDesign(id))
      const quality = step('curve', () => g.curveQuality(doc))
      assert.equal(doc.shapes.length, 295); assert.equal(a.cores.length, 43); assert.equal(a.features.points.length, 929)
      assert(Math.abs(a.total - 589140440.683205) < 5e-6)
      assert(Math.abs(economic.total.toNumber() - 589136868.6613584) < 5e-6)
      assert(quality.eligible)
      const before = step('ley', () => g.ley())
      step('leyInvalidations', () => { for (let i = 0; i < 10; i++) { g.invalidate('flow'); assert.equal(g.ley(), before) } })
      step('restore', () => assert.deepEqual(new Game(deserialize(serialize(g.state))).ley(), g.ley()))
      const row = { run, totalMs: performance.now() - start, stages, calls, unlockedSha256,
        finalSha256: sha(serialize(g.state)), production: economic.total.toString(),
        prepared: g.state.blueprint.nodes.filter(n => n.design).map(n => ({ id: n.design, cached: !!g.peekProductionShape(n.design) })) }
      report.runs.push(row)
      console.log(JSON.stringify({ run, totalMs: row.totalMs, stages, unlockedSha256 }))
    }
  } finally {
    Date.now = realDate
    for (const [name, original] of originals) Game.prototype[name] = original
  }
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
} finally { await server.close() }
