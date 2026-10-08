import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

// Offline summary of Firefox Profiler's processed shared-table format.
// Usage: node docs/reviews/2026-10-08/firefox-hover-profile/summarize.mjs profile.json.gz 4 [summary.json]
const [input, mainIndexText, output] = process.argv.slice(2)
const mainIndex = Number(mainIndexText)
if (!input || mainIndexText === undefined || !Number.isInteger(mainIndex)) {
  throw new Error('Usage: summarize.mjs profile.json[.gz] main-thread-index [summary.json]')
}
const bytes = await fs.readFile(input)
const json = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes
const profile = JSON.parse(json.toString('utf8'))
const { shared, meta, threads } = profile
if (!shared?.stackTable?.prefixOffset || !shared.frameTable?.flags || !shared.funcTable?.flags) {
  throw new Error('Expected a processed Firefox profile with shared tables, flags and prefixOffset')
}
const main = threads[mainIndex]
if (!main || main.name !== 'GeckoMain') throw new Error('Select the game content GeckoMain thread explicitly')
const origin = meta.profilingStartTime, end = meta.profilingEndTime - origin
if (!Number.isFinite(origin) || !Number.isFinite(end)) throw new Error('Missing recording boundaries')
const strings = shared.stringArray, frames = shared.frameTable, funcs = shared.funcTable, stacks = shared.stackTable
const round = n => Math.round(n * 100) / 100
const safeName = name => String(name).replace(/\bdata:.*$/, '[image URL omitted]').slice(0, 240)
const functionInfo = id => ({ name: safeName(strings[funcs.name[id]]),
  ...(funcs.flags[id] & 8 ? { sourceIndex: funcs.source[id] } : {}),
  ...(funcs.flags[id] & 16 ? { line: funcs.lineNumber[id] } : {}),
  ...(funcs.flags[id] & 32 ? { column: funcs.columnNumber[id] } : {}),
})
const cache = new Map()
function stackInfo(index) {
  if (index == null) return { frames: [], functions: [], category: 'Other' }
  if (cache.has(index)) return cache.get(index)
  const chain = []
  for (let i = index; i != null;) {
    if (i < 0 || i >= stacks.length || chain.length > stacks.length) throw new Error('Invalid stack prefix')
    chain.push(stacks.frame[i])
    const offset = stacks.prefixOffset[i]
    if (offset < 0) throw new Error('Invalid stack prefix offset')
    i = offset === 0 ? null : i - offset
  }
  // Uncategorized frames inherit the nearest categorized ancestor.
  const categorized = chain.find(f => frames.flags[f] & 4)
  const info = { frames: chain, functions: chain.map(f => frames.func[f]),
    category: categorized === undefined ? 'Other' : meta.categories[frames.category[categorized]].name }
  cache.set(index, info)
  return info
}
const cpuScale = { ns: 1e6, '\u00b5s': 1e3, us: 1e3 }[meta.sampleUnits?.threadCPUDelta ?? 'ns']
const cpuMs = (t, i) => cpuScale ? (t.samples.threadCPUDelta?.[i] ?? 0) / cpuScale : null
const top = (counts, limit = 8) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit)
  .map(([id, samples]) => ({ ...functionInfo(id), samples }))
