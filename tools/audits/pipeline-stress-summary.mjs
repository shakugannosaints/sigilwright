import fs from 'node:fs'
import path from 'node:path'

const [input, build, output] = process.argv.slice(2)
if (!input || !build) throw new Error('Usage: node tools/audits/pipeline-stress-summary.mjs <cli-output> <build-directory> [json-output]')
const raw = fs.readFileSync(input, 'utf8').replace(/\r/g, ''), start = raw.indexOf('### Result\n')
if (start < 0) throw new Error(raw.slice(0, 2000))
const body = raw.slice(start + '### Result\n'.length).split('\n### Ran Playwright code')[0].trim()
const run = JSON.parse(body), maps = new Map(), locations = new Map(), alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function locate(f) {
  if (!f.url) return f.functionName || '(native)'
  const cacheKey = `${f.url}:${f.lineNumber}:${f.columnNumber}`
  if (locations.has(cacheKey)) return locations.get(cacheKey)
  const name = path.basename(new URL(f.url).pathname)
  if (!maps.has(name)) {
    const filename = path.join(build, 'assets', name + '.map')
    if (!fs.existsSync(filename)) maps.set(name, null)
    else {
      const map = JSON.parse(fs.readFileSync(filename, 'utf8')), lines = []
      let source = 0, line = 0, column = 0, symbol = 0
      for (const encoded of map.mappings.split(';')) {
        let generated = 0; const segments = []
        for (const segment of encoded.split(',')) {
          if (!segment) continue
          const fields = []; let value = 0, shift = 0
          for (const ch of segment) {
            const n = alphabet.indexOf(ch); value |= (n & 31) << shift
            if (n & 32) shift += 5
            else { fields.push((value & 1 ? -1 : 1) * (value >>> 1)); value = shift = 0 }
          }
          generated += fields[0]
          if (fields.length >= 4) {
            source += fields[1]; line += fields[2]; column += fields[3]
            if (fields.length === 5) symbol += fields[4]
            segments.push({ generated, source, line, column, symbol: fields.length === 5 ? symbol : undefined })
          }
        }
        lines.push(segments)
      }
      maps.set(name, { map, lines })
    }
  }
  const entry = maps.get(name), segments = entry?.lines[f.lineNumber] ?? []
  let left = 0, right = segments.length
  while (left < right) { const middle = (left + right) >>> 1; if (segments[middle].generated <= f.columnNumber) left = middle + 1; else right = middle }
  const found = segments[left - 1]
  if (!found) return `${f.functionName} ${name}:${f.lineNumber + 1}:${f.columnNumber + 1}`
  const source = entry.map.sources[found.source].replace(/^.*?(?=(?:src|node_modules|tests)\/)/, '')
  const result = `${found.symbol === undefined ? f.functionName : entry.map.names[found.symbol]} ${source}:${found.line + 1}`
  locations.set(cacheKey, result)
  return result
}
const round = n => +n.toFixed(1)
const stats = values => {
  const xs = [...values].sort((a, b) => a - b)
  return { count: xs.length, p50: round(xs[Math.floor(xs.length * .5)] ?? 0), p95: round(xs[Math.floor(xs.length * .95)] ?? 0), max: round(xs.at(-1) ?? 0), total: round(xs.reduce((a, b) => a + b, 0)) }
}
const summary = { kind: run.kind, count: run.count, browser: run.browser, viewport: run.viewport, settled: run.settled, opened: run.opened,
  errors: run.final.telemetry.errors, stages: [], background: run.final.telemetry.workers.map(w => ({ role: w.name, posts: stats(w.posts.map(x => x.ms)),
    solve: stats(w.replies.filter(x => x.type === 'performance').map(x => x.ms)), paints: w.replies.filter(x => x.stats).map(x => x.stats) })) }
for (let i = 0; i < run.stages.length; i++) {
  const phase = run.stages[i], end = run.stages[i + 1] ?? run.final, between = x => x.at >= phase.at && x.at < end.at
  const cp = run.profiles.find(p => p.phase === phase.name)?.profile
  const self = new Map(), inclusive = new Map()
  if (cp) {
    const nodes = new Map(cp.nodes.map(n => [n.id, n])), parents = new Map()
    for (const n of cp.nodes) for (const child of n.children ?? []) parents.set(child, n.id)
    for (let k = 0; k < (cp.samples?.length ?? 0); k++) {
      const id = cp.samples[k], ms = (cp.timeDeltas[k] ?? 1000) / 1000, label = locate(nodes.get(id).callFrame)
      self.set(label, (self.get(label) ?? 0) + ms)
      const seen = new Set()
      for (let current = id; current; current = parents.get(current)) {
        const name = locate(nodes.get(current).callFrame)
        if (seen.has(name)) continue
        seen.add(name); inclusive.set(name, (inclusive.get(name) ?? 0) + ms)
      }
    }
  }
  const top = map => [...map].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([name, ms]) => ({ name, ms: round(ms) }))
  summary.stages.push({ name: phase.name, wallMs: round(end.at - phase.at), ticks: (end.ticks ?? run.final.ticks) - phase.ticks,
    gameSeconds: round(end.playTime - phase.playTime), longtasks: stats(run.final.telemetry.longtasks.filter(between).map(x => x.ms)),
    frames: stats(run.final.telemetry.frames.filter(between).map(x => x.ms)),
    calls: run.final.telemetry.calls.filter(between).sort((a, b) => b.ms - a.ms).slice(0, 12),
    main: run.final.main.filter(between), self: top(self), inclusive: top(inclusive) })
}
if (output) fs.writeFileSync(output, JSON.stringify(summary, null, 2))
console.log(JSON.stringify(summary, null, 2))
