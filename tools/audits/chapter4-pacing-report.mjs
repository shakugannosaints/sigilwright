/** Archive bounded, unchanged-entry IV–V checks; never label them fresh campaigns.
 * node tools/audits/chapter4-pacing-report.mjs OUTPUT_DIRECTORY RUN_DIRECTORY... */
import Decimal from 'break_eternity.js'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'

const [destination, ...inputs] = process.argv.slice(2)
if (!destination || !inputs.length) throw Error('Expected an output directory and bounded runs')
const out = resolve(destination), read = file => JSON.parse(readFileSync(file, 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex'), D = n => new Decimal(n)
const relativeError = (a, b) => {
  if (!D(a).isFinite() || !D(b).isFinite()) throw Error('Non-finite audit value')
  return D(a).sub(b).abs().div(Decimal.max(a, b).max(1)).toNumber()
}
const archive = {}, runs = []
let sourceHashes
mkdirSync(out, { recursive: true })
function store(name, bytes, compress = false) {
  const saved = compress ? gzipSync(bytes) : bytes
  writeFileSync(join(out, name), saved)
  archive[name] = { sha256: hash(saved), bytes: saved.length }
}
function previewError(r, e) {
  const k = r.prestigeRules, m = e.multipliers, p = e.ledger
  const multiplier = D(m['stardust.mul']).mul(D(m['crown.mul']).pow(2)).mul(D(m['seal.mul']).pow(8 / 3)).mul(e.factor)
  const dust = D(e.runMana).lt(k.dustThreshold) ? D(0) : D(e.runMana).div(k.dustDiv).sqrt().mul(multiplier).floor().sub(p.dustClaimed).max(0)
  const crown = e.crownUnlocked ? D(p.dustCycle).add(dust).div(k.crownDiv).sqrt().floor().sub(p.crownClaimed).max(0) : D(0)
  const seal = e.ward >= 4 ? D(p.crownCycle).add(crown).div(k.sealDiv).pow(.75).floor().sub(p.sealClaimed).max(0) : D(0)
  return Math.max(...Object.entries({ dust, crown, seal }).map(([id, value]) => relativeError(value, e.preview[id])))
}
for (const input of inputs) {
  const dir = resolve(input), r = read(join(dir, 'result.json')), execution = read(join(dir, 'run.json'))
  if (r.compile || r.entryWard !== 4 || r.stopWard !== 6 || r.termination !== 'stage_stop' || r.error || !execution.completed)
    throw Error(`Not a completed fixed-price IV–V check: ${dir}`)
  for (const [file, sha] of Object.entries(r.sourceSHA256)) {
    if (hash(readFileSync(file)) !== sha || sourceHashes && sourceHashes[file] !== sha) throw Error(`Source mismatch: ${file}`)
  }
  sourceHashes ??= r.sourceSHA256
  const bytes = readFileSync(r.input)
  if (hash(bytes) !== r.inputSHA256) throw Error('Original entry changed')
  const original = JSON.parse((r.input.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString())
  const resumed = JSON.parse(gunzipSync(readFileSync(join(dir, 'entry.txt.gz'))).toString())
  for (const key of ['res', 'prestige', 'upgrades', 'research', 'flags', 'life', 'stars', 'starHistory', 'album'])
    if (JSON.stringify(original[key]) !== JSON.stringify(resumed[key])) throw Error(`Entry altered: ${key}`)
  const checkpoints = Object.fromEntries(r.checkpoints.map(c => [c.label, c]))
  if (!checkpoints.ward5 || !checkpoints.ward6 || original.life.playTime !== r.startTime) throw Error('Missing chapter boundary')
  const resets = r.events.filter(e => ['reforge', 'ascend', 'unity'].includes(e.kind))
  for (const e of resets)
    if (!D(e.payout).eq(e.preview[e.kind === 'reforge' ? 'dust' : e.kind === 'ascend' ? 'crown' : 'seal'])) throw Error('Payout mismatch')
  const maxDeliveryRelativeError = Math.max(...r.checkpoints.flatMap(c => Object.values(c.errors)))
  const maxLedgerRelativeError = Math.max(0, ...resets.map(e => previewError(r, e)))
  if (![maxDeliveryRelativeError, maxLedgerRelativeError].every(e => Number.isFinite(e) && e <= 1e-9)) throw Error('Formula verification failed')
  const chapters = [4, 5].map(ward => {
    const start = ward === 4 ? r.startTime : checkpoints.ward5.t, end = checkpoints[`ward${ward + 1}`].t
    const events = r.events.filter(e => e.ward === ward)
    const useful = events.filter(e => ['research', 'support-investment', 'drawing-change'].includes(e.kind))
    const times = [start, ...useful.map(e => e.t), end].sort((a, b) => a - b)
    return { ward, seconds: end - start,
      maxUsefulEventGapSeconds: times.slice(1).reduce((max, t, i) => Math.max(max, t - times[i]), 0),
      largestWaits: events.filter(e => e.kind === 'fund').sort((a, b) => b.seconds - a.seconds).slice(0, 6)
        .map(e => ({ label: e.label, currency: e.currency, seconds: e.seconds, rate: e.rate })),
      research: events.filter(e => e.kind === 'research').map(e => ({ id: e.id, afterEntry: e.t - start, cost: e.cost })),
      counts: events.reduce((counts, e) => { counts[e.kind] = (counts[e.kind] ?? 0) + 1; return counts }, {}) }
  })
  const name = r.strategyName
  if (runs.some(run => run.name === name)) throw Error(`Duplicate strategy ${name}`)
  mkdirSync(join(out, name), { recursive: true })
  store(`${name}/result.json.gz`, readFileSync(join(dir, 'result.json')), true)
  store(`${name}/run.json`, readFileSync(join(dir, 'run.json')))
  for (const file of readdirSync(dir).filter(file => file.endsWith('.txt.gz'))) store(`${name}/${file}`, readFileSync(join(dir, file)))
  runs.push({ name, input: r.input, inputSHA256: r.inputSHA256, strategy: r.strategy, purchases: r.purchases,
    fundingStep: r.fundingStep, wallSeconds: execution.wallSeconds, chapters, maxDeliveryRelativeError, maxLedgerRelativeError,
    firstUnitySeconds: r.events.find(e => e.kind === 'unity')?.t - r.startTime,
    recoveries: r.events.filter(e => e.kind === 'reset-recovery').map(e => ({ layer: e.layer, seconds: e.seconds, restored: e.restored })) })
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify({ sourceHashes, runs, archive,
  scope: 'Unfunded continuation from archived IV entries through entry to VI. No replay of I–III or VI. Fixed prices; instant drawing and explicit purchase policy. These are economic checks, not human completion times.' }, null, 2) + '\n')
console.log(JSON.stringify(runs.map(r => ({ name: r.name, chapters: r.chapters.map(c => ({ ward: c.ward,
  hours: c.seconds / 3600, longestWaitMinutes: c.largestWaits[0]?.seconds / 60 })) })), null, 2))
