/** Offline proposal worksheet: fixed paid state, no new campaign or price acceptance.
 * node tools/audits/subarray-route-worksheet.mjs OUTPUT.json
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import Decimal from 'break_eternity.js'

const file = process.argv[2], input = 'docs/reviews/2026-10-05/subarray-extreme-v4/data/dense-final/just-sub-optimized.txt.gz'
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
const result = { kind: 'design-worksheet-not-campaign', input, inputSHA256: createHash('sha256').update(readFileSync(input)).digest('hex'),
  boundary: 'Freeze the actually paid chapter III unlock state. Proposed transfer laws are algebraic counterfactuals. Later rows do not grant future income, investments, inscriptions, chapters or ley bonuses. Not a time-to-graduation estimate or final price table.', families: [], stages: [], resets: [], invariants: {} }
const stages = [
  { id: 'III-entry', depth: 1, threshold: '100', transfer: 'log', follow: 0 },
  { id: 'III-transfer', depth: 1, threshold: '1000', transfer: .5, follow: 0 },
  { id: 'III-depth2', depth: 2, threshold: '1000', transfer: .5, follow: 0 },
  { id: 'IV-buffer', depth: 2, threshold: '100000', transfer: .5, follow: 0 },
  { id: 'IV-depth3', depth: 3, threshold: '100000', transfer: .75, follow: 0 },
  { id: 'IV-feedback', depth: 4, threshold: '100000', transfer: .75, follow: .001 },
  { id: 'V-throughput', depth: 4, threshold: '100000000', transfer: .75, follow: .005 },
  { id: 'V-full', depth: 4, threshold: '100000000', transfer: 1, follow: .005 },
  { id: 'V-depth5', depth: 5, threshold: '100000000', transfer: 1, follow: .005 },
  { id: 'V-depth6', depth: 6, threshold: '100000000', transfer: 1, follow: .005 },
  { id: 'VI-depth7', depth: 7, threshold: '100000000', transfer: 1, follow: .025 },
  { id: 'VI-depth8', depth: 8, threshold: '100000000', transfer: 1, follow: .025 },
  { id: 'VI-depth9', depth: 9, threshold: '100000000', transfer: 1, follow: .025 },
  { id: 'VI-depth10', depth: 10, threshold: '100000000', transfer: 1, follow: .25 },
]
const transfer = (x, q, p) => {
  const K = new Decimal(q)
  if (p === 1 || x.lte(K)) return x
  // Generalized logarithm: derivative 1 at the boundary and never below the
  // existing log transfer. A plain K*(x/K)^p would nerf the near-boundary range.
  return p === 'log' ? K.mul(x.div(K).ln().add(1)) : K.mul(x.div(K).pow(p).sub(1).div(p).add(1))
}
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { EconomicSigils } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc, ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { fireStack, goldenStack, circleAmp } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { physicalGenerator } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const g = new Game(importSave(gunzipSync(readFileSync(input)).toString())), saved = serialize(g.state)
  result.fixedState = { chapter: g.state.ward, slots: g.slotsMax(), capacity: g.stats.get('capacity'),
    outputMultiplier: g.stats.getD('output.mul'), aetherMultiplier: g.stats.getD('aether.mul'), inscriptions: g.stats.get('ins.slots'),
    ordinaryDefinition: 'Best of explicitly tested 1/3/6/12-reference simple fixtures; intended public starter presets, not measured human behaviour. Extreme is the archived 96/144-reference design.' }
  const zero = () => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)]))
  const total = v => ELEMENTS.reduce((s, e) => s.add(v[e]), new Decimal(0))
  const put = (d, prim, p) => addShape(d, prim, p).doc
  const dense = JSON.parse(readFileSync('docs/reviews/2026-10-05/subarray-extreme-v4/data/dense-final/result.json')).searches[0]
  const params = []
  for (const e of ['fire', 'aether']) {
    for (const count of [1, 3, 6, 12]) {
      let leaf = e === 'fire' ? fireStack(3) : goldenStack(2, 1 / ((1 + Math.sqrt(5)) / 2), true, 5)
      const n = e === 'fire' ? 6 : 5
      if (e === 'fire') for (let i = 0; i < n; i++) leaf = put(leaf, 'ray', { x: 0, y: 0, a: Math.PI / 2 + 2 * Math.PI * i / n })
      let root = emptyDoc()
      for (let i = 0; i < (e === 'fire' ? 2 : 1); i++) root = put(root, e === 'fire' ? 'tri' : 'pent', { cx: 0, cy: 0, R: .475, rot: Math.PI / 2 + i * 2 * Math.PI / n })
      root = put(root, 'circle', { cx: 0, cy: 0, r: .475 })
      for (let i = 0; i < count; i++) root = put(root, 'sub', { did: 1, cx: 0, cy: 0, r: .95, rot: i * 2 * Math.PI / (n * count) })
      for (let i = 0; i < n * 2; i++) root = put(root, 'ray', { x: 0, y: 0, a: Math.PI / 2 + 2 * Math.PI * i / (n * 2) })
      params.push({ id: `ordinary-${e}-${count}`, element: e, cohort: 'ordinary', leaf, root, count })
    }
    const levels = dense.sources[e]
    params.push({ id: `extreme-${e}`, element: e, cohort: 'extreme', leaf: g.state.designs[levels[0].id].doc,
      root: { ...g.state.designs[levels[1].id].doc, shapes: g.state.designs[levels[1].id].doc.shapes.map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, did: 1 } } : s) }, count: levels[1].activeSub })
  }
  const amp = g.analyzeDoc(circleAmp(Math.floor(g.stats.get('capacity')))), K = g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(amp.T)
  for (const p of params) {
    const docs = { d1: { doc: p.leaf }, d2: { doc: p.root },
      d3: { doc: { ...p.root, shapes: p.root.shapes.map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, did: 2 } } : s) } } }
    const engine = new EconomicSigils(docs, g.ctx(), 1, false)
    const child = engine.evaluate('d1'), body = engine.evaluate('d2'), a = body.analysis, A = zero(), B = zero(), local = new Map()
    for (const c of a.cores) {
      const e = c.core.element
      if (c.core.kind === 'sub') A[e] = A[e].add(c.muls.reduce((v, m) => v * m.mul, c.core.circumR ** 2 * g.ctx().tune('core.sub.eff', 1)) * a.factors.global * a.eta)
      else { const v = c.value * a.factors.global * a.eta; B[e] = B[e].add(v); local.set(c.core.id, v) }
    }
    for (const r of R.rules.all()) if (r.phase === 'derive' && (r.tier ?? 1) <= 3 && g.state.rules[r.id] === 'mastered')
      for (const hit of r.derive?.(a.features, g.ctx(), local) ?? []) for (const [e, v] of Object.entries(hit.produce ?? {})) B[e] = B[e].add(v)
    const fullCheck = ELEMENTS.every(e => A[e].mul(child.economy.output[e]).add(B[e]).sub(body.economy.output[e]).abs().div(body.economy.output[e].abs().max('1e-300')).lte(1e-9))
    if (!fullCheck) throw Error(`Coefficient mismatch ${p.id}`)
    const second = new EconomicSigils(docs, g.ctx(), 2, false).evaluate('d3')
    const secondCheck = ELEMENTS.every(e => A[e].mul(body.economy.output[e]).add(B[e]).sub(second.economy.output[e]).abs().div(second.economy.output[e].abs().max('1e-300')).lte(1e-9))
    if (!secondCheck) throw Error(`Second-layer coefficient mismatch ${p.id}`)
    const family = { id: p.id, cohort: p.cohort, element: p.element, references: p.count, leaf: child.economy.output[p.element], A: A[p.element], B: B[p.element], load: a.load, fullCheck, secondCheck, rows: [] }
    for (const s of stages) {
      let E = child.economy.output
      for (let d = 0; d < s.depth; d++) {
        const sum = total(E), fraction = sum.gt(0) ? transfer(sum, s.threshold, s.transfer).div(sum) : new Decimal(0)
        E = Object.fromEntries(ELEMENTS.map(e => [e, A[e].mul(E[e]).mul(fraction).add(B[e])]))
      }
      const four = ELEMENTS.filter(e => e !== 'aether').reduce((v, e) => v.add(E[e]), new Decimal(0))
      let flow = physicalGenerator(g, { ...a, economy: { output: E, geometricFour: four } })
      for (let j = 1; j < g.slotsMax(); j++) {
        if (s.follow) flow = Object.fromEntries(ELEMENTS.map(e => [e, flow[e].add(flow[e].min(K.add(flow[e].mul(s.follow))).mul(amp.m - 1))]))
        else { const sum = total(flow), f = sum.gt(0) ? K.div(sum).min(1).mul(amp.m - 1).add(1) : new Decimal(1); flow = Object.fromEntries(ELEMENTS.map(e => [e, flow[e].mul(f)])) }
      }
      const kinds = ELEMENTS.filter(e => flow[e].gt('1e-9')).length
      const income = p.element === 'fire' ? total(flow).mul(BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1))).mul(g.stats.getD('insight.mul')) : flow.aether
      family.rows.push({ ...s, economic: E[p.element], income })
    }
    result.families.push(family)
  }
  for (const s of stages) {
    const r = { ...s, elements: {} }
    for (const e of ['fire', 'aether']) {
      const pool = result.families.filter(f => f.element === e && f.cohort === 'ordinary').map(f => ({ family: f.id, ...f.rows.find(r => r.id === s.id) }))
      pool.sort((a, b) => new Decimal(b.income).cmp(a.income))
      const extreme = result.families.find(f => f.element === e && f.cohort === 'extreme').rows.find(r => r.id === s.id)
      r.elements[e] = { ordinary: pool[0], extreme, deliveryRatio: new Decimal(extreme.income).div(pool[0].income) }
    }
    result.stages.push(r)
  }
  const crowns = x => new Decimal(x).div('1e6').sqrt().floor()
  const seals = x => new Decimal(x).div('1e12').pow(.75).floor()
  for (const x of ['1e6', '1e10', '1e18', '1e30', '1e38', '1e100', '1e1000000', 'ee10']) {
    const D = new Decimal(x), C = crowns(D), S = seals(C)
    if (C.gt(0) && C.mul('1e6').gt(D) || S.gt(0) && S.mul('1e12').gt(C)) throw Error('Currency separation violated')
    result.resets.push({ dustInput: D, crowns: C, sealsIfSameCrownsInUnityCycle: S })
  }
  result.firstUnityExamples = ['1e12', '3e12', '1e13', '1e14', '433598061861304', '1e16', '1e20'].map(x => ({ crowns: x, seals: seals(x) }))
  // Sensitivity of a fixed bill to stronger delivery; no global timing promise.
  result.priceExample = { targetSeconds: 2700, shares: { insight: .6, aether: .4 } }
  const entry = result.stages[0]
  result.priceExample.cost = { insight: new Decimal(entry.elements.fire.ordinary.income).mul(1620), aether: new Decimal(entry.elements.aether.ordinary.income).mul(1080) }
  result.priceExample.extremeSeconds = result.priceExample.cost.insight.div(entry.elements.fire.extreme.income).add(result.priceExample.cost.aether.div(entry.elements.aether.extreme.income))
  if (serialize(g.state) !== saved) throw Error('Worksheet mutated the input state')
  const samples = ['0', '1', '100', '101', '1000', '1e6', '1e100', '1e1000000', 'ee10']
  for (const x of samples) {
    let previous = new Decimal(0)
    for (const p of ['log', .5, .75, 1]) {
      const next = transfer(new Decimal(x), 100, p)
      if (!next.isFinite() || next.lt(previous) || next.gt(x)) throw Error(`Transfer ordering violated ${x}/${p}`)
      previous = next
    }
  }
  result.invariants = { currencySeparation: true, stateUnchanged: true, monotoneTransfer: true,
    continuousTransfer: ['log', .5, .75, 1].every(p => transfer(new Decimal(100), 100, p).eq(100)), gameCodeChanged: false }
  result.sourceHashes = Object.fromEntries(['src/core/sigil/economy.ts', 'src/content/economy/balance.ts', 'src/content/economy/sub-progression.ts',
    'tools/simulator/growth-designs.ts', 'tools/audits/manual-economy-model.ts', 'tools/audits/subarray-route-worksheet.mjs'].map(f => [f, createHash('sha256').update(readFileSync(f)).digest('hex')]))
  mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ stages: result.stages, firstUnityExamples: result.firstUnityExamples, priceExample: result.priceExample, invariants: result.invariants }))
} finally { await server.close() }
