import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
if (!directory || !output) throw new Error('Usage: node tools/audits/gpu-archive.mjs <run-directory> <output.json>')
const read = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'))
const cli = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8').replace(/\r/g, '').split('### Result')[1].split('### Ran Playwright code')[0])
const round = n => +n.toFixed(2)
const names = ['final-canvas-deep', 'final-gpu-deep-1', 'final-gpu-deep-2', 'final-gpu-deep-3', 'final-gpu-pan']
const runs = names.map(name => {
  const summary = read(`${name}.json`), raw = cli(`${name}.txt`), opened = raw.stages.find(s => s.name === 'open'), idle = raw.stages.find(s => s.name === 'idle')
  const drawingWorkers = raw.final.telemetry.workers.filter(w => w.replies.some(r => r.stats?.paths > 10000))
  const presented = drawingWorkers.flatMap(w => w.replies.filter(r => r.kind === 'presented')).sort((a, b) => a.at - b.at)
  const completed = drawingWorkers.flatMap(w => w.replies.filter(r => r.kind === 'done' && r.stats)).sort((a, b) => a.at - b.at)
  const paintAtOpen = completed.filter(r => r.at < idle.at).at(-1)?.stats
  if (!summary.settled || summary.errors.length) throw new Error(`Unsettled pressure run: ${name}`)
  if (name.includes('deep') && (!paintAtOpen || (name.includes('gpu') && (paintAtOpen.backend !== 'webgl2' || paintAtOpen.paths !== 3112200)))) throw new Error(`Missing complete deep frame: ${name}`)
  return { name, kind: summary.kind, browser: summary.browser, viewport: summary.viewport, settled: summary.settled, errors: summary.errors,
    firstContentAfterOpenMs: presented.length ? round(presented[0].at - opened.at) : undefined,
    firstCompleteAfterOpenMs: presented.find(r => r.stage === 'complete') ? round(presented.find(r => r.stage === 'complete').at - opened.at) : undefined,
    paintAtOpen, stages: summary.stages.map(s => ({ name: s.name, wallMs: s.wallMs, ticks: s.ticks, gameSeconds: s.gameSeconds, frames: s.frames, longtasks: s.longtasks,
      hot: s.inclusive.filter(x => x.name.includes('src/')).slice(0, 6) })) }
})
const visual = cli('visual-final.txt'), lifecycle = cli('lifecycle-final.txt'), budget = cli('budget-native-final.txt'), canvasRepeat = cli('canvas-repeat-final.txt')
if (visual.length !== 5 || visual.some(r => r.gpuStats.backend !== (r.name === 'degenerate-fallback' ? 'canvas' : 'webgl2') || !r.inkB
  || r.rms > (r.name === 'deep' ? 2 : .5) || r.mae > .6 || r.max > (r.name === 'deep' ? 64 : 20) || r.changedPixels / r.pixels > .02 || Math.abs(r.inkA - r.inkB) / r.inkA > .01)) throw new Error('Visual comparison failed')
if (!lifecycle.cancelled || lifecycle.firstPresented !== 1 || lifecycle.changedBytes || lifecycle.warm.backend !== 'cache' || lifecycle.warm.paths || lifecycle.workers
  || lifecycle.invalidated.backend !== 'webgl2') throw new Error('GPU lifecycle validation failed')
if (budget.stats.backend !== 'webgl2' || budget.stats.paths !== 32 || budget.stats.drawCalls < 6) throw new Error('Pixel work budget was not exercised')
const failures = ['unavailable', 'lost'].map(mode => cli(`${mode}-final.txt`))
for (const failure of failures) {
  const rows = failure.mode === 'lost' ? failure.rows.filter(r => r.name === 'deep') : failure.rows
  if (!rows.length || rows.some(r => r.gpuStats.backend !== 'canvas' || r.mae > .001 || r.rms > .05 || r.max > 8 || r.changedPixels)) throw new Error('GPU fallback validation failed')
  if (!rows.some(r => r.gpuStats.fallbackReason?.includes(failure.mode === 'lost' ? 'context lost' : 'WebGL2 unavailable'))) throw new Error('GPU failure injection was not exercised')
}
if (canvasRepeat.length !== 5 || canvasRepeat.some(r => r.gpuStats.backend !== 'canvas' || r.mae > .001 || r.rms > .05 || r.max > 8 || r.changedPixels)) throw new Error('Canvas repeatability control failed')
const presentation = cli('presentation-final.txt'), production = cli('production-final.txt')
if (presentation.rows.length !== 10 || presentation.rows.some(r => r.changedBytes) || !presentation.allWorkersStopped || !presentation.allBuffersReleased
  || presentation.disposalAcknowledged !== 1 || !presentation.rows.find(r => r.stage === 'replace-partial-frame')?.cancelledPartialFrame) throw new Error('Canvas presentation regression')
if (production.length !== 2 || production.some(r => !r.after.positive || !r.after.ready || r.after.ticks <= r.before.ticks || r.after.errors.length)) throw new Error('Native production regression')
const validation = read('validation.json')
if (!validation.typecheck || !validation.build || !validation.bundleBudget || validation.fullSuite.unexpectedFailures.length) throw new Error('Validation incomplete')
const sources = ['src/ui/sigil/gpu-painter.ts', 'src/ui/sigil/gpu-path.ts', 'src/ui/sigil/tile-cache.ts', 'src/ui/sigil/nested.worker.ts', 'src/ui/sigil/tile-client.ts',
  'src/ui/sigil/tile-plan.ts', 'src/ui/sigil/render.tsx', 'src/ui/sigil/TiledNested.tsx', 'tests/fixtures/gpu-compare.ts', 'tests/fixtures/pipeline-stress.tsx',
  'tests/fixtures/tiled-repaint.tsx', 'tests/gpu-path.test.ts', 'tests/tile-cache.test.ts', 'tests/nested-scene-cache.test.ts']
const hash = data => createHash('sha256').update(data).digest('hex')
const result = { previousRevision: 'dbc628b7', baseline: 'Forced Canvas renderer in the same final build', environment: cli('environment-final.txt'),
  timingNote: 'Sequential production-mode complete App runs with live progression on one local machine. Canvas is forced in the same final build; GPU is automatic. Stage durations include scripted interaction and waits. Worker raster time, first overview, first full frame, and App readiness are separate measurements.',
  normalizedSourceSHA256: Object.fromEntries(sources.map(file => [file, hash(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))])),
  timingSourceSHA256: read('timing-source.json'),
  runs, visual, canvasRepeat, lifecycle, pixelBudget: budget, failures, presentation, production, validation,
  rawSHA256: Object.fromEntries(names.map(name => [`${name}.txt`, hash(fs.readFileSync(path.join(directory, `${name}.txt`)))])),
}
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ name: r.name, firstContentMs: r.firstContentAfterOpenMs, paint: r.paintAtOpen,
  stages: r.stages.map(s => ({ name: s.name, wallMs: s.wallMs, p95: s.frames.p95, maxTask: s.longtasks.max })) })), null, 2))
