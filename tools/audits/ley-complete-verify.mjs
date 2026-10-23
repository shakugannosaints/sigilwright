import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { makeUnifiedAnalyzer, fieldMultiplier, evaluateUnified } from './ley-unified-rules.mjs'
import { incidenceGraph, makeStructureProvider, completeWitnesses } from './ley-complete-rules.mjs'
import { evaluateChain } from './ley-density-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-structure-experiment')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const previous = JSON.parse(gunzipSync(await fs.readFile('docs/reviews/2026-10-23/ley-unified-experiment/audit.json.gz')).toString())
const cacheDir = `F:/temp/codex/ley-structure-verify-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const checks = { baselineLayouts: 0, geometryChecks: 0, matcherChecks: 0, nativeStages: 0, nativeGraphs: 0, cumulativeBaseGraphs: 0, legacyDepthGraphs: 0, maxRelativeError: 0 }
const close = (a, b, label = '') => {
  const error = Math.abs(a - b) / Math.max(1e-30, Math.abs(b)); checks.maxRelativeError = Math.max(checks.maxRelativeError, error)
  assert(error < 1e-8, `${label}: ${a} vs ${b}; ${error}`)
}
const sum = xs => xs.reduce((a, b) => a + b, 0)
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { chord, analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const patterns = data.patterns.map(p => ({ id: p.id, graph: incidenceGraph(p.pointCount, p.memberships) }))
  const provider = makeStructureProvider(patterns, data.weights), base = makeUnifiedAnalyzer(geo, chord)
  const analyzer = makeUnifiedAnalyzer(geo, chord, [provider.provider]), layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
  const score = (a, l, p) => a.score(a.features(l.points, l.lines, data.coefficients[p]), data.field)
  for (const l of previous.layouts) for (const p of data.profiles) {
    score(base, l, p.id).forEach((n, i) => close(n, l.analysis[p.id].root[i], 'prior experiment unchanged')); checks.baselineLayouts++
  }
  for (const pattern of patterns) {
    const found = completeWitnesses(pattern.graph, pattern.graph)
    assert(!found.exhausted); assert.equal(found.proofs.length, 1); checks.matcherChecks++
  }
  const triangle = incidenceGraph(3, [[0, 1], [1, 2], [0, 2]])
  const twoTriangles = incidenceGraph(6, [[0, 1], [1, 2], [0, 2], [3, 4], [4, 5], [3, 5]])
  const hexagon = incidenceGraph(6, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]])
  assert.equal(completeWitnesses(triangle, twoTriangles).proofs.length, 2)
  assert.equal(completeWitnesses(triangle, hexagon).proofs.length, 0)
  assert(completeWitnesses(triangle, triangle, 1).exhausted); checks.matcherChecks += 3
  const named = data.layouts.filter(l => l.category === 'classic')
  const selected = [...named, ...data.layouts.filter(l => l.origin === 'structure-search'),
    ...data.layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')]
  for (const l of selected) for (const p of data.profiles) {
    const expected = l.analysis[p.id].whole.scores, normalized = base.normalize(l.lines)
    const split = normalized.flatMap((line, i) => {
      const arc = geo.arcGeometry(line)
      if (arc) return [geo.makeArc(`${i}a`, arc.center, arc.radius, arc.start, arc.sweep / 2), geo.makeArc(`${i}b`, arc.center, arc.radius, arc.start + arc.sweep / 2, arc.sweep / 2)]
      const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 }
      return [{ ...line, id: `${i}a`, b: mid }, { ...line, id: `${i}b`, a: mid }]
    })
    for (const [key, changed] of [
      ['roles', { ...l, points: l.points.map(p => ({ ...p, gen: !p.gen })) }],
      ['order', { ...l, points: [...l.points].reverse(), lines: [...l.lines].reverse() }],
      ['ids', { ...l, points: l.points.map((p, i) => ({ ...p, id: `renamed${i}` })), lines: normalized.map((line, i) => ({ ...line, id: `renamed${i}` })) }],
      ['ink', { ...l, lines: normalized }],
      ['duplicate', { ...l, lines: [...normalized, ...normalized.map((line, i) => ({ ...line, id: `duplicate${i}` }))] }],
      ['split', { ...l, lines: split }],
    ]) {
      const values = score(analyzer, changed, p.id), target = key === 'order' ? [...expected].reverse() : expected
      values.forEach((n, i) => close(n, target[i], `${l.id}/${key}`)); checks.geometryChecks++
    }
    const renamed = makeStructureProvider(patterns.map((q, i) => ({ ...q, id: `rule${i}` })), Object.fromEntries(patterns.map((q, i) => [`rule${i}`, data.weights[q.id]])))
    const renamedAnalyzer = makeUnifiedAnalyzer(geo, chord, [renamed.provider])
    score(renamedAnalyzer, l, p.id).forEach((n, i) => close(n, expected[i], 'rule label independence')); checks.geometryChecks++
    const rotate = p => ({ ...p, x: p.x * Math.cos(.37) - p.y * Math.sin(.37), y: p.x * Math.sin(.37) + p.y * Math.cos(.37) })
    const rotated = { ...l, points: l.points.map(rotate), lines: normalized.map(line => ({ ...line, a: rotate(line.a), b: rotate(line.b) })) }
    score(analyzer, rotated, p.id).forEach((n, i) => close(n, expected[i], 'rotation invariance')); checks.geometryChecks++
  }
  for (const l of named) {
    const id = l.id.slice(8), f = analyzer.features(l.points, l.lines, data.coefficients.base)
    assert(f.relationCounts[`structure:${id}`] > 0)
    assert.equal(analyzer.features(l.points, l.lines.slice(1), data.coefficients.base).relationCounts[`structure:${id}`] ?? 0, 0)
    const tracks = geo.physicalTracks(base.normalize(l.lines))
    let outsider
    for (let x = -.9; x <= .9 && !outsider; x += .1) for (let y = -.9; y <= .9; y += .1) {
      const q = { id: 'outsider', x, y, gen: false }
      if (Math.hypot(x, y) < .95 && l.points.every(p => Math.hypot(p.x - x, p.y - y) > .12) && tracks.every(t => !geo.onTrack(t, q))) { outsider = q; break }
    }
    assert(outsider)
    const added = { ...l, points: [...l.points, outsider] }
    const withProof = score(analyzer, added, 'base'), withoutProof = score(base, added, 'base')
    close(withProof.at(-1), withoutProof.at(-1), 'complete structure rewards actual participants'); checks.geometryChecks += 3
  }
  assert.equal(provider.stats.exhausted, 0)
  const source = await fs.readFile(data.source), save = gunzipSync(source).toString()
  assert.equal(createHash('sha256').update(source).digest('hex'), data.sourceSha256)
  for (const [file, hash] of Object.entries(data.fingerprints)) assert.equal(createHash('sha256').update(await fs.readFile(file)).digest('hex'), hash)
  const oldSearch = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const optimized = oldSearch.finalists.find(c => c.id === oldSearch.winners['optimized/middle'])
  for (const p of data.profiles) {
    const game = new Game(deserialize(save)), optimizedId = game.createDesign('Audit structure: optimized amplifier', optimized.doc)
    game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] })
    const originalLey = game.ley.bind(game); let injected = null
    game.ley = () => injected ?? originalLey()
    for (const amp of p.amps) for (const legacy of [false, true]) {
      injected = null
      game.state.flags['legacy.ampFullDepth'] = legacy ? 16 : 3
      game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] }); game.invalidate()
      const profile = { ...p, stats: { ...p.stats, 'amp.fullDepth': legacy ? 16 : 3 } }
      close(game.stats.get('amp.fullDepth'), profile.stats['amp.fullDepth'])
      const design = amp.id === 'optimized' ? optimizedId : amp.design
      const env = game.nodeEnv({ id: 'a', type: 'sigil', design, x: 0, y: 0 }), capacity = amplifierCapacity(env), unit = game.flowUnit().unit
      close(env.analysis.m, amp.m)
      const rows = (legacy ? data.stress : [...data.results, ...data.normal]).filter(r => r.profile === p.id && r.amp === amp.id &&
        (r.variant.startsWith('whole/') || !legacy && r.example.startsWith('classic-') && r.variant.endsWith('/native')) &&
        r.depth === layouts[r.example].points.length - 1)
      for (const row of rows) for (const plan of Object.values(row.winners)) {
        const l = layouts[plan.layout], [geometry, mode] = row.variant.split('/'), a = l.analysis[p.id][geometry]
        close(mode === 'native' ? evaluateChain(a.mul, plan, row.x, profile, amp) : evaluateUnified(a.scores, plan, row.x, profile, amp, data.field), plan.value)
        let total = 0
        for (const group of plan.groups) {
          let input = { ...zeroFlow(), fire: capacity.mul(row.x * (mode === 'native' ? a.mul[plan.source] : 1) / plan.groups.length).div(unit) }
          for (const i of group) {
            const result = R.nodes.must('sigil').solve({ id: `p${i}`, type: 'sigil', x: 0, y: 0 }, { in: input },
              { ...env, analysis: { ...env.analysis, m: amp.m * (mode === 'native' ? a.mul[i] : 1) } })
            input = result.out.out; checks.nativeStages++
          }
          const carrier = unit.mul(input.fire).div(capacity).toNumber()
          total += carrier * (mode === 'native' ? 1 : fieldMultiplier(a.scores[plan.source] + sum(group.map(i => a.scores[i])), data.field))
        }
        close(total, plan.value)
        if (row.input !== 'actual') continue
        assert.equal(plan.groups.length, 1)
        const points = l.points.map((q, i) => ({ ...q, id: `p${i}`, gen: i === plan.source }))
        const nodes = points.map((q, i) => ({ id: q.id, type: 'sigil', design: i === plan.source ? p.sourceDesign : design, x: i * 120, y: 0 })), links = []
        const group = plan.groups[0]
        links.push({ id: 'l0', from: `p${plan.source}`, fromPort: 'fire', to: `p${group[0]}`, toPort: 'in' })
        for (let i = 1; i < group.length; i++) links.push({ id: `l${i}`, from: `p${group[i - 1]}`, fromPort: 'out', to: `p${group[i]}`, toPort: 'in' })
        const original = analyzeLey(points, l.lines, game.leyCtx(), R.leyRules.all(), R.leyNamed.all())
        const multipliers = mode === 'native' ? a.mul : a.mul.map(() => 1)
        injected = { ...original, mul: Object.fromEntries(points.map((q, i) => [q.id, multipliers[i]])), mean: multipliers[plan.source] }
        game.setBlueprint({ nodes, links }); game.setLey({ pos: Object.fromEntries(points.map(q => [q.id, { x: q.x, y: q.y }])), lines: l.lines })
        assert.equal(game.activeSigilNodes().size, points.length)
        const actual = unit.mul(game.flow.stored.fire).div(capacity).toNumber() * (mode === 'native' ? 1 : fieldMultiplier(sum(a.scores), data.field))
        close(actual, plan.value)
        if (legacy) checks.legacyDepthGraphs++
        else if (mode === 'native') checks.nativeGraphs++
        else checks.cumulativeBaseGraphs++
      }
    }
    console.log(JSON.stringify({ profile: p.id, ...checks }))
  }
  checks.geometryChecks += data.holdouts.filter(h => { assert(h.ownProofs > 0, h.id); return true }).length
  const result = { ...checks, sourceFingerprints: Object.keys(data.fingerprints).length, matcher: provider.stats,
    prefixStates: data.steps.length, prefixDrops: data.summary.prefixDrops,
    scope: 'Geometry-only uses native Game multipliers; cumulative arm uses neutral native carriers plus a separate ledger. Single fire channel and complete chains.' }
  await fs.writeFile(path.join(out, 'validation.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
