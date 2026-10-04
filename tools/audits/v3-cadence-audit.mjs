/** Inspect real recorded growth and configuration events, including partial runs. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { pacingWorkload, meaningfulConfigurationChanges } from '../simulator/pacing-workload.mjs'
import { cadenceWindows } from './v3-cadence-windows.mjs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Bound progress logs to their last actual checkpoint, without inventing a final state. */
export function cadenceObservation(source) {
  const completeReport = Number.isFinite(source.hours)
  const hours = completeReport ? source.hours : source.snapshots?.at(-1)?.hours
  const stages = source.chapters ?? source.stages
  if (!Number.isFinite(hours) || !Array.isArray(stages) || !stages.length
    || stages.some((c, i) => !Number.isFinite(c.hours) || !Number.isInteger(c.ward)
      || c.hours > hours || i > 0 && c.hours < stages[i - 1].hours))
    throw Error('Missing or invalid actual cadence observation interval')
  const fromHours = source.freshSave === false ? stages[0].hours : 0
  if (hours < fromHours) throw Error('Missing or invalid actual cadence observation interval')
  const chapters = stages.map((c, i) => ({ ...c, duration: (stages[i + 1]?.hours ?? hours) - c.hours }))
  const run = { ...source, hours, chapters }, excluded = {}
  for (const key of ['purchases', 'valuablePurchases', 'configurations', 'capabilities', 'resets']) {
    if (!Array.isArray(source[key])) continue
    if (source[key].some(row => !Number.isFinite(row.t))) throw Error(`Invalid cadence event time: ${key}`)
    run[key] = source[key].filter(row => row.t >= fromHours * 3600 && row.t <= hours * 3600)
    excluded[key] = source[key].length - run[key].length
  }
  return { run, completeReport, fromHours, excluded }
}

export function cadenceAudit(source) {
const { run, completeReport, fromHours, excluded } = cadenceObservation(source)
const stars = new Set()
const purchases = (run.valuablePurchases ?? []).filter(p => {
  if (p.method !== 'lightStar') return true
  if (stars.has(p.id)) return false
  stars.add(p.id); return true
})
const meaningful = meaningfulConfigurationChanges(run.configurations ?? [])
const unique = rows => [...new Set(rows.map(p => p.t))].sort((a, b) => a - b)
const growth = unique(purchases), opportunities = unique([...meaningful, ...(run.capabilities ?? [])])
const all = unique([...purchases, ...meaningful, ...(run.capabilities ?? [])])
const gaps = times => {
  const start = fromHours * 3600
  const bounds = [start, ...times.filter(t => t >= start), run.hours * 3600]
  return bounds.slice(1).map((t, i) => ({ seconds: t - bounds[i], fromHours: bounds[i] / 3600, toHours: t / 3600 }))
    .sort((a, b) => b.seconds - a.seconds)
}
const windows = (times, seconds) => cadenceWindows(times, seconds, run.chapters, run.hours, fromHours)
const empty = gaps(all)
const result = {
  boundary: 'Recorded partial-run diagnostic only. Candidate configurations are not proof that every actionable opportunity was searched.',
  economyVersion: run.economyVersion,
  hours: run.hours, termination: run.termination, ending: run.ending,
  observation: { completeReport, fromHours, toHours: run.hours, excludedEvents: excluded,
    boundary: completeReport ? 'Report interval; this diagnostic does not certify campaign acceptance.'
      : 'Only through the last actual hourly checkpoint. No final state, graduation or later event is inferred.' },
  criteria: 'Same filtering as report.mjs: restoration stars and automatic supply changes excluded; material blueprint/design/ley changes and new capabilities included.',
  counts: { growth: purchases.length, meaningfulConfigurations: meaningful.length, capabilities: run.capabilities?.length ?? 0 },
  maximumEmptySeconds: empty[0]?.seconds ?? null,
  recordedNo60MinuteEmptyInterval: (empty[0]?.seconds ?? Infinity) <= 3600,
  longestEmptyIntervals: empty.slice(0, 12), longestGrowthIntervals: gaps(growth).slice(0, 12),
  workload: pacingWorkload(run),
  windows: { growth10m: windows(growth, 600), opportunity30m: windows(opportunities, 1800),
    capability4h: windows(unique(run.capabilities ?? []), 14400) }
}
return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('v3-cadence-audit.mjs <run.json[.gz]> <output.json>')
const bytes = readFileSync(input), plain = input.endsWith('.gz') ? gunzipSync(bytes) : bytes
const result = cadenceAudit(JSON.parse(plain))
result.input = input; result.sha256 = createHash('sha256').update(plain).digest('hex')
writeFileSync(output, JSON.stringify(result, null, 2))
console.log(JSON.stringify({ hours: result.hours, maximumEmptySeconds: result.maximumEmptySeconds,
  recordedNo60MinuteEmptyInterval: result.recordedNo60MinuteEmptyInterval, counts: result.counts, windows: result.windows }))
}
