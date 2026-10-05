/** Bounded CPU audit, never a campaign simulation.
 * node tools/audits/subarray-performance.mjs OUTPUT [--depth=4] [--refs=96]
 *   [--kind=fire|aether|cycle] [--deadline-ms=30000] [--profile-ms=10000]
 *   [--root-only] [--keep-library] [--baseline=GIT_COMMIT] [--diagnostics]
 * Uses a real archived v5 state and the public editable samples. A child process
 * owns each run, so an expensive geometry call cannot prevent its deadline.
 */
import { spawnSync, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { resolve, join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'
import { createServer } from 'vite'

const args = process.argv.slice(2), out = resolve(args[0])
const option = (key, fallback) => args.find(v => v.startsWith(`--${key}=`))?.slice(key.length + 3) ?? fallback
const depth = Number(option('depth', 4)), refs = Number(option('refs', 96)), kind = option('kind', 'fire')
const deadline = Number(option('deadline-ms', 30000)), profileMs = Number(option('profile-ms', 10000))
const baseline = option('baseline', ''), rootOnly = args.includes('--root-only'), keepLibrary = args.includes('--keep-library')
const input = 'docs/reviews/2026-10-05/subarray-route-v5/dense-partial/first-unity-funding.txt.gz'
const paths = ['src/core/sigil/symmetry-geometry.ts', 'src/core/economy/game.ts']
const sourceText = path => baseline ? execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' }) : readFileSync(path, 'utf8')
mkdirSync(out, { recursive: true })
if (!args.includes('--child')) {
  const child = spawnSync(process.execPath, [import.meta.filename, ...args, '--child'], { timeout: deadline, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  writeFileSync(join(out, 'run.log'), (child.stdout ?? '') + (child.stderr ?? ''))
  const result = { source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), baseline, rootOnly, keepLibrary, depth, refs, kind,
    runtime: { node: process.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model },
    input: { path: input, sha256: createHash('sha256').update(readFileSync(input)).digest('hex') },
    sourceSHA256: Object.fromEntries(paths.map(path => [path, createHash('sha256').update(sourceText(path)).digest('hex')])),
    deadline, completed: child.status === 0, status: child.status, signal: child.signal, error: child.error?.message }
  writeFileSync(join(out, 'run.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result)); if (args.includes('--verbose')) console.log(child.stdout ?? ''); if (child.stderr) console.error(child.stderr)
  process.exitCode = child.status === 0 ? 0 : 1
} else {
  const probes = new WeakMap(), calls = []
  globalThis.subMatchProbe = (a, b, angle, mirror, hit) => {
    let row = probes.get(a)
    if (!row) { row = { order: a.order, shapes: a.shapes.map(s => s.prim), calls: 0, misses: 0, angles: new Set() }; probes.set(a, row); calls.push(row) }
    row.calls++; if (!hit) row.misses++; row.angles.add(`${mirror}:${angle}`)
    if (calls.reduce((s, r) => s + r.calls, 0) % 100000 === 0) {
      writeFileSync(join(out, 'matches.json'), JSON.stringify(calls.map(r => ({ ...r, angles: r.angles.size })), null, 2))
    }
  }
  const plugins = [{ name: 'sub-performance-sources', enforce: 'pre', transform(code, id) {
    const path = paths.find(path => id.replaceAll('\\', '/').endsWith(`/${path}`))
    if (!path) return
    if (baseline) code = sourceText(path)
    if (args.includes('--diagnostics') && path.endsWith('symmetry-geometry.ts'))
      code = code.replace('const cached = memo.get(key)', 'const cached = memo.get(key); globalThis.subMatchProbe(a, b, angle, mirror, cached !== undefined)')
    return code
  } }]
  const server = await createServer({ configFile: false, plugins, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
  let profiler
  try {
    await server.ssrLoadModule('/src/content/index.ts')
    const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
    const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
    const { createSubarraySample } = await server.ssrLoadModule('/src/content/economy/subarray-samples.ts')
    const s = deserialize(gunzipSync(readFileSync(input)).toString())
    s.research = [...new Set([...s.research.filter(id => !['r.sub.depth3', 'r.sub.cycle'].includes(id)),
      ...(depth >= 3 ? ['r.sub.depth3'] : []), ...(depth >= 4 ? ['r.sub.cycle'] : [])])]
    s.flags['legacy.subDepth'] = depth
    if (!keepLibrary) { s.designs = {}; s.designOrder = [] }
    s.blueprint = { nodes: [], links: [] }
    const g = new Game(s), times = [], rootStart = performance.now()
    const record = (phase, action) => {
      console.log(JSON.stringify({ start: phase, at: performance.now() - rootStart }))
      const t = performance.now(), value = action()
      const row = { phase, ms: performance.now() - t }; times.push(row); console.log(JSON.stringify(row)); return value
    }
    const analyze = g.analysisFor.bind(g), create = g.createDesign.bind(g)
    g.createDesign = (...a) => record(`create:${a[0]}`, () => create(...a))
    g.analysisFor = id => record(`analyze:${id}`, () => analyze(id))
    profiler = new Worker(`
      const { parentPort, workerData } = require('node:worker_threads');
      const { Session } = require('node:inspector'); const fs = require('node:fs');
      const session = new Session(); session.connectToMainThread();
      const post = method => new Promise((resolve,reject) => session.post(method, (e,r) => e ? reject(e) : resolve(r)));
      let stopped = false, timer; const keepAlive = setInterval(() => {}, 1000);
      const stop = async () => { if (stopped) return; stopped = true; clearTimeout(timer); clearInterval(keepAlive);
        const { profile } = await post('Profiler.stop'); fs.writeFileSync(workerData.path, JSON.stringify(profile));
        session.disconnect(); parentPort.postMessage('stopped'); parentPort.close(); };
      (async () => { await post('Profiler.enable'); await post('Profiler.start');
        timer = setTimeout(stop, workerData.ms); parentPort.on('message', stop); parentPort.postMessage('ready'); })();
    `, { eval: true, workerData: { path: join(out, 'cpu.cpuprofile'), ms: profileMs } })
    await new Promise((resolve, reject) => { profiler.once('message', resolve); profiler.once('error', reject) })
    const made = record('samples', () => createSubarraySample(g, kind, refs))
    if (!made.length) throw new Error('Requested sample was not unlocked; no benchmark was performed')
    const results = []
    for (const id of rootOnly ? made.slice(-1) : made) {
      const a = record(`cold-production:${id}`, () => g.productionShape(id))
      record(`warm-production:${id}`, () => g.productionShape(id))
      results.push({ id, name: s.designs[id].name, quality: a.quality, kind: a.kind, economy: a.economy,
        geometry: g.analysisFor(id).symmetry, active: g.analysisFor(id).features.active.map(s => s.id) })
    }
    writeFileSync(join(out, 'result.json'), JSON.stringify({ depth, refs, kind, rootOnly, keepLibrary, librarySize: s.designOrder.length,
      economicDepth: g.economicSubDepth(), geometricDepth: g.stats.get('sub.depth'),
      elapsedMs: performance.now() - rootStart, memory: process.memoryUsage(), times, results }, null, 2) + '\n')
  } finally {
    if (profiler) { profiler.postMessage('stop'); await new Promise(resolve => profiler.once('exit', resolve)) }
    await server.close()
  }
}
