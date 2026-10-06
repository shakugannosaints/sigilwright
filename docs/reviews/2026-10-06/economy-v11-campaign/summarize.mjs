/** Archive and validate three paid campaigns. Run from the repository root:
 * node docs/reviews/2026-10-06/economy-v11-campaign/summarize.mjs SCRATCH_ROOT
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import Decimal from 'break_eternity.js'

const scratch = resolve(process.argv[2]), out = dirname(fileURLToPath(import.meta.url))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const prefixPath = join(scratch, 'prefix/prefix.json'), prefix = json(prefixPath)
const files = {}, runs = []
const archive = (path, target, compressed = false) => {
  const bytes = readFileSync(path), dest = join(out, target)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, compressed ? gzipSync(bytes) : bytes)
  files[target] = { sha256: hash(bytes), bytes: bytes.length, compressed }
}
const readSave = path => JSON.parse(gunzipSync(readFileSync(path)).toString())
const gap = (events, start, end) => {
  const times = [start, ...events.map(e => e.t).filter(t => t >= start && t <= end), end].sort((a, b) => a - b)
  return Math.max(0, ...times.slice(1).map((t, i) => t - times[i]))
}
if (!prefix.freshSave || prefix.tuning || prefix.priceDesign || Object.keys(prefix.inputFiles).length || prefix.termination !== 'stage_stop') throw Error('Not an untuned fresh prefix')
for (const [path, expected] of Object.entries(prefix.sourceHashes)) if (hash(readFileSync(path)) !== expected) throw Error(`Prefix source changed: ${path}`)
archive(prefixPath, 'prefix/result.json.gz', true)
for (const file of readdirSync(join(scratch, 'prefix')).filter(f => f.startsWith('prefix-') && f.endsWith('.txt'))) archive(join(scratch, 'prefix', file), `prefix/${file.slice(7)}.gz`, true)

for (const name of ['ordinary', 'skilled', 'dense']) {
  const root = join(scratch, name), r = json(join(root, 'result.json')), execution = json(join(root, 'run.json'))
  if (!r.completed || !r.ending || r.error || r.compile || !execution.completed || r.progression !== 'required' || r.deepening !== 'affordable') throw Error(`Incomplete campaign: ${name}`)
  if (r.controllerSHA256 !== hash(readFileSync('tools/audits/subarray-route-v5.mjs'))) throw Error('Controller changed')
  if (Math.abs(prefix.hours * 3600 - r.startTime) > 1e-7 || hash(readFileSync(r.input)) !== r.inputSHA256) throw Error('Prefix provenance differs')
  for (const [path, expected] of Object.entries(r.sourceSHA256)) {
    if (hash(readFileSync(path)) !== expected || prefix.sourceHashes[path] && prefix.sourceHashes[path] !== expected) throw Error(`Runtime rules differ: ${path}`)
  }
  const entry = readSave(join(root, 'entry.txt.gz')), original = JSON.parse(readFileSync(r.input, 'utf8'))
  for (const key of ['res', 'prestige', 'upgrades', 'research', 'flags', 'life', 'stars', 'starHistory', 'album']) if (JSON.stringify(entry[key]) !== JSON.stringify(original[key])) throw Error(`Entry changed: ${name}/${key}`)
  const marks = Object.fromEntries(r.checkpoints.map(c => [c.label, c.t]))
  const times = [0, prefix.transitions.find(t => t.to === 2).t, r.startTime, marks.ward4, marks.ward5, marks.ward6, r.totalPlayTime]
  if (times.some(t => !Number.isFinite(t))) throw Error(`Missing chapter checkpoint: ${name}`)
  const chapters = times.slice(1).map((end, i) => {
    const start = times[i], events = r.events.filter(e => e.t >= start && e.t <= end && e.ward === i + 1)
    const funds = events.filter(e => e.kind === 'fund' && e.label !== 'restore')
    const growth = events.filter(e => ['research', 'drawing-change', 'commission', 'support-investment', 'deepening'].includes(e.kind))
    const fundingSecondsByCurrency = funds.reduce((a, e) => { a[e.currency] = (a[e.currency] ?? 0) + e.advanced; return a }, {})
    return { chapter: i + 1, seconds: end - start, fundingSecondsByCurrency, maxFundSeconds: i < 2 ? null : Math.max(0, ...funds.map(e => e.seconds)),
      maxGrowthGapSeconds: i < 2 ? null : gap(growth, start, end),
      longestFunds: [...funds].sort((a, b) => b.seconds - a.seconds).slice(0, 3).map(e => ({ label: e.label, currency: e.currency, seconds: e.seconds, rate: e.rate })),
      growthEvents: growth.length, deepeningLevels: events.filter(e => e.kind === 'deepening').reduce((n, e) => n + e.levels, 0) }
  })
  const maxIndependentError = Math.max(0, ...r.checkpoints.flatMap(c => Object.values(c.errors)))
  if (!Number.isFinite(maxIndependentError) || maxIndependentError > 1e-9) throw Error(`Independent delivery differs: ${name}`)
  const resets = r.events.filter(e => ['reforge', 'ascend', 'unity'].includes(e.kind))
  for (const e of resets) if (!new Decimal(e.payout).eq(e.preview[e.kind === 'reforge' ? 'dust' : e.kind === 'ascend' ? 'crown' : 'seal'])) throw Error('Preview differs from payout')
  let switches = 0, previous = '', currencySwitches = 0, previousCurrency = ''
  for (const e of r.events.filter(e => e.kind === 'fund')) {
    const key = JSON.stringify(e.configuration)
    if (key !== previous) { switches++; previous = key }
    if (e.currency !== previousCurrency) { currencySwitches++; previousCurrency = e.currency }
  }
  const priorPath = `docs/reviews/2026-10-06/current-bottlenecks/${name}/result.json.gz`, prior = readSave(priorPath)
  const comparisonGoals = ['r.sub.structure', 'r.sub.bandwidth', 'r.amp.7', 'r.sub.full']
  const researchTiming = data => comparisonGoals.map(id => {
    const fund = data.events.find(e => e.kind === 'fund' && e.label === id)
    const levels = {}
    for (const e of data.events.filter(e => e.kind === 'deepening' && e.t < fund?.t)) levels[e.id] = (levels[e.id] ?? 0) + e.levels
    return { id, fundSeconds: fund?.seconds, currency: fund?.currency, deepeningBeforeFunding: levels }
  })
  runs.push({ name, source: r.source, economyVersion: r.economyVersion, completed: true, totalSeconds: r.totalPlayTime, wallSeconds: execution.wallSeconds,
    strategy: r.strategy, progression: r.progression, purchases: r.purchases, deepening: r.deepening, fundingStep: r.fundingStep,
    chapters, counts: r.events.reduce((a, e) => { a[e.kind] = (a[e.kind] ?? 0) + 1; return a }, {}), fundingConfigurationSwitches: switches, fundingCurrencySwitches: currencySwitches,
    firstResets: ['reforge', 'ascend', 'unity'].map(kind => ({ kind, event: prefix.resets.find(e => e.method === kind) ?? resets.find(e => e.kind === kind) })),
    recovery: r.events.filter(e => e.kind === 'reset-recovery'), maxIndependentError, checkpoints: r.checkpoints,
    priorV10: { path: priorPath, sha256: hash(readFileSync(priorPath)), source: prior.source, totalSeconds: prior.totalPlayTime, sameController: prior.controllerSHA256 === r.controllerSHA256, sameDeepening: prior.deepening === r.deepening, researchTiming: researchTiming(prior) }, researchTiming: researchTiming(r) })
  for (const file of readdirSync(root).filter(f => f.endsWith('.txt.gz'))) archive(join(root, file), `${name}/${file}`)
  archive(join(root, 'result.json'), `${name}/result.json.gz`, true)
  archive(join(root, 'run.json'), `${name}/run.json`)
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify({ scope: 'Fresh I-II ordinary prefix shared by three construction references; lossless III-ending continuations. Optional deepening uses existing affordable policy. Instant drawings and decisions; no price overrides or resource grants.', prefix: { sourceHashes: prefix.sourceHashes, chapters: prefix.chapters, longestPurchaseWaits: prefix.longestPurchaseWaits, resets: prefix.resets }, runs, files }, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ name: r.name, hours: r.totalSeconds / 3600, chapterMinutes: r.chapters.map(c => c.seconds / 60), maxWaitMinutes: r.chapters.map(c => c.maxFundSeconds === null ? null : c.maxFundSeconds / 60), switches: r.fundingConfigurationSwitches, maxIndependentError: r.maxIndependentError })), null, 2))
