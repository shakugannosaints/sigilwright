import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
if (!directory || !output) throw new Error('Usage: node tools/audits/scheduling-archive.mjs <run-directory> <output.json>')
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))
const cli = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8').replace(/\r/g, '').split('### Result')[1].split('### Ran Playwright code')[0])
const sha = name => createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')
const runs = []
for (const scene of ['nested', 'pan']) for (let i = 1; i <= 3; i++) for (const variant of ['baseline', 'candidate']) {
  const name = `verified-${variant}-${scene}-${i}`, summary = read(name + '.json'), raw = cli(name + '.txt')
  if (!summary.settled || summary.errors.length) throw new Error(`Pressure scene incomplete: ${name}`)
  const idle = raw.stages.find(s => s.name === 'idle').at, open = raw.stages.find(s => s.name === 'open').at
  const replies = raw.final.telemetry.workers.flatMap(w => w.replies)
  const completed = replies.filter(r => r.kind === 'done' && r.at < idle && r.stats?.backend === 'webgl2' && r.stats.paths === 3112200).sort((a, b) => a.at - b.at).at(-1)
  if (scene === 'nested' && !completed) throw new Error(`Missing complete GPU frame: ${name}`)
  const first = replies.filter(r => r.kind === 'presented' && r.stage === 'overview' && r.at >= open).sort((a, b) => a.at - b.at)[0]
  runs.push({ name, scene, variant, sample: i, settled: summary.settled, errors: summary.errors, browser: summary.browser, viewport: summary.viewport,
    firstOverviewMs: first ? first.at - open : undefined, paintAtOpen: completed?.stats,
    stages: summary.stages.map(s => ({ name: s.name, wallMs: s.wallMs, ticks: s.ticks, gameSeconds: s.gameSeconds, frames: s.frames, longtasks: s.longtasks,
      hot: s.inclusive.filter(x => x.name.includes('src/')).slice(0, 8) })) })
}
const cpu = []
for (let i = 1; i <= 3; i++) {
  const baseline = read(`verified-cpu-baseline-${i}.json`), candidate = read(`verified-cpu-candidate-${i}.json`)
  if (baseline.inputSHA256 !== candidate.inputSHA256 || candidate.modes.some((mode, j) => mode.stateSHA256 !== baseline.modes[j].stateSHA256
    || mode.eventsSHA256 !== baseline.modes[j].eventsSHA256 || !mode.positiveMana)) throw new Error('Fixed-state replay changed economic results')
  cpu.push({ sample: i, baseline, candidate })
}
const visual = cli('visual-final.txt'), lifecycle = cli('lifecycle-final.txt'), budget = cli('budget-final.txt'), inflight = cli('inflight-final.txt')
if (visual.length !== 5 || visual.some(r => r.rms > (r.name === 'deep' ? 2 : .5) || r.max > (r.name === 'deep' ? 64 : 20)
  || r.mae > .6 || r.changedPixels / r.pixels > .02 || !r.inkB)) throw new Error('Native visual comparison failed')
