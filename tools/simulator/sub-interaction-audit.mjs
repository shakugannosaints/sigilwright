/** Controlled geometry/economy audit; injected unlocks are not fresh-save progression. */
import { createServer, transformWithOxc } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { posix } from 'node:path'
import { execFileSync } from 'node:child_process'
const baselineRef = process.argv[3] ?? '01ffb45'
const legacyFiles = new Set(execFileSync('git', ['ls-tree', '-r', '--name-only', baselineRef], { encoding: 'utf8' }).trim().split(/\r?\n/))
const legacyPrefix = '\0sigil-legacy:'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom',
  plugins: [{ name: 'read-only-legacy-geometry', enforce: 'pre',
    resolveId(source, importer) {
      const path = source.startsWith('/@legacy/') ? source.slice('/@legacy/'.length)
        : importer?.startsWith(legacyPrefix) && source.startsWith('.') ? posix.normalize(posix.join(posix.dirname(importer.slice(legacyPrefix.length)), source)) : undefined
      if (!path) return
      const file = [path, path + '.ts', path + '/index.ts'].find(p => legacyFiles.has(p))
      if (!file) throw new Error(`Missing baseline module: ${path}`)
      return legacyPrefix + file
    },
    async load(id) {
      if (!id.startsWith(legacyPrefix)) return
      const file = id.slice(legacyPrefix.length)
      const code = execFileSync('git', ['show', `${baselineRef}:${file}`], { encoding: 'utf8' })
      return (await transformWithOxc(code, file)).code
    },
  }],
})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { solveBlueprint } = await server.ssrLoadModule('/src/core/graph/solve.ts')
  const { layeredHexagram, layeredPentad } = await server.ssrLoadModule('/tools/simulator/extreme-designs.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const { yantraDoc } = await server.ssrLoadModule('/tools/simulator/yantra.ts')
  const { xfRotate } = await server.ssrLoadModule('/src/core/sigil/xf.ts')
  await server.ssrLoadModule('/@legacy/src/content/index.ts')
  const { Game: LegacyGame } = await server.ssrLoadModule('/@legacy/src/core/economy/game.ts')
  const { R: LegacyR } = await server.ssrLoadModule('/@legacy/src/core/registry/index.ts')
  const TAU = Math.PI * 2, C = BAL.ch3.subReference
  let checks = 0
  const assert = (yes, message) => { checks++; if (!yes) throw new Error(message) }
  const close = (a, b, label) => assert(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b)), `${label}: ${a} != ${b}`)
  const compress = q => q <= C ? q : C * (1 + Math.log(q / C))
  // Use the real source → condenser solver, including logarithmic resonance,
  // element economies and aether. P^k is not the current generation formula.
  const manaRate = (a, game, registry = R) => {
    const u = game.flowUnit()
    const flow = solveBlueprint({ nodes: [
      { id: 'source', type: 'sigil', x: 0, y: 0 }, { id: 'sink', type: 'condenser', x: 1, y: 0 },
    ], links: Object.keys(a.output).filter(e => a.output[e] > 0).map(e => ({ id: e, from: 'source', fromPort: e, to: 'sink', toPort: 'in' })) }, {
      type: id => registry.nodes.get(id), active: () => true,
      env: n => ({ stats: game.stats, k: game.stats.get('k'), unit: u.unit, inv: u.inv, analysis: n.id === 'source' ? a : undefined }),
    })
    const rate = game.produceUnit('mana').mul(flow.produce.mana ?? 0).toNumber()
    assert(Number.isFinite(rate) && rate >= 0, 'Non-finite or negative source → condenser production')
    return rate
  }
  const tri = (doc = emptyDoc(), rot = 0, r = 0.98) => addShape(doc, 'tri', { cx: 0, cy: 0, R: r, rot }).doc
  const embed = (doc, id, x = 0, y = 0, r = 0.35, rot = 0) => addShape(doc, 'sub', { did: +id.slice(1), cx: x, cy: y, r, rot }).doc
  const ring = (n, prim = 'tri') => {
    let doc = emptyDoc()
    for (let i = 0; i < n; i++) {
      const angle = i * TAU / n
      doc = addShape(doc, prim, { cx: 0.75 * Math.cos(angle), cy: 0.75 * Math.sin(angle), R: 0.18, rot: angle }).doc
    }
    return doc
  }
  const frame = n => n === 3 ? tri() : n === 4 ? addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: 0.98, rot: 0 }).doc
    : n === 5 ? addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: 0.98, rot: 0 }).doc
    : n === 6 ? tri(tri(), Math.PI / 3) : ring(n)
  const makeGame = (maximal, GameType = Game, registry = R) => {
    const g = new GameType()
    g.state.ward = 6
    g.state.research = registry.research.all().filter(r => maximal || r.branch !== 'deepen').map(r => r.id)
    for (const r of registry.research.all()) if (g.state.research.includes(r.id) && r.levels) g.state.researchLv[r.id] = maximal ? r.levels : r.id === 'r.precision' ? 3 : 1
    g.state.rules = Object.fromEntries(registry.rules.all().map(r => [r.id, 'mastered']))
    g.state.upgrades['u.capacity'] = registry.upgrades.must('u.capacity').max
    g.state.upgrades['a.depth'] = registry.upgrades.must('a.depth').max
    if (maximal) {
      g.state.stars = registry.stars.all().map(s => s.id)
      for (const id of ['u.capacity2', 'a.cap', 'a.eff', 'a.k', 'rw.k', 'rw.cap', 'rw.depth', 'rw.fine']) {
        const u = registry.upgrades.get(id)
        if (u?.max) g.state.upgrades[id] = u.max
      }
      g.state.trials['t.nest'] = 1e12 // reward is capped at 3; intermediate imports still use efficiency 1
    }
    g.invalidate()
    return g
  }

  const settings = [], rows = [], depthRows = [], compressionRows = [], exploitRows = [], comparisons = []
  for (const maximal of [false, true]) {
    const mode = maximal ? 'maximum-geometry-upgrades' : 'base-geometry-upgrades', g = makeGame(maximal)
    const gc = g.ctx(), k = g.stats.get('k')
    settings.push({ mode, capacity: gc.capacity, precision: gc.precision, symCap: gc.symCap,
      depth: g.stats.get('sub.depth'), nest: gc.tune('st.nest.mul', BAL.rules.nest.base), efficiency: gc.tune('core.sub.eff', 1), k })
    const leaves = new Map()
    for (const n of [2, 3, 4, 5, 6, 8, 12, 17, 24]) leaves.set(n, g.createDesign(`leaf-${n}`, frame(n)))
    const leaf = leaves.get(3), shell = g.createDesign('shell', embed(emptyDoc(), leaf, 0, 0, 0.95))
    const chiral = g.createDesign('chiral', tri(tri(), 0.27, 0.3))
    const asymmetric = g.createDesign('asymmetric', addShape(emptyDoc(), 'tri', { cx: 0.2, cy: 0, R: 0.6, rot: 0 }).doc)
    const rich = g.createDesign('rich-six', layeredHexagram(5))
    const pentad = g.createDesign('rich-five', layeredPentad(4))
    const marked = g.createDesign('inactive-alias', addShape(frame(3), 'square', { cx: 1.5, cy: 0, R: 0.4, rot: 0 }).doc)
    const inscribedLeaf = g.createDesign('inscribed-child', { ...frame(3), ins: { text: 'abcabcabcabcabcabcabcabcabcabc' } })
    const aliases = Array.from({ length: 16 }, (_, i) => g.createDesign(`copy-${i}`, frame(3)))
    const chainIds = new Map()
    for (const withFrame of [false, true]) {
      let child = leaf
      const ids = []
      for (let d = 1; d <= Math.floor(g.stats.get('sub.depth')) + 1; d++) {
        child = g.createDesign(`${withFrame ? 'frame' : 'empty'}-${d}`, embed(withFrame ? frame(3) : emptyDoc(), child, 0, 0, 0.95))
        ids.push(child)
      }
      chainIds.set(withFrame, ids)
    }
    const cases = []
    for (const n of leaves.keys()) for (const r of [0.1, 0.25, 0.49, 0.7, 0.95]) for (const rot of [0, 0.137]) {
      cases.push({ name: `center-${n}-${r}-${rot}`, doc: embed(frame(n), leaves.get(n), 0, 0, r, rot) })
    }
    for (const n of [2, 3, 4, 5, 6, 8, 12]) {
      let correct = frame(n)
      for (let i = 0; i < n; i++) {
        const a = i * TAU / n
        correct = embed(correct, leaves.get(n), 0.45 * Math.cos(a), 0.45 * Math.sin(a), 0.16, a)
      }
      const refs = correct.shapes.filter(s => s.prim === 'sub')
      cases.push({ name: `orbit-${n}`, doc: correct })
      cases.push({ name: `missing-${n}`, doc: { ...correct, shapes: correct.shapes.filter(s => s.id !== refs.at(-1).id) } })
      cases.push({ name: `turned-${n}`, doc: { ...correct, shapes: correct.shapes.map(s => s.id === refs.at(-1).id ? { ...s, p: { ...s.p, rot: s.p.rot + 0.17 } } : s) } })
    }
    for (const [child, name] of [[leaf, 'single'], [shell, 'shell'], [chiral, 'chiral'], [asymmetric, 'asymmetric'], [rich, 'rich-six'], [pentad, 'rich-five']]) {
      cases.push({ name, doc: embed(frame(3), child) })
      cases.push({ name: `${name}-off-centre`, doc: embed(frame(3), child, 0.45, 0, 0.16) })
    }
    cases.push({ name: 'different-orders', doc: embed(frame(6), leaf) })
    cases.push({ name: 'mixed-orders', doc: embed(embed(frame(3), leaf), leaves.get(5), 0, 0, 0.2) })
    cases.push({ name: 'inner-inscription', doc: embed(frame(3), inscribedLeaf) })
    cases.push({ name: 'outer-periodic-inscription', doc: { ...embed(frame(3), leaf), ins: { text: 'abcabc' } } })
    cases.push({ name: 'outer-mirror-inscription', doc: { ...embed(frame(3), leaf), ins: { text: 'abcba' } } })
    cases.push({ name: 'chiral-mirror-inscription', doc: { ...embed(frame(3), chiral), ins: { text: 'abcba' } } })
    cases.push({ name: 'bindu', doc: yantraDoc({ did: +leaf.slice(1), r: 0.12 }) })
    let tripleYantra = emptyDoc()
    for (let i = 0; i < 3; i++) for (const s of yantraDoc().shapes) {
      tripleYantra = addShape(tripleYantra, s.prim, R.primitives.must(s.prim).transform(s.p, xfRotate(i * TAU / 3))).doc
    }
    cases.push({ name: 'nest-and-bindu', doc: embed(tripleYantra, leaf, 0, 0, 0.12) })
    cases.push({ name: 'nest-and-bindu-copies', doc: embed(embed(tripleYantra, leaf, 0, 0, 0.12), aliases[0], 0, 0, 0.12, TAU / 3) })
    cases.push({ name: 'missing-reference', doc: embed(frame(3), 'd999999') })
    cases.push({ name: 'missing-reference-copies', doc: embed(embed(frame(3), 'd999999'), 'd999999') })
    const cycleA = g.createDesign('cycle-a', frame(3)), cycleB = g.createDesign('cycle-b', embed(frame(3), cycleA))
    g.saveDesign(cycleA, embed(frame(3), cycleB))
    cases.push({ name: 'two-way-cycle', doc: embed(frame(3), cycleA) })
    cases.push({ name: 'two-way-cycle-copies', doc: embed(embed(frame(3), cycleA), cycleA) })

    const audit = (name, doc, context = gc) => {
      const a = analyze(doc, context), imported = a.cores.filter(c => c.core.kind === 'sub')
      let expectedImported = 0, linearBound = 0
      for (const s of a.features.active.filter(s => s.prim === 'sub')) {
        const p = a.features.src.get(s.id).p, child = context.sub(p.did)
        if (!child || !(child.total > 0)) continue
        const cores = imported.filter(c => c.core.shapeIds.includes(s.id))
        const rules = cores[0]?.muls ?? []
        assert(rules.every(m => ['st.nest', 'st.bindu'].includes(m.rule)), `${mode}:${name}: hidden imported multiplier`)
        assert(new Set(rules.map(m => m.rule)).size === rules.length, `${mode}:${name}: repeated structure multiplier`)
        const multiplier = rules.reduce((v, m) => v * m.mul, 1)
        const expected = p.r ** 2 * context.tune('core.sub.eff', 1) * compress(child.total) * multiplier
        close(cores.reduce((v, c) => v + c.value, 0), expected, `${mode}:${name}: import accounting`)
        expectedImported += expected * a.eta
        linearBound += p.r ** 2 * context.tune('core.sub.eff', 1) * child.total * multiplier * a.eta
      }
      const actualImported = imported.reduce((v, c) => v + c.value * a.eta, 0)
      close(actualImported, expectedImported, `${mode}:${name}: import total`)
      assert(actualImported <= linearBound * (1 + 1e-9) + 1e-9, `${mode}:${name}: compression exceeded linear bound`)
      const globals = a.lines.filter(l => l.phase === 'global' && l.active).reduce((v, l) => v * (l.mul ?? 1), 1)
      const local = a.cores.filter(c => c.core.kind !== 'sub').reduce((v, c) => v + c.value * globals * a.eta, 0)
      const derived = a.lines.filter(l => l.phase === 'derive' && l.active).reduce((v, l) => v + (l.value ?? 0), 0)
      const geometricBudget = local + actualImported + derived
      if (a.ins) {
        assert(a.ins.counted <= context.ins.slots, `${mode}:${name}: inscription slot overflow`)
        assert(a.ins.houses.every(h => h.eff <= context.ins.cap), `${mode}:${name}: inscription cap overflow`)
        assert(a.total <= geometricBudget * context.ins.cap * (1 + 1e-9) + 1e-9, `${mode}:${name}: outer inscription repeated across nested bodies`)
      } else close(a.total, geometricBudget, `${mode}:${name}: globals counted only on local cores`)
      const rotation = a.lines.find(l => l.rule === 'gl.rotation')
      if (rotation) assert(rotation.mul <= 1 + context.tune('gl.rotation.k', BAL.rules.rotation.base) * (context.symCap - 1) + 1e-9, `${mode}:${name}: uncapped reward`)
      const nest = a.lines.find(l => l.rule === 'st.nest')
      rows.push({ mode, name, order: Number.isFinite(a.symmetry.n) ? a.symmetry.n : 'continuous', mirror: a.symmetry.mirror,
        nestCount: nest?.count ?? 0, activeReferences: a.features.active.filter(s => s.prim === 'sub').length,
        P: a.total, imported: actualImported, load: a.load, expandedLoad: a.expandedLoad, eta: a.eta,
        inscriptionGrammar: a.ins?.grammar ?? 1, manaPerSecond: manaRate(a, g) })
      return a
    }
    let comboP
    for (const c of cases) {
      const a = audit(c.name, c.doc)
      if (c.name === 'nest-and-bindu') {
        assert(a.lines.some(l => l.rule === 'st.nest' && l.active) && a.lines.some(l => l.rule === 'st.bindu' && l.active), `${mode}: compound reward probe did not activate both rules`)
        comboP = a.total
      }
      if (c.name === 'nest-and-bindu-copies') close(a.total, comboP, `${mode}: compound reward duplicated by saved alias`)
      if (c.name.endsWith('-copies') && ['missing-reference-copies', 'two-way-cycle-copies'].includes(c.name)) {
        const original = rows.find(r => r.mode === mode && r.name === c.name.slice(0, -'-copies'.length))
        close(a.total, original.P, `${mode}:${c.name}: unresolved geometry bypassed deduplication`)
        assert(a.features.active.filter(s => s.prim === 'sub').length === 1, `${mode}:${c.name}: identical references not merged`)
      }
    }

    const legacy = makeGame(maximal, LegacyGame, LegacyR)
    legacy.state.designs = structuredClone(g.state.designs); legacy.invalidate()
    const compare = (name, doc, depth) => {
      const old = legacy.analyzeDoc(doc), current = g.analyzeDoc(doc)
      const oldRate = manaRate(old, legacy, LegacyR), newRate = manaRate(current, g)
      comparisons.push({ mode, name, depth, oldP: old.total, newP: current.total,
        qualityRatio: current.total / old.total, oldManaPerSecond: oldRate, newManaPerSecond: newRate,
        manaRateRatio: oldRate > 0 ? newRate / oldRate : null,
        oldNestCount: old.lines.find(l => l.rule === 'st.nest')?.count ?? 0,
        newNestCount: current.lines.find(l => l.rule === 'st.nest')?.count ?? 0 })
    }
    for (const c of cases) compare(c.name, c.doc)
    for (const withFrame of [false, true]) for (const [i, id] of chainIds.get(withFrame).entries()) {
      compare(`depth-${withFrame ? 'frame' : 'empty'}-${i + 1}`, g.state.designs[id].doc, i + 1)
    }

    const singleP = audit('duplicate-control', embed(frame(3), leaf)).total
    close(rows.find(r => r.mode === mode && r.name === 'inner-inscription').P, singleP, `${mode}: inner inscription compounded`)
    for (const count of [2, 4, 8, 16]) {
      let doc = frame(3)
      for (let i = 0; i < count; i++) doc = embed(doc, aliases[i], 0, 0, 0.35, i * TAU / 3)
      const a = audit(`copies-${count}`, doc)
      close(a.total, singleP, `${mode}: alias copies cannot grow quality`)
      assert(a.features.active.filter(s => s.prim === 'sub').length === 1, `${mode}: aliases not merged`)
      compare(`copies-${count}`, doc)
      exploitRows.push({ mode, attack: 'collocated-content-aliases', copies: count, qualityRatio: a.total / singleP })
    }
    const inactive = audit('inactive-copy', embed(embed(frame(3), leaf), marked, 0, 0, 0.35, TAU / 3))
    close(inactive.total, singleP, `${mode}: inactive decoration cannot bypass merging`)
    compare('inactive-copy', embed(embed(frame(3), leaf), marked, 0, 0, 0.35, TAU / 3))
    exploitRows.push({ mode, attack: 'inactive-decoration', qualityRatio: inactive.total / singleP })

    for (const withFrame of [false, true]) {
      const start = g.analysisFor(leaf)
      let previous = start.total, previousRate = manaRate(start, g)
      const seq = []
      for (const [i, id] of chainIds.get(withFrame).entries()) {
        const a = audit(`depth-${withFrame ? 'frame' : 'empty'}-${i + 1}`, g.state.designs[id].doc)
        const rate = manaRate(a, g)
        seq.push({ depth: i + 1, P: a.total, expandedLoad: a.expandedLoad, growth: a.total / previous,
          manaPerSecond: rate, rateGrowth: previousRate > 0 ? rate / previousRate : null,
          nestCount: a.lines.find(l => l.rule === 'st.nest')?.count ?? 0 })
        previous = a.total; previousRate = rate
      }
      depthRows.push({ mode, frame: withFrame, sequence: seq })
    }

    // Efficiency changes are final-import changes, even for a deep saved child.
    const deep = chainIds.get(false).at(-3), deepDoc = embed(emptyDoc(), deep, 0, 0, 0.9)
    const savedEfficiencyLevel = g.state.upgrades['a.eff'] ?? 0
    g.state.upgrades['a.eff'] = 0; g.invalidate()
    const lowEff = g.ctx().tune('core.sub.eff', 1), low = g.analyzeDoc(deepDoc).total
    g.state.upgrades['a.eff'] = BAL.ch3.aether.eff.max; g.invalidate()
    const highEff = g.ctx().tune('core.sub.eff', 1), high = g.analyzeDoc(deepDoc).total
    close(high / low, highEff / lowEff, `${mode}: import efficiency compounded across depth`)
    exploitRows.push({ mode, attack: 'nested-efficiency-repetition', observed: high / low, expected: highEff / lowEff })
    g.state.upgrades['a.eff'] = savedEfficiencyLevel; g.invalidate()

    const geometry = g.ctx().sub(+leaf.slice(1)).geometry
    for (const q of [0.01, 1, 10, 99.9, 100, 100.1, 1e3, 1e6, 1e12, 1e100]) {
      const info = { output: { ...g.ctx().sub(+leaf.slice(1)).output }, total: q, load: 4, expandedLoad: 4, sym: 3, geometry }
      for (const e of Object.keys(info.output)) info.output[e] = e === 'fire' ? q : 0
      const context = { ...g.ctx(), sub: () => info }
      const a = audit(`quality-domain-${q}`, embed(frame(3), leaf, 0, 0, 0.95), context)
      compressionRows.push({ mode, input: q, compressed: compress(q), importFraction: a.cores.filter(c => c.core.kind === 'sub').reduce((v, c) => v + c.value * a.eta, 0) / q })
    }
    // Fixed benchmark records ignore upgrades and repeat submissions do not feed back.
    const submission = embed(frame(3), leaf), before = g.trialCheck('t.nest', submission).score
    g.state.upgrades['a.eff'] = 0; g.invalidate()
    close(g.trialCheck('t.nest', submission).score, before, `${mode}: economy changed trial score`)
    g.state.trials['t.nest'] = 0; g.invalidate()
    assert(g.submitTrial('t.nest', submission), `${mode}: initial trial submission failed`)
    for (let i = 0; i < 50; i++) assert(!g.submitTrial('t.nest', submission), `${mode}: fixed trial self-feedback`)
    assert(g.trialReward('t.nest', 1e300) === 3, `${mode}: uncapped trial reward`)
  }

  // Unlimited-depth analytic envelopes, beyond the game's legal depth. Within the
  // linear region growth can exceed 1; logarithmic compression still bounds it.
  const envelopes = settings.map(s => {
    const A = 0.95 ** 2 * s.nest, B = Math.max(1, ...rows.filter(r => r.mode === s.mode && r.name.startsWith('quality-domain-')).map(r => r.P - r.imported))
    const endings = [0.01, 1, 100, 1e3, 1e12].map(start => {
      let q = start
      for (let i = 0; i < 200; i++) q = B + A * compress(q)
      close(B + A * compress(q), q, `${s.mode}: compression envelope did not stabilise`)
      return { start, final: q, slope: A * C / q }
    })
    assert(endings.every(x => x.slope < 1), `${s.mode}: unstable high-quality growth envelope`)
    return { mode: s.mode, intermediateEfficiency: 1, radius: 0.95, lowQualitySlope: A, localUpperBound: B,
      finalImportEfficiency: s.efficiency, endings }
  })
  const output = { date: '2026-10-02', setup: 'Controlled unlocked base/max geometry states, not a fresh-save or 200-hour pacing run. Mana production uses the actual source → condenser blueprint solver, including logarithmic resonance, with fixed economic upgrades and no ley lines. Body geometry remains encapsulated.',
    baselineRef, settings, checks, cases: rows.length, verdict: 'All checked accounting, duplicate, cap, efficiency and feedback contracts passed; low-quality framed growth above 1 is bounded by compression and finite depth. Progression balance needs separate assessment of the measured before/after gain.',
    comparisons, exploitRows, depthRows, compressionRows, envelopes, rows }
  const out = resolve(process.argv[2] ?? 'docs/reviews/2026-10-02/sub-interaction-audit.json')
  mkdirSync(resolve(out, '..'), { recursive: true })
  writeFileSync(out, JSON.stringify(output, null, 2) + '\n')
  const comparable = comparisons.filter(c => c.oldManaPerSecond > 0)
  console.log(JSON.stringify({ checks, cases: rows.length, comparisons: comparisons.length, settings,
    biggestGain: comparable.reduce((a, b) => b.manaRateRatio > a.manaRateRatio ? b : a),
    biggestLoss: comparable.reduce((a, b) => b.manaRateRatio < a.manaRateRatio ? b : a),
    framedDepth: comparisons.filter(c => c.name.startsWith('depth-frame')), exploitRows, envelopes, output: out }))
} finally { await server.close() }
