/** Search drawings and mixed amplifier chains in one paid campaign checkpoint.
 * node tools/audits/amplifier-stage-extreme.mjs INPUT_SAVE OUTPUT_DIRECTORY [--quick]
 * No research, upgrades, resources, stars or time are granted during the search.
 * Native over-capacity penalties remain active; overload is legal in the game.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { simulationLoader } from '../simulator/loader.mjs'

const input = resolve(process.argv[2]), out = resolve(process.argv[3])
const quick = process.argv.includes('--quick')
const sha = x => createHash('sha256').update(x).digest('hex')
mkdirSync(out, { recursive: true })
const server = await simulationLoader({ cacheDir: join(out, '.vite'), paintDetails: 'summary' })
const started = performance.now()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { emptyDoc, ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { fireStack, goldenStack, lensStack, roseChambers, latticeTriangles, circleAmp } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { colorCalibrationDoc, colorOrbit } = await server.ssrLoadModule('/tools/audits/planar-color-policy.ts')
  const { physicalGenerator, amplify, independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { desarguesLayout } = await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const bytes = readFileSync(input)
  const g = new Game(deserialize((input.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString()))
  const s = g.state, D = s.res.mana.constructor, ctx = g.ctx()
  const economicState = () => JSON.stringify({
    ward: s.ward, res: s.res, research: s.research, levels: s.researchLv,
    upgrades: s.upgrades, stars: s.stars, prestige: s.prestige,
    life: Object.fromEntries(Object.entries(s.life).filter(([k]) => k !== 'designsSaved')),
  })
  const before = economicState(), originalBlueprint = structuredClone(s.blueprint), originalLey = structuredClone(s.ley)
  const originalRates = Object.fromEntries(['mana', 'insight', 'aether'].map(c => [c, g.rate(c).toString()]))
  const originalDesigns = [...s.designOrder]
  const context = {
    ward: s.ward, time: s.life.playTime, capacity: ctx.capacity, precision: ctx.precision,
    inscription: ctx.ins, paint: ctx.paint, slots: g.slotsMax(), depth: g.economicSubDepth(),
    research: [...s.research], levels: { ...s.researchLv }, upgrades: { ...s.upgrades }, stars: [...s.stars],
    stats: Object.fromEntries(['output.mul', 'aether.mul', 'insight.mul', 'ampT.mul', 'amp.chain', 'amp.follow', 'amp.efficiency', 'amp.fullDepth'].map(k => [k, g.stats.getD(k).toString()])),
  }
  const counters = { generatorCandidates: 0, amplifierCandidates: 0, lockedRejected: 0, chainChoices: 0 }
  const say = (phase, extra = {}) => console.log(JSON.stringify({ phase, ward: s.ward, seconds: (performance.now() - started) / 1000, ...extra }))
  const save = (doc, name) => {
    if (doc.shapes.some(sh => !sh.guide && !g.isUnlocked('prim', sh.prim))) { counters.lockedRejected++; return }
    return g.createDesign(`极限审计 · ${name}`, doc)
  }
  const length = Math.min(72, Math.floor(g.stats.get('ins.slots')))
  const word = (a, b, c, n) => n < 3 ? b.repeat(Math.max(0, n)) : a + b.repeat(n - 2) + c
  const generatorText = e => word(...(e === 'aether' ? ['Q', 'R', 'S'] : ['A', 'B', 'C']), length)
  const score = (flow, currency) => currency === 'aether' ? flow.aether : currency === 'insight'
    ? Object.values(flow).reduce((sum, n) => sum.add(n), new D(0))
      .mul(BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, ELEMENTS.filter(e => flow[e].gt('1e-9')).length - 1))).mul(g.stats.getD('insight.mul'))
    : ELEMENTS.reduce((sum, e) => sum.add(flow[e].mul(R.resources.must(e).condense ?? 1)), new D(0)).mul(g.stats.getD('condense.mul'))
  const shape = id => g.productionShape(id)
  const bestSources = {}, oldSources = {}
  function considerSource(id, label, old = false) {
    if (!id || !g.designReady(id)) return
    const a = shape(id)
    if (a?.kind !== 'generator') return
    counters.generatorCandidates++
    const raw = physicalGenerator(g, a)
    for (const currency of ['mana', 'insight', 'aether']) {
      if (currency === 'insight' && !g.isUnlocked('node', 'altar')) continue
      for (const port of ['out', currency === 'aether' ? 'aether' : 'fire']) {
        const flow = Object.fromEntries(ELEMENTS.map(e => [e, port === 'out' || e === port ? raw[e] : new D(0)]))
        const value = score(flow, currency)
        if (!value.gt(0)) continue
        const row = { id, label, port, flow, value }
        if (!bestSources[currency] || value.gt(bestSources[currency].value)) bestSources[currency] = row
        if (old && (!oldSources[currency] || value.gt(oldSources[currency].value))) oldSources[currency] = row
      }
    }
  }
  for (const id of originalDesigns) considerSource(id, s.designs[id].name, true)
  say('saved-generators', { candidates: counters.generatorCandidates })
  // Full native settlement applies paid rules, recursion depth and load penalties.
  for (const element of ['fire', 'aether']) {
    if (element === 'aether' && !g.isUnlocked('prim', 'pent')) continue
    const leaves = element === 'fire'
      ? [...[2, 3, 4, 5].flatMap(n => [.5, .65].map(q => fireStack(n, q))), lensStack(), ...[4, 6, 8, 12].map(n => colorOrbit(g, element, n)), roseChambers(8), latticeTriangles(5)]
      : [...[1, 2, 3, 4].map(n => goldenStack(n)), ...[4, 6, 8, 12].map(n => colorOrbit(g, element, n)), roseChambers(5, true)]
    let frontier = []
    for (const [i, raw] of leaves.entries()) {
      if (!raw) continue
      const doc = colorCalibrationDoc(g, { ...raw, ins: { text: generatorText(element) } }, element)
      const id = save(doc, `${element} leaf ${i}`)
      if (!id) continue
      considerSource(id, `${element} leaf ${i}`)
      const value = shape(id).economy.output[element]
      if (value.gt(0)) frontier.push({ id, value })
    }
    frontier.sort((a, b) => b.value.cmp(a.value)); frontier = frontier.slice(0, quick ? 1 : 2)
    if (!g.hasResearch('r.sub')) continue
    const refs = quick ? [4, 12, 48] : [1, 2, 4, 8, 12, 24, 48, 96, 144, 192]
    const radii = quick ? [.4, .95] : [.2, .4, .6, .8, .95]
    for (let depth = 1; depth <= g.economicSubDepth(); depth++) {
      const next = []
      for (const child of frontier) for (const n of refs) for (const radius of radii) {
        let doc = element === 'fire' ? fireStack(2) : goldenStack(1)
        for (let i = 0; i < n; i++) doc = addShape(doc, 'sub', {
          did: Number(child.id.slice(1)), cx: 0, cy: 0, r: radius,
          rot: i * 2 * Math.PI / ((element === 'fire' ? 6 : 5) * n),
        }).doc
        doc = colorCalibrationDoc(g, { ...doc, ins: { text: generatorText(element) } }, element)
        const label = `${element} depth=${depth} refs=${n} radius=${radius}`, id = save(doc, label)
        if (!id) continue
        considerSource(id, label)
        const value = shape(id).economy.output[element]
        if (value.gt(0)) next.push({ id, value })
      }
      next.sort((a, b) => b.value.cmp(a.value)); frontier = next.slice(0, quick ? 1 : 2)
      say('generator-depth', { element, depth, candidates: counters.generatorCandidates })
    }
  }
  assert.equal(economicState(), before, 'Drawing search changed paid economic state')

  const ampPool = [], oldAmps = []
  const ampRow = (doc, label, id) => {
    if (doc.shapes.some(sh => !sh.guide && !g.isUnlocked('prim', sh.prim))) { counters.lockedRejected++; return }
    const a = g.analyzeDoc(doc)
    counters.amplifierCandidates++
    if (a.kind !== 'amplifier') return
    const economy = g.economicForDoc(doc)
    const coating = economy.paint?.amplifier
    return { doc, label, id, m: a.m, T: a.T, load: a.load, capacity: a.capacity, eta: a.eta,
      coatedT: a.T * (coating?.capacity ?? 1), follow: coating?.follow ?? 0, economy: { paint: economy.paint } }
  }
  const dominates = (a, b) => a.m >= b.m && a.T >= b.T && a.coatedT >= b.coatedT && a.follow >= b.follow
  const insert = row => {
    if (!row || ampPool.some(a => dominates(a, row))) return
    for (let i = ampPool.length - 1; i >= 0; i--) if (dominates(row, ampPool[i])) ampPool.splice(i, 1)
    ampPool.push(row)
  }
  for (const id of originalDesigns) if (g.designReady(id) && shape(id)?.kind === 'amplifier') {
    const row = ampRow(s.designs[id].doc, s.designs[id].name, id)
    if (row) { oldAmps.push(row); insert(row) }
  }
  const texts = new Set(['', word('T', 'U', 'W', length)])
  if (length >= 6) {
    for (const fraction of quick ? [.5] : [.2, .4, .6, .8]) {
      const n = Math.floor(length * fraction)
      texts.add(`${word('T', 'U', 'W', length - n)} ${word('X', 'Y', 'Z', n)}`)
    }
    texts.add(Array(Math.floor(length / 3)).fill('TUW').join(' '))
  }
  const circle = (doc, cx, cy, r) => addShape(doc, 'circle', { cx, cy, r }).doc
  function ring(p) {
    let doc = emptyDoc()
    const q = Math.min(.94, Math.sin(Math.PI / p.n) * p.overlap)
    const d = .98 / (1 + q), r = d * q
    for (let layer = 0; layer < p.layers; layer++) {
      const scale = p.ratio ** -layer, phase = layer ? p.phase * Math.PI / p.n : 0
      for (let i = 0; i < p.n; i++) {
        const a = i * 2 * Math.PI / p.n + phase
        doc = circle(doc, d * scale * Math.cos(a), d * scale * Math.sin(a), r * scale)
        if (!layer && p.ports) doc = addShape(doc, 'ray', { x: .98 * Math.cos(a), y: .98 * Math.sin(a), a }).doc
      }
    }
    const hole = (d - r) / p.ratio ** (p.layers - 1)
    doc = circle(doc, 0, 0, hole)
    if (p.paintRings) for (const r of [.026, .048, .07]) doc = circle(doc, 0, 0, r)
    return doc
  }
  const evaluate = (raw, label) => {
    for (const text of texts) {
      const doc = { ...raw, ins: { text } }
      insert(ampRow(doc, `${label} plain`))
      if (ctx.paint?.colors.includes('fire')) insert(ampRow(colorCalibrationDoc(g, doc, 'fire', true), `${label} painted`))
    }
  }
  if (g.hasResearch('r.amplifier')) {
    for (const n of [...new Set([1, 6, 12, 30, 60, Math.floor(ctx.capacity), Math.floor(ctx.capacity * 1.5)])])
      for (const rays of g.hasResearch('r.ray') ? [0, 12, 30] : [0]) evaluate(circleAmp(n, rays), `stack ${n}/${rays}`)
    const counts = quick ? [6, 12, 30] : [3, 4, 6, 8, 12, 16, 24, 30, 32, 48, 64, 96, 98, 128]
    for (const n of counts) {
      for (const layers of [1, 2]) for (const overlap of [1, 1.65]) for (const ports of g.hasResearch('r.ray') ? [false, true] : [false]) {
        const q = Math.min(.94, Math.sin(Math.PI / n) * overlap)
        const ratio = Math.min(3, Math.max(1.35, (1 + 1.04 * q) / (1 - q) + .002))
        for (const r of layers === 2 && !quick ? [ratio, 2.3] : [ratio])
          evaluate(ring({ n, layers, overlap, ports, ratio: r, phase: 1, paintRings: true }), `ring n=${n} layers=${layers} q=${overlap} ratio=${r} ports=${ports}`)
      }
      say('amplifier-order', { n, candidates: counters.amplifierCandidates, frontier: ampPool.length })
    }
    // Local refinement changes order and layer alignment around the current winners.
    if (!quick) for (const winner of [...ampPool]) {
      const match = winner.label.match(/ring n=(\d+) layers=(\d+) q=([\d.]+) ratio=([\d.]+) ports=(true|false)/)
      if (!match) continue
      const [, count, layers, overlap, ratio, ports] = match
      for (const offset of [-2, -1, 1, 2]) for (const phase of [0, 1]) evaluate(ring({
        n: Math.max(3, Number(count) + offset), layers: Number(layers), overlap: Number(overlap),
        ratio: Number(ratio), ports: ports === 'true', phase, paintRings: true,
      }), `refined ${winner.label} offset=${offset} phase=${phase}`)
    }
  }
  for (const row of ampPool) row.id ??= save(row.doc, row.label)
  say('amplifiers-complete', { candidates: counters.amplifierCandidates, frontier: ampPool.length })
  const install = (source, count, amps, layout) => {
    const nodes = [], links = [], active = []
    const put = (id, type, design) => {
      nodes.push({ id, type, x: nodes.length * 160, y: 0, ...(design ? { design, cfg: { combined: source.port === 'out' ? 1 : 0 } } : {}) })
      if (design) active.push(id)
    }
    const wire = (from, to, fromPort = 'out') => links.push({ id: `l${links.length}`, from, to, fromPort, toPort: 'in' })
    for (let i = 0; i < count; i++) put(`s${i}`, 'sigil', source.id)
    let tail = 's0'
    if (count > 1) { put('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge', source.port); tail = 'merge' }
    for (let i = 0; i < amps.length; i++) {
      put(`a${i}`, 'sigil', amps[i].id); wire(tail, `a${i}`, count === 1 && i === 0 ? source.port : 'out'); tail = `a${i}`
    }
    if (source.currency !== 'aether') {
      put('sink', source.currency === 'mana' ? 'condenser' : 'altar')
      wire(tail, 'sink', count === 1 && !amps.length ? source.port : 'out')
    }
    g.setBlueprint({ nodes, links })
    if (g.leyOpen()) {
      const nLines = Math.floor(g.stats.get('ley.lines'))
      const d = desarguesLayout()
      const positions = layout === 'desargues' ? active.map((id, i) => [id, d.pts[i % d.pts.length]])
        : active.map((id, i) => [id, { x: active.length > 1 ? -.6 + i * 1.2 / (active.length - 1) : 0, y: 0 }])
      g.setLey({ pos: Object.fromEntries(positions), lines: (layout === 'desargues' ? d.lines
        : [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }]).slice(0, nLines) })
    }
  }
  const choose = (currency, source, pool, homogeneous = false) => {
    if (!source) return
    source = { ...source, currency }
    let best
    const slots = g.slotsMax(), limit = g.hasResearch('r.amplifier') ? Math.floor(g.stats.get('amp.chain')) : 0
    for (const layout of g.leyOpen() ? ['line', 'desargues'] : ['line']) for (let count = 1; count <= slots; count++) {
      if (count > 1 && !g.isUnlocked('node', 'merger')) continue
      const depth = Math.min(slots - count, limit)
      const candidates = pool.length ? pool : []
      install(source, count, candidates.length ? Array(depth).fill(candidates[0]) : [], layout)
      const ley = g.leyOpen() ? g.ley().mul : {}
      const factor = Array.from({ length: count }, (_, i) => ley[`s${i}`] ?? 1).reduce((a, b) => a + b, 0)
      const initial = Object.fromEntries(ELEMENTS.map(e => [e, source.flow[e].mul(factor)]))
      const solve = fixed => {
        let flow = initial, chain = []
        for (let d = 0; d < depth && candidates.length; d++) {
          let chosen
          for (const a of fixed ? [fixed] : candidates) {
            const next = amplify(g, flow, a, g.stats.get('ley.lens') >= 1 ? ley[`a${d}`] ?? 1 : 1).flow
            const value = score(next, currency); counters.chainChoices++
            if (!chosen || value.gt(chosen.value)) chosen = { a, next, value }
          }
          chain.push(chosen.a); flow = chosen.next
        }
        const value = score(flow, currency)
        if (!best || value.gt(best.value)) best = { source, count, chain, layout, value }
      }
      if (homogeneous && candidates.length) for (const a of candidates) solve(a)
      else solve()
    }
    install(best.source, best.count, best.chain, best.layout)
    const actual = g.rate(currency), independent = independentProduction(g)[currency] ?? new D(0)
    const error = actual.sub(best.value).abs().div(actual.max(best.value).max(1)).toNumber()
    const independentError = actual.sub(independent).abs().div(actual.max(independent).max(1)).toNumber()
    assert.ok(error < 1e-8 && independentError < 1e-8, `Native delivery mismatch ${currency}: ${error}/${independentError}`)
    assert.ok(g.activeSigilNodes().size <= slots)
    for (const n of s.blueprint.nodes) {
      assert.ok(g.isUnlocked('node', n.type), `Locked node: ${n.type}`)
      if (n.design) assert.ok(g.designReady(n.design), `Locked design: ${n.design}`)
    }
    return { currency, rate: actual.toString(), blueprint: structuredClone(s.blueprint), ley: structuredClone(s.ley),
      source: { id: source.id, label: source.label, port: source.port, generators: best.count },
      amplifiers: best.chain.map(a => ({ id: a.id, label: a.label, m: a.m, T: a.T, load: a.load, capacity: a.capacity, eta: a.eta })),
      layout: best.layout, error, independentError }
  }
  const comparisons = {}
  // Pareto pruning keeps the original candidates available as well.
  const oldFrontier = oldAmps.filter((a, i) => !oldAmps.some((b, j) => i !== j && dominates(b, a) && (!dominates(a, b) || j < i)))
  for (const currency of ['mana', 'insight', 'aether']) {
    if (!bestSources[currency]) continue
    const baseline = choose(currency, oldSources[currency], oldFrontier, true)
    const amplifierOnly = choose(currency, oldSources[currency], ampPool)
    const combined = choose(currency, bestSources[currency], ampPool)
    const candidates = [baseline, amplifierOnly, combined].filter(Boolean)
    const winner = candidates.reduce((a, b) => new D(a.rate).gte(b.rate) ? a : b)
    g.setBlueprint(winner.blueprint); g.setLey(winner.ley)
    assert.equal(economicState(), before, 'Search changed paid economic state')
    // Keep the original library and the winning reference graph, not rejected drafts.
    const keep = new Set(originalDesigns)
    const retain = id => {
      if (keep.has(id)) return
      keep.add(id)
      for (const sh of s.designs[id]?.doc.shapes ?? []) if (sh.prim === 'sub') retain(`d${sh.p.did}`)
    }
    for (const n of s.blueprint.nodes) if (n.design) retain(n.design)
    const checkpoint = { ...s, designs: Object.fromEntries([...keep].map(id => [id, s.designs[id]])),
      designOrder: s.designOrder.filter(id => keep.has(id)) }
    writeFileSync(join(out, `${currency}.txt.gz`), gzipSync(serialize(checkpoint)))
    comparisons[currency] = { originalInstalledRate: originalRates[currency], baseline, amplifierOnly, combined, winner }
    say('currency-complete', { currency, baseline: baseline?.rate, amplifierOnly: amplifierOnly?.rate, extreme: winner.rate })
  }
  g.setBlueprint(originalBlueprint); g.setLey(originalLey)
  assert.equal(economicState(), before)
  const files = execFileSync('git', ['ls-files', 'src/core', 'src/content', 'tools/simulator', 'tools/audits'], { encoding: 'utf8' }).trim().split(/\r?\n/)
  files.push('tools/audits/amplifier-stage-extreme.mjs')
  const report = { input, inputSHA256: sha(bytes), completed: true, quick, context, counters,
    wallSeconds: (performance.now() - started) / 1000, comparisons,
    boundary: 'Finite stage-legal search on paid checkpoint; no paid-state changes. Native load penalties, paid inscription/paint rights, depth, facility budget and chain limits retained. Mixed-chain selection is greedy; multi-element and generator beam search are not global optimality proofs. No human drawing time.',
    sourceSHA256: Object.fromEntries([...new Set(files)].map(p => [p, sha(readFileSync(p))])) }
  writeFileSync(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n')
  say('complete', { counters })
} finally { await server.close() }