function summarizeThread(t, fromMs = 0, toMs = end) {
  const categories = {}, js = new Map()
  let count = 0, cpu = 0, maxDelay = 0
  for (let i = 0; i < t.samples.length; i++) {
    const time = t.samples.time[i] - origin
    if (time < fromMs || time > toMs) continue
    count++; cpu += cpuMs(t, i) ?? 0
    maxDelay = Math.max(maxDelay, t.samples.eventDelay?.[i] ?? 0)
    const s = stackInfo(t.samples.stack[i])
    categories[s.category] = (categories[s.category] ?? 0) + 1
    const leafJS = s.functions.find(fn => funcs.flags[fn] & 1)
    if (leafJS !== undefined) js.set(leafJS, (js.get(leafJS) ?? 0) + 1)
  }
  return { name: t.name, pid: t.pid, tid: t.tid, samples: count, cpuMs: cpuScale ? round(cpu) : null,
    idleSamples: categories.Idle ?? 0, idleSamplePercent: count ? round(100 * (categories.Idle ?? 0) / count) : 0,
    maxSampleEventDelayMs: round(maxDelay), categories, jsLeafSamples: top(js) }
}
function markers(t) {
  const completed = [], instants = [], opened = new Map(), m = t.markers
  for (let i = 0; i < m.length; i++) {
    const name = strings[m.name[i]], type = m.data[i]?.type ?? name, phase = m.phase[i]
    const item = { name, type, fromMs: m.startTime[i] - origin, toMs: m.endTime[i] - origin,
      ...(m.data[i]?.innerWindowID !== undefined ? { innerWindowID: m.data[i].innerWindowID } : {}),
      ...(type === 'DOMEvent' ? { eventType: m.data[i].eventType } : {}) }
    if (phase === 0) instants.push({ name, type, atMs: item.fromMs, innerWindowID: item.innerWindowID })
    else if (phase === 1) completed.push({ ...item, ms: item.toMs - item.fromMs })
    else if (phase === 2) { const open = opened.get(name) ?? []; open.push(item); opened.set(name, open) }
    else if (phase === 3) {
      const start = opened.get(name)?.pop()
      if (start) completed.push({ ...start, toMs: item.toMs, ms: item.toMs - start.fromMs })
    }
  }
  return { completed, instants }
}
const mainMarkers = markers(main)
const markerInfo = m => ({ ...m, fromMs: round(m.fromMs), toMs: round(m.toMs), ms: round(m.ms) })
const waits = mainMarkers.instants.filter(m => m.name === 'RefreshDriverTick waiting for paint')
const compositor = threads.filter(t => t.name === 'Compositor').flatMap(t => markers(t).completed)
const contentFrames = compositor.filter(m => m.type === 'CONTENT_FRAME_TIME').sort((a, b) => b.ms - a.ms)
const longTasks = mainMarkers.completed.filter(m => m.type === 'MainThreadLongTask').sort((a, b) => a.fromMs - b.fromMs)
const gc = mainMarkers.completed.filter(m => ['GCMinor', 'GCSlice', 'CC', 'CCSlice'].includes(m.type))
const events = {}
for (const m of mainMarkers.completed.filter(m => m.type === 'DOMEvent')) {
  const s = events[m.eventType] ??= { count: 0, maxMs: 0, totalMs: 0 }
  s.count++; s.maxMs = Math.max(s.maxMs, m.ms); s.totalMs += m.ms
}
for (const s of Object.values(events)) { s.maxMs = round(s.maxMs); s.totalMs = round(s.totalMs) }
const canvasReads = []
for (let id = 0; id < funcs.length; id++) if (strings[funcs.name[id]] === 'HTMLCanvasElement.toDataURL') {
  const jsParents = new Map(), bins = new Map()
  let count = 0, sleeping = 0
  for (let i = 0; i < main.samples.length; i++) {
    const s = stackInfo(main.samples.stack[i])
    if (!s.functions.includes(id)) continue
    count++
    if (strings[funcs.name[s.functions[0]]] === '__syscall_cancel_arch') sleeping++
    const js = s.functions.find(fn => funcs.flags[fn] & 1)
    if (js !== undefined) jsParents.set(js, (jsParents.get(js) ?? 0) + 1)
    const bin = Math.floor((main.samples.time[i] - origin) / 100)
    bins.set(bin, (bins.get(bin) ?? 0) + 1)
  }
  if (count) canvasReads.push({ ...functionInfo(id), samples: count, syscallWaitSamples: sleeping,
    jsParents: top(jsParents), bins: [...bins].map(([bin, samples]) => ({ fromMs: bin * 100, samples })) })
}
function windowInfo(label, fromMs, toMs) {
  const ticks = mainMarkers.completed.filter(m => m.name === 'RefreshDriverTick' && m.fromMs >= fromMs && m.fromMs <= toMs)
  return { label, fromMs: round(fromMs), toMs: round(toMs), threads: threads.map((t, threadIndex) => ({ threadIndex, ...summarizeThread(t, fromMs, toMs) })),
    waitingForPaintCount: waits.filter(m => m.atMs >= fromMs && m.atMs <= toMs).length,
    refreshTickCount: ticks.length, maxRefreshTickMs: round(Math.max(0, ...ticks.map(m => m.ms))),
    ...(ticks.length <= 8 ? { refreshTicks: ticks.map(markerInfo) } : {}) }
}
const result = {
  input: { filename: path.basename(input), sha256: createHash('sha256').update(bytes).digest('hex'), compressedBytes: bytes.length, jsonBytes: json.length },
  recording: { product: meta.product, gecko: meta.misc, platform: meta.oscpu, cpu: meta.CPUName, intervalMs: meta.interval,
    durationMs: round(end), processedVersion: meta.preprocessedProfileVersion, activeTabID: meta.configuration?.activeTabID,
    cpuDeltaUnit: meta.sampleUnits?.threadCPUDelta ?? 'ns', threadFilters: meta.configuration?.threads,
    activeWindowIDs: profile.pages.filter(page => page.tabID === meta.configuration?.activeTabID).map(page => page.innerWindowID) },
  mainThreadIndex: mainIndex,
  threads: threads.map((t, threadIndex) => ({ threadIndex, ...summarizeThread(t) })),
  main: { longTasks: longTasks.map(markerInfo), eventStats: events, canvasReadbacks: canvasReads,
    gc: { count: gc.length, totalMs: round(gc.reduce((sum, m) => sum + m.ms, 0)), maxMs: round(Math.max(0, ...gc.map(m => m.ms))) },
    waitingForPaintCount: waits.length },
  longestContentFrames: contentFrames.slice(0, 8).map(markerInfo),
  longestContentBuilds: compositor.filter(m => m.type === 'CONTENT_FULL_PAINT_TIME').sort((a, b) => b.ms - a.ms).slice(0, 8).map(markerInfo),
  // These boundaries are specific to this recording, not automatic action detection.
  windows: [windowInfo('initial thumbnail work', 5180, 6200), windowInfo('later hover period', 14050, end),
    ...(contentFrames[0] ? [windowInfo('longest content frame', contentFrames[0].fromMs, contentFrames[0].toMs)] : [])],
}
if (output) await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n')
else console.log(JSON.stringify(result, null, 2))
