import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createServer } from 'vite'
import { makeUnifiedAnalyzer, fieldMultiplier } from './ley-unified-rules.mjs'
import { incidenceGraph, makeStructureProvider, fitProofWeight } from './ley-complete-rules.mjs'
import { chainAssignments, evaluateChain } from './ley-density-rules.mjs'
import { evaluateUnified } from './ley-unified-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-structure-experiment')
const prev = JSON.parse(gunzipSync(await fs.readFile('docs/reviews/2026-10-23/ley-unified-experiment/audit.json.gz')).toString())
const field = prev.variants.find(v => v.id === 'root'), cacheDir = `F:/temp/codex/ley-structure-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const sum = xs => xs.reduce((a, b) => a + b, 0)
const mean = xs => Math.exp(sum(xs.map(Math.log)) / xs.length)
const range = xs => [Math.min(...xs), Math.max(...xs)]
const unique = xs => [...new Set(xs)]
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { chord, analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const baseAnalyzer = makeUnifiedAnalyzer(geo, chord), weights = {}
  const layouts = prev.layouts.map(l => ({ id: l.id, points: l.points, lines: l.lines, paths: l.paths,
    category: l.category, origin: l.origin, reference: l.reference, probeType: l.probeType, minGap: l.minGap,
    overlapFraction: l.overlapFraction, analysis: {}, relations: {} }))
  const classic = layouts.filter(l => l.category === 'classic')
  const patterns = classic.map(l => {
    const tracks = geo.physicalTracks(baseAnalyzer.normalize(l.lines))
    return { id: l.id.slice(8), graph: incidenceGraph(l.points.length, tracks.map(t => l.points.flatMap((p, i) => geo.onTrack(t, p) ? [i] : []))) }
  })
  const structures = makeStructureProvider(patterns, weights), analyzer = makeUnifiedAnalyzer(geo, chord, [structures.provider])
  const save = gunzipSync(await fs.readFile(prev.source)).toString(), contexts = {}
  for (const p of prev.profiles) {
    const game = new Game(deserialize(save))
    game.state.research.push('r.ley.tangent', 'r.ley.orbit', 'r.ley.junction')
    if (p.id === 'full') {
      game.state.research.push('r.d.ley.spellcraft'); game.state.researchLv['r.d.ley.spellcraft'] = 5
      game.state.upgrades['rw.spellcraft'] = 3
      for (const family of ['tangent', 'orbit', 'junction']) game.state.stars.push(`s5.spellcraft.${family}`)
    }
    for (const n of R.leyNamed.all()) game.state.flags[`ley.${n.id}`] = 1
    game.invalidate(); contexts[p.id] = game.leyCtx()
  }
  const native = (l, p) => analyzeLey(l.points, l.lines, contexts[p], R.leyRules.all(), R.leyNamed.all())
  const features = (l, p, whole = true) => (whole ? analyzer : baseAnalyzer).features(l.points, l.lines, prev.coefficients[p])
  const multiplier = (l, p, whole = true) => analyzer.score(features(l, p, whole), field).map(s => fieldMultiplier(s, field))
  const calibration = []
  for (const l of classic) {
    const id = l.id.slice(8), target = mean(Object.values(native(l, 'base').mul))
    const result = fitProofWeight(weight => { weights[id] = weight; return mean(multiplier(l, 'base')) }, target)
    weights[id] = result.weight
    calibration.push({ rule: id, profile: 'base', targetLayout: l.id, ...result })
    console.log(JSON.stringify({ phase: 'calibrate', ...calibration.at(-1), searches: structures.stats.searches }))
  }
  // Keep the calibration examples fixed; evaluate separate scales and affine images.
  /** @type {[string, number, number, number][]} */
  const transforms = [
    ['compressed-75', .75, .75, 0], ['compressed-50', .5, .5, 0], ['compressed-25', .25, .25, 0],
    ['affine', .9, .8, .37], ['rotated', 1, 1, -.41],
  ]
  for (const l of classic) for (const [id, sx, sy, angle] of transforms) {
    const transform = p => ({ ...p, x: p.x * sx * Math.cos(angle) - p.y * sy * Math.sin(angle), y: p.x * sx * Math.sin(angle) + p.y * sy * Math.cos(angle) })
    const points = l.points.map(transform), lines = l.lines.map(line => ({ ...line, a: transform(line.a), b: transform(line.b) }))
    layouts.push({ id: `${l.id}/${id}`, points, lines, paths: lines.map(geo.strokePath), reference: l.id,
      origin: 'structure-holdout', category: 'holdout', analysis: {}, relations: {},
      minGap: Math.min(...points.flatMap((p, i) => points.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y)))) })
  }
  let featureCount = 0
  function analyze(l) {
    for (const p of prev.profiles) {
      const f = features(l, p.id), local = features(l, p.id, false), current = native(l, p.id)
      const localScores = analyzer.score(local, field), wholeScores = analyzer.score(f, field)
      l.analysis[p.id] = {
        current: { mul: l.points.map(p => current.mul[p.id]), scores: l.points.map(p => ((current.mul[p.id] - 1) / field.scale + 1) ** 2 - 1) },
        local: { mul: localScores.map(s => fieldMultiplier(s, field)), scores: localScores },
        whole: { mul: wholeScores.map(s => fieldMultiplier(s, field)), scores: wholeScores },
      }
      l.relations[p.id] = { counts: f.relationCounts, crowding: f.crowding }
      featureCount += 2
    }
  }
  for (const [i, l] of layouts.entries()) {
    analyze(l)
    if (i % 100 === 0) console.log(JSON.stringify({ phase: 'geometry', completed: i + 1, ...structures.stats }))
  }
  const reoptimizedCore = new Map()
  let seed = 2026102308
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  const searchProfile = prev.profiles[0], searchAmp = searchProfile.amps[0]
  for (const l of layouts.filter(l => l.origin === 'core-tail')) {
    const coreId = l.id.match(/classic-([a-z]+)-tail/)[1], locked = classic.find(c => c.id === `classic-${coreId}`).lines.length
    const pool = []
    l.points.forEach((a, i) => l.points.slice(i + 1).forEach(b => {
      pool.push({ id: 'candidate', a, b })
      for (const [from, to] of [[a, b], [b, a]]) for (const side of [-1, 1]) {
        const line = geo.tangentStroke('candidate', from, to, side)
        if (line) pool.push(line)
      }
    }))
    const evaluate = lines => {
      const mul = multiplier({ ...l, lines }, 'base')
      return Math.max(...chainAssignments(mul, l.points.length - 1).map(plan => evaluateChain(mul, plan, searchAmp.sourceRatio, searchProfile, searchAmp)))
    }
    const lines = [...l.lines]; let value = evaluate(lines)
    for (let trial = 0; trial < 40; trial++) {
      const index = locked + Math.floor(random() * (lines.length - locked)), before = lines[index]
      lines[index] = pool[Math.floor(random() * pool.length)]
      const next = evaluate(lines)
      if (next > value + Math.abs(value) * 1e-12) value = next; else lines[index] = before
    }
    const next = { ...l, id: `${l.id}/structure-search`, origin: 'structure-search',
      lines: lines.map((line, i) => ({ ...line, id: `l${i}` })), paths: lines.map(geo.strokePath), analysis: {}, relations: {} }
    analyze(next); layouts.push(next); reoptimizedCore.set(l.id, next.id)
  }
  console.log(JSON.stringify({ phase: 'core-search', candidates: reoptimizedCore.size, ...structures.stats }))
  assert.equal(structures.stats.exhausted, 0)
  if (process.argv.includes('--geometry-only')) {
    console.log(JSON.stringify({ calibration, named: classic.map(l => ({ id: l.id, ...l.analysis.base, relations: l.relations.base })), stats: structures.stats }))
    process.exitCode = 0
  } else {
    const variants = ['current', 'local', 'whole'].flatMap(geometry => ['native', 'cumulative'].map(flow => ({ id: `${geometry}/${flow}`, geometry, flow })))
    function best(candidates, p, amp, depth, x, v) {
      let result
      for (const l of candidates) {
        const a = l.analysis[p.id][v.geometry]
        const plans = chainAssignments(v.flow === 'native' ? a.mul : a.scores, depth)
        for (const plan of plans) {
          const value = v.flow === 'native' ? evaluateChain(a.mul, plan, x, p, amp) : evaluateUnified(a.scores, plan, x, p, amp, field)
          if (!result || value > result.value) result = { layout: l.id, ...plan, value }
        }
      }
      return result
    }
    const results = [], normal = [], stress = [], core = [], holdouts = [], steps = []
    const examples = layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')
    for (const p of prev.profiles) for (const amp of p.amps) {
      for (const e of [...examples, ...classic]) {
        const pool = layouts.filter(l => l.points.length === e.points.length && l.lines.length === e.lines.length)
        const groups = e.category === 'classic' ? { crafted: [e] } : { crafted: [e], plain: pool.filter(l => l.category === 'plain'), dense: pool.filter(l => l.category === 'dense') }
        for (const depth of unique([1, 2, 4, 8, 16].map(d => Math.min(d, e.points.length - 1)))) for (const input of [
          { id: 'actual', x: amp.sourceRatio }, { id: 'low', x: 1e-36 }, { id: 'capacity', x: 1 }, { id: 'saturated', x: 1e6 },
        ]) {
          const baseline = best([e], p, amp, depth, input.x, variants[0])
          for (const v of variants) {
            const winners = Object.fromEntries(Object.entries(groups).map(([key, ls]) => [key, best(ls, p, amp, depth, input.x, v)]))
            const row = { profile: p.id, amp: amp.id, example: e.id, variant: v.id, depth, input: input.id, x: input.x, winners,
              newOverCurrent: winners.crafted.value / baseline.value,
              craftedToDense: winners.dense && winners.crafted.value / winners.dense.value,
              denseToPlain: winners.dense && winners.dense.value / winners.plain.value }
            if (e.category === 'classic') normal.push(row); else results.push(row)
            if (depth === e.points.length - 1 && v.geometry === 'whole') {
              const high = { ...p, stats: { ...p.stats, 'amp.fullDepth': 16 } }
              const final = Object.fromEntries(Object.entries(groups).map(([key, ls]) => [key, best(ls, high, amp, depth, input.x, v)]))
              stress.push({ ...row, winners: final, craftedToDense: final.dense && final.crafted.value / final.dense.value })
            }
          }
        }
      }
      for (const pair of prev.coreResults.filter(pair => pair.profile === p.id)) {
        const arranged = layouts.find(l => l.id === (reoptimizedCore.get(pair.arranged) ?? pair.arranged)), dense = layouts.find(l => l.id === (reoptimizedCore.get(pair.dense) ?? pair.dense))
        if (!arranged) continue
        const depth = dense.points.length - 1
        for (const v of variants) {
          const a = best([arranged], p, amp, depth, amp.sourceRatio, v), b = best([dense], p, amp, depth, amp.sourceRatio, v)
          core.push({ profile: p.id, amp: amp.id, variant: v.id, core: pair.core, depth, arranged: a, dense: b, arrangedToDense: a.value / b.value })
        }
      }
    }
    for (const l of layouts.filter(l => l.origin === 'structure-holdout')) for (const p of prev.profiles) {
      const base = l.analysis[p.id].current.mul, next = l.analysis[p.id].whole.mul
      holdouts.push({ id: l.id, profile: p.id, minGap: l.minGap, newOverCurrent: mean(next) / mean(base),
        pointRatios: range(next.map((x, i) => x / base[i])), ownProofs: l.relations[p.id].counts[`structure:${l.reference.slice(8)}`] ?? 0 })
    }
    for (const l of [...examples, ...classic]) for (const p of prev.profiles) for (let i = 0; i <= l.lines.length; i++) {
      const scores = analyzer.score(features({ ...l, lines: l.lines.slice(0, i) }, p.id), field)
      steps.push({ example: l.id, profile: p.id, step: i, mean: mean(scores.map(s => fieldMultiplier(s, field))), field: fieldMultiplier(sum(scores), field) })
    }
    const summary = { layouts: layouts.length, featureCount, matcher: structures.stats, calibration,
      variants: variants.map(v => { const rows = results.filter(r => r.variant === v.id); return { id: v.id, cases: rows.length,
        craftedToDense: range(rows.map(r => r.craftedToDense)), denseWins: rows.filter(r => r.craftedToDense < 1 - 1e-9).length,
        denseToPlain: range(rows.map(r => r.denseToPlain)) } }),
      normal: classic.flatMap(l => prev.profiles.map(p => ({ id: l.id, profile: p.id, old: l.analysis[p.id].current.mul,
        local: l.analysis[p.id].local.mul, whole: l.analysis[p.id].whole.mul, relationCounts: l.relations[p.id].counts }))),
      prefixDrops: steps.filter(r => r.step > 0 && r.field + 1e-8 < steps.find(q => q.example === r.example && q.profile === r.profile && q.step === r.step - 1).field),
      holdouts }
    const data = { source: prev.source, sourceSha256: prev.sourceSha256, fingerprints: prev.fingerprints, coefficients: prev.coefficients,
      profiles: prev.profiles, field, weights, patterns: patterns.map(p => ({ id: p.id, pointCount: p.graph.pointCount,
        memberships: p.graph.links.slice(p.graph.pointCount).map(ns => [...ns]) })), variants, layouts, calibration, results, normal, stress, core, holdouts, steps, summary }
    await fs.mkdir(out, { recursive: true })
    await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify(data)))
    await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
    console.log(JSON.stringify({ calibration, matcher: structures.stats, summary: summary.variants, prefixDrops: summary.prefixDrops }))
  }
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
