import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = fileURLToPath(new URL('../../../../', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const output = process.env.SIGIL_STALL_OPT_OUT ?? 'F:/temp/codex/sigilwright-chapter6-stall-optimization-20261006'
const savePath = process.env.SIGIL_STALL_SAVE_PATH ?? 'D:/downloads/sigilwright-save-1-1791279543831.txt'
const base = '580af83'
const files = ['src/content/rules/chapter2.ts', 'src/core/economy/game.ts', 'src/content/economy/sub-progression.ts']
const sha = v => createHash('sha256').update(v).digest('hex')
const source = new Map()
for (const file of await readdir(`${repo}/src`, { recursive: true })) {
  if (/\.(?:ts|tsx|json)$/.test(file)) source.set(`${repo}/src/${file.replaceAll('\\', '/')}`, await readFile(`${repo}/src/${file}`, 'utf8'))
}
const before = new Map(files.map(path => [`${repo}/${path}`, execFileSync('git', ['show', `${base}:${path}`], { cwd: repo, encoding: 'utf8' })]))
const code = (await readFile(savePath, 'utf8')).trim()
await mkdir(output, { recursive: true })
const { createServer } = await import(pathToFileURL(`${repo}/node_modules/vite/dist/node/index.js`).href)
const result = { capturedAt: new Date().toISOString(), nodeVersion: process.version, baseline: base, saveHash: sha(code),
  scope: 'Node/Vite SSR, frozen working-tree modules; before replaces only the three changed runtime modules; not browser FPS',
  sourceHashes: Object.fromEntries([...source].map(([path, text]) => [path.slice(repo.length + 1), sha(text)])),
  baselineHashes: Object.fromEntries([...before].map(([path, text]) => [path.slice(repo.length + 1), sha(text)])), runs: [] }
const rows = []
// Keep timestamp-bearing discovery/automation events equal across isolated runs.
const clock = Date.now, fixedClock = clock()
Date.now = () => fixedClock
try {
  for (const variant of ['before', 'after']) {
    const frozen = new Map(source)
    if (variant === 'before') for (const [path, text] of before) frozen.set(path, text)
    const server = await createServer({ root: repo, configFile: false, cacheDir: `${output}/vite-${variant}`, appType: 'custom',
      server: { middlewareMode: true, watch: null }, plugins: [{ name: 'frozen-benchmark', enforce: 'pre',
        load(id) { return frozen.get(id.split('?')[0].replaceAll('\\', '/')) } }] })
    try {
      await server.ssrLoadModule('/src/content/index.ts')
      const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
      const { importSave, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
      const { albumCheck } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
      const { findIntersticesUncached } = await server.ssrLoadModule('/src/content/rules/chapter2.ts')
      const { referenceInterstices } = await server.ssrLoadModule('/tests/reference/interstice-boundaries.ts')
      const g = new Game(importSave(code)), metrics = []
      const measure = (label, work, count = 1) => {
        const samples = []
        for (let i = 0; i < count; i++) { const start = performance.now(); work(); samples.push(performance.now() - start) }
        metrics.push({ label, samplesMs: samples, medianMs: [...samples].sort((a, b) => a - b)[Math.floor(count / 2)] })
      }
      measure('fresh-game-first-tick', () => g.tick(.1, .1))
      const tickState = serialize(g.state)
      const g2 = new Game(importSave(code))
      measure('d7-first-album-check-after-tick-cache', () => albumCheck(g2, 'd7', 1, 3))
      const f = g2.analysisFor('d7').features
      const actual = findIntersticesUncached(f, [3, 4, 6])
      // Independent complete-boundary reference proves values, tolerance ownership and enumeration order.
      assert.deepEqual(actual, referenceInterstices(f, [3, 4, 6]))
      measure('d7-interstices-uncached', () => findIntersticesUncached(f, [3, 4, 6]), 7)
      const checks = g2.state.designOrder.map(id => [id, albumCheck(g2, id, 1, 3)])
      measure('first-tick-after-all-album-candidates', () => g2.tick(.1, .1))
      const curve = new Game(importSave(code))
      // The old tick already warms trial geometry unnecessarily; the new tick skips it.
      // Compare the resulting value, not elapsed times with unequal cache warmup.
      const P = curve.bestCurveP()
      rows.push({ tickState, checks, interstices: actual, curveP: P })
      result.runs.push({ variant, metrics, d7Points: f.points.length, d7Interstices: actual.length,
        postTickStateHash: sha(tickState), albumChecks: checks.length, bestCurveP: P })
      console.log(JSON.stringify(result.runs.at(-1)))
    } finally { await server.close() }
  }
  assert.deepEqual(rows[0], rows[1])
  result.equivalence = { postTickState: true, allAlbumChecks: true, d7IntersticesWithOrder: true, bestCurveP: true }
  assert.equal(sha((await readFile(savePath, 'utf8')).trim()), result.saveHash)
  await writeFile(`${output}/results.json`, JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ completed: true, results: `${output}/results.json`, originalSaveUnchanged: true }))
} finally { Date.now = clock }
