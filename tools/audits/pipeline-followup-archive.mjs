import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
if (!directory || !output) throw new Error('Usage: node tools/audits/pipeline-followup-archive.mjs <run-directory> <output.json>')
const read = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'))
const cli = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8').replace(/\r/g, '').split('### Result')[1].split('### Ran Playwright code')[0])
const compact = r => ({ kind: r.kind, count: r.count, settled: r.settled, browser: r.browser, viewport: r.viewport, opened: r.opened, errors: r.errors,
  stages: r.stages.map(s => ({ name: s.name, wallMs: s.wallMs, ticks: s.ticks, gameSeconds: s.gameSeconds, longtasks: s.longtasks,
    frames: s.frames, hot: s.inclusive.filter(x => x.name.includes('src/')).slice(0, 6) })),
  workers: r.background.map(w => ({ role: w.role, posts: w.posts, solve: w.solve, paints: w.paints })) })
const initial = JSON.parse(fs.readFileSync('docs/reviews/2026-10-18/pipeline-stress/measurements.json', 'utf8'))
const final = ['segments-900', 'nested-0', 'pan-0'].map(name => compact(read(`final-${name}.json`)))
if (final.some(row => !row.settled || row.errors.length)) throw new Error('The final scene matrix is incomplete')
const presentation = cli('presentation-final.txt'), painterParity = cli('painter-parity-final.txt'), nativeOracle = cli('cancellation-final.txt')
if (presentation.rows.length !== 10 || !presentation.allWorkersStopped || presentation.disposalAcknowledged !== 1 || presentation.rows.some(row => row.changedBytes)
  || !presentation.rows.find(row => row.stage === 'replace-partial-frame')?.cancelledPartialFrame) throw new Error('Presentation verification is incomplete')
if (painterParity.length !== 6 || painterParity.some(row => row.changedBytes !== 0 || row.directChangedBytes !== 0)) throw new Error('Native pixel oracle failed')
if (!nativeOracle.equal || !nativeOracle.ready || nativeOracle.errors.length) throw new Error('Native numeric oracle failed')
const recovery = cli('worker-failure-final.txt'), production = cli('production-final.txt')
if (recovery.length !== 2 || recovery.some(row => row.failed.foregroundSolves !== 0 || row.failed.ready || !row.recovered.ready))
  throw new Error('Worker failure recovery is incomplete')
if (production.length !== 2 || production.some(row => !row.after.positive || row.after.errors.length || row.after.ticks <= row.before.ticks))
  throw new Error('Native production verification is incomplete')
const sources = ['src/core/steps.ts', 'src/core/geometry/polygons.ts', 'src/core/geometry/entities.ts', 'src/core/sigil/analyze.ts', 'src/core/sigil/defs.ts',
  'src/core/sigil/resonance.ts', 'src/core/economy/game.ts', 'src/content/rules/chapter2.ts', 'src/ui/sigil/TiledNested.tsx', 'src/ui/sigil/nested.worker.ts',
  'src/ui/sigil/tile-client.ts', 'src/ui/sigil/tile-plan.ts', 'src/ui/sigil/economicPreview.ts', 'src/ui/studio/Studio.tsx', 'src/ui/studio/analysis.worker.ts',
  'src/ui/studio/hints.worker.ts', 'src/ui/studio/economy.worker.ts', 'src/ui/studio/preview.ts', 'src/ui/studio/usePreview.ts',
  'src/ui/studio/economicPreviewClient.ts', 'src/ui/studio/economicPreviewEngine.ts', 'tests/fixtures/pipeline-stress.tsx', 'tests/fixtures/tiled-repaint.tsx']
const normalizedSourceSHA256 = Object.fromEntries(sources.map(file => [file, createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
const result = {
  baselineRevision: '860443ba', timingNote: 'One local live-progression run per scene, not a fixed-state hardware benchmark. Node samples and CDP diagnostic profiles are not frame-time benchmarks.',
  environment: initial.environment, runtime: initial.cpuComponents.runtime, normalizedSourceSHA256,
  baseline: [initial.candidate.find(x => x.kind === 'segments' && x.count === 900), compact(read('baseline-nested.json')), initial.candidate.find(x => x.kind === 'pan')],
  final,
  diagnostic: { directOnly: compact(read('candidate-nested.json')), cameraQuiet: compact(read('candidate-2-nested.json')),
    beforeComparisonRetention: compact(read('candidate-3-segments-900.json')),
    comparisonRetentionOnly: compact(read('accepted-segments-900.json')),
    localPolygonCPU: read('profile-900.json').summary,
    computeWorkerSample: read('economy-profile-2.json').stages.map(s => ({ name: s.name, self: s.self, inclusive: s.inclusive })) },
  nativeOracle,
  nativeOracleNote: 'Final local strict geometry versus a cold 860443ba compiled Worker using exactly the captured snapshot and final draft. Comparison retention and cooperative loose hints are included.',
  presentation, painterParity,
  workerFailureRecovery: recovery, production,
  softwareRasterProbe: cli('software-pixels.txt'),
  validation: read('validation.json'),
}
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(final.map(r => ({ kind: r.kind, settled: r.settled, stages: r.stages.map(s => ({ name: s.name, wallMs: s.wallMs, longtaskMax: s.longtasks.max, frameP95: s.frames.p95 })) })), null, 2))
