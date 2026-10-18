import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
assert.ok(directory && output, 'Usage: node tools/audits/hover-archive.mjs <run-directory> <output.json>')
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))
const cli = name => {
  const raw = fs.readFileSync(path.join(directory, name), 'utf8').replace(/\r/g, '')
  return JSON.parse(raw.split('### Result\n')[1].split('\n### Ran Playwright code')[0])
}
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const runs = [], files = []
for (let trial = 1; trial <= 3; trial++) for (const scene of ['nested', 'pan']) for (const variant of ['baseline', 'candidate']) {
  const name = `accepted-${variant}-${scene}-${trial}.txt`, run = cli(name)
  assert.ok(run.unchanged && !run.profiler && !run.diagnosticOnly && !run.isolation && !run.errors.length && run.kind === scene, `Incomplete run: ${name}`)
  assert.deepEqual(run.viewport, { width: 1600, height: 1000 })
  const hover = run.stages.find(s => s.name === 'hover')
  assert.equal(hover.inputs, 96)
  assert.ok(hover.ticks > 0 && hover.gameSeconds > 0 && hover.frames.count >= 80, `Missing live frames: ${name}`)
  assert.ok(run.stages.every(s => s.analyzeDoc === 0), `Hover triggered main-thread analysis: ${name}`)
  if (scene === 'nested') assert.ok(run.originalPainting.some(s => s['data-paint-paths'] === '3112200' && s['data-paint-backend'] === 'webgl2'))
  runs.push({ trial, scene, variant, ...run }); files.push(name)
}
for (let trial = 1; trial <= 3; trial++) for (const scene of ['nested', 'pan']) {
  const pair = ['baseline', 'candidate'].map(variant => runs.find(r => r.trial === trial && r.scene === scene && r.variant === variant))
  assert.deepEqual(pair[0].view, pair[1].view)
  assert.equal(pair[0].stages[1].hoverChanges, pair[1].stages[1].hoverChanges, `Different hover coverage: ${scene}/${trial}`)
}
const baseline = read('baseline/source-sha256.json'), candidate = read('candidate/source-sha256.json')
for (const [file, hash] of Object.entries(candidate)) {
  assert.equal(createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex'), hash, `Timed source changed: ${file}`)
  if (!['src/ui/studio/Studio.tsx', 'src/ui/studio/paint.css'].includes(file)) assert.equal(baseline[file], hash, `Unrelated source changed: ${file}`)
}
const layout = ['baseline', 'candidate'].map(variant => cli(`layout-${variant}.txt`))
assert.ok(layout.every(r => r.nativeButtons && !r.errors.length && r.rows.length === 24), 'Layout audit incomplete')
const geometry = r => r.rows.map(({ mode, ...row }) => row)
assert.deepEqual(geometry(layout[0]), geometry(layout[1]), 'Tool mode changed header layout')
assert.ok(layout[1].rows.every(r => (r.mode === 'true') === r.toolbar), 'Paint mode marker diverged')
const interaction = cli('interaction-final.txt'), visual = read('screenshot-check.json'), validation = read('validation.json')
assert.ok(interaction.length >= 8 && interaction.every(r => r.pass), 'Camera interaction regression')
assert.ok(visual.length === 2 && visual.every(r => Math.min(...r.inkPixels) >= 1000 && r.rms <= .05 && r.max <= 8 && !r.changedOver8), 'Drawing changed')
assert.ok(validation.typecheck && validation.build && validation.bundleBudget && validation.focused.passed, 'Validation incomplete')
files.push('environment.json', 'baseline/source-sha256.json', 'candidate/source-sha256.json', 'layout-baseline.txt', 'layout-candidate.txt', 'interaction-final.txt',
  'trace-baseline.json', 'trace-candidate.json', 'screenshot-check.json', 'validation.json', 'focused.txt', 'typecheck.txt', 'main-build.txt',
  ...['nested', 'pan'].flatMap(scene => ['baseline', 'candidate'].flatMap(variant => [`capture-final-${variant}-${scene}.png`, `capture-final-${variant}-${scene}.txt`])))
const auditSources = ['hover-pressure.cjs', 'hover-layout.cjs', 'hover-trace-summary.mjs', 'hover-archive.mjs', 'build-gpu-bench.mjs',
  'camera-interaction.cjs', 'camera-capture.cjs', 'camera-pixels.py'].map(file => `tools/audits/${file}`)
const result = { previousRevision: '37b69314', environment: read('environment.json'), rawDirectory: directory, timedBuildSourceSHA256: { baseline, candidate },
  auditSourceSHA256: Object.fromEntries(auditSources.map(file => [file, sha(file)])),
  timingNote: 'Three alternating production-build trials per scene; trial two reverses order. Each page has fresh isolated game state. Identical native pointer path (96 moves), untraced CDP counters and mutation telemetry. Idle, hover and settle are separate. No CPU profiler, trace, tests, builds or concurrent browser scenario during timing. rAF is not physical presentation. Live ticks and game time continue.',
  rawSHA256: Object.fromEntries(files.map(name => [name, sha(path.join(directory, name))])), runs, layout, interaction, visual, validation,
  trace: { baseline: read('trace-baseline.json'), candidate: read('trace-candidate.json') } }
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ trial: r.trial, scene: r.scene, variant: r.variant, hover: r.stages[1].frames,
  styleMs: r.stages[1].metrics.RecalcStyleDuration * 1000, settleMax: r.stages[2].frames.max })), null, 2))
