/** Bounded component timings; the browser audit separately measures live UI stalls. */
import { createServer } from 'vite'
import fs from 'node:fs'
import { Session } from 'node:inspector'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'

const output = process.argv[2]
if (!output) throw new Error('Usage: node tools/audits/pipeline-cpu.mjs <output.json>')
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
const session = new Session()
const send = (method, params = {}) => new Promise((resolve, reject) => session.post(method, params, (e, result) => e ? reject(e) : resolve(result)))
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { stressDrawing } = await server.ssrLoadModule('/tests/fixtures/pipeline-stress-cases.ts')
  const { buildFeatures } = await server.ssrLoadModule('/src/core/sigil/features.ts')
  const { packPreview, unpackPreview } = await server.ssrLoadModule('/src/ui/studio/preview.ts')
  const { buildSnapIndex, snapPoint } = await server.ssrLoadModule('/src/ui/studio/snap.ts')
  const { studioGeometries, studioPaintPlan } = await server.ssrLoadModule('/src/ui/sigil/StudioPaint.tsx')
  const { importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { findResonance } = await server.ssrLoadModule('/src/core/sigil/resonance.ts')
  const g = new Game(); executeTestCode(g, 'whosyourdaddy')
  const pan = importDesignPackage(fs.readFileSync('tests/fixtures/player-pan.swdp.txt', 'utf8').trim()).designs
  const panDoc = Object.values(pan)[0].doc
  const cases = [['segments', 240], ['circles', 144], ['curves', 24], ['paint', 144], ['pan', 295]]
  const result = { runtime: { node: process.version, cpu: cpus()[0].model, logicalCpus: cpus().length }, context: { capacity: g.ctx().capacity, precision: g.ctx().precision }, cases: [] }
  session.connect(); await send('Profiler.enable')
  for (const [kind, count] of cases) {
    const doc = kind === 'pan' ? panDoc : stressDrawing(kind, count), times = []
    const timed = (stage, work) => { const start = performance.now(), value = work(); times.push({ stage, ms: +(performance.now() - start).toFixed(2) }); return value }
    await send('Profiler.start')
    const f = timed('features', () => buildFeatures(doc, g.ctx()))
    const a = timed('analysis', () => g.analyzeDoc(doc))
    timed('economy', () => g.economicForDoc(doc))
    const packed = timed('pack', () => packPreview(1, a))
    timed('unpack', () => unpackPreview(structuredClone(packed)))
    const index = timed('snap-index', () => buildSnapIndex(doc))
    timed('snap-20', () => { for (let i = 0; i < 20; i++) snapPoint({ x: .01 + i * .002, y: .01 }, index, { radius: .03, angles: [] }) })
    const geoms = timed('drawing-geometry', () => studioGeometries(doc.shapes, new WeakMap()))
    timed('drawing-plan', () => studioPaintPlan(geoms, a, { from: 1.1, span: .55 }, { gold: '#e8c47a', ley: '#88cabc', fire: '#e87d67', earth: '#bfa27a' }))
    timed('hints', () => findResonance(doc, g.ctx(), a, { namedFound: id => g.namedDiscovered(id), namedReady: id => g.namedReady(id) }))
    const profile = (await send('Profiler.stop')).profile, nodes = new Map(profile.nodes.map(n => [n.id, n])), hot = new Map()
    for (let i = 0; i < (profile.samples?.length ?? 0); i++) {
      const f = nodes.get(profile.samples[i]).callFrame, key = `${f.functionName} ${f.url.split('/').at(-1)}:${f.lineNumber + 1}`
      hot.set(key, (hot.get(key) ?? 0) + (profile.timeDeltas[i] ?? 1000) / 1000)
    }
    const numeric = { total: a.total, output: a.output, load: a.load, cores: a.cores, lines: a.lines, named: a.named }
    const row = { kind, count, active: f.active.length, points: a.features.points.length, cores: a.cores.length, quality: a.total,
      numericSHA256: createHash('sha256').update(JSON.stringify(numeric)).digest('hex'), times, hot: [...hot].sort((a, b) => b[1] - a[1]).slice(0, 20) }
    result.cases.push(row); console.log(JSON.stringify({ kind, times }))
  }
  fs.writeFileSync(output, JSON.stringify(result, null, 2))
} finally { session.disconnect(); await server.close() }
