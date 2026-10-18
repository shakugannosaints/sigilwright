import fs from 'node:fs'
import { createHash } from 'node:crypto'
const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('Usage: node tools/audits/hover-trace-summary.mjs <cli-output> <summary.json>')
const raw = fs.readFileSync(input, 'utf8'), text = raw.replace(/\r/g, '')
const run = JSON.parse(text.split('### Result\n')[1].split('\n### Ran Playwright code')[0])
if (!run.diagnosticOnly || run.errors.length) throw new Error('Incomplete diagnostic')
const hover = run.stages.find(s => s.name === 'hover')
const start = run.traceEvents.find(e => e.name === 'hover-audit-hover')?.ts
const end = run.traceEvents.find(e => e.name === 'hover-audit-hover:end')?.ts
if (!start || !end) throw new Error('Missing hover markers')
const events = run.traceEvents.filter(e => e.ts >= start && e.ts < end)
const invalidations = new Map(), selectors = new Map()
for (const e of events.filter(e => /InvalidationTracking$/.test(e.name))) {
  const d = e.args?.data ?? {}, key = JSON.stringify({ event: e.name, node: d.nodeName, reason: d.reason, subtree: d.subtree, changedPseudo: d.changedPseudo })
  invalidations.set(key, (invalidations.get(key) ?? 0) + 1)
  for (const s of d.selectors ?? []) selectors.set(s.selector, (selectors.get(s.selector) ?? 0) + 1)
}
const styles = events.filter(e => e.name === 'UpdateLayoutTree' && e.ph === 'X')
const stats = values => {
  const xs = values.sort((a, b) => a - b)
  return { count: xs.length, total: xs.reduce((a, b) => a + b, 0), p95: xs[Math.floor(xs.length * .95)] ?? 0, max: xs.at(-1) ?? 0 }
}
const result = { kind: run.kind, isolation: run.isolation, diagnosticOnly: true, categories: run.categories,
  note: 'Trace adds overhead. Event durations can overlap and include waits. Thread durations are not GPU time. Use separate untraced runs for frame comparisons.',
  rawSHA256: createHash('sha256').update(raw).digest('hex'), hover,
  style: { wallMs: stats(styles.map(e => e.dur / 1000)), elements: stats(styles.map(e => e.args.elementCount ?? 0)),
    longest: styles.sort((a, b) => b.dur - a.dur).slice(0, 5).map(e => ({ ms: e.dur / 1000, elements: e.args.elementCount, threadMs: e.tdur === undefined ? undefined : e.tdur / 1000 })) },
  selectors: Object.fromEntries(selectors), invalidations: [...invalidations].sort((a, b) => b[1] - a[1]).map(([k, count]) => ({ ...JSON.parse(k), count })) }
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify({ kind: run.kind, isolation: run.isolation, style: result.style, selectors: result.selectors }, null, 2))
