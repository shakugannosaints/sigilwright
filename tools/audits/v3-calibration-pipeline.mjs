/** Local, one-shot continuation: actual graduation -> fixed bills -> fresh campaigns. */
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const label = 'v3-cadence-training-l'
const provenance = 'docs/reviews/2026-10-04/economy-v3/data/fixed-current-price-input.json'
const rawPrices = 'docs/reviews/2026-10-04/economy-v3/data/fixed-full-price-input.json'
const table = 'src/content/economy/project-prices.ts'
const expectedProfile = [1, 16, 24, 24, 48, 24]
const reviewedCacheDirectory = 'docs/reviews/2026-10-04/economy-v3/production-flow-cache'
const reviewedCacheFiles = ['src/core/economy/game.ts', 'src/core/economy/types.ts', 'src/core/sigil/analyze.ts', 'src/content/rules/chapter2.ts'].sort()
const reviewedPeakDirectory = 'docs/reviews/2026-10-04/economy-v3/reset-peak-decimal'
const reviewedPeakAdditions = ['src/core/economy/reset.ts', 'src/core/save/save.ts', 'src/content/economy/chapter2.ts']
const reviewedPeakFiles = [...reviewedCacheFiles, ...reviewedPeakAdditions].sort()
const replayFields = ['hours', 'ending', 'termination', 'chapters', 'transitions', 'snapshots', 'purchases', 'valuablePurchases',
  'growthPurchases', 'resets', 'capabilities', 'events', 'constructionSet', 'final', 'operationCounts', 'actions', 'configurations', 'unavailableMechanisms']
const replayParameters = ['strategy', 'cohort', 'dt', 'maxHours', 'priceDesign', 'generativeSearch', 'priceProfile', 'inputPriceProfile', 'inputFiles', 'pacingTarget']
const tutorialChanges = ['src/content/economy/meta.ts', 'src/content/guide.ts']
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const signature = data => hash(JSON.stringify(Object.entries(data).sort(([a], [b]) => a.localeCompare(b))))
const sources = () => Object.fromEntries(['src/core', 'src/content', 'tools/simulator'].flatMap(root =>
  readdirSync(root, { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p) && p !== 'report.mjs')
    .map(p => `${root}/${p.replaceAll('\\', '/')}`)).sort().map(p => [p, hash(readFileSync(p))]))

/** An exact archived replay acknowledges only the reviewed source-byte pairs. */
export function assertCacheReplay(before, after, trainingSources, currentSources) {
  return assertSourceReplay(before, after, trainingSources, currentSources, reviewedCacheFiles)
}

/** Ordinary numeric peaks remain identical; multilayer behavior is tested separately. */
export function assertPeakReplay(before, after, trainingSources, currentSources) {
  return assertSourceReplay(before, after, trainingSources, currentSources, reviewedPeakFiles)
}

