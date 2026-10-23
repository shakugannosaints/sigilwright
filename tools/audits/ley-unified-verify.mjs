import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { makeUnifiedAnalyzer, UNIFIED_VARIANTS, fieldMultiplier, evaluateUnified, packetValue, visitPacket, splitPacket, joinPackets } from './ley-unified-rules.mjs'
import { chainStage } from './ley-density-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-unified-experiment')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))))
const variant = UNIFIED_VARIANTS[1], sum = xs => xs.reduce((a, b) => a + b, 0)
const cacheDir = `F:/temp/codex/ley-unified-verify-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
const checks = { nativeStages: 0, nativeBaseGraphs: 0, nativeLegacyDepthGraphs: 0, geometryInvariants: 0, packetInvariants: 0, maxRelativeError: 0, failures: [] }
const close = (a, b, label = '') => {
  const error = Math.abs(a - b) / Math.max(1e-300, Math.abs(b))
  checks.maxRelativeError = Math.max(checks.maxRelativeError, error)
  assert(error < 1e-8, `${label}: ${a} / ${b} = ${error}`)
}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { chord } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const analyzer = makeUnifiedAnalyzer(geo, chord), layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
  const examples = data.layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')
  const score = (points, lines, p) => analyzer.score(analyzer.features(points, lines, data.coefficients[p.id]), variant)
  for (const p of data.profiles) for (const l of [...examples, ...data.layouts.filter(l => l.category === 'classic')]) {
    const base = l.analysis[p.id][variant.id], normalized = analyzer.normalize(l.lines)
    const split = normalized.flatMap((line, i) => {
      const arc = geo.arcGeometry(line)
      if (arc) return [geo.makeArc(`${i}a`, arc.center, arc.radius, arc.start, arc.sweep / 2), geo.makeArc(`${i}b`, arc.center, arc.radius, arc.start + arc.sweep / 2, arc.sweep / 2)]
      const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 }
      return [{ ...line, id: `${i}a`, b: mid }, { ...line, id: `${i}b`, a: mid }]
    })
    const variants = [
      { label: 'role', points: l.points.map(q => ({ ...q, gen: !q.gen, role: 'amplifier' })), lines: l.lines },
      { label: 'order', points: [...l.points].reverse(), lines: [...l.lines].reverse() },
      { label: 'ids', points: l.points.map((q, i) => ({ ...q, id: `new${i}` })), lines: l.lines.map((line, i) => ({ ...line, id: `new-line${i}` })) },
      { label: 'visible-ink', points: l.points, lines: normalized },
      { label: 'duplicate', points: l.points, lines: [...normalized, ...normalized.map((line, i) => ({ ...line, id: `dupe${i}` }))] },
      { label: 'split', points: l.points, lines: split },
    ]
    for (const v of variants) {
      const expected = v.label === 'order' ? [...base].reverse() : base, actual = score(v.points, v.lines, p)
      actual.forEach((x, i) => close(x, expected[i], `${l.id}/${p.id}/${v.label}`)); checks.geometryInvariants++
    }
    for (const angle of [.37, 1.21]) {
      const transform = q => ({ ...q, x: q.x * Math.cos(angle) - q.y * Math.sin(angle), y: q.x * Math.sin(angle) + q.y * Math.cos(angle) })
      const actual = score(l.points.map(transform), normalized.map(line => ({ ...line, a: transform(line.a), b: transform(line.b) })), p)
      actual.forEach((x, i) => close(x, base[i], `${l.id}/rotation`)); checks.geometryInvariants++
    }
  }
  // Fixed-coordinate prefix checks expose score losses rather than hiding them.
  checks.prefixStates = data.steps.length
  checks.prefixDrops = data.summary.prefixDrops
  for (const q of data.layouts) assert(q.lines.every(line => geo.validStroke(line)), q.id)
  for (const cap of [8, 24, 40]) for (const scoreValue of [0, .1, 1, 10, 100, 1e6]) {
    const v = { overlap: .35, cap, knee: 20 }, m = fieldMultiplier(scoreValue, v)
    assert(m >= 1 && m <= 1 + cap); checks.packetInvariants++
  }
  for (const s of [0, .1, 1, 10, 100]) {
    assert(fieldMultiplier(s + 1, variant) > fieldMultiplier(s, variant))
    assert(fieldMultiplier(s + 2, variant) - fieldMultiplier(s + 1, variant) < fieldMultiplier(s + 1, variant) - fieldMultiplier(s, variant))
    checks.packetInvariants++
  }
  for (const carrier of [1e-36, 1, 1e6]) for (const s of [0, 2, 20, 200]) {
    const p = visitPacket({ carrier, depth: 0, support: {} }, 'a', s), split = splitPacket(p, [1, 2, 7])
    close(sum(split.map(p => packetValue(p, variant))), packetValue(p, variant), 'split conservation')
    close(sum(joinPackets(split).map(p => packetValue(p, variant))), packetValue(p, variant), 'join conservation')
    close(packetValue(visitPacket(p, 'a', s), variant), packetValue(p, variant), 'revisit')
    const a = visitPacket(visitPacket(p, 'b', 4), 'c', 9), b = visitPacket(visitPacket(p, 'c', 9), 'b', 4)
    close(packetValue(a, variant), packetValue(b, variant), 'visit order')
    const smallRich = { carrier: carrier * 1e-6, support: { b: 1000 } }
    const joined = joinPackets([p, smallRich])
    close(sum(joined.map(p => packetValue(p, variant))) - packetValue(p, variant), packetValue(smallRich, variant), 'tiny branch provenance')
    checks.packetInvariants += 5
  }
  const bytes = await fs.readFile(data.source), save = gunzipSync(bytes).toString()
  assert.equal(createHash('sha256').update(bytes).digest('hex'), data.sourceSha256)
  for (const [file, hash] of Object.entries(data.fingerprints)) assert.equal(createHash('sha256').update(await fs.readFile(file)).digest('hex'), hash, file)
  const previous = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const candidate = previous.finalists.find(c => c.id === previous.winners['optimized/middle'])
  for (const p of data.profiles) {
    const game = new Game(deserialize(save)), optimizedId = game.createDesign('Audit unified: existing optimized amplifier', candidate.doc)
    game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] })
    for (const legacyDepth of [false, true]) {
      game.state.flags['legacy.ampFullDepth'] = legacyDepth ? 16 : 3; game.invalidate()
      const profile = { ...p, stats: { ...p.stats, 'amp.fullDepth': legacyDepth ? 16 : 3 } }
      close(game.stats.get('amp.fullDepth'), profile.stats['amp.fullDepth'])
      for (const amp of p.amps) {
        const design = amp.id === 'optimized' ? optimizedId : amp.design
        const env = game.nodeEnv({ id: 'a', type: 'sigil', design, x: 0, y: 0 }), capacity = amplifierCapacity(env), unit = game.flowUnit().unit
        close(env.analysis.m, amp.m)
        const rows = data.results.filter(r => r.profile === p.id && r.amp === amp.id && r.variant === variant.id &&
          (!legacyDepth || r.depth === layouts[r.example].points.length - 1))
        for (const row of rows) for (const [category, originalPlan] of Object.entries(row.winners)) {
          const stress = legacyDepth ? data.stress.find(s => s.profile === p.id && s.amp === amp.id && s.example === row.example && s.input === row.input) : null
          const plan = stress ? stress.winners[category] : originalPlan
          const layout = layouts[plan.layout], scores = layout.analysis[p.id][variant.id]
          close(evaluateUnified(scores, plan, row.x, profile, amp, variant), plan.value)
          let projected = 0
          for (const group of plan.groups) {
            let input = { ...zeroFlow(), fire: capacity.mul(row.x / plan.groups.length).div(unit) }, oracle = row.x / plan.groups.length
            for (const [depth, i] of group.entries()) {
              const result = R.nodes.must('sigil').solve({ id: `p${i}`, type: 'sigil', x: 0, y: 0 }, { in: input }, env)
              input = result.out.out; oracle = chainStage(oracle, 1, depth, profile, amp)
              close(unit.mul(input.fire).div(capacity).toNumber(), oracle); checks.nativeStages++
            }
            projected += unit.mul(input.fire).div(capacity).toNumber() * fieldMultiplier(scores[plan.source] + sum(group.map(i => scores[i])), variant)
          }
          close(projected, plan.value)
          if (row.input !== 'actual') continue
          const nodes = layout.points.map((q, i) => ({ id: `p${i}`, type: 'sigil', design: i === plan.source ? p.sourceDesign : design, x: i * 120, y: 0 })), links = []
          const link = (from, fromPort, to) => links.push({ id: `l${links.length}`, from, fromPort, to, toPort: 'in' })
          function distribute(from, port, groups) {
            if (groups.length === 1) { link(from, port, `p${groups[0][0]}`); return }
            const mid = Math.ceil(groups.length / 2), id = `split${nodes.length}`
            nodes.push({ id, type: 'splitter', x: 0, y: nodes.length * 80, cfg: { n: 2, w1: mid, w2: groups.length - mid } })
            link(from, port, id); distribute(id, 'o1', groups.slice(0, mid)); distribute(id, 'o2', groups.slice(mid))
          }
          distribute(`p${plan.source}`, 'fire', plan.groups)
          for (const group of plan.groups) for (let i = 1; i < group.length; i++) link(`p${group[i - 1]}`, 'out', `p${group[i]}`)
          game.setBlueprint({ nodes, links }); game.setLey({ pos: {}, lines: [] })
          assert.equal(game.activeSigilNodes().size, layout.points.length)
          let baseline = 0, actual = 0
          for (const group of plan.groups) {
            const carrier = unit.mul(game.flow.nodes.get(`p${group.at(-1)}`).out.out.fire).div(capacity).toNumber()
            baseline += carrier
            actual += carrier * fieldMultiplier(scores[plan.source] + sum(group.map(i => scores[i])), variant)
          }
          close(baseline, unit.mul(game.flow.stored.fire).div(capacity).toNumber())
          close(actual, plan.value)
          if (legacyDepth) checks.nativeLegacyDepthGraphs++; else checks.nativeBaseGraphs++
        }
      }
    }
    console.log(JSON.stringify({ phase: 'native', profile: p.id, ...checks, prefixDrops: undefined }))
  }
  checks.sourceFingerprints = Object.keys(data.fingerprints).length
  checks.scope = 'Native intrinsic carriers and independent cumulative field; single fire channel, fan-out chains; packet conservation is a separate algebra check.'
  await fs.writeFile(path.join(out, 'validation.json'), JSON.stringify(checks, null, 2) + '\n')
  console.log(JSON.stringify(checks))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
