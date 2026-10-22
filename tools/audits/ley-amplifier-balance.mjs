/** Equal-ink ley comparison using the current native amplifier solver. No balance edits. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'vite'

const smoke = process.argv.includes('--smoke')
const out = path.resolve(process.argv.find(x => x.startsWith('--out='))?.slice(6) ?? 'docs/reviews/2026-10-23/ley-amplifier-balance')
const trials = smoke ? 4 : 24, seed = 2026102301, started = Date.now()
let rng = seed, geometryCalls = 0, scalarCalls = 0, nativeCalls = 0, graphChecks = 0, maxError = 0
const random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32)
const cacheDir = path.resolve(`F:/temp/codex/ley-amplifier-balance-${process.pid}`)
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { makeArc, polar, LEY_RADIUS, validStroke, physicalTracks, strokePath } = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const { SPELLCRAFT_EXAMPLES } = await server.ssrLoadModule('/src/content/ley/spellcraft-examples.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { generatorRates, amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const sourcePath = 'docs/reviews/2026-10-17/planar-color-calibration/data/optimized-post-final.txt.gz'
  const sourceBytes = await fs.readFile(sourcePath), sourceSave = gunzipSync(sourceBytes).toString()
  const previous = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const ampCandidate = previous.finalists.find(c => c.id === previous.winners['optimized/middle'])
  const sourceDesign = previous.profile.referenceSupply.design
  const profiles = []
  for (const level of ['base', 'full']) {
    const game = new Game(deserialize(sourceSave)), before = game.leyCtx()
    for (const id of ['r.ley.tangent', 'r.ley.orbit', 'r.ley.junction']) if (!game.hasResearch(id)) game.state.research.push(id)
    if (level === 'full') {
      game.state.research.push('r.d.ley.spellcraft'); game.state.researchLv['r.d.ley.spellcraft'] = 5
      game.state.upgrades['rw.spellcraft'] = 3
      for (const family of ['tangent', 'orbit', 'junction']) game.state.stars.push(`s5.spellcraft.${family}`)
    }
    const collectedBefore = R.leyNamed.all().filter(n => game.namedCollected(n.id, true)).map(n => n.id)
    for (const n of R.leyNamed.all()) game.state.flags[`ley.${n.id}`] = 1
    game.invalidate()
    const improvedId = game.createDesign('Audit: existing optimized amplifier', ampCandidate.doc)
    // Clear placement so the real archived source has a neutral starting multiplier.
    game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] })
    const sourceNode = { id: 'source', type: 'sigil', design: sourceDesign, x: 0, y: 0 }
    const sourceEnv = game.nodeEnv(sourceNode), sourceFlow = generatorRates(sourceEnv)
    const D = game.state.res.mana.constructor, unit = game.flowUnit().unit
    assert(sourceEnv.analysis?.kind === 'generator' && new D(sourceFlow.fire).gt(0))
    const amps = [
      ['reference', previous.profile.referenceSupply.referenceAmplifier],
      ['optimized', improvedId],
    ].map(([id, design]) => {
      const node = { id: 'amp', type: 'sigil', design, x: 0, y: 0 }, env = game.nodeEnv(node)
      assert.equal(env.analysis.kind, 'amplifier'); assert(!env.analysis.economy?.amplifierInk)
      const capacity = amplifierCapacity(env), coating = env.analysis.economy?.paint?.amplifier
      return { id, design, env, capacity, m: env.analysis.m, T: env.analysis.T,
        paintCapacity: coating?.capacity ?? 1, paintFollow: coating?.follow ?? 0,
        sourceRatio: unit.mul(sourceFlow.fire).div(capacity).toNumber() }
    })
    profiles.push({ id: level, game, D, unit, sourceFlow, sourceDesign, amps, ctx: game.leyCtx(),
      follow: game.stats.get('amp.follow'), efficiency: game.stats.get('amp.efficiency'), fullDepth: game.stats.get('amp.fullDepth'), limit: game.stats.get('amp.chain'),
      summary: { id: level, sourceDesign, sourceName: game.state.designs[sourceDesign].name,
        sourceFire: unit.mul(sourceFlow.fire).toString(), ward: game.state.ward,
        stats: Object.fromEntries(['slots', 'ley.lines', 'amp.chain', 'amp.efficiency', 'amp.fullDepth', 'amp.follow'].map(k => [k, game.stats.get(k)])),
        spellcraft: game.leyCtx().spellcraft, previousSpellcraft: before.spellcraft, collectedBefore,
        amps: amps.map(({ id, design, m, T, capacity, paintCapacity, paintFollow, sourceRatio }) => ({ id, design, m, T, capacity: capacity.toString(), paintCapacity, paintFollow, sourceRatio })) } })
  }
  console.log(JSON.stringify({ phase: 'profiles', profiles: profiles.map(p => p.summary) }))
  const point = (x, y, i) => ({ id: `p${i}`, x, y, gen: i === 0 })
  function twoOrbits(perLayer) {
    const focus = point(0, 0, 0), points = [focus], strokes = []
    for (const radius of [.32, .72]) {
      for (let i = 0; i < perLayer; i++) { const p = polar(focus, radius, i * 2 * Math.PI / perLayer); points.push(point(p.x, p.y, points.length)) }
      for (let i = 0; i < 3; i++) strokes.push(makeArc(`arc${strokes.length}`, focus, radius, i * 2 * Math.PI / 3, 2 * Math.PI / 3))
    }
    for (let i = 0; i < perLayer; i++) strokes.push({ id: `radial${i}`, kind: 'segment',
      a: polar(focus, LEY_RADIUS * 1.4, i * 2 * Math.PI / perLayer + Math.PI), b: polar(focus, .72 + LEY_RADIUS * 1.4, i * 2 * Math.PI / perLayer) })
    return { id: `orbits-${points.length}`, points, strokes }
  }
  const examples = [...SPELLCRAFT_EXAMPLES, twoOrbits(4), twoOrbits(8)]
  const rules = R.leyRules.all(), named = R.leyNamed.all()
  const analyze = (points, lines, ctx) => { geometryCalls++; return analyzeLey(points, lines, ctx, rules, named) }
  const signature = l => {
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, len = Math.hypot(dx, dy)
    let nx = -dy / len, ny = dx / len, d = nx * l.a.x + ny * l.a.y
    if (nx < -1e-8 || Math.abs(nx) < 1e-8 && ny < 0) { nx = -nx; ny = -ny; d = -d }
    return [nx, ny, d].map(x => x.toFixed(7)).join(',')
  }
  function linePool(points) {
    const lines = [], seen = new Set()
    const add = l => { const key = signature(l); if (!seen.has(key)) { seen.add(key); lines.push({ ...l, id: `l${lines.length}` }) } }
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) add({ a: points[i], b: points[j] })
    // Additional directions keep the same visible drawing budget when pair lines are exhausted.
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 16, c = points[i % points.length]
      add({ a: polar(c, .05, a), b: polar(c, .05, a + Math.PI) })
    }
    return lines.length <= 96 ? lines : lines.filter((_, i) => i % Math.ceil(lines.length / 96) === 0)
  }
  const proxy = (a, points, mode) => points.reduce((n, p) => n + (mode === 0 ? Math.log(a.mul[p.id]) : a.mul[p.id]), 0)
  function greedy(points, budget, mode, id) {
    const ctx = { ...profiles[0].ctx, maxLines: budget, spellcraft: undefined }, pool = linePool(points), lines = []
    for (let step = 0; step < budget; step++) {
      let best = null
      for (const line of pool) if (!lines.includes(line)) {
        const a = analyze(points, [...lines, line], ctx), score = proxy(a, points, mode)
        if (!best || score > best.score + 1e-12 || Math.abs(score - best.score) <= 1e-12 && a.model.active.length > best.active)
          best = { line, score, active: a.model.active.length }
      }
      assert(best); lines.push(best.line)
    }
    return { id, points, lines }
  }
  const minGap = points => Math.min(...points.flatMap((a, i) => points.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.y - b.y))))
  function makePoints(n, category, trial) {
    const mode = Math.floor(trial / 6) % 4, index = trial % 6
    const scale = category === 'dense' ? [.012, .025, .05, .09, .15, .24][index] : [.58, .66, .74, .82, .9, .94][index]
    let points
    if (mode === 0 || mode === 3) {
      const side = Math.ceil(Math.sqrt(n)), aspect = mode === 3 ? 1.5 : 1
      points = Array.from({ length: n }, (_, i) => point((i % side - (side - 1) / 2) * aspect, (Math.floor(i / side) - (Math.ceil(n / side) - 1) / 2), i))
      const radius = Math.max(...points.map(p => Math.hypot(p.x, p.y)))
      points = points.map(p => ({ ...p, x: p.x * scale / radius, y: p.y * scale / radius }))
    } else if (mode === 1) {
      points = Array.from({ length: n }, (_, i) => point(scale * Math.cos(i * 2 * Math.PI / n), scale * Math.sin(i * 2 * Math.PI / n), i))
    } else if (category === 'plain' && 2 * scale / (n - 1) >= .107) {
      points = Array.from({ length: n }, (_, i) => point(-scale + 2 * scale * i / (n - 1), 0, i))
    } else {
      points = []
      for (let i = 0; i < n; i++) {
        let p
        for (let attempt = 0; attempt < 10000; attempt++) {
          const r = scale * Math.sqrt(random()), a = random() * Math.PI * 2
          p = point(r * Math.cos(a), r * Math.sin(a), i)
          if (points.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= (category === 'plain' ? .108 : .0001))) break
        }
        points.push(p)
      }
    }
    if (category === 'dense' && minGap(points) >= .107) {
      const factor = .104 / minGap(points)
      points = points.map(p => ({ ...p, x: p.x * factor, y: p.y * factor }))
    }
    assert(category === 'plain' ? minGap(points) >= .107 : minGap(points) < .107)
    return points
  }
  const pools = new Map(), layouts = []
  for (const e of examples) {
    const key = `${e.points.length}/${e.strokes.length}`
    if (!pools.has(key)) {
      const pool = { plain: [], dense: [] }
      for (const category of ['plain', 'dense']) for (let i = 0; i < trials; i++) {
        const layout = greedy(makePoints(e.points.length, category, i), e.strokes.length, i % 2, `${key}/${category}/${i}`)
        pool[category].push(layout); layouts.push(layout)
      }
      pools.set(key, pool)
      console.log(JSON.stringify({ phase: 'geometry-pool', key, geometryCalls, elapsedMs: Date.now() - started }))
    }
    const layout = { id: e.id, points: e.points.map((p, i) => ({ ...p, gen: i === 0 })), lines: e.strokes }
    for (const l of layout.lines) assert(validStroke(l))
    layouts.push(layout)
  }
  const indexed = Object.fromEntries(layouts.map(l => [l.id, l]))
  for (const l of layouts) {
    for (const line of l.lines) assert(validStroke(line))
    l.path = l.lines.map(strokePath)
    l.minGap = minGap(l.points)
    l.overlappingPoints = l.points.filter(p => l.points.some(q => p !== q && Math.hypot(p.x - q.x, p.y - q.y) < 2 * LEY_RADIUS)).length
    l.analysis = Object.fromEntries(profiles.map(p => {
      const a = analyze(l.points, l.lines, p.ctx), old = analyze(l.points, l.lines, { ...p.ctx, spellcraft: undefined })
      assert.equal(l.lines.length <= p.ctx.maxLines, true)
      return [p.id, { mul: l.points.map(q => a.mul[q.id]), old: l.points.map(q => old.mul[q.id]),
        completion: a.spellcraft.completion, relationCount: a.spellcraft.relations.length, blocked: a.spellcraft.blocked.length,
        activeOldLines: a.model.active.length, named: a.named, physicalTracks: physicalTracks(l.lines).length }]
    }))
  }
  // Independent single-channel oracle: shared base/coating capacity and the exact depth exponent.
  function stage(input, ley, depth, profile, amp) {
    scalarCalls++
    if (depth >= profile.limit) return input
    const m = amp.m * ley, base = Math.min(1, 1 / (amp.paintCapacity * input) + profile.follow)
    const extra = Math.min(1 - base, (1 - 1 / amp.paintCapacity) / input + amp.paintFollow / Math.max(1, m - 1))
    const gain = 1 + (m - 1) * (base + extra)
    return input * gain ** (profile.efficiency ** Math.max(0, depth + 1 - profile.fullDepth))
  }
  function evaluate(mul, groups, source, x, p, amp) {
    const input = x * mul[source] / groups.length
    let total = 0
    for (const group of groups) { let value = input; group.forEach((i, d) => { value = stage(value, mul[i], d, p, amp) }); total += value }
    return total
  }
  const group = (order, depth) => Array.from({ length: Math.ceil(order.length / depth) }, (_, i) => order.slice(i * depth, (i + 1) * depth))
  function assignments(mul, depth) {
    const plans = []
    for (let source = 0; source < mul.length; source++) {
      const sorted = mul.map((_, i) => i).filter(i => i !== source).sort((a, b) => mul[b] - mul[a] || a - b)
      const branches = Math.ceil(sorted.length / depth)
      const striped = Array.from({ length: branches }, (_, b) => sorted.filter((_, i) => i % branches === b))
      const orders = [sorted, [...sorted].reverse(), sorted.filter((_, i) => i % 2 === 0).concat(sorted.filter((_, i) => i % 2 === 1).reverse())]
      plans.push({ source, groups: striped }, ...orders.map(order => ({ source, groups: group(order, depth) })))
    }
    return plans
  }
  function bestLayout(candidates, p, amp, depth, x) {
    let best
    for (const layout of candidates) {
      const a = layout.analysis[p.id], plans = assignments(a.mul, depth)
      for (const plan of plans) {
        assert.equal(plan.groups.length, Math.ceil((layout.points.length - 1) / depth))
        assert(plan.groups.every(g => g.length > 0 && g.length <= depth))
        assert.equal(new Set([plan.source, ...plan.groups.flat()]).size, layout.points.length)
        const output = evaluate(a.mul, plan.groups, plan.source, x, p, amp)
        if (!best || output > best.output) best = { layout: layout.id, ...plan, output }
      }
    }
    return best
  }
  const compareError = (actual, expected) => {
    const error = Math.abs(actual / expected - 1)
    maxError = Math.max(maxError, error); assert(error < 1e-8, `native mismatch ${actual} vs ${expected}: ${error}`)
  }
  function nativePlan(layout, plan, p, amp, x) {
    const mul = layout.analysis[p.id].mul, rows = [], totals = []
    for (const group of plan.groups) {
      let input = { ...zeroFlow(), fire: amp.capacity.mul(x * mul[plan.source] / plan.groups.length).div(p.unit) }
      for (const [depth, i] of group.entries()) {
        nativeCalls++
        const result = R.nodes.must('sigil').solve({ id: `p${i}`, type: 'sigil', x: 0, y: 0 }, { in: input },
          { ...amp.env, analysis: { ...amp.env.analysis, m: amp.m * mul[i] } })
        const raw = p.unit.mul(input.fire), output = p.unit.mul(result.out.out.fire)
        rows.push({ point: i, depth: depth + 1, ley: mul[i], inputOverCapacity: raw.div(amp.capacity).toNumber(),
          effectiveM: output.div(raw).toNumber(), output: output.toString(), depthWeight: p.efficiency ** Math.max(0, depth + 1 - p.fullDepth) })
        input = result.out.out
      }
      totals.push(p.unit.mul(input.fire).div(amp.capacity).toNumber())
    }
    const output = totals.reduce((a, b) => a + b, 0)
    compareError(output, plan.output)
    return rows
  }
  function nativeGraph(layout, plan, p, amp) {
    const game = p.game, nodes = layout.points.map((q, i) => ({ id: q.id, type: 'sigil', design: i === plan.source ? p.sourceDesign : amp.design, x: i * 120, y: 0 })), links = []
    const link = (from, fromPort, to) => links.push({ id: `link${links.length}`, from, fromPort, to, toPort: 'in' })
    function distribute(from, port, groups) {
      if (groups.length === 1) { link(from, port, `p${groups[0][0]}`); return }
      const middle = Math.ceil(groups.length / 2), id = `split${nodes.length}`
      nodes.push({ id, type: 'splitter', x: 0, y: nodes.length * 80, cfg: { n: 2, w1: middle, w2: groups.length - middle } })
      link(from, port, id); distribute(id, 'o1', groups.slice(0, middle)); distribute(id, 'o2', groups.slice(middle))
    }
    distribute(`p${plan.source}`, 'fire', plan.groups)
    for (const group of plan.groups) for (let i = 1; i < group.length; i++) link(`p${group[i - 1]}`, 'out', `p${group[i]}`)
    game.setBlueprint({ nodes, links }); game.setLey({ pos: Object.fromEntries(layout.points.map(q => [q.id, { x: q.x, y: q.y }])), lines: layout.lines })
    assert.equal(game.activeSigilNodes().size, layout.points.length)
    const output = p.unit.mul(game.flow.stored.fire).div(amp.capacity).toNumber()
    compareError(output, plan.output); graphChecks++
    return { output: p.unit.mul(game.flow.stored.fire).toString(), graphNodes: nodes.length, links: links.length }
  }
  const results = []
  for (const p of profiles) for (const amp of p.amps) for (const e of examples) {
    const pool = pools.get(`${e.points.length}/${e.strokes.length}`), depths = [...new Set([1, 2, 4, 8, 16].map(d => Math.min(d, e.points.length - 1, p.limit)))]
    for (const input of [{ id: 'actual', x: amp.sourceRatio }, { id: 'low', x: 1e-36 }, { id: 'capacity', x: 1 }, { id: 'saturated', x: 1e6 }]) for (const depth of depths) {
      const winners = {}
      for (const [category, candidates] of Object.entries({ crafted: [indexed[e.id]], plain: pool.plain, dense: pool.dense })) {
        const plan = bestLayout(candidates, p, amp, depth, input.x), layout = indexed[plan.layout], a = layout.analysis[p.id]
        const generatorOnly = [...a.old]; generatorOnly[plan.source] = a.mul[plan.source]
        const withoutNew = evaluate(a.old, plan.groups, plan.source, input.x, p, amp)
        const withGeneratorOnly = evaluate(generatorOnly, plan.groups, plan.source, input.x, p, amp)
        const rows = nativePlan(layout, plan, p, amp, input.x)
        const native = input.id === 'actual' ? nativeGraph(layout, plan, p, amp) : undefined
        winners[category] = { ...plan, factor: plan.output / input.x, output: amp.capacity.mul(plan.output).toString(),
          withoutNew: amp.capacity.mul(withoutNew).toString(), withGeneratorOnly: amp.capacity.mul(withGeneratorOnly).toString(),
          amplifierExtensionFactor: plan.output / withGeneratorOnly, totalNewFactor: plan.output / withoutNew, rows, native }
      }
      results.push({ profile: p.id, amplifier: amp.id, example: e.id, nodes: e.points.length, strokes: e.strokes.length, depth,
        input: input.id, sourceOverCapacity: input.x, winners,
        craftedToPlain: winners.crafted.factor / winners.plain.factor, craftedToDense: winners.crafted.factor / winners.dense.factor })
    }
    console.log(JSON.stringify({ phase: 'native-cases', profile: p.id, amplifier: amp.id, example: e.id, cases: results.length,
      graphChecks, nativeCalls, maxError, elapsedMs: Date.now() - started }))
  }
  const artifacts = {
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), seed, trialsPerCategory: trials,
    source: sourcePath, sourceSha256: createHash('sha256').update(sourceBytes).digest('hex'),
    scope: 'N arrays: one identical archived fire generator plus N-1 identical amplifiers. Equal nodes, ink, investments, neutral source input, maximum depth and branch count per comparison. All amplifiers used; source flow splits equally among branches. Branch lengths, generator positions and four deterministic amplifier orders are searched independently for each candidate. Plain/dense layouts each use seeded greedy straight-line searches. Finite search, not a global optimum or aesthetic judgement. Profiles are isolated unlock fixtures, not new paid playthroughs. Other generator channels stay unconnected and are excluded from the fire comparison. No live save or production coefficient changed.',
    profiles: profiles.map(p => p.summary), layouts, results,
    fingerprints: Object.fromEntries(await Promise.all([
      'src/core/ley/ley.ts', 'src/core/ley/spellcraft.ts', 'src/core/ley/geometry.ts', 'src/core/economy/game.ts',
      'src/core/graph/types.ts', 'src/content/economy/nodes.ts', 'src/content/economy/amplifier-progression.ts',
    ].map(async file => [file, createHash('sha256').update(await fs.readFile(file)).digest('hex')]))),
    checks: { geometryCalls, scalarCalls, nativeCalls, graphChecks, maxRelativeError: maxError, elapsedMs: Date.now() - started },
  }
  await fs.mkdir(out, { recursive: true })
  await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify(artifacts)))
  const compact = results.filter(r => r.input === 'actual').map(({ winners, ...r }) => ({ ...r,
    craftedAmpExtension: winners.crafted.amplifierExtensionFactor,
    output: Object.fromEntries(Object.entries(winners).map(([k, w]) => [k, w.output])) }))
  await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify({ profiles: artifacts.profiles, checks: artifacts.checks, actual: compact }, null, 2) + '\n')
  console.log(JSON.stringify({ phase: 'done', out, checks: artifacts.checks }))
} finally {
  await server.close()
  assert(cacheDir.startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
