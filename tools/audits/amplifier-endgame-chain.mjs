/** Native full-chain and throughput sensitivity checks of the searched pool. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { endgameProfile } from './amplifier-endgame-profile.mjs'
const root = process.cwd(), dir = resolve(process.argv[2] ?? 'docs/reviews/2026-10-20/amplifier-endgame')
const report = JSON.parse(readFileSync(resolve(dir, 'search.json'), 'utf8'))
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/amplifier-endgame/vite',
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { game, context } = await endgameProfile(server, root)
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { settleEconomy } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { zeroFlow, layeredFlow, amplifierChainWeight } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { StatSheet } = await server.ssrLoadModule('/src/core/stats/stats.ts')
  const D = game.state.res.mana.constructor
  const type = R.nodes.must('sigil'), node = { id: 'chain', type: 'sigil', x: 0, y: 0 }, units = game.flowUnit()
  const env = { stats: game.stats, k: game.stats.get('k'), ...units }
  const candidates = report.finalists.map(c => {
    const a = analyze(c.doc, context, { namedFilter: () => false })
    const economy = settleEconomy(a, context, undefined, true, undefined, c.doc).economy
    return { ...c, analysis: { ...a, economy } }
  })
  const pools = {
    old: candidates.filter(c => c.p.family === 'stack'),
    naive: candidates.filter(c => c.stage === 'naive'),
    optimized: candidates.filter(c => c.stage === 'naive' || c.stage === 'optimized'),
    extreme: candidates,
  }
  const results = {}
  for (const [name, pool] of Object.entries(pools)) {
    assert.ok(pool.length)
    let input = { ...zeroFlow(), fire: new D(report.profile.inputs.first.raw).div(units.unit) }
    const rows = []
    for (let i = 0; i < 16; i++) {
      const ranked = pool.map(c => ({ c, result: type.solve(node, { in: input }, { ...env, analysis: c.analysis }) }))
        .sort((a, b) => new D(b.result.out.out.fire).cmp(a.result.out.out.fire))
      const { c, result } = ranked[0]
      rows.push({ stage: i + 1, id: c.id, family: c.p.family, load: c.load, input: units.unit.mul(input.fire).toString(),
        output: units.unit.mul(result.out.out.fire).toString(), effectiveM: new D(result.out.out.fire).div(input.fire).toNumber() })
      input = result.out.out
    }
    results[name] = { poolSize: pool.length, rows, output: units.unit.mul(input.fire).toString() }
  }
  const sensitivity = []
  let maxRelativeError = 0
  // A fixed supply across investment variations isolates the throughput effect.
  // ±20 actual u.ampT levels (the workshop gain is 1.5 per level) are applied
  // through the registry's modifiers, not by replacing the production solver.
  for (const delta of [-20, 0, 20]) {
    const oldLevel = game.state.upgrades['u.ampT'], nextLevel = oldLevel + delta
    const original = game.stats.getD('ampT.mul')
    const upgrade = R.upgrades.must('u.ampT')
    const sheet = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), upgrade.mods(nextLevel))
    const before = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), upgrade.mods(oldLevel))
    const throughput = original.mul(sheet.getD('ampT.mul')).div(before.getD('ampT.mul'))
    const alteredStats = { get: key => key === 'ampT.mul' ? throughput.toNumber() : game.stats.get(key),
      getD: key => key === 'ampT.mul' ? throughput : game.stats.getD(key) }
    const scale = game.stats.getD('output.mul').mul(throughput)
    for (const o of report.objectives) {
      const p = report.profile.inputs[o], I = new D(p.raw)
      const flow = layeredFlow(new Map([[p.depth, { ...zeroFlow(), fire: I.div(units.unit) }]]))
      const ranked = candidates.map(c => {
        const solved = type.solve(node, { in: flow }, { ...env, stats: alteredStats, analysis: c.analysis })
        const output = units.unit.mul(solved.out.out.fire)
        const full = Math.min(1, scale.mul(c.T * c.paint.capacity).div(I).toNumber() + game.stats.get('amp.follow')
          + c.paint.follow / Math.max(1, c.m - 1)) * (c.m - 1) + 1
        const weight = amplifierChainWeight(p.depth, game.stats.get('amp.efficiency'), game.stats.get('amp.fullDepth'))
        const expected = I.mul(full ** weight)
        maxRelativeError = Math.max(maxRelativeError, Math.abs(output.div(expected).toNumber() - 1))
        return { id: c.id, family: c.p.family, load: c.load, output: output.toString(), effectiveM: output.div(I).toNumber() }
      }).sort((a, b) => new D(b.output).cmp(a.output))
      sensitivity.push({ throughputLevel: nextLevel, objective: o, winner: ranked[0], topFive: ranked.slice(0, 5) })
    }
  }
  assert.ok(maxRelativeError < 1e-9)
  const result = {
    scope: 'One fire generator outlet, 16 amplifiers, neutral ley. Each array independently respects load 355. Greedy selection among the exported candidate pool; monotone single-channel transfer makes greedy optimal within this pool and fixed stage count. This is not a new geometry search or a global blueprint optimum.',
    results, sensitivity, maxRelativeError,
    investmentQuotes: Object.fromEntries(['u.ink', 'u.ink2', 'u.ampT', 'u.crown.force', 'u.law.force'].map(id => {
      const u = R.upgrades.must(id)
      return [id, { level: game.state.upgrades[id], currency: u.currency, nextCost: game.upgradeCost(id).toString(),
        wallet: game.state.res[u.currency].toString() }]
    })),
    relativeToOld: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, new D(v.output).div(results.old.output).toNumber()])),
  }
  result.diagnostics = candidates.filter(c => new Set([
    report.winners['extreme/first'], report.winners['extreme/middle'], report.familyWinners['stack/first'],
    ...Object.values(report.familyWinners).filter(id => candidates.find(c => c.id === id)?.p.family === 'previous'),
  ]).has(c.id)).map(c => {
    const a = c.analysis
    const without = predicate => analyze(c.doc, { ...context, ruleState: id => predicate(id) ? 'unknown' : context.ruleState(id) },
      { namedFilter: () => false })
    const noJunction = without(id => id === 'gl.junction')
    const noStructure = without(id => ['amp.wheel', 'amp.petals', 'amp.tangent', 'amp.align', 'amp.outlets'].includes(id))
    return { id: c.id, parameters: c.p, circles: c.doc.shapes.filter(s => s.prim === 'circle').length,
      rays: c.doc.shapes.filter(s => s.prim === 'ray').length, weight: a.weight, structureWeight: a.factors.structureWeight ?? 0,
      totalMultiplier: a.m, symmetry: a.symmetry.n, rewardedJunctions: a.junctions, globalFactor: a.factors.amp,
      junctionEvidence: a.lines.filter(l => l.rule === 'gl.junction').map(l => ({ count: l.count, detected: l.value, multiplier: l.mul })),
      multiplierWithoutJunctionReward: noJunction.m, multiplierWithoutNewStructures: noStructure.m,
      note: 'Read-only rule-mask attribution with the same inscription. Not a retuned or reoptimized alternative ruleset.' }
  })
  writeFileSync(resolve(dir, 'chain.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ outputs: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.output])),
    relativeToOld: result.relativeToOld, sensitivity: sensitivity.map(({ topFive, ...s }) => s), maxRelativeError }, null, 2))
} finally { await server.close() }
