import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createServer } from 'vite'
import { UNIFIED_VARIANTS, makeUnifiedAnalyzer, bestUnified, fieldMultiplier } from './ley-unified-rules.mjs'
import { bestChain } from './ley-density-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-unified-experiment')
const old = JSON.parse(gunzipSync(await fs.readFile('docs/reviews/2026-10-23/ley-density-experiment/audit.json.gz')))
const cacheDir = `F:/temp/codex/ley-unified-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
try {
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const { chord } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const analyzer = makeUnifiedAnalyzer(geo, chord), variant = UNIFIED_VARIANTS[1]
  const coefficients = Object.fromEntries(old.profiles.map(p => [p.id, {
    line: 1.4, ratio: .8, cross: 1,
    ...Object.fromEntries(['tangent', 'orbit', 'junction'].map(f => [f, p.spellcraft.strength * p.spellcraft.familyStrength[f]])),
  }]))
  const gap = pts => Math.min(...pts.flatMap((p, i) => pts.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y))))
  const sum = a => a.reduce((s, n) => s + n, 0)
  const layouts = old.layouts.map(l => ({ id: l.id, reference: l.reference, probeType: l.probeType, points: l.points, lines: l.lines,
    category: l.category, origin: l.origin, analysis: {}, features: {} }))
  const examples = layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')
  let seed = 2026102311, featureCalls = 0
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  const features = (points, lines, profile = 'base') => { featureCalls++; return analyzer.features(points, lines, coefficients[profile]) }
  const score = (points, lines) => sum(analyzer.score(features(points, lines), variant))
  function poolFor(points) {
    const pool = [], seen = new Set()
    const add = line => {
      if (!line || !geo.validStroke(line)) return
      const key = geo.strokePath(line)
      if (!seen.has(key)) { seen.add(key); pool.push({ ...line, id: `candidate${pool.length}` }) }
    }
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
      if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) < 1e-5) continue
      add({ a: points[i], b: points[j] })
      for (const [a, b] of [[i, j], [j, i]]) for (const side of [-1, 1]) add(geo.tangentStroke('t', points[a], points[b], side))
    }
    for (const focus of points) for (const p of points) if (p !== focus) {
      const radius = Math.hypot(p.x - focus.x, p.y - focus.y), angle = Math.atan2(p.y - focus.y, p.x - focus.x)
      if (radius < .054) continue
      for (const offset of [-1, 0, 1]) add(geo.makeArc('a', focus, radius, angle - (80 + offset * 35) * Math.PI / 180, 160 * Math.PI / 180))
    }
    return pool
  }
  function optimize(l, id, trials = 40, locked = 0) {
    const pool = poolFor(l.points), lines = [...l.lines]
    let value = score(l.points, lines)
    for (let i = 0; i < trials; i++) {
      const index = locked + Math.floor(random() * (lines.length - locked)), before = lines[index]
      if (!pool.length || index >= lines.length) break
      lines[index] = pool[Math.floor(random() * pool.length)]
      const next = score(l.points, lines)
      if (next > value + 1e-10) value = next
      else lines[index] = before
    }
    return { id, points: l.points, lines: lines.map((line, i) => ({ ...line, id: `l${i}` })),
      category: gap(l.points) < .107 ? 'dense' : 'plain', origin: 'mixed-search', analysis: {}, features: {} }
  }
  // Same search grammar for both overlap regimes. The labels only group results.
  for (const key of unique(examples.map(e => `${e.points.length}/${e.lines.length}`))) {
    const [n, ink] = key.split('/').map(Number)
    const seeds = layouts.filter(l => ['plain', 'dense'].includes(l.category) && l.points.length === n && l.lines.length === ink)
    for (let i = 0; i < 16; i++) {
      const group = seeds.filter(l => l.category === (i < 8 ? 'dense' : 'plain'))
      const l = group[Math.floor(i % 8 * (group.length - 1) / 7)]
      layouts.push(optimize(l, `${key}/mixed-search/${i}`))
    }
    console.log(JSON.stringify({ phase: 'mixed-search', budget: key, featureCalls }))
  }
  const coreComparisons = []
  for (const dense of layouts.filter(l => l.probeType === 'named-tail')) {
    const coreId = dense.id.match(/(classic-[a-z]+)-tail/)[1], core = layouts.find(l => l.id === coreId)
    const tail = dense.points.length - core.points.length, remaining = dense.lines.length - core.lines.length
    let best
    for (let center = 0; center < core.points.length; center++) for (let turn = 0; turn < 12; turn++) for (const radii of [[.22, .38], [.28, .5], [.2, .65]]) {
      const focus = core.points[center], rotation = turn * Math.PI / 6, points = core.points.map(p => ({ ...p })), lines = [...core.lines]
      for (let layer = 0; layer < 2; layer++) {
        const count = layer ? Math.ceil(tail / 2) : Math.floor(tail / 2)
        for (let j = 0; j < count; j++) points.push({ id: `p${points.length}`, ...geo.polar(focus, radii[layer], rotation + (count === 1 ? 0 : -Math.PI / 3 + j * Math.PI * 2 / 3 / (count - 1))), gen: false })
        lines.push(geo.makeArc(`tail${layer}`, focus, radii[layer], rotation - 80 * Math.PI / 180, 160 * Math.PI / 180))
      }
      if (gap(points) < .107 || points.some(p => Math.hypot(p.x, p.y) > .94) || lines.some(l => !geo.validStroke(l)) || remaining < 2) continue
      const pool = poolFor(points).filter(l => l.kind === 'segment')
      while (lines.length < dense.lines.length) {
        let choice, choiceScore = -Infinity
        // A deterministic bounded candidate scan keeps this audit reproducible.
        for (const line of pool.filter((_, i) => i % Math.max(1, Math.floor(pool.length / 48)) === 0)) {
          const value = score(points, [...lines, line])
          if (value > choiceScore) { choice = line; choiceScore = value }
        }
        if (!choice) break
        lines.push(choice)
      }
      if (lines.length !== dense.lines.length) continue
      const value = score(points, lines)
      if (!best || value > best.value) best = { value, points, lines }
    }
    const crowded = optimize(dense, `${dense.id}/optimized-tail`, 160, core.lines.length)
    crowded.origin = 'core-tail'; crowded.category = 'core-dense'; layouts.push(crowded)
    if (best) {
      const arranged = { id: `${dense.id}/arranged-tail`, points: best.points, lines: best.lines.map((l, i) => ({ ...l, id: `l${i}` })),
        category: 'core-arranged', origin: 'core-tail', analysis: {}, features: {} }
      layouts.push(arranged); coreComparisons.push({ core: coreId, dense: crowded.id, arranged: arranged.id, original: dense.id })
    } else coreComparisons.push({ core: coreId, dense: crowded.id, original: dense.id, unavailable: '两层扇弧语法在此预算与占位下未找到候选' })
    console.log(JSON.stringify({ phase: 'same-core', core: dense.id, found: !!best, featureCalls }))
  }
  for (const l of layouts) {
    l.minGap = gap(l.points); l.paths = l.lines.map(geo.strokePath)
    l.overlapFraction = l.points.filter(p => l.points.some(q => p !== q && Math.hypot(p.x - q.x, p.y - q.y) < .107)).length / l.points.length
    for (const p of old.profiles) {
      const f = features(l.points, l.lines, p.id)
      l.features[p.id] = { crowding: f.crowding, relationCounts: f.relationCounts, tracks: f.tracks }
      l.analysis[p.id] = Object.fromEntries(UNIFIED_VARIANTS.map(v => [v.id, analyzer.score(f, v)]))
    }
  }
  const results = [], stress = [], legacy = [], steps = [], holdouts = []
  for (const p of old.profiles) for (const amp of p.amps) for (const e of examples) {
    const pool = layouts.filter(l => l.points.length === e.points.length && l.lines.length === e.lines.length)
    const groups = { crafted: [e], plain: pool.filter(l => l.category === 'plain'), dense: pool.filter(l => l.category === 'dense') }
    for (const depth of unique([1, 2, 4, 8, 16].map(d => Math.min(d, e.points.length - 1)))) for (const input of [
      { id: 'actual', x: amp.sourceRatio }, { id: 'low', x: 1e-36 }, { id: 'capacity', x: 1 }, { id: 'saturated', x: 1e6 },
    ]) for (const v of UNIFIED_VARIANTS) {
      const winners = Object.fromEntries(Object.entries(groups).map(([key, candidates]) => [key, bestUnified(candidates, p, amp, depth, input.x, v)]))
      results.push({ profile: p.id, amp: amp.id, example: e.id, depth, input: input.id, x: input.x, variant: v.id, winners,
        craftedToDense: winners.crafted.value / winners.dense.value, denseToPlain: winners.dense.value / winners.plain.value,
        craftedToPlain: winners.crafted.value / winners.plain.value })
      if (depth === e.points.length - 1 && v.id === variant.id) {
        const highDepth = { ...p, stats: { ...p.stats, 'amp.fullDepth': 16 } }
        const full = Object.fromEntries(Object.entries(groups).map(([key, candidates]) => [key, bestUnified(candidates, highDepth, amp, depth, input.x, v)]))
        stress.push({ profile: p.id, amp: amp.id, example: e.id, input: input.id, normalRatio: winners.crafted.value / winners.dense.value,
          fullDepth16Ratio: full.crafted.value / full.dense.value, winners: full })
      }
      if (input.id === 'actual' && v.id === variant.id) {
        const original = old.layouts.find(l => l.id === e.id)
        const prev = bestChain([original], p, amp, depth, input.x, { id: 'current' })
        legacy.push({ profile: p.id, amp: amp.id, example: e.id, depth, newOverCurrent: winners.crafted.value / prev.value })
      }
    }
  }
  for (const e of examples) for (const p of old.profiles) for (let i = 0; i <= e.lines.length; i++) {
    const scores = analyzer.score(features(e.points, e.lines.slice(0, i), p.id), variant)
    steps.push({ example: e.id, profile: p.id, step: i, scores, multiplier: fieldMultiplier(sum(scores), variant) })
  }
  for (const l of layouts.filter(l => l.origin === 'holdout')) for (const p of old.profiles) {
    const e = examples.find(e => e.id === l.reference), pool = layouts.filter(q => q.category === 'dense' && q.points.length === l.points.length && q.lines.length === l.lines.length)
    const ratio = fieldMultiplier(sum(l.analysis[p.id][variant.id]), variant) / Math.max(...pool.map(q => fieldMultiplier(sum(q.analysis[p.id][variant.id]), variant)))
    holdouts.push({ id: l.id, profile: p.id, craftedToDense: ratio, original: e.id })
  }
  const coreResults = coreComparisons.flatMap(pair => old.profiles.map(p => {
    const l = id => layouts.find(l => l.id === id), value = id => fieldMultiplier(sum(l(id).analysis[p.id][variant.id]), variant)
    return { ...pair, profile: p.id, denseField: value(pair.dense), arrangedField: pair.arranged && value(pair.arranged),
      arrangedToDense: pair.arranged ? value(pair.arranged) / value(pair.dense) : undefined }
  }))
  const straightControls = []
  for (const p of old.profiles) for (const e of examples) {
    const pool = layouts.filter(l => ['plain', 'dense'].includes(l.category) && l.lines.every(line => !line.kind) &&
      l.points.length === e.points.length && l.lines.length === e.lines.length)
    const value = l => fieldMultiplier(sum(l.analysis[p.id][variant.id]), variant)
    const plain = pool.filter(l => l.category === 'plain').sort((a, b) => value(b) - value(a))[0]
    const dense = pool.filter(l => l.category === 'dense').sort((a, b) => value(b) - value(a))[0]
    straightControls.push({ profile: p.id, example: e.id, plain: plain.id, dense: dense.id,
      craftedToDense: value(e) / value(dense), denseToPlain: value(dense) / value(plain), craftedToPlain: value(e) / value(plain) })
  }
  const classic = layouts.filter(l => l.category === 'classic').flatMap(l => old.profiles.map(p => {
    const scores = l.analysis[p.id][variant.id], original = old.layouts.find(o => o.id === l.id)
    return { id: l.id, profile: p.id, newLocal: scores.map(s => fieldMultiplier(s, variant)), currentLocal: original.analysis[p.id].current.mul,
      cumulativeField: fieldMultiplier(sum(scores), variant), scores }
  }))
  const summary = { candidateCounts: Object.fromEntries(unique(layouts.map(l => l.origin)).map(o => [o, layouts.filter(l => l.origin === o).length])), featureCalls,
    variants: UNIFIED_VARIANTS.map(v => { const rows = results.filter(r => r.variant === v.id); return { id: v.id, cases: rows.length,
      craftedToDense: range(rows.map(r => r.craftedToDense)), denseToPlain: range(rows.map(r => r.denseToPlain)),
      denseWins: rows.filter(r => r.craftedToDense < 1 - 1e-9).length, plainWins: rows.filter(r => r.craftedToPlain < 1 - 1e-9).length } }),
    fullDepth16: range(stress.map(r => r.fullDepth16Ratio)), maxStressRatioChange: Math.max(...stress.map(r => Math.abs(r.fullDepth16Ratio / r.normalRatio - 1))),
    legacyNewOverCurrent: range(legacy.map(r => r.newOverCurrent)), core: coreResults,
    prefixDrops: steps.filter(r => r.step > 0 && r.multiplier + 1e-9 < steps.find(q => q.profile === r.profile && q.example === r.example && q.step === r.step - 1).multiplier),
    holdouts: range(holdouts.map(r => r.craftedToDense)), classic, straightControls }
  await fs.mkdir(out, { recursive: true })
  await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify({ variants: UNIFIED_VARIANTS, coefficients, profiles: old.profiles,
    source: old.source, sourceSha256: old.sourceSha256, fingerprints: old.fingerprints,
    layouts, results, stress, legacy, steps, holdouts, coreResults, classic, straightControls, summary })))
  await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify({ ...summary, classic: undefined, core: undefined }))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
function unique(xs) { return [...new Set(xs)] }
function range(xs) { return [Math.min(...xs), Math.max(...xs)] }
