import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
assert.ok(directory && output, 'Usage: node tools/audits/online-archive.mjs <run-directory> <output.json>')
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))
const cli = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8').replace(/\r/g, '').split('### Result\n')[1].split('\n### Ran Playwright code')[0])
const sha = name => createHash('sha256').update(fs.readFileSync(path.join(directory, name))).digest('hex')
const runs = []
for (let sample = 1; sample <= 3; sample++) for (const scene of ['nested', 'pan']) for (const variant of ['baseline', 'candidate']) {
  const name = `final-${variant}-${scene}-${sample}`, summary = read(name + '.json'), raw = cli(name + '.txt')
  assert.ok(summary.settled && !summary.errors.length, `Incomplete pressure run: ${name}`)
  const open = raw.stages.find(s => s.name === 'open').at, idle = raw.stages.find(s => s.name === 'idle').at
  const replies = raw.final.telemetry.workers.flatMap(w => w.replies)
  const complete = replies.filter(r => r.kind === 'done' && r.at < idle && r.stats?.backend === 'webgl2' && r.stats.paths === 3112200).sort((a, b) => a.at - b.at).at(-1)
  if (scene === 'nested') assert.ok(complete, `Missing complete deep frame: ${name}`)
  const overview = replies.filter(r => r.kind === 'presented' && r.stage === 'overview' && r.at >= open).sort((a, b) => a.at - b.at)[0]
  runs.push({ name, scene, variant, sample, settled: true, errors: summary.errors, browser: summary.browser, viewport: summary.viewport,
    firstOverviewMs: overview ? overview.at - open : undefined, paintAtOpen: complete?.stats,
    stages: summary.stages.map(s => ({ name: s.name, wallMs: s.wallMs, ticks: s.ticks, gameSeconds: s.gameSeconds,
      frames: s.frames, longtasks: s.longtasks, hot: s.inclusive.filter(x => x.name.includes('src/')).slice(0, 8) })) })
}
const recompute = read('recompute-final.json'), production = cli('production-final.txt'), lifecycle = cli('lifecycle-final.txt'), visual = cli('visual-final.txt'), validation = read('validation.json')
assert.equal(recompute.modes.length, 2)
assert.ok(recompute.modes.every(m => m.stateEqual && m.eventsEqual), 'Economy replay diverged')
// The raw diagnostic retains every invalidation. Archive identical stack traces
// once with counts so the review artifact does not duplicate megabytes of text.
const recomputeSummary = { ...recompute, modes: recompute.modes.map(mode => ({ ...mode, results: mode.results.map(run => {
  const groups = new Map()
  for (const row of run.invalidations) {
    const key = JSON.stringify(row), previous = groups.get(key)
    if (previous) previous.count++; else groups.set(key, { ...row, count: 1 })
  }
  return { ...run, invalidations: { total: run.invalidations.length, grouped: [...groups.values()] } }
}) })) }
assert.equal(production.length, 2)
assert.ok(production.every(r => r.after.positive && r.after.ready && r.after.ticks > r.before.ticks && !r.after.errors.length), 'Live production failed')
assert.equal(lifecycle.cancelled.designs, 1)
assert.equal(lifecycle.failed.designs, 1)
assert.equal(lifecycle.edited.flag, 1)
assert.equal(lifecycle.edited.workers.filter(w => w.name === 'testCode').length, 2)
assert.ok(lifecycle.resumed.playTime > lifecycle.paused.playTime && lifecycle.resumed.workers.filter(w => w.name === 'online').length === 2, 'Retry failed')
assert.equal(visual.length, 5)
assert.ok(visual.every(r => r.rms <= (r.name === 'deep' ? 2 : .5) && r.mae <= .6 && r.max <= (r.name === 'deep' ? 64 : 20) && r.changedPixels / r.pixels <= .02 && r.inkB), 'Visual regression')
assert.ok(validation.typecheck && validation.build && validation.bundleBudget && !validation.fullSuite.unexpectedFailures.length, 'Validation incomplete')
const candidate = read('candidate-release/source-sha256.json'), baseline = read('baseline/source-sha256.json')
const current = Object.fromEntries(Object.keys(candidate).map(file => [file, createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
assert.deepEqual(current, candidate, 'Timed production sources changed')
const validationSourceSHA256 = Object.fromEntries(['tests/online-preparation.test.ts', 'tests/test-code-preparation.test.ts', 'tests/i18n.test.ts'].map(file => [file,
  createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
const files = [...runs.flatMap(r => [r.name + '.txt', r.name + '.json']), 'recompute-final.json', 'production-final.txt', 'lifecycle-final.txt', 'visual-final.txt', 'environment-final.txt', 'validation.json',
  'focused-release.txt', 'typecheck-release.txt', 'main-build.txt', 'bundle-budget.txt', 'full-suite.txt', 'i18n-final.txt']
const result = { previousRevision: '26364b65', environment: cli('environment-final.txt'), timedBuildSourceSHA256: { baseline, candidate }, normalizedSourceSHA256: current, validationSourceSHA256,
  timingNote: 'Three sequential alternating baseline/candidate runs per scene on one local machine, full App and live economy. No builds or tests ran during the timing matrix. The fixed-time diagnostic is in-process and is not a browser frame benchmark. All candidate timings and native checks use the same frozen production sources.',
  rawSHA256: Object.fromEntries(files.map(file => [file, sha(file)])), runs, recompute: recomputeSummary, production, lifecycle, visual, validation }
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ scene: r.scene, variant: r.variant, sample: r.sample, stages: r.stages.map(s => ({ name: s.name, wallMs: s.wallMs, p95: s.frames.p95, maxTask: s.longtasks.max })) })), null, 2))
