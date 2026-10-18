import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
assert.ok(directory && output, 'Usage: node tools/audits/camera-archive.mjs <run-directory> <output.json>')
const cli = name => {
  const text = fs.readFileSync(path.join(directory, name), 'utf8').replace(/\r/g, '')
  return JSON.parse(text.split('### Result\n')[1].split('\n### Ran Playwright code')[0])
}
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const runs = []
for (let sample = 1; sample <= 3; sample++) for (const scene of ['nested', 'pan']) for (const variant of ['baseline', 'candidate']) {
  const name = `accepted-${variant}-${scene}-${sample}.txt`, run = cli(name)
  assert.ok(run.unchanged && !run.errors.length && !run.profiler && run.kind === scene, `Incomplete camera scene: ${name}`)
  assert.equal(run.stages.find(s => s.name === 'wheel-native').wheelInputs, 30)
  const burst = run.stages.find(s => s.name === 'wheel-burst')
  assert.equal(burst.wheelInputs, 160)
  if (variant === 'candidate') assert.ok(burst.commits <= burst.frames.count + 2, 'Burst display exceeded the scheduled frame rate')
  assert.ok(run.stages.every(s => s.analyzeDoc === 0), 'Camera motion triggered main-thread geometry analysis')
  assert.ok(run.stages.reduce((n, s) => n + s.ticks, 0) > 0 && run.stages.reduce((n, s) => n + s.gameSeconds, 0) > 0, 'Camera motion paused the live game clock')
  if (scene === 'nested') assert.ok(run.originalPainting.some(s => s['data-paint-paths'] === '3112200' && s['data-paint-backend'] === 'webgl2'))
  runs.push({ sample, scene, variant, ...run })
}
for (const scene of ['nested', 'pan']) for (let sample = 1; sample <= 3; sample++) {
  const a = runs.find(r => r.sample === sample && r.scene === scene && r.variant === 'baseline').view
  const b = runs.find(r => r.sample === sample && r.scene === scene && r.variant === 'candidate').view
  for (const key of ['zoom', 'px', 'py']) assert.ok(Math.abs(a[key] - b[key]) < 1e-8, `Camera endpoint diverged: ${scene}/${sample}/${key}`)
}
const interaction = cli('interaction-final.txt'), validation = read('validation.json'), visual = read('screenshot-check.json')
assert.ok(interaction.length >= 8 && interaction.every(r => r.pass), 'Native input/persistence regression')
assert.ok(visual.length === 2 && visual.every(r => Math.min(...r.inkPixels) >= 1000 && r.rms <= .05 && r.max <= 8 && !r.changedOver8), 'Completed camera drawing diverged')
assert.ok(validation.typecheck && validation.build && validation.bundleBudget && validation.focused.passed, 'Validation incomplete')
const candidate = read('candidate-2/source-sha256.json'), baseline = read('baseline/source-sha256.json')
const early = cli('verified-candidate-pan-1.txt')
const earlyCandidate = { sourceSHA256: read('candidate-1/source-sha256.json'), diagnosticOnly: true,
  note: 'RAF queued React state without synchronously committing that frame. Not part of the final comparison.',
  flaggedStage: early.stages.find(s => s.name === 'wheel-burst') }
const current = Object.fromEntries(Object.keys(candidate).map(file => [file, createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
assert.deepEqual(candidate, current, 'Timed production sources changed')
for (const [file, hash] of Object.entries(baseline)) if (!['src/ui/studio/StudioCanvas.tsx', 'src/ui/studio/studioStore.ts'].includes(file))
  assert.equal(candidate[file], hash, `Unrelated timed implementation changed: ${file}`)
const raw = [...runs.map(r => `accepted-${r.variant}-${r.scene}-${r.sample}.txt`), 'interaction-final.txt', 'validation.json',
  'focused-1.txt', 'focused-final.txt', 'typecheck-final.txt', 'main-build.txt', 'bundle-budget.txt', 'environment-final.txt', 'trace-summary.json', 'screenshot-check.json',
  ...['nested', 'pan'].flatMap(scene => ['baseline', 'candidate'].map(variant => `capture-final-${variant}-${scene}.txt`)),
  'verified-candidate-pan-1.txt', 'candidate-1/source-sha256.json']
const result = { previousRevision: 'af6b5dd6', environment: cli('environment-final.txt'), normalizedSourceSHA256: current,
  timedBuildSourceSHA256: { baseline, candidate }, earlyCandidate,
  timingNote: 'Three alternating production-build trials per scene. Native wheel, synthetic high-rate wheel, hover, pan and post-input refinement are separate phases. No CPU profiler, trace, builds or tests ran during the timing matrix. Frames crossing phase boundaries are excluded. Camera latency measures input-handler arrival to SVG transform DOM mutation, not physical presentation.',
  rawSHA256: Object.fromEntries(raw.map(name => [name, sha(path.join(directory, name))])), runs, interaction, visual, validation, trace: read('trace-summary.json') }
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ scene: r.scene, variant: r.variant, sample: r.sample, stages: r.stages.map(s => ({ name: s.name, p95: s.frames.p95,
  max: s.frames.max, commits: s.commits, writes: s.writes, latency: s.cameraLatency.p95, ms: s.wallMs })) })), null, 2))
