/** Summarize and archive a matched calibration manifest. Does not run the game.
 * node tools/audits/subarray-strategy-report.mjs MANIFEST.json OUTPUT_DIRECTORY
 * Manifest: [{name, prefix: PREFIX_REPORT.json, route: ROUTE_DIRECTORY}]. */
import Decimal from 'break_eternity.js'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join, basename, dirname } from 'node:path'

const manifest = JSON.parse(readFileSync(resolve(process.argv[2]), 'utf8')), out = resolve(process.argv[3])
// Direct in-memory economy runs never use browser background persistence. Keep
// this narrow exception explicit and recorded when an unrelated save fix lands.
const allowStorageDrift = process.argv.includes('--allow-storage-drift'), storageDrift = {}
mkdirSync(out, { recursive: true })
const D = x => new Decimal(x), hash = bytes => createHash('sha256').update(bytes).digest('hex')
const relativeError = (a, b) => {
  if (!D(a).isFinite() || !D(b).isFinite()) throw Error('Non-finite audit input')
  return D(a).sub(b).abs().div(Decimal.max(a, b).max(1)).toNumber()
}
const rows = [], files = {}, read = p => JSON.parse(readFileSync(p, 'utf8'))
let referenceHashes
function archive(name, bytes) {
  writeFileSync(join(out, name), gzipSync(bytes))
  files[name] = { uncompressedSHA256: hash(bytes), uncompressedBytes: bytes.length }
}
function previewError(r, e) {
  const k = r.prestigeRules, m = e.multipliers, p = e.ledger
  const multiplier = D(m['stardust.mul']).mul(D(m['crown.mul']).pow(2)).mul(D(m['seal.mul']).pow(8 / 3)).mul(e.factor)
  // Independent forward calculation from the recorded inputs; normal game
  // integer-boundary tests separately cover last-bit floor corrections.
  const dust = D(e.runMana).lt(k.dustThreshold) ? D(0) : D(e.runMana).div(k.dustDiv).sqrt().mul(multiplier).floor().sub(p.dustClaimed).max(0)
  const crown = e.crownUnlocked ? D(p.dustCycle).add(dust).div(k.crownDiv).sqrt().floor().sub(p.crownClaimed).max(0) : D(0)
  const seal = e.ward >= 4 ? D(p.crownCycle).add(crown).div(k.sealDiv).pow(.75).floor().sub(p.sealClaimed).max(0) : D(0)
  return Math.max(...Object.entries({ dust, crown, seal }).map(([id, value]) => relativeError(value, e.preview[id])))
}
function maximumWindow(events, span) {
  let left = 0, max = 0
  for (let right = 0; right < events.length; right++) {
    while (events[right].t - events[left].t > span) left++
    max = Math.max(max, right - left + 1)
  }
  return max
}
function longestGap(events, start, end) {
  const times = [start, ...events.map(e => e.t).filter(t => t >= start && t <= end), end].sort((a, b) => a - b)
  return times.slice(1).reduce((max, time, i) => Math.max(max, time - times[i]), 0)
}
for (const run of manifest) {
  const route = resolve(run.route), r = read(join(route, 'result.json')), p = read(run.prefix), execution = read(join(route, 'run.json'))
  if (!p.freshSave || p.tuning || p.priceDesign || p.priceMap || Object.keys(p.inputFiles).length || p.termination !== 'stage_stop') throw Error(`Not an untuned fresh prefix: ${run.name}`)
  if (r.compile) throw Error(`Trained prices in ${run.name}`)
  for (const [path, value] of Object.entries(r.sourceSHA256)) {
    if (p.sourceHashes[path] && value !== p.sourceHashes[path]) throw Error(`Prefix source changed: ${path}`)
    if (referenceHashes && referenceHashes[path] !== value) throw Error(`Mismatched route source: ${path}`)
    const currentHash = hash(readFileSync(path))
    if (currentHash !== value) {
      if (!allowStorageDrift || path !== 'src/core/save/background.ts') throw Error(`Current source changed: ${path}`)
      storageDrift[path] = { executed: value, current: currentHash, reason: 'Browser background persistence is not used by the in-memory economy runner.' }
    }
  }
  referenceHashes ??= r.sourceSHA256
  const rawEntry = readFileSync(r.input)
  if (hash(rawEntry) !== r.inputSHA256) throw Error(`Entry hash changed: ${run.name}`)
  const entry = JSON.parse((r.input.endsWith('.gz') ? gunzipSync(rawEntry) : rawEntry).toString())
  if (entry.life.playTime !== r.startTime || Math.abs(p.hours * 3600 - r.startTime) > 1e-8) throw Error(`Prefix timing mismatch: ${run.name}`)
  // The canonical prefix snapshot is serialized again before any continuation
  // controller changes. Compare all economic rights, not only the wallet.
  const supplied = JSON.parse(gunzipSync(readFileSync(join(route, 'entry.txt.gz'))))
  for (const key of ['res', 'prestige', 'upgrades', 'research', 'flags', 'life', 'stars', 'starHistory', 'album'])
    if (JSON.stringify(entry[key]) !== JSON.stringify(supplied[key])) throw Error(`Entry mutation ${run.name}/${key}`)
  const events = r.events, funds = events.filter(e => e.kind === 'fund'), resets = events.filter(e => ['reforge', 'ascend', 'unity'].includes(e.kind))
  const firstUnity = events.find(e => e.kind === 'unity'), stages = Object.fromEntries(r.checkpoints.map(c => [c.label, c.t]))
  const end = r.totalPlayTime ?? events.at(-1)?.t ?? r.startTime
  const boundary = [0, p.transitions.find(t => t.to === 2)?.t, r.startTime, stages.ward4, stages.ward5, stages.ward6, r.completed ? end : undefined]
  const chapters = Array.from({ length: 6 }, (_, i) => boundary[i] !== undefined && boundary[i + 1] !== undefined ? boundary[i + 1] - boundary[i] : null)
  let configurationSwitches = 0, lastConfiguration = ''
  for (const e of funds) {
    const key = JSON.stringify([e.configuration.currency, e.configuration.generators, e.configuration.amplifiers])
    if (key !== lastConfiguration) { configurationSwitches++; lastConfiguration = key }
  }
  const progression = events.filter(e => ['research', 'drawing-change', 'commission'].includes(e.kind))
  const counts = events.reduce((acc, e) => { acc[e.kind] = (acc[e.kind] ?? 0) + 1; return acc }, {})
  const deliveries = r.checkpoints.flatMap(c => Object.values(c.errors)), previewErrors = resets.map(e => previewError(r, e))
  if (deliveries.some(n => typeof n !== 'number' || !Number.isFinite(n) || n > 1e-9)) throw Error(`Invalid delivery verification ${run.name}`)
  const settlementError = Math.max(0, ...previewErrors)
  if (settlementError > 1e-9) throw Error(`Ledger mismatch ${run.name}: ${settlementError}`)
  for (const e of resets) if (!D(e.payout).eq(e.preview[e.kind === 'reforge' ? 'dust' : e.kind === 'ascend' ? 'crown' : 'seal'])) throw Error(`Payout mismatch ${run.name}`)
  const unityUnits = events.filter(e => e.kind === 'unity').map(e => ({ t: e.t, dust: e.preview.dust,
    crown: e.preview.crown, seal: e.preview.seal, dustPerCrown: D(e.ledger.dustCycle).add(e.preview.dust).div(e.preview.crown).toString(),
    crownPerSeal: D(e.ledger.crownCycle).add(e.preview.crown).div(e.preview.seal).toString() }))
  const recovery = events.filter(e => e.kind === 'reset-recovery').map(e => ({ layer: e.layer, t: e.t, seconds: e.seconds, ratio: e.ratio, restored: e.restored }))
  const row = { name: run.name, strategy: r.strategyName, purchases: r.purchases, fundingStep: r.fundingStep,
    completed: !!(r.completed && r.ending), error: r.error, startSeconds: r.startTime, continuationSeconds: r.elapsed,
    totalSeconds: r.completed ? end : null, chapters, prefixWallSeconds: p.wallSeconds, routeWallSeconds: execution.wallSeconds,
    prefixOperationCounts: p.operationCounts, counts, actualFundingConfigurations: configurationSwitches,
    bulkInvestmentGroups: events.filter(e => e.kind === 'invest').reduce((n, e) => n + e.bought.length, 0),
    purchasedOrRestoredLevels: events.filter(e => e.kind === 'invest').reduce((n, e) => n + e.bought.reduce((m, [, count]) => m + count, 0), 0),
    maxProgressionEventsIn60s: maximumWindow(progression, 60),
    fundSeconds: funds.reduce((n, e) => n + e.advanced, 0), rawFundingSeconds: funds.reduce((n, e) => n + e.seconds, 0),
    largestWaits: [...funds].sort((a, b) => b.seconds - a.seconds).slice(0, 6).map(e => ({ label: e.label, currency: e.currency, seconds: e.seconds, ward: e.ward })),
    firstUnity: firstUnity && { afterChapterEntry: firstUnity.t - stages.ward4, seals: firstUnity.payout },
    unityUnits, recovery, maxDeliveryRelativeError: Math.max(0, ...deliveries), maxLedgerRelativeError: settlementError,
    geometryCheckedCommissions: counts.commission ?? 0,
    // Explicit helpful investment decisions, not restored levels or clicks.
    maxUsefulEventGapSeconds: longestGap(events.filter(e => ['support-investment', 'research', 'commission', 'drawing-change'].includes(e.kind)), r.startTime, end),
    maxCapabilityEventGapSeconds: longestGap(progression, r.startTime, end),
    researchFixedConstruction: events.filter(e => e.kind === 'research' && e.fixedBefore).map(e => ({ id: e.id, seconds: e.t,
      ratios: Object.fromEntries(Object.keys(e.fixedBefore).map(id => [id, D(e.fixedBefore[id]).gt(0) ? D(e.fixedAfter[id]).div(e.fixedBefore[id]).toString() : null])) })),
    growth: r.checkpoints.map(c => ({ label: c.label, seconds: c.t, depth: c.depth, rates: c.rates })),
    topology: events.filter(e => e.kind === 'topology-choice').map(e => ({ t: e.t, depth: e.depth, element: e.element, selected: e.selected, chainOverCycle: D(e.chain).div(e.cycle).toString() })) }
  rows.push(row)
  archive(`${run.name}-result.json.gz`, readFileSync(join(route, 'result.json')))
  archive(`${run.name}-prefix.json.gz`, readFileSync(run.prefix))
  writeFileSync(join(out, `${run.name}-run.json`), JSON.stringify(execution, null, 2) + '\n')
  mkdirSync(join(out, run.name), { recursive: true })
  // Keep actual early-game save points as well as their summarized telemetry.
  const prefixDirectory = dirname(resolve(run.prefix)), prefixStem = basename(run.prefix, '.json')
  mkdirSync(join(out, run.name, 'prefix'), { recursive: true })
  for (const file of readdirSync(prefixDirectory).filter(p => p.startsWith(`${prefixStem}-`) && p.endsWith('.txt')))
    archive(`${run.name}/prefix/${file.slice(prefixStem.length + 1)}.gz`, readFileSync(join(prefixDirectory, file)))
  for (const file of readdirSync(route).filter(p => p.endsWith('.txt.gz'))) {
    const name = `${run.name}/${basename(file)}`, bytes = readFileSync(join(route, file))
    copyFileSync(join(route, file), join(out, name)); files[name] = { sha256: hash(bytes), bytes: bytes.length }
  }
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify({ sourceHashes: referenceHashes, storageDrift, runs: rows, archive: files,
  scope: 'Unfunded fresh I–II prefixes plus lossless III continuation with explicit policies. Ideal drawing and instantaneous decisions, not measured human completion time. Counts distinguish actual funding configurations from hypothetical search. The fine funding step is a sensitivity run, not equal-clock online/offline acceptance.' }, null, 2) + '\n')
console.log(JSON.stringify(rows.map(r => ({ name: r.name, completed: r.completed, seconds: r.totalSeconds, chapters: r.chapters, counts: r.counts, maxLedgerRelativeError: r.maxLedgerRelativeError })), null, 2))
