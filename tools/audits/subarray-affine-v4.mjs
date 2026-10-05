/** Per-layer algebra and bounded-cycle checks, with no resource/time mutation.
 * node tools/audits/subarray-affine-v4.mjs CAMPAIGN_DIRECTORY DENSE_DIRECTORY OUTPUT.json
 */
import Decimal from 'break_eternity.js'
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const [campaign, dense, output] = process.argv.slice(2)
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
const result = { kind: 'fixed-state-affine-subarray-audit', stages: [],
  boundary: 'Reached campaign checkpoints. Dense depth > 2 is an algebraic projection from matching local coefficients, not a fully evaluated deep drawing. Cycles use actual finite EconomicSigils evaluation. No currency, research, rules, time or chapter grants.' }
const write = () => writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { EconomicSigils } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { physicalGenerator, amplify } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const reference = JSON.parse(readFileSync(join(dense, 'result.json'))).searches.find(s => s.tag === 'just-sub')
  const starter = importSave(gunzipSync(readFileSync(join(dense, 'just-sub-optimized.txt.gz'))).toString())
  const zero = () => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)]))
  const relative = (a, b) => new Decimal(a).sub(b).abs().div(Decimal.max(new Decimal(a).abs(), new Decimal(b).abs(), '1e-300'))
  const coeff = (a, ctx, inscription) => {
    const A = zero(), B = zero(), rawB = new Map()
    const eta = Math.min(1, (ctx.capacity / Math.max(a.load, 1e-300)) ** 2), global = a.factors.global
    for (const c of a.cores) {
      const e = c.core.element
      if (c.core.kind === 'sub') A[e] = A[e].add(c.muls.reduce((v, m) => v * m.mul, c.core.circumR ** 2 * ctx.tune('core.sub.eff', 1)) * global * eta)
      else { const n = c.value * global * eta; B[e] = B[e].add(n); rawB.set(c.core.id, n) }
    }
    for (const r of R.rules.all()) if (r.phase === 'derive' && (r.tier ?? 1) <= ctx.wardTier && ctx.ruleState(r.id) === 'mastered')
      for (const hit of r.derive?.(a.features, ctx, rawB) ?? []) for (const [e, n] of Object.entries(hit.produce ?? {})) B[e] = B[e].add(n)
    if (inscription && a.ins) for (const h of a.ins.houses) {
      const target = R.houses.get(h.house)?.target
      if (h.applies && target?.kind === 'element') for (const e of target.elements) { A[e] = A[e].mul(h.eff); B[e] = B[e].mul(h.eff) }
    }
    return { A, B }
  }
  for (const name of ['just-sub-optimized', 'r-sub-depth3', 'ward4-complete', 'ward5-completed-ley', 'final']) {
    const file = join(campaign, `${name}.txt.gz`), bytes = readFileSync(file)
    const g = new Game(importSave(gunzipSync(bytes).toString()))
    const row = { checkpoint: name, sha256: createHash('sha256').update(bytes).digest('hex'),
      chapter: g.state.ward, depth: g.economicSubDepth(), elements: {} }
    for (const element of ['fire', 'aether']) {
      const choice = reference.sources[element]
      const leaf = structuredClone(starter.designs[choice[0].id].doc), frame = structuredClone(starter.designs[choice[1].id].doc)
      const glyph = element === 'fire' ? ['A', 'B', 'C'] : ['Q', 'R', 'S'], n = g.stats.get('ins.slots')
      for (const doc of [leaf, frame]) { if (n >= 3) doc.ins = { text: glyph[0] + glyph[1].repeat(n - 2) + glyph[2] }; else delete doc.ins }
      const withChild = (doc, did, small = false) => ({ ...doc, shapes: doc.shapes.filter(s => !small || s.prim !== 'sub' || s.p.rot < .012).map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, did } } : s) })
      const docs = { 'd1': { doc: leaf }, 'd2': { doc: withChild(frame, 1) }, 'd3': { doc: withChild(frame, 2) } }
      const ctx = g.ctx(), engine = new EconomicSigils(docs, ctx, Math.min(2, row.depth), false)
      const first = new EconomicSigils(docs, ctx, 1, false).evaluate('d2'), second = row.depth >= 2 ? engine.evaluate('d3') : first
      const seed = engine.evaluate('d1').economy, c1 = coeff(first.analysis, ctx, true), c2 = coeff(second.analysis, ctx, true)
      const raw = coeff(second.analysis, ctx, false)
      const coefficientsStable = ELEMENTS.every(e => relative(c1.A[e], c2.A[e]).lte(1e-9) && relative(c1.B[e], c2.B[e]).lte(1e-9))
      const priorCheck = row.depth >= 2 ? first.economy : seed
      const reproduced = ELEMENTS.every(e => relative(c2.A[e].mul(priorCheck.output[e]).add(c2.B[e]), second.economy.output[e]).lte(1e-9))
      if (!reproduced) throw Error(`Affine settlement mismatch ${name}/${element}`)
      let E = seed.output, prior = E
      const levels = [E[element].toString()]
      for (let d = 1; d <= row.depth; d++) { prior = E; E = Object.fromEntries(ELEMENTS.map(e => [e, c1.A[e].mul(E[e]).add(c1.B[e])])); levels.push(E[element].toString()) }
      const geometricFour = ELEMENTS.filter(e => e !== 'aether').reduce((s, e) => s.add(raw.A[e].mul(prior[e]).add(raw.B[e])), new Decimal(0))
      const amps = g.state.blueprint.nodes.filter(n => n.design && g.productionShape(n.design)?.kind === 'amplifier')
      const amp = amps[0] && g.productionShape(amps[0].design)
      let flow = physicalGenerator(g, { ...second.analysis, economy: { output: E, geometricFour } })
      if (amp) for (let i = 1; i < g.slotsMax(); i++) flow = amplify(g, flow, amp).flow
      const projected = { vector: E, deliveredElementNoLey: flow[element], count: g.slotsMax() - 1 }
      let cycles
      if (g.stats.get('sub.cycles') >= 1) {
        const a = withChild(frame, 2, true), b = withChild(frame, 1, true)
        const pair = { d1: { doc: a }, d2: { doc: b } }, self = { d1: { doc: withChild(frame, 1, true) } }
        const t0 = performance.now()
        const x = new EconomicSigils(pair, ctx, row.depth, true).evaluate('d1').economy.output[element]
        const y = new EconomicSigils(self, ctx, row.depth, true).evaluate('d1').economy.output[element]
        if (!x.isFinite() || !relative(x, y).lte(1e-9)) throw Error('Finite cycle alias mismatch')
        cycles = { AB_A: x, self: y, referencesPerBody: a.shapes.filter(s => s.prim === 'sub').length,
          depth: row.depth, exactAliasAgreement: true, wallSeconds: (performance.now() - t0) / 1000 }
      }
      row.elements[element] = { parameters: choice[1].params, first: first.economy.output[element], second: second.economy.output[element],
        A: c1.A[element], B: c1.B[element], coefficientsStable, reproduced, levels,
        projected: coefficientsStable ? projected : null, cycles }
      console.log(JSON.stringify({ checkpoint: name, element, A: c1.A[element], coefficientsStable, projected: E[element], cycles }))
    }
    result.stages.push(row); write()
  }
  result.completed = true; write()
} catch (e) { result.error = String(e.stack ?? e); write(); console.error(result.error); process.exitCode = 1 }
finally { await server.close() }
