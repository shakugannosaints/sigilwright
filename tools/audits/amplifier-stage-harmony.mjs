/** Refine paid-stage Aether sources with matched harmonic frames and inscriptions.
 * node tools/audits/amplifier-stage-harmony.mjs SEARCH_DIRECTORY
 * Extends the dense refinement without changing any paid capability or wallet.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { simulationLoader } from '../simulator/loader.mjs'

const root = resolve(process.argv[2]), parent = existsSync(join(root, 'dense', 'result.json')) ? join(root, 'dense') : root
const out = join(root, 'harmony'), hash = x => createHash('sha256').update(x).digest('hex')
mkdirSync(out, { recursive: true })
const parentBytes = readFileSync(join(parent, 'result.json')), prior = JSON.parse(parentBytes)
const server = await simulationLoader({ cacheDir: join(out, '.vite'), paintDetails: 'summary' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { emptyDoc, ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { goldenStack } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { physicalGenerator, amplify, independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { colorCalibrationDoc } = await server.ssrLoadModule('/tools/audits/planar-color-policy.ts')
  const { desarguesLayout } = await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const comparisons = structuredClone(prior.comparisons), checkpoints = {}
  const counters = { generatorCandidates: 0, chainChoices: 0 }
  for (const currency of Object.keys(comparisons)) {
    const bytes = readFileSync(join(parent, `${currency}.txt.gz`))
    checkpoints[currency] = hash(bytes)
    if (currency !== 'aether') { writeFileSync(join(out, `${currency}.txt.gz`), bytes); continue }
    const g = new Game(deserialize(gunzipSync(bytes).toString())), s = g.state, D = s.res.mana.constructor
    const originalIds = [...s.designOrder], initial = comparisons[currency].winner
    const invariant = () => JSON.stringify({ ward: s.ward, res: s.res, research: s.research, levels: s.researchLv,
      upgrades: s.upgrades, stars: s.stars, prestige: s.prestige, rules: s.rules,
      life: Object.fromEntries(Object.entries(s.life).filter(([k]) => k !== 'designsSaved')) })
    const before = invariant(), length = Math.min(72, Math.floor(g.stats.get('ins.slots')))
    const word = (a, b, c, n) => n >= 3 ? a + b.repeat(n - 2) + c : b.repeat(n)
    const texts = ['aether', 'balance', 'mixed'].map(kind => kind === 'aether' ? word('Q', 'R', 'S', length)
      : kind === 'balance' ? word('X', 'Y', 'Z', length)
        : `${word('Q', 'R', 'S', Math.ceil(length / 2))} ${word('X', 'Y', 'Z', Math.floor(length / 2))}`)
    const sourceRows = []
    const keepSource = (doc, label, depth) => {
      assert.ok(doc.shapes.every(sh => sh.guide || g.isUnlocked('prim', sh.prim)))
      const id = g.createDesign(`和声审计 · ${label}`, colorCalibrationDoc(g, doc, 'aether'))
      const shape = g.productionShape(id), row = { id, label, depth, load: g.analysisFor(id).load, value: shape.economy.output.aether }
      counters.generatorCandidates++
      if (row.value.gt(0)) sourceRows.push(row)
      return row
    }
    const beam = rows => {
      const sorted = [...rows].sort((a, b) => a.load - b.load), frontier = []
      let best = new D(-1)
      for (const row of sorted) if (row.value.gt(best)) { frontier.push(row); best = row.value }
      return frontier.length <= 3 ? frontier : [frontier[0], frontier[Math.floor(frontier.length / 2)], frontier.at(-1)]
    }
    for (const depth of [1, 3, 5]) for (const ratio of [.5, (Math.sqrt(5) - 1) / 2, Math.SQRT1_2, .8])
      for (const rays of [0, 10, 20]) keepSource({ ...goldenStack(depth, ratio, true, rays, Math.max(.025, g.ctx().precision)),
        ins: { text: texts[0] } }, `leaf ${depth}/${ratio}/${rays}`, 0)
    let frontier = beam(sourceRows)
    if (g.hasResearch('r.sub')) for (let depth = 1; depth <= g.economicSubDepth(); depth++) {
      const next = []
      for (const child of frontier) for (const refs of [1, 2, 4, 6]) for (const radius of [.6, .8, .95])
        for (const partners of [1, 4]) for (const rays of [10, 20, 40]) for (const text of texts) {
          let doc = emptyDoc()
          for (const ratio of [2, (1 + Math.sqrt(5)) / 2, Math.SQRT2, Math.sqrt(3)].slice(0, partners)) {
            const R = radius / ratio
            doc = addShape(doc, 'pent', { cx: 0, cy: 0, R, rot: Math.PI / 2 }).doc
            for (const r of [R, R * Math.cos(Math.PI / 5)]) doc = addShape(doc, 'circle', { cx: 0, cy: 0, r }).doc
          }
          for (let i = 0; i < refs; i++) doc = addShape(doc, 'sub', {
            did: Number(child.id.slice(1)), cx: 0, cy: 0, r: radius, rot: i * 2 * Math.PI / (5 * refs),
          }).doc
          for (let i = 0; i < rays; i++) doc = addShape(doc, 'ray', { x: 0, y: 0, a: Math.PI / 2 + i * 2 * Math.PI / rays }).doc
          next.push(keepSource({ ...doc, ins: { text } }, `depth=${depth} refs=${refs} radius=${radius} partners=${partners} rays=${rays} ins=${texts.indexOf(text)}`, depth))
        }
      frontier = beam(next)
      console.log(JSON.stringify({ phase: 'harmony-depth', ward: s.ward, depth, candidates: counters.generatorCandidates }))
    }
    const bestSource = sourceRows.reduce((a, b) => a.value.gte(b.value) ? a : b)
    const pool = originalIds.filter(id => g.designReady(id) && g.productionShape(id)?.kind === 'amplifier')
      .map(id => { const a = g.analysisFor(id), e = g.economicForDoc(s.designs[id].doc); return {
        id, label: s.designs[id].name, m: a.m, T: a.T, load: a.load, capacity: a.capacity, eta: a.eta, economy: { paint: e.paint },
      } })
    let best = initial
    const slots = g.slotsMax(), limit = Math.floor(g.stats.get('amp.chain')), flow = physicalGenerator(g, g.productionShape(bestSource.id))
    const install = (count, chain, layout) => {
      const nodes = [], links = [], active = []
      const put = (id, type, design) => {
        nodes.push({ id, type, x: nodes.length * 160, y: 0, ...(design ? { design, cfg: { combined: 1 } } : {}) })
        if (design) active.push(id)
      }
      const wire = (from, to) => links.push({ id: `l${links.length}`, from, fromPort: 'out', to, toPort: 'in' })
      for (let i = 0; i < count; i++) put(`s${i}`, 'sigil', bestSource.id)
      let tail = 's0'
      if (count > 1) { put('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
      for (let i = 0; i < chain.length; i++) { put(`a${i}`, 'sigil', chain[i].id); wire(tail, `a${i}`); tail = `a${i}` }
      g.setBlueprint({ nodes, links })
      if (g.leyOpen()) {
        const d = desarguesLayout(), positions = active.map((id, i) => [id, layout === 'desargues' ? d.pts[i % d.pts.length]
          : { x: active.length > 1 ? -.6 + i * 1.2 / (active.length - 1) : 0, y: 0 }])
        g.setLey({ pos: Object.fromEntries(positions), lines: (layout === 'desargues' ? d.lines
          : [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }]).slice(0, Math.floor(g.stats.get('ley.lines'))) })
      }
    }
    for (const layout of g.leyOpen() ? ['line', 'desargues'] : ['line']) for (let count = 1; count <= slots; count++) {
      const depth = Math.min(limit, slots - count)
      install(count, Array(depth).fill(pool[0]), layout)
      const ley = g.leyOpen() ? g.ley().mul : {}, factor = Array.from({ length: count }, (_, i) => ley[`s${i}`] ?? 1).reduce((a, b) => a + b, 0)
      let current = Object.fromEntries(ELEMENTS.map(e => [e, flow[e].mul(factor)]))
      const chain = []
      for (let d = 0; d < depth; d++) {
        const candidates = pool.map(a => ({ a, next: amplify(g, current, a, g.stats.get('ley.lens') >= 1 ? ley[`a${d}`] ?? 1 : 1).flow }))
        counters.chainChoices += candidates.length
        const chosen = candidates.reduce((a, b) => a.next.aether.gte(b.next.aether) ? a : b)
        current = chosen.next; chain.push(chosen.a)
      }
      if (!current.aether.gt(best.rate)) continue
      install(count, chain, layout)
      const actual = g.rate(currency), independent = independentProduction(g)[currency]
      const error = actual.sub(current.aether).abs().div(actual.max(1)).toNumber()
      const independentError = actual.sub(independent).abs().div(actual.max(1)).toNumber()
      assert.ok(error < 1e-8 && independentError < 1e-8)
      best = { currency, rate: actual.toString(), blueprint: structuredClone(s.blueprint), ley: structuredClone(s.ley),
        source: { id: bestSource.id, label: bestSource.label, port: 'out', generators: count },
        amplifiers: chain.map(({ economy, ...a }) => a), layout, error, independentError, harmonic: true }
    }
    g.setBlueprint(best.blueprint); g.setLey(best.ley)
    assert.equal(invariant(), before, 'Harmonic search changed paid state')
    for (const n of s.blueprint.nodes) {
      assert.ok(g.isUnlocked('node', n.type))
      if (n.design) assert.ok(g.designReady(n.design))
    }
    const keep = new Set(originalIds), retain = id => {
      if (keep.has(id)) return
      keep.add(id)
      for (const sh of s.designs[id]?.doc.shapes ?? []) if (sh.prim === 'sub') retain(`d${sh.p.did}`)
    }
    for (const n of s.blueprint.nodes) if (n.design) retain(n.design)
    writeFileSync(join(out, `${currency}.txt.gz`), gzipSync(serialize({ ...s,
      designs: Object.fromEntries([...keep].map(id => [id, s.designs[id]])), designOrder: s.designOrder.filter(id => keep.has(id)),
    })))
    comparisons[currency] = { ...comparisons[currency], winner: best, beforeHarmonyRate: initial.rate }
    console.log(JSON.stringify({ currency, before: initial.rate, after: best.rate }))
  }
  writeFileSync(join(out, 'result.json'), JSON.stringify({ completed: true, parent: parent === root ? 'base' : 'dense',
    inputResultSHA256: hash(parentBytes), checkpoints, comparisons, counters,
    sourceSHA256: { 'tools/audits/amplifier-stage-harmony.mjs': hash(readFileSync(import.meta.filename)) },
    boundary: 'Bounded matched-harmonic Aether frames at paid recursion depth, load-output beam of three, current inscriptions, native overload penalties. Reoptimizes counts and mixed chains from saved amplifiers; no paid-state change.',
  }, null, 2) + '\n')
} finally { await server.close() }
