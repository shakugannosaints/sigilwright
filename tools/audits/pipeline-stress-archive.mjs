import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const [directory, output] = process.argv.slice(2)
if (!directory || !output) throw new Error('Usage: node tools/audits/pipeline-stress-archive.mjs <run-directory> <output.json>')
const read = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'))
const cli = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8').replace(/\r/g, '').split('### Result')[1].split('### Ran Playwright code')[0])
function compact(r) {
  const groups = new Map()
  for (const w of r.background) {
    const role = w.role.includes('nested.worker') ? 'painter' : w.role
    const group = groups.get(role) ?? { role, workers: 0, posts: 0, postMaxMs: 0, solveMaxMs: 0, paintMaxMs: 0, pathsMax: 0 }
    group.workers++; group.posts += w.posts.count; group.postMaxMs = Math.max(group.postMaxMs, w.posts.max)
    group.solveMaxMs = Math.max(group.solveMaxMs, w.solve.max)
    for (const paint of w.paints) { group.paintMaxMs = Math.max(group.paintMaxMs, paint.ms); group.pathsMax = Math.max(group.pathsMax, paint.paths) }
    groups.set(role, group)
  }
  return { kind: r.kind, count: r.count, settled: r.settled, opened: r.opened, errors: r.errors,
    stages: r.stages.map(s => ({ name: s.name, wallMs: s.wallMs, ticks: s.ticks, gameSeconds: s.gameSeconds,
      longtasks: s.longtasks, frames: { p95: s.frames.p95, max: s.frames.max }, main: s.main,
      calls: s.calls.slice(0, 5), hot: s.inclusive.filter(x => x.name.includes('src/')).slice(0, 8) })), workers: [...groups.values()] }
}
const files = fs.readdirSync(directory)
const baseline = files.filter(f => /^baseline-.*\.json$/.test(f)).sort().map(f => compact(read(f)))
const candidate = files.filter(f => /^verified-.*\.json$/.test(f)).sort().map(f => compact(read(f)))
if (baseline.length !== 9 || candidate.length !== 12) throw new Error(`Incomplete matrix: ${baseline.length}/${candidate.length}`)
const sources = ['src/core/economy/game.ts', 'src/core/geometry/polygons.ts', 'src/core/sigil/economy.ts', 'src/core/sigil/reference-program.ts',
  'src/ui/shell/shellPreviewClient.ts', 'src/ui/sigil/nested.worker.ts', 'src/ui/studio/Studio.tsx', 'src/ui/studio/usePreview.ts', 'src/ui/studio/economicPreviewClient.ts',
  'tests/fixtures/pipeline-stress.tsx', 'tests/fixtures/pipeline-stress-cases.ts', 'tools/audits/pipeline-stress.cjs']
const normalizedSourceSHA256 = Object.fromEntries(sources.map(file => [file, createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
const result = { baselineRevision: '18b8acbe', units: 'milliseconds unless named otherwise', timing: 'One local live-game run per scene; automatic progression is enabled. Not a fixed-state hardware microbenchmark.',
  normalizedSourceSHA256, environment: cli('environment.txt'), cpuComponents: read('cpu.json'),
  cpuCandidate: read('cpu-current.json'),
  componentTimingNote: 'Node SSR diagnostic samples share process caches; stage durations are not additive cold timings or browser frame timings. cpuComponents precedes the final incidence/draft-cache changes; cpuCandidate uses the archived candidate source hashes.',
  componentNumericParity: read('cpu-current.json').cases.map(row => ({ kind: row.kind,
    same: row.numericSHA256 === read('cpu.json').cases.find(old => old.kind === row.kind)?.numericSHA256 })),
  validation: {
    full: { filesPassed: 277, filesFailed: 2, filesSkipped: 5, testsPassed: 4070, testsFailed: 2, testsSkipped: 6, seconds: 252.16 },
    followUp: [
      'i18n: all 4 tests pass after the operational-status allowlist fix in 228e7f7d; full run had already loaded the previous test file.',
      'paint-branches: musical pitch test also fails in an isolated extraction of baseline 18b8acbe at the same line 148 (D4 expected, C4 actual); left outside this change.',
      '71 focused economic/preview/reference tests pass; 32 rendering tests pass and 1 is skipped; TypeScript and production-mode fixture build pass.'
    ]
  },
  baseline, candidate, mapFailureBefore: compact(read('large-segments-900.json')), nativePainterProfile: cli('worker-baseline.txt'),
  pixelParity: cli('painter-parity.txt'), workerFailureRecovery: cli('worker-failure.txt'), production: cli('production.txt') }
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
for (const c of candidate) {
  const b = baseline.find(b => b.kind === c.kind && b.count === c.count)
  const interaction = r => Math.max(0, ...r.stages.filter(s => ['camera', 'edit', 'scroll'].includes(s.name)).map(s => s.longtasks.max))
  console.log(JSON.stringify({ case: `${c.kind}-${c.count}`, settled: c.settled, interactionBefore: b && interaction(b), interactionAfter: interaction(c),
    errors: c.errors.length, hintsBefore: b?.workers.find(w => w.role === 'hints')?.workers ?? 0, hintsAfter: c.workers.find(w => w.role === 'hints')?.workers ?? 0 }))
}