function assertSourceReplay(before, after, trainingSources, currentSources, reviewedFiles) {
  for (const report of [before, after]) {
    if (report.economyVersion !== 3 || report.ending !== false || report.freshSave || report.priceDesign || report.tuning || !report.generativeSearch
      || report.cohort !== 'skilled' || report.dt !== 30 || report.maxHours !== 1 / 60 || report.termination !== 'time_budget')
      throw Error('Unexpected production-cache replay boundary')
    if (JSON.stringify(Object.keys(report.inputFiles ?? {}).sort()) !== JSON.stringify(['SIM_PRICE_MAP', 'SIM_START']))
      throw Error('Unexpected production-cache replay inputs')
  }
  for (const field of [...replayFields, ...replayParameters]) {
    if (!(field in before) || !(field in after) || JSON.stringify(before[field]) !== JSON.stringify(after[field]))
      throw Error(`Production-cache replay differs: ${field}`)
  }
  const changed = [...new Set([...Object.keys(before.sourceHashes ?? {}), ...Object.keys(after.sourceHashes ?? {})])]
    .filter(path => before.sourceHashes[path] !== after.sourceHashes[path]).sort()
  if (JSON.stringify(changed) !== JSON.stringify(reviewedFiles)) throw Error('Unexpected production-cache source changes')
  const gameFiles = [...new Set([...Object.keys(trainingSources), ...Object.keys(currentSources)])].filter(p => /^src\/(core|content)\//.test(p))
  for (const path of gameFiles) {
    if (after.sourceHashes[path] !== currentSources[path]) throw Error(`Current source differs from reviewed replay: ${path}`)
    if (!tutorialChanges.includes(path) && before.sourceHashes[path] !== trainingSources[path])
      throw Error(`Training source differs from replay baseline: ${path}`)
  }
  return Object.fromEntries(changed.map(path => [path, { before: before.sourceHashes[path], after: after.sourceHashes[path] }]))
}

function readReviewedCacheReplay(trainingSources, currentSources) {
  const peak = reviewedPeakAdditions.some(path => trainingSources[path] !== currentSources[path])
  const directory = peak ? reviewedPeakDirectory : reviewedCacheDirectory
  const proof = JSON.parse(readFileSync(`${directory}/compatibility.json`, 'utf8'))
  const reports = ['before', 'after'].map(key => {
    const row = proof[key]
    if (!row || !/^[a-z0-9-]+\.json\.gz$/.test(row.file)) throw Error('Invalid archived replay reference')
    const compressed = readFileSync(`${directory}/${row.file}`), bytes = gunzipSync(compressed)
    if (hash(compressed) !== row.gzipSha256 || hash(bytes) !== row.sha256 || bytes.length !== row.bytes)
      throw Error(`Archived replay checksum mismatch: ${key}`)
    return JSON.parse(bytes)
  })
  return { proof, kind: peak ? 'ordinary-reset-peak-and-production-cache' : 'production-cache',
    sourcePairs: (peak ? assertPeakReplay : assertCacheReplay)(reports[0], reports[1], trainingSources, currentSources) }
}

export function assertTraining(report, input) {
  if (!report.ending || report.termination !== 'graduated' || report.economyVersion !== 3 || report.freshSave
    || !report.priceDesign || report.tuning || !report.generativeSearch)
    throw Error('Training has not actually graduated with the intended rules; no fixed table will be written')
  if (JSON.stringify(report.priceProfile) !== JSON.stringify(expectedProfile)) throw Error('Unexpected training grade profile')
  const requiredInputs = { SIM_START: 'start.txt', SIM_PRICE_MAP: 'price-prefix.json' }
  if (JSON.stringify(Object.keys(report.inputFiles ?? {}).sort()) !== JSON.stringify(Object.keys(requiredInputs).sort()))
    throw Error('Unexpected training inputs')
  for (const [key, name] of Object.entries(requiredInputs)) {
    const got = report.inputFiles[key], expected = input.inputs[name]
    if (got?.sha256 !== expected?.sha256 || got?.bytes !== expected?.bytes) throw Error(`Training input changed: ${key}`)
  }
  const album = report.final?.album ?? [], flags = report.final?.flags ?? {}
  if (Array.from({ length: 7 }, (_, slot) => slot).some(slot => !album.some(e => e.slot === slot && (e.stage ?? 3) === 3)
    || [1, 2, 3].some(stage => !flags[`album.${slot}.${stage}`]))) throw Error('Missing actual work recognition')
}

export async function main(args = process.argv.slice(2)) {
  const output = args.find(a => !a.startsWith('--'))
  const training = args.find(a => a.startsWith('--training-dir='))?.slice(15)
  if (!output || !training) throw Error('v3-calibration-pipeline.mjs <fresh-output-directory> --training-dir=<directory> [--dry-run]')
  if (args.some(a => a.startsWith('--') && a !== '--dry-run' && !a.startsWith('--training-dir='))) throw Error('Unknown option')
  const out = resolve(output), trainingDir = resolve(training), frozen = sources()
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SIM_|AUDIT_)/i.test(key)))
  const names = ['skilled-dt30-growth', 'ordinary-dt30-growth', 'extreme-dt30-growth', 'skilled-dt5-growth', 'skilled-dt30-short', 'skilled-dt30-peak']
  if (args.includes('--dry-run')) {
    console.log(JSON.stringify({ boundary: 'Preflight only. No files, prices, commits or simulations changed.', out, trainingDir,
      sourceSignature: signature(frozen), graduationRequired: true, completePriceCurves: 63, checks: ['vitest', 'tsc', 'vite build', 'size'],
      fixedFiles: [table, rawPrices, provenance], freshCampaigns: names, parallel: 2, maxHours: 1000 }, null, 2))
    return
  }
  if (existsSync(`${out}/pipeline.json`)) throw Error('Existing pipeline evidence is never overwritten')
  const input = JSON.parse(readFileSync(`${trainingDir}/input-manifest.json`, 'utf8'))
  for (const [name, expected] of Object.entries(input.inputs)) {
    const bytes = readFileSync(`${trainingDir}/${name}`)
    if (hash(bytes) !== expected.sha256 || bytes.length !== expected.bytes) throw Error(`Input provenance mismatch: ${name}`)
  }
  mkdirSync(out, { recursive: true })
  const manifest = { boundary: 'One-shot local calibration. Training is not fresh-save acceptance; duration is a reference. Logs and failed checks are retained.',
    startedAt: new Date().toISOString(), pid: process.pid, head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    workingDirectory: process.cwd(), trainingDir, sourceHashes: frozen, sourceSignature: signature(frozen), stage: 'waiting-for-training', commands: [] }
  const persist = () => writeFileSync(`${out}/pipeline.json`, JSON.stringify(manifest, null, 2))
  const stage = name => { manifest.stage = name; persist(); console.log(`STAGE ${name}`) }
  const assertFrozen = () => {
    if (existsSync(`${out}/STOP`)) throw Error('Pipeline stop requested; evidence preserved')
    if (signature(sources()) !== signature(frozen)) throw Error('Core/content/simulator source changed; pipeline stopped for review')
  }
  const command = async (name, args, extraEnv = {}, allowFailure = false) => {
    const row = { name, args, startedAt: new Date().toISOString() }
    manifest.commands.push(row); persist()
    const log = openSync(`${out}/${name}.log`, 'wx')
    try {
      row.exitCode = await new Promise((done, fail) => {
        const child = spawn(process.execPath, args, { env: { ...inherited, ...extraEnv }, stdio: ['ignore', log, log], windowsHide: true })
        row.pid = child.pid; persist(); child.once('error', fail); child.once('exit', done)
      })
      if (row.exitCode !== 0 && !allowFailure) throw Error(`${name} failed with exit ${row.exitCode}; inspect retained log`)
      return row.exitCode
    } finally { closeSync(log); row.finishedAt = new Date().toISOString(); persist() }
  }
  try {
    stage('waiting-for-training')
    const result = `${trainingDir}/${label}.json`
    while (!existsSync(result) || !existsSync(`${trainingDir}/${label}-final.txt`)) {
      assertFrozen()
      if (existsSync(`${trainingDir}/${label}-failure.txt`)) throw Error('Training exception checkpoint exists')
      await new Promise(done => setTimeout(done, 30000))
    }
    assertFrozen()
    const reportBytes = readFileSync(result), report = JSON.parse(reportBytes)
    assertTraining(report, input)
    manifest.training = { ending: true, hours: report.hours, sourceHashes: report.sourceHashes, sha256: hash(reportBytes),
      inputFiles: report.inputFiles, sourceDifferences: [...new Set([...Object.keys(report.sourceHashes), ...Object.keys(frozen)])]
        .filter(p => report.sourceHashes[p] !== frozen[p]) }
    // Reviewed tutorial commit 468b0a2 changes altar placement and guide steps.
    // The resumed training already owned the altar; guides do not affect its
    // economy. Fresh campaigns exercise the new placement with current rules.
    const contentDrift = manifest.training.sourceDifferences.filter(p => /^src\/(core|content)\//.test(p) && !tutorialChanges.includes(p))
    if (contentDrift.length) {
      manifest.training.cacheReplay = readReviewedCacheReplay(report.sourceHashes, frozen)
      if (contentDrift.some(path => !manifest.training.cacheReplay.sourcePairs[path]))
        throw Error(`Training game rules changed: ${contentDrift.join(', ')}`)
    }
    const mapBytes = readFileSync(`${trainingDir}/${label}-price-map.json`)
    const mapPath = `${out}/observed-prices.json`
    writeFileSync(mapPath, mapBytes)
    manifest.priceInput = { sha256: hash(mapBytes), bytes: mapBytes.length, profile: report.priceProfile }; persist()
    copyFileSync(table, `${out}/previous-project-prices.ts`)
    copyFileSync(provenance, `${out}/previous-price-provenance.json`)
    stage('compiling-complete-fixed-prices')
    await command('compile-prices', ['tools/simulator/compile-prices.mjs', table, mapPath, '--complete', `--source-steps=${report.priceProfile.join(',')}`])
    frozen[table] = hash(readFileSync(table))
    writeFileSync(rawPrices, mapBytes)
    writeFileSync(provenance, JSON.stringify({ boundary: 'Complete fixed bills from actual graduated continuation training. Fresh campaign acceptance remains separate.',
      sourceProfile: report.priceProfile, source: rawPrices, sourceSha256: hash(mapBytes), trainingReportSha256: hash(reportBytes),
      prices: JSON.parse(mapBytes) }, null, 2) + '\n')
    stage('checking-fixed-price-unit')
    // Bound local test concurrency during long calibration work.
    // Geometry reference scans and source-host startup keep all assertions;
    // their timeout is not a gameplay or calibration time gate.
    await command('tests', ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2', '--testTimeout=30000'])
    await command('typecheck', ['node_modules/typescript/bin/tsc', '--noEmit'])
    await command('build', ['node_modules/vite/bin/vite.js', 'build'])
    await command('size', ['scripts/check-size.mjs'])
    assertFrozen()
    // Commit only the three files in this verified unit, even when independent
    // UI work has other changes staged. This never publishes or pushes.
    execFileSync('git', ['add', '--', table, rawPrices, provenance], { windowsHide: true })
    const commit = execFileSync('git', ['commit', '--only', '-m', 'feat: 编入六章完整固定工程费用', '--', table, rawPrices, provenance],
      { encoding: 'utf8', windowsHide: true })
    writeFileSync(`${out}/commit.log`, commit)
    manifest.fixedHead = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    manifest.fixedSourceHashes = { ...frozen }; manifest.fixedSourceSignature = signature(frozen); persist()
    stage('six-unfunded-fresh-campaigns')
    const suite = `${out}/campaigns`
    manifest.suiteExitCode = await command('campaign-suite', ['tools/audits/v3-campaign-suite.mjs', suite, '--parallel=2', '--max-hours=1000'], {}, true)
    assertFrozen()
    const paths = names.map(name => `${suite}/v3-fixed-${name}.json`)
    if (paths.some(p => !existsSync(p))) throw Error('At least one campaign lacks a final report; suite logs preserved')
    stage('auditing-results')
    manifest.reportExitCode = await command('campaign-report', ['--max-old-space-size=8192', 'tools/simulator/report.mjs', `${out}/review`,
      paths[1], paths[0], paths[2], paths[3]], { SIM_POLICIES: JSON.stringify(paths.slice(4)) }, true)
    manifest.outcome = manifest.suiteExitCode === 0 && manifest.reportExitCode === 0 ? 'automated-checks-passed' : 'failed-or-unverified-checks'
    // Hand-derived checkpoint audits and native UI verification remain root work.
    manifest.remaining = ['independent real-state audits', 'native boundary and graduation UI', 'final balance documentation']
    stage('reports-ready-for-review')
    if (manifest.outcome !== 'automated-checks-passed') process.exitCode = 1
  } catch (error) {
    manifest.error = String(error); stage('stopped-for-review'); process.exitCode = 1
    console.error(manifest.error)
  } finally { manifest.finishedAt = new Date().toISOString(); persist() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
