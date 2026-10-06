/** Archive matched before/after runs for the later amplifier comparison.
 * node tools/audits/economy-baseline-report.mjs MANIFEST.json OUTPUT_DIRECTORY
 * Manifest: [{side,name,root,prefix,route}]. No game state is advanced here. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join, dirname, basename } from 'node:path'
import Decimal from 'break_eternity.js'

const manifest = JSON.parse(readFileSync(process.argv[2], 'utf8')), out = resolve(process.argv[3])
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const controller = hash(readFileSync('tools/audits/subarray-route-v5.mjs'))
const rows = [], files = {}, sources = {}
mkdirSync(out, { recursive: true })
function archive(path, relative, compress = true) {
  const bytes = readFileSync(path), destination = join(out, relative)
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, compress ? gzipSync(bytes) : bytes)
  files[relative] = { sha256: hash(bytes), bytes: bytes.length, compressed: compress }
}
function gap(events, start, end) {
  const times = [start, ...events.map(e => e.t).filter(t => t >= start && t <= end), end].sort((a,b) => a-b)
  return Math.max(0, ...times.slice(1).map((t,i) => t-times[i]))
}
for (const item of manifest) {
  const r = read(join(item.route, 'result.json')), p = read(item.prefix), execution = read(join(item.route, 'run.json'))
  if (!p.freshSave || p.tuning || p.priceDesign || Object.keys(p.inputFiles).length || p.termination !== 'stage_stop') throw Error(`Invalid fresh prefix ${item.side}/${item.name}`)
  if (!r.completed || !r.ending || r.error || r.compile || !execution.completed || r.progression !== 'required') throw Error(`Incomplete or unmatched route ${item.side}/${item.name}`)
  if (r.controllerSHA256 !== controller) throw Error('Decision controller changed during comparison')
  if (Math.abs(p.hours * 3600 - r.startTime) > 1e-7) throw Error('Prefix clock mismatch')
  if (hash(readFileSync(r.input)) !== r.inputSHA256) throw Error('Entry file changed')
  for (const [path, expected] of Object.entries(r.sourceSHA256)) {
    if (hash(readFileSync(resolve(item.root, path))) !== expected) throw Error(`Source changed: ${path}`)
    if (p.sourceHashes[path] && p.sourceHashes[path] !== expected) throw Error(`Prefix rules differ: ${path}`)
    if (sources[item.side]?.[path] && sources[item.side][path] !== expected) throw Error(`Mismatched ${item.side} rules`)
  }
  sources[item.side] ??= r.sourceSHA256
  const supplied = readFileSync(r.input), text = r.input.endsWith('.gz') ? gunzipSync(supplied) : supplied
  const input = JSON.parse(text), entry = JSON.parse(gunzipSync(readFileSync(join(item.route, 'entry.txt.gz'))))
  for (const key of ['res','prestige','upgrades','research','flags','life','stars','starHistory','album'])
    if (JSON.stringify(input[key]) !== JSON.stringify(entry[key])) throw Error(`Entry rights changed: ${key}`)
  const marks = Object.fromEntries(r.checkpoints.map(c => [c.label,c.t]))
  const times = [0,p.transitions.find(t => t.to === 2).t,r.startTime,marks.ward4,marks.ward5,marks.ward6,r.totalPlayTime]
  const counts = r.events.reduce((acc,e) => { acc[e.kind] = (acc[e.kind] ?? 0)+1; return acc }, {})
  let switches = 0, currencySwitches = 0, previous = '', previousCurrency = ''
  for (const e of r.events.filter(e => e.kind === 'fund')) {
    const key = JSON.stringify(e.configuration)
    if (key !== previous) { switches++; previous = key }
    if (e.currency !== previousCurrency) { currencySwitches++; previousCurrency = e.currency }
  }
  const chapters = times.slice(1).map((end,i) => {
    // The final funded purchase and the chapter transition can share an exact
    // timestamp. Its recorded ward assigns the purchase to the chapter it ends.
    const start = times[i], events = r.events.filter(e => e.t >= start && e.t <= end && e.ward === i+1)
    const funds = events.filter(e => e.kind === 'fund' && e.label !== 'restore')
    const capabilities = events.filter(e => ['research','drawing-change','commission'].includes(e.kind))
    const useful = events.filter(e => ['research','drawing-change','commission','support-investment'].includes(e.kind))
    const largest = [...funds].sort((a,b) => b.seconds-a.seconds).slice(0,4)
    return { ward:i+1, seconds:end-start, maxFundSeconds:Math.max(0,...funds.map(e => e.seconds)),
      maxCapabilityGapSeconds:i < 2 ? null : gap(capabilities,start,end),
      maxUsefulGapSeconds:i < 2 ? null : gap(useful,start,end),
      largestFunds:largest.map(e => ({label:e.label,currency:e.currency,seconds:e.seconds,rate:e.rate})) }
  })
  const errors = r.checkpoints.flatMap(c => Object.values(c.errors))
  if (errors.some(e => !Number.isFinite(e) || e > 1e-9)) throw Error('Independent flow verification failed')
  for (const e of r.events.filter(e => ['reforge','ascend','unity'].includes(e.kind))) {
    const id = e.kind === 'reforge' ? 'dust' : e.kind === 'ascend' ? 'crown' : 'seal'
    if (!new Decimal(e.payout).eq(e.preview[id])) throw Error('Preview/payout mismatch')
  }
  rows.push({ side:item.side, name:item.name, economyVersion:r.economyVersion, totalSeconds:r.totalPlayTime,
    completed:true, strategy:r.strategy, controllerSHA256:r.controllerSHA256,
    fundingStep:r.fundingStep, progression:r.progression, chapters, counts, fundingConfigurationSwitches:switches,
    fundingCurrencySwitches:currencySwitches,
    bulkInvestmentGroups:r.events.filter(e => e.kind === 'invest').reduce((n,e) => n+e.bought.length,0),
    prefixOperationCounts:p.operationCounts, routeWallSeconds:execution.wallSeconds,
    maxDeliveryRelativeError:Math.max(0,...errors),
    entries:r.events.filter(e => e.kind === 'chapter-entry'),
    growth:r.checkpoints.map(c => ({label:c.label,t:c.t,rates:c.rates,depth:c.depth})),
    recovery:r.events.filter(e => e.kind === 'reset-recovery').map(e => ({layer:e.layer,t:e.t,seconds:e.seconds,ratio:e.ratio,restored:e.restored})) })
  const directory = `${item.side}/${item.name}`
  archive(join(item.route,'result.json'), `${directory}/result.json.gz`)
  archive(join(item.route,'run.json'), `${directory}/run.json`, false)
  archive(item.prefix, `${directory}/prefix.json.gz`)
  for (const file of readdirSync(item.route).filter(p => p.endsWith('.txt.gz')))
    archive(join(item.route,file),`${directory}/${file}`,false)
  const stem = basename(item.prefix,'.json')
  for (const file of readdirSync(dirname(item.prefix)).filter(p => p.startsWith(`${stem}-`) && p.endsWith('.txt')))
    archive(join(dirname(item.prefix),file),`${directory}/prefix/${file.slice(stem.length+1)}.gz`)
}
const roots = Object.fromEntries(manifest.map(item => [item.side, item.root]))
const normalized = (side, path) => hash(readFileSync(resolve(roots[side], path), 'utf8').replaceAll('\r\n','\n'))
const sourceComparison = { changedGameFiles: [], newlineOnlyFiles: [] }
for (const path of Object.keys(sources.before).filter(p => p.startsWith('src/'))) {
  if (normalized('before', path) !== normalized('after', path)) sourceComparison.changedGameFiles.push(path)
  else if (sources.before[path] !== sources.after[path]) sourceComparison.newlineOnlyFiles.push(path)
}
writeFileSync(join(out,'metrics.json'), JSON.stringify({ controllerSHA256:controller, sourceHashes:sources, sourceComparison, runs:rows, files,
  scope:'Untuned fresh I-II ordinary prefix shared by all three construction references, followed by lossless III-ending continuations. Identical explicit decision controller on each side using actual progression requirements. Instant drawings and choices; funding configurations are economic phases, not measured manual clicks.' },null,2)+'\n')
console.log(JSON.stringify(rows.map(r => ({side:r.side,name:r.name,hours:r.totalSeconds/3600,chapterMinutes:r.chapters.map(c => c.seconds/60),maxWaitMinutes:r.chapters.slice(2).map(c => c.maxFundSeconds/60)})),null,2))
