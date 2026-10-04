/** Inspect real recorded growth and configuration events, including partial runs. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { pacingWorkload } from '../simulator/pacing-workload.mjs'

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('v3-cadence-audit.mjs <run.json[.gz]> <output.json>')
const bytes = readFileSync(input), plain = input.endsWith('.gz') ? gunzipSync(bytes) : bytes
const run = JSON.parse(plain)
const stars = new Set()
const purchases = (run.valuablePurchases ?? []).filter(p => {
  if (p.method !== 'lightStar') return true
  if (stars.has(p.id)) return false
  stars.add(p.id); return true
})
const configurations = (run.configurations ?? []).filter(c => !c.automated)
const meaningful = configurations.filter((c, i) => {
  const before = configurations[i - 1]
  return !before || ['design', 'mainAmplifiers', 'aetherAmplifiers', 'aetherSlots', 'leySites'].some(k => c[k] !== before[k])
    || Math.abs((c.leyMultiplier ?? 1) / (before.leyMultiplier ?? 1) - 1) >= .05
})
const unique = rows => [...new Set(rows.map(p => p.t))].sort((a, b) => a - b)
const growth = unique(purchases), opportunities = unique([...meaningful, ...(run.capabilities ?? [])])
const all = unique([...purchases, ...meaningful, ...(run.capabilities ?? [])])
const gaps = times => {
  const start = run.freshSave === false ? (run.chapters[0]?.hours ?? 0) * 3600 : 0
  const bounds = [start, ...times.filter(t => t >= start), run.hours * 3600]
  return bounds.slice(1).map((t, i) => ({ seconds: t - bounds[i], fromHours: bounds[i] / 3600, toHours: t / 3600 }))
    .sort((a, b) => b.seconds - a.seconds)
}
const windows = (times, seconds) => run.chapters.filter(c => c.duration > 0).map(c => {
  let count = 0, occupied = 0, cursor = 0
  for (let t = c.hours * 3600; t + seconds <= (c.hours + c.duration) * 3600; t += 60) {
    while (cursor < times.length && times[cursor] < t) cursor++
    count++; if (cursor < times.length && times[cursor] <= t + seconds) occupied++
  }
  return { ward: c.ward, seconds, count, occupied, coverage: count ? occupied / count : null }
})
const empty = gaps(all)
const result = {
  boundary: 'Recorded partial-run diagnostic only. Candidate configurations are not proof that every actionable opportunity was searched.',
  input, sha256: createHash('sha256').update(plain).digest('hex'), economyVersion: run.economyVersion,
  hours: run.hours, termination: run.termination, ending: run.ending,
  criteria: 'Same filtering as report.mjs: restoration stars and automatic supply changes excluded; material blueprint/design/ley changes and new capabilities included.',
  counts: { growth: purchases.length, meaningfulConfigurations: meaningful.length, capabilities: run.capabilities?.length ?? 0 },
  maximumEmptySeconds: empty[0]?.seconds ?? null,
  recordedNo60MinuteEmptyInterval: (empty[0]?.seconds ?? Infinity) <= 3600,
  longestEmptyIntervals: empty.slice(0, 12), longestGrowthIntervals: gaps(growth).slice(0, 12),
  workload: pacingWorkload(run),
  windows: { growth10m: windows(growth, 600), opportunity30m: windows(opportunities, 1800),
    capability4h: windows(unique(run.capabilities ?? []), 14400) }
}
writeFileSync(output, JSON.stringify(result, null, 2))
console.log(JSON.stringify({ hours: run.hours, maximumEmptySeconds: result.maximumEmptySeconds,
  recordedNo60MinuteEmptyInterval: result.recordedNo60MinuteEmptyInterval, counts: result.counts, windows: result.windows }))
