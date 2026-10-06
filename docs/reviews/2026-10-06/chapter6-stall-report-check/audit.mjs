import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'

const repo = fileURLToPath(new URL('../../../../', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '')
const output = process.env.SIGIL_STALL_AUDIT_OUT ?? 'F:/temp/codex/sigilwright-chapter6-stall-audit-20261006'
const savePath = process.env.SIGIL_STALL_SAVE_PATH ?? 'D:/downloads/sigilwright-save-1-1791279543831.txt'
await mkdir(output, { recursive: true })
const sha = value => createHash('sha256').update(value).digest('hex')
const source = new Map()
for (const file of await readdir(`${repo}/src`, { recursive: true })) {
  if (/\.(?:ts|tsx|json)$/.test(file)) source.set(`${repo}/src/${file.replaceAll('\\', '/')}`, await readFile(`${repo}/src/${file}`, 'utf8'))
}
source.set(`${repo}/tests/reference/album-check.ts`, await readFile(`${repo}/tests/reference/album-check.ts`, 'utf8'))
const { createServer } = await import(pathToFileURL(`${repo}/node_modules/vite/dist/node/index.js`).href)
const server = await createServer({ root: repo, configFile: false, cacheDir: `${output}/vite-cache`,
  server: { middlewareMode: true, watch: null }, appType: 'custom',
  plugins: [{ name: 'freeze-stall-audit-source', enforce: 'pre', load(id) { return source.get(id.split('?')[0].replaceAll('\\', '/')) } }] })
const result = { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
  capturedAt: new Date().toISOString(), nodeVersion: process.version,
  scope: 'Frozen working-tree TypeScript, not a clean-HEAD build; old reference uses the same current economy helpers',
  sourceHashes: Object.fromEntries([...source].map(([path, text]) => [path.slice(repo.length + 1), sha(text)])),
  timing: 'Node / Vite SSR, synchronous wall time, not browser FPS; counts run separately without per-call timers', measurements: [] }
const record = value => { result.measurements.push(value); console.log(JSON.stringify(value)) }
const stats = values => { const sorted = [...values].sort((a, b) => a - b); return { count: values.length, medianMs: sorted[Math.floor(sorted.length / 2)], minMs: sorted[0], maxMs: sorted.at(-1), totalMs: values.reduce((a, b) => a + b, 0) } }
function timed(label, work, n = 15) {
  const samples = []
  for (let i = 0; i < n; i++) { const start = performance.now(); work(); samples.push(performance.now() - start) }
  record({ label, ...stats(samples) })
}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { albumCheck } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const { referenceAlbumCheck } = await server.ssrLoadModule('/tests/reference/album-check.ts')
  const { designIdentities } = await server.ssrLoadModule('/src/core/sigil/sub-contract.ts')
  const { goalStatus } = await server.ssrLoadModule('/src/core/economy/goals.ts')
  const { unzlibSync, strFromU8 } = await import(pathToFileURL(`${repo}/node_modules/fflate/esm/index.mjs`).href)
  const code = (await readFile(savePath, 'utf8')).trim()
  const decoded = strFromU8(unzlibSync(Buffer.from(code.slice(4), 'base64url')))
  const original = JSON.parse(decoded)
  const loadStart = performance.now()
  const g = new Game(importSave(code))
  record({ label: 'import-and-construct', ms: performance.now() - loadStart })
  result.save = { sourceHash: sha(code), codeCharacters: code.length, decodedBytes: Buffer.byteLength(decoded), originalSchema: original.schema,
    originalEconomyVersion: original.economyVersion, loadedSchema: g.state.schema, loadedEconomyVersion: g.state.economyVersion,
    ward: g.state.ward, designs: Object.keys(g.state.designs).length, album: g.state.album.length,
    shapes: Object.values(g.state.designs).reduce((n, d) => n + d.doc.shapes.length, 0), queue: g.state.automation.queue }
  const refs = Object.fromEntries(Object.entries(g.state.designs).map(([id, d]) => [id, d.doc.shapes.filter(s => !s.guide && s.prim === 'sub').map(s => `d${s.p.did}`)]))
  const active = new Set(), memo = new Map(); let cycles = 0
  function expand(id) {
    if (active.has(id)) { cycles++; return { depth: 0, leaves: 0 } }
    if (memo.has(id)) return memo.get(id)
    const d = g.state.designs[id]; if (!d) return { depth: 0, leaves: 0 }
    active.add(id); let depth = 0, leaves = 0
    for (const s of d.doc.shapes.filter(s => !s.guide)) {
      if (s.prim === 'sub') { const child = expand(`d${s.p.did}`); depth = Math.max(depth, child.depth + 1); leaves += child.leaves }
      else leaves++
    }
    active.delete(id); const value = { depth, leaves }; memo.set(id, value); return value
  }
  for (const id of Object.keys(refs)) expand(id)
  result.references = { cycles, selfEdges: Object.entries(refs).filter(([id, children]) => children.includes(id)).length,
    maxDepth: Math.max(...[...memo.values()].map(x => x.depth)), maxLeaves: Math.max(...[...memo.values()].map(x => x.leaves)),
    amplifierReferences: Object.fromEntries(g.state.blueprint.nodes.filter(n => n.type === 'sigil').map(n => [n.id, n.design])) }
  const originals = R.primitives.all().map(p => [p, p.geom])
  function counted(label, work, n = 1) {
    const stringify = JSON.stringify; let jsonCalls = 0, outputCharacters = 0, geomCalls = 0
    JSON.stringify = (...args) => { jsonCalls++; const value = stringify(...args); outputCharacters += value?.length ?? 0; return value }
    for (const [p, geom] of originals) p.geom = function(...args) { geomCalls++; return geom.apply(this, args) }
    try { for (let i = 0; i < n; i++) work() }
    finally { JSON.stringify = stringify; for (const [p, geom] of originals) p.geom = geom }
    record({ label, iterations: n, jsonCalls, outputCharacters, geomCalls })
  }
  const queued = g.activeGoal()
  const did = queued?.kind === 'album' && queued.id ? queued.id : g.state.designOrder[0]
  const slot = queued?.kind === 'album' ? queued.slot : 1
  const stage = queued?.kind === 'album' ? queued.stage : 3
  const coldStart = performance.now(); const current = albumCheck(g, did, slot, stage)
  record({ label: 'album-check-cold', ms: performance.now() - coldStart, did, slot, stage })
  const reference = referenceAlbumCheck(g, did, slot, stage)
  assert.deepEqual(current, reference)
  result.equivalenceChecks = 1
  timed('old-album-check-warm', () => referenceAlbumCheck(g, did, slot, stage))
  timed('current-album-check-warm', () => albumCheck(g, did, slot, stage))
  counted('old-album-check-counts', () => referenceAlbumCheck(g, did, slot, stage), 5)
  counted('current-album-check-counts', () => albumCheck(g, did, slot, stage), 5)
  timed('exact-library-identity-pass', () => designIdentities(g.state.designs), 10)
  counted('exact-library-identity-counts', () => designIdentities(g.state.designs))
  if (queued) {
    goalStatus(g, queued)
    timed('current-queued-goal-status-warm', () => goalStatus(g, queued))
    counted('current-queued-goal-status-counts', () => goalStatus(g, queued), 10)
  }
  for (const id of g.state.designOrder) {
    const start = performance.now(); const checked = albumCheck(g, id, slot, stage)
    record({ label: 'first-library-candidate-check', did: id, shapes: g.state.designs[id].doc.shapes.length, ms: performance.now() - start, P: checked?.P })
    assert.deepEqual(checked, referenceAlbumCheck(g, id, slot, stage))
    result.equivalenceChecks++
  }
  for (let i = 0; i < 3; i++) Game.readyGoalChecks.some(check => check(g))
  timed('automatic-review-ready-warm', () => Game.readyGoalChecks.some(check => check(g)))
  counted('automatic-review-ready-counts', () => Game.readyGoalChecks.some(check => check(g)), 10)
  const tickStart = performance.now(); g.tick(.1, .1)
  record({ label: 'first-real-game-tick', ms: performance.now() - tickStart })
  for (let i = 0; i < 5; i++) g.tick(.1, .1)
  // Real automation may retire this goal; never describe these ticks as a sustained queued-goal benchmark.
  timed('real-game-tick-warm-after-automation', () => g.tick(.1, .1), 30)
  counted('real-game-tick-counts-after-automation', () => g.tick(.1, .1), 10)
  result.finalState = { album: g.state.album.length, queue: g.state.automation.queue, playTime: g.state.life.playTime }
  const flowGame = new Game(importSave(code))
  const flowStart = performance.now(); void flowGame.produce
  record({ label: 'fresh-game-production-cold', ms: performance.now() - flowStart })
  timed('fresh-game-production-warm', () => { void flowGame.produce })
  const curveGame = new Game(importSave(code))
  const curveStart = performance.now(); const curveP = curveGame.bestCurveP()
  record({ label: 'fresh-game-best-curve-P-cold', ms: performance.now() - curveStart, P: curveP })
  timed('fresh-game-best-curve-P-warm', () => curveGame.bestCurveP())
  const bundlePath = `${output}/online-index-DWgFIfuX.js`
  const bundle = await readFile(bundlePath, 'utf8')
  const anchors = ['function La(e,t,n)', 'function Ra(e)', 'function cf(e,t,n,r)', 'Ol.set(`album`', 'Symbol(`cyclic library`)', '"d-1":{doc:o.doc}', 'function eg()', 'function rK()', 'function Vv()']
  result.online = { bundle: 'assets/index-DWgFIfuX.js', characters: bundle.length, bytes: Buffer.byteLength(bundle), sha256: sha(bundle),
    anchors: anchors.map(anchor => { const at = bundle.indexOf(anchor); return { anchor, at, snippet: at >= 0 ? bundle.slice(Math.max(0, at - 80), at + 800) : undefined } }) }
  await writeFile(`${output}/results.json`, JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ completed: true, results: `${output}/results.json`, sourceSaveUnchanged: sha((await readFile(savePath, 'utf8')).trim()) === result.save.sourceHash }))
} finally { await server.close() }