if (!lifecycle.cancelled || lifecycle.changedBytes || lifecycle.warm.backend !== 'cache' || lifecycle.warm.frameWaits || lifecycle.warm.taskWaits || lifecycle.warm.batchWaitMs || lifecycle.warm.batchSubmitMs || lifecycle.invalidated.backend !== 'webgl2' || lifecycle.workers) throw new Error('Frame cache/cancellation failed')
if (budget.stats.backend !== 'webgl2' || budget.stats.paths !== 32 || budget.stats.drawCalls < 6) throw new Error('GPU pixel-work budget failed')
if (!inflight.cancellations.every(Boolean) || inflight.resources.maxSyncs !== 1 || inflight.resources.maxQueries > 1 || inflight.resources.syncs || inflight.resources.queries || inflight.workers) throw new Error('GPU queue/resource bound failed')
const failures = ['unavailable', 'lost', 'notimer'].map(mode => cli(mode + '-final.txt'))
for (const failure of failures) {
  const rows = failure.mode === 'unavailable' ? failure.rows : failure.rows.filter(r => r.name === 'deep')
  if (!rows.length) throw new Error('GPU failure injection missing')
  if (failure.mode === 'notimer') {
    if (rows.some(r => r.gpuStats.backend !== 'webgl2' || r.gpuStats.gpuMs !== undefined || r.gpuStats.frameWaits < r.gpuStats.drawCalls || r.rms > 2)) throw new Error('Missing-timer pacing failed')
  } else {
    if (rows.some(r => r.gpuStats.backend !== 'canvas' || r.mae > .001 || r.rms > .05 || r.max > 8 || r.changedPixels)) throw new Error('Canvas fallback failed')
    if (!rows.some(r => r.gpuStats.fallbackReason?.includes(failure.mode === 'lost' ? 'context lost' : 'WebGL2 unavailable'))) throw new Error('GPU failure injection was not exercised')
  }
}
const presentation = cli('presentation-final.txt'), production = cli('production-final.txt'), validation = read('validation.json')
if (presentation.rows.length !== 10 || presentation.rows.some(r => r.changedBytes) || !presentation.allWorkersStopped || !presentation.allBuffersReleased || presentation.disposalAcknowledged !== 1 || !presentation.rows.find(r => r.stage === 'replace-partial-frame')?.cancelledPartialFrame) throw new Error('Canvas presentation regression')
if (production.length !== 2 || production.some(r => !r.after.positive || !r.after.ready || r.after.ticks <= r.before.ticks || r.after.errors.length)) throw new Error('Production regression')
if (!validation.typecheck || !validation.build || !validation.bundleBudget || validation.fullSuite.unexpectedFailures.length) throw new Error('Validation incomplete')
const files = ['src/core/economy/cost.ts', 'src/core/economy/game.ts', 'src/ui/sigil/gpu-painter.ts', 'src/ui/sigil/gpu-schedule.ts', 'src/ui/sigil/tile-plan.ts', 'src/ui/sigil/nested.worker.ts',
  'tests/automation-wake.test.ts', 'tests/bulk-quote.test.ts', 'tests/gpu-schedule.test.ts', 'tests/fixtures/gpu-compare.ts']
const hashes = Object.fromEntries(files.map(file => [file, createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
const timedCandidate = read('candidate-final/source-sha256.json'), finalCandidate = read('candidate-validation/source-sha256.json')
for (const file of ['src/core/economy/cost.ts', 'src/core/economy/game.ts', 'src/ui/sigil/gpu-painter.ts', 'src/ui/sigil/gpu-schedule.ts', 'src/ui/sigil/tile-plan.ts']) {
  if (hashes[file] !== timedCandidate[file] || hashes[file] !== finalCandidate[file]) throw new Error(`Timed implementation changed: ${file}`)
}
if (hashes['src/ui/sigil/nested.worker.ts'] !== finalCandidate['src/ui/sigil/nested.worker.ts']) throw new Error('Final Worker source changed')
const rawFiles = [...runs.flatMap(r => [r.name + '.txt', r.name + '.json']), ...cpu.flatMap(r => [`verified-cpu-baseline-${r.sample}.json`, `verified-cpu-candidate-${r.sample}.json`]),
  'visual-final.txt', 'lifecycle-final.txt', 'budget-final.txt', 'inflight-final.txt', 'unavailable-final.txt', 'lost-final.txt', 'notimer-final.txt',
  'presentation-final.txt', 'production-final.txt', 'environment-final.txt', 'validation.json']
const result = { previousRevision: '6c23bf57', environment: cli('environment-final.txt'), normalizedSourceSHA256: hashes,
  timedBuildSourceSHA256: { baseline: read('baseline/source-sha256.json'), candidate: timedCandidate },
  nativeValidationSourceSHA256: finalCandidate,
  nativeValidationBuilds: { visual: 'candidate-final', budget: 'candidate-final', presentation: 'candidate-final', production: 'candidate-final',
    lifecycle: 'candidate-validation', inflight: 'candidate-validation', unavailable: 'candidate-validation', lost: 'candidate-validation', notimer: 'candidate-validation' },
  finalCodeNote: 'After the isolated timing matrix, cache-hit telemetry alone was corrected to reset batch wait/submit and frame/task counters to zero. The timed quote, automation and GPU drawing/scheduling sources remain identical. The rebuilt lifecycle/fault checks validate that final Worker.',
  rawSHA256: Object.fromEntries(rawFiles.map(name => [name, sha(name)])),
  timingNote: 'Sequential alternating baseline/candidate full App runs on one local machine with live progression. Baseline has the same new batch telemetry. CPU replays are separate deterministic Node processes; they are not browser-frame benchmarks. Changes are bundled, so overall timings do not isolate each change.',
  runs, cpu, visual, lifecycle, budget, inflight, failures, presentation, production, validation }
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ name: r.name, paintMs: r.paintAtOpen?.ms, stages: r.stages.map(s => ({ name: s.name, wall: s.wallMs, frameP95: s.frames.p95, maxTask: s.longtasks.max })) })), null, 2))
