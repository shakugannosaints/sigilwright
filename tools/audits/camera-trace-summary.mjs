import fs from 'node:fs'
import { createHash } from 'node:crypto'
const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('Usage: node tools/audits/camera-trace-summary.mjs <cli-output> <summary.json>')
const raw = fs.readFileSync(input, 'utf8'), text = raw.replace(/\r/g, '')
const run = JSON.parse(text.split('### Result\n')[1].split('\n### Ran Playwright code')[0])
if (run.errors.length || !run.diagnosticOnly) throw new Error('Trace incomplete')
const events = run.traceEvents, threads = new Map(), stacks = new Map(), complete = []
for (const e of events) {
  const key = `${e.pid}/${e.tid}`
  if (e.ph === 'M' && e.name === 'thread_name') threads.set(key, e.args.name)
  if (e.ph === 'X' && e.dur >= 0) complete.push(e)
  else if (e.ph === 'B') { const stack = stacks.get(key) ?? []; stack.push(e); stacks.set(key, stack) }
  else if (e.ph === 'E') { const begin = stacks.get(key)?.pop(); if (begin && e.ts >= begin.ts) complete.push({ ...begin, dur: e.ts - begin.ts }) }
}
const markers = run.stages.map(s => ({ ...s, ts: events.find(e => e.name === 'camera-trace-' + s.name)?.ts }))
if (markers.some(m => !Number.isFinite(m.ts))) throw new Error('Missing timeline markers')
const stages = markers.slice(0, -1).map((start, i) => {
  const end = markers[i + 1], rows = complete.filter(e => e.ts >= start.ts && e.ts < end.ts), totals = new Map()
  for (const e of rows) {
    const key = `${e.pid}/${e.tid} ${threads.get(`${e.pid}/${e.tid}`) ?? ''} | ${e.name}`, row = totals.get(key) ?? { name: key, count: 0, totalMs: 0, maxMs: 0 }
    row.count++; row.totalMs += e.dur / 1000; row.maxMs = Math.max(row.maxMs, e.dur / 1000); totals.set(key, row)
  }
  const frames = run.frames.filter(f => f.at - f.ms >= start.at && f.at < end.at)
  return { name: start.name, wallMs: end.at - start.at, frameMax: Math.max(0, ...frames.map(f => f.ms)),
    over25: frames.filter(f => f.ms > 25).map(f => ({ at: f.at - start.at, ms: f.ms })),
    longest: rows.sort((a, b) => b.dur - a.dur).slice(0, 24).map(e => ({ thread: threads.get(`${e.pid}/${e.tid}`), pid: e.pid, tid: e.tid, event: e.name, ms: e.dur / 1000,
      offsetMs: (e.ts - start.ts) / 1000, data: ['FunctionCall', 'Paint', 'RasterTask'].includes(e.name) ? e.args : undefined })),
    renderWork: [...totals.values()].filter(r => /\| (Paint|PrePaint|UpdateLayoutTree|Layout|RasterTask|CompositeLayers|Commit|DrawFrame|GPUTask|SwapBuffers|FireAnimationFrame|EventDispatch)$/.test(r.name)),
    totals: [...totals.values()].sort((a, b) => b.totalMs - a.totalMs).slice(0, 40) }
})
const result = { kind: run.kind, diagnosticOnly: true, note: 'Browser tracing adds overhead. Per-thread event wall durations can include waits/descheduling; nested durations overlap. They are neither additive CPU busy time nor GPU execution time nor an independent frame benchmark.',
  rawSHA256: createHash('sha256').update(raw).digest('hex'), eventCount: events.length, categories: run.categories, threads: Object.fromEntries(threads), stages }
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(stages.map(s => ({ name: s.name, wallMs: s.wallMs, max: s.frameMax, longest: s.longest.slice(0, 5) })), null, 2))
