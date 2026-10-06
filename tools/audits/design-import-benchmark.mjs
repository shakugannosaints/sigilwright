// node tools/audits/design-import-benchmark.mjs <share-code.txt> <output-dir> [baseline.json]
// No tick, save writes or source mutation. Keep the input outside the repository.
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'

const [inputFile, outputDir, baselineFile] = process.argv.slice(2)
if (!inputFile || !outputDir) throw new Error('Expected share-code.txt and output directory')
const out = resolve(outputDir), root = process.cwd(), sha = value => createHash('sha256').update(value).digest('hex')
mkdirSync(out, { recursive: true })
const server = await createServer({ root, configFile: false, cacheDir: join(out, 'vite'), appType: 'custom',
  server: { middlewareMode: true, ws: false, hmr: false, watch: null } })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { packPreview } = await server.ssrLoadModule('/src/ui/studio/preview.ts')
  const input = readFileSync(inputFile, 'utf8'), bundle = importDesignPackage(input.trim())
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.life.precisionBest = .02; g.invalidate()
  const id = g.importDesignBundle(bundle).roots[0], doc = g.state.designs[id].doc
  if (!doc) throw new Error('Expected at least one root design')
  const timed = (name, run) => {
    const start = performance.now(), value = run(), ms = performance.now() - start
    console.log(JSON.stringify({ name, ms })); return { value, ms }
  }
  const curve = timed('cold-curveQuality', () => g.curveQuality(doc))
  const analysis = timed('analysisFor-after-curve', () => g.analysisFor(id))
  // packPreview removes callback-bearing ctx; retain all other fields, Maps,
  // Sets and point-buffer contents in their exact production order.
  const canonical = JSON.stringify(packPreview(0, analysis.value), (_, value) => value instanceof Map ? { map: [...value] }
    : value instanceof Set ? { set: [...value] } : ArrayBuffer.isView(value) ? Array.from(value) : value)
  const result = { parentHEAD: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    inputSHA256: sha(input), curveMs: curve.ms, curve: curve.value, analysisMs: analysis.ms,
    analysisSHA256: sha(canonical), points: analysis.value.features.points.length, cores: analysis.value.cores.length, total: analysis.value.total }
  if (baselineFile) {
    const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'))
    result.equivalent = baseline.inputSHA256 === result.inputSHA256 && baseline.analysisSHA256 === result.analysisSHA256
      && JSON.stringify(baseline.curve) === JSON.stringify(result.curve)
    if (!result.equivalent) process.exitCode = 2
  }
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result))
} finally { await server.close() }
