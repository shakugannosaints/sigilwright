/** Validate experimental point multipliers through the unchanged production graph. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { makeDensityAnalyzer, applyDensityRule, DENSITY_VARIANTS, evaluateChain } from './ley-density-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-density-experiment')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const variant = DENSITY_VARIANTS.find(v => v.id === 'soft-6')
const cacheDir = `F:/temp/codex/ley-density-verify-${process.pid}`
const server = await createServer({ configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' })
let nativeStages = 0, nativeGraphs = 0, nativeProbeGraphs = 0, maxError = 0, invariants = 0
const close = (a, b) => { const error = Math.abs(a / b - 1); maxError = Math.max(maxError, error); assert(error < 1e-8, `${a} vs ${b}: ${error}`) }
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { analyzeLey, buildLeyModel } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { validStroke, arcGeometry, makeArc } = await server.ssrLoadModule('/src/core/ley/geometry.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { amplifierCapacity, generatorRates } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const tm = await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const templates = ['quad', 'grid', 'pappus', 'desargues'].map(id => tm[`${id}Layout`]())
  const analyzer = makeDensityAnalyzer({ analyzeLey, buildLeyModel, rules: R.leyRules.all(), named: R.leyNamed.all(), templates })
  const bytes = await fs.readFile(data.source), save = gunzipSync(bytes).toString()
  assert.equal(createHash('sha256').update(bytes).digest('hex'), data.sourceSha256)
  for (const [file, hash] of Object.entries(data.fingerprints)) assert.equal(createHash('sha256').update(await fs.readFile(file)).digest('hex'), hash, file)
  const previous = JSON.parse(await fs.readFile('docs/reviews/2026-10-20/amplifier-endgame/search.json', 'utf8'))
  const candidate = previous.finalists.find(c => c.id === previous.winners['optimized/middle'])
  const layouts = Object.fromEntries(data.layouts.map(l => [l.id, l]))
  for (const meta of data.profiles) {
    const game = new Game(deserialize(save))
    game.state.research.push('r.ley.tangent', 'r.ley.orbit', 'r.ley.junction')
    if (meta.id === 'full') {
      game.state.research.push('r.d.ley.spellcraft'); game.state.researchLv['r.d.ley.spellcraft'] = 5
      game.state.upgrades['rw.spellcraft'] = 3
      for (const family of ['tangent', 'orbit', 'junction']) game.state.stars.push(`s5.spellcraft.${family}`)
    }
    for (const n of R.leyNamed.all()) game.state.flags[`ley.${n.id}`] = 1
    game.invalidate()
    const optimizedId = game.createDesign('Audit: existing optimized amplifier', candidate.doc)
    game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] })
    const unit = game.flowUnit().unit
    const neutral = generatorRates(game.nodeEnv({ id: 'source', type: 'sigil', design: meta.sourceDesign, x: 0, y: 0 }))
    close(unit.mul(neutral.fire).toNumber(), Number(meta.sourceFire))
    const originalLey = game.ley.bind(game); let injected = null
    game.ley = () => injected ?? originalLey()
    for (const amp of meta.amps) {
      injected = null; game.setBlueprint({ nodes: [], links: [] }); game.setLey({ pos: {}, lines: [] })
      const design = amp.id === 'optimized' ? optimizedId : amp.design
      const env = game.nodeEnv({ id: 'a', type: 'sigil', design, x: 0, y: 0 }), capacity = amplifierCapacity(env)
      close(env.analysis.m, amp.m); close(capacity.toNumber(), Number(amp.capacity))
      const rows = data.results.filter(r => r.profile === meta.id && r.amplifier === amp.id && r.variant === variant.id)
      const probes = data.probeResults.filter(r => r.profile === meta.id && r.amplifier === amp.id).map(r => ({ ...r,
        nodes: layouts[r.layout].points.length, strokes: layouts[r.layout].lines.length, input: 'actual', sourceOverCapacity: amp.sourceRatio,
        probe: true, winners: { crafted: r.crafted, challenger: r.challenger } }))
      for (const row of [...rows, ...probes]) {
        for (const [category, plan] of Object.entries(row.winners)) {
          const layout = layouts[plan.layout], analysis = layout.analysis[meta.id][row.variant], mul = analysis.mul
          assert.equal(layout.points.length, row.nodes); assert.equal(layout.lines.length, row.strokes)
          assert.equal(new Set([plan.source, ...plan.groups.flat()]).size, row.nodes)
          assert.equal(plan.groups.flat().length, row.nodes - 1)
          assert(plan.groups.every(g => g.length > 0 && g.length <= row.depth))
          assert(layout.lines.every(line => validStroke(line)))
          close(evaluateChain(mul, plan, row.sourceOverCapacity, meta, amp), plan.value)
          let total = 0; const steps = []
          for (const group of plan.groups) {
            let input = { ...zeroFlow(), fire: capacity.mul(row.sourceOverCapacity * mul[plan.source] / plan.groups.length).div(unit) }
            for (const [d, i] of group.entries()) {
              const solved = R.nodes.must('sigil').solve({ id: `p${i}`, type: 'sigil', x: 0, y: 0 }, { in: input },
                { ...env, analysis: { ...env.analysis, m: amp.m * mul[i] } })
              steps.push({ point: i, depth: d + 1, ley: mul[i], inputOverCapacity: unit.mul(input.fire).div(capacity).toNumber(),
                effectiveM: unit.mul(solved.out.out.fire).div(unit.mul(input.fire)).toNumber() })
              input = solved.out.out; nativeStages++
            }
            total += unit.mul(input.fire).div(capacity).toNumber()
          }
          close(total, plan.value)
          plan.output = capacity.mul(plan.value).toString(); plan.rows = steps
          if (row.input === 'actual') {
            const points = layout.points.map((p, i) => ({ ...p, gen: i === plan.source }))
            const nodes = points.map((p, i) => ({ id: p.id, type: 'sigil', design: i === plan.source ? meta.sourceDesign : design, x: i * 120, y: 0 })), links = []
            const link = (from, fromPort, to) => links.push({ id: `l${links.length}`, from, fromPort, to, toPort: 'in' })
            function distribute(from, port, groups) {
              if (groups.length === 1) { link(from, port, `p${groups[0][0]}`); return }
              const mid = Math.ceil(groups.length / 2), id = `split${nodes.length}`
              nodes.push({ id, type: 'splitter', x: 0, y: nodes.length * 80, cfg: { n: 2, w1: mid, w2: groups.length - mid } })
              link(from, port, id); distribute(id, 'o1', groups.slice(0, mid)); distribute(id, 'o2', groups.slice(mid))
            }
            distribute(`p${plan.source}`, 'fire', plan.groups)
            for (const group of plan.groups) for (let i = 1; i < group.length; i++) link(`p${group[i - 1]}`, 'out', `p${group[i]}`)
            const original = analyzeLey(points, layout.lines, game.leyCtx(), R.leyRules.all(), R.leyNamed.all())
            injected = { ...original, mul: Object.fromEntries(points.map((p, i) => [p.id, mul[i]])), mean: mul[plan.source] }
            game.setBlueprint({ nodes, links }); game.setLey({ pos: Object.fromEntries(points.map(p => [p.id, { x: p.x, y: p.y }])), lines: layout.lines })
            assert.equal(game.activeSigilNodes().size, points.length)
            const actual = unit.mul(game.flow.stored.fire).div(capacity).toNumber()
            close(actual, plan.value); if (row.probe) nativeProbeGraphs++; else nativeGraphs++
            plan.nativeOutput = unit.mul(game.flow.stored.fire).toString()
          }
        }
      }
    }
    injected = null
    for (const l of data.layouts.filter(l => l.origin === 'previous-search' && l.category === 'crafted')) {
      const variants = [
        { ...l, points: l.points.map(p => ({ ...p, gen: !p.gen })) },
        { ...l, points: [...l.points].reverse(), lines: [...l.lines].reverse() },
        { ...l, lines: l.lines.flatMap((line, i) => [line, { ...line, id: `duplicate${i}` }]) },
        { ...l, lines: l.lines.flatMap((line, i) => {
          const arc = arcGeometry(line)
          if (arc) return [makeArc(`split${i}a`, arc.center, arc.radius, arc.start, arc.sweep / 2), makeArc(`split${i}b`, arc.center, arc.radius, arc.start + arc.sweep / 2, arc.sweep / 2)]
          const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 }
          return [{ ...line, id: `split${i}a`, b: mid }, { ...line, id: `split${i}b`, a: mid }]
        }) },
      ]
      for (const [index, changed] of variants.entries()) {
        const result = applyDensityRule(analyzer.features(changed, { ...game.leyCtx(), maxLines: 100 }), variant)
        changed.points.forEach((p, i) => {
          const expected = l.analysis[meta.id][variant.id].mul[l.points.findIndex(q => q.id === p.id)]
          if (index < 2) close(result.mul[i], expected)
          assert(result.mul[i] <= expected * (1 + 1e-9), `${l.id}: duplicate/split gain`)
        })
        invariants++
      }
    }
    for (const l of data.layouts.filter(l => l.category === 'classic')) assert(l.features[meta.id].strictNamed.includes(l.id.slice(8)))
  }
  const checks = { nativeStages, nativeGraphs, nativeProbeGraphs, maxRelativeError: maxError, invariants, sourceFingerprints: Object.keys(data.fingerprints).length }
  data.validation = checks
  await fs.writeFile(path.join(out, 'audit.json.gz'), gzipSync(JSON.stringify(data)))
  await fs.writeFile(path.join(out, 'validation.json'), JSON.stringify(checks, null, 2) + '\n')
  console.log(JSON.stringify(checks))
} finally {
  await server.close()
  assert(path.resolve(cacheDir).startsWith(path.resolve('F:/temp/codex') + path.sep))
  await fs.rm(cacheDir, { recursive: true, force: true })
}
