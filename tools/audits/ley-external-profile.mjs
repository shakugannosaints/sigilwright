/** Use the actual cheat installer and native flow solver; never modify the player's save. */
import { createHash } from 'node:crypto'

export async function cheatProfile(server) {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { solveBlueprint } = await server.ssrLoadModule('/src/core/graph/solve.ts')
  const { generatorRates } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const game = new Game()
  if (!executeTestCode(game, 'whosyourdaddy')) throw new Error('Cheat was not applied')
  const blueprint = game.state.blueprint
  const points = game.leyPoints()
  const baseEnvs = new Map(blueprint.nodes.map(n => [n.id, game.nodeEnv(n)]))
  // Strip the old ley result out of cached environments. Every candidate supplies
  // a freshly computed native old-ley multiplier, plus the trial external factor.
  for (const p of points) {
    const env = baseEnvs.get(p.id)
    if (p.gen) env.ley = 1
    else if (env.analysis?.kind === 'amplifier') env.analysis = { ...env.analysis, m: env.analysis.m / game.ley().mul[p.id] }
  }
  const active = game.activeSigilNodes()
  const solve = (old, external, stats = game.stats) => {
    const envs = new Map(baseEnvs)
    for (const p of points) {
      const base = baseEnvs.get(p.id), f = external?.[p.id] ?? { gen: 1, m: 1, T: 1 }
      const env = { ...base, stats }
      if (p.gen) env.ley = old[p.id] * f.gen
      else if (base.analysis?.kind === 'amplifier') env.analysis = { ...base.analysis,
        m: base.analysis.m * old[p.id] * f.m, T: base.analysis.T * f.T }
      envs.set(p.id, env)
    }
    const flow = solveBlueprint(blueprint, { type: id => R.nodes.get(id), env: n => envs.get(n.id),
      active: n => !R.nodes.get(n.type)?.usesSlot || active.has(n.id) })
    const rates = {}
    for (const [currency, value] of Object.entries(flow.produce)) {
      const id = currency === 'insight.aether' ? 'insight' : currency
      rates[id] = (rates[id] ?? new game.state.res.mana.constructor(0)).add(game.produceUnit(currency).mul(value))
    }
    return { rates, flow }
  }
  const semantic = { blueprint, points, upgrades:game.state.upgrades, research:game.state.research,
    researchLv:game.state.researchLv, stars:game.state.stars,
    designs:Object.fromEntries(Object.entries(game.state.designs).map(([id,d])=>[id,{name:d.name,doc:d.doc}])) }
  const summary = { code: 'whosyourdaddy', fixtureSha256: createHash('sha256').update(JSON.stringify(semantic)).digest('hex'),
    ward: game.state.ward, slotsAvailable: game.slotsMax(), slotsUsed: points.length,
    generators: points.filter(p => p.gen).length, amplifiers: points.filter(p => !p.gen).length,
    maxLines: game.leyCtx().maxLines, oldTolerance: game.leyCtx().tol,
    stats: Object.fromEntries(['output.mul', 'ampT.mul', 'amp.chain', 'amp.efficiency', 'amp.fullDepth', 'amp.follow']
      .map(k => [k, game.stats.getD(k).toString()])),
    oldTuning: Object.fromEntries([['ley.line', .4], ['ley.cross', 1.5], ['ley.ratio', .5]].map(([k,v]) => [k, game.leyCtx().tune(k,v)])),
    unboundedUpgrades: Object.fromEntries(R.upgrades.all().filter(u => !Number.isFinite(u.max)).map(u => [u.id, game.state.upgrades[u.id] ?? 0])),
    designs: [...new Set(blueprint.nodes.flatMap(n => n.design ? [n.design] : []))].map(id => {
      const a = game.productionShape(id), d = game.state.designs[id]
      return { id, name: d.name, kind: a.kind, m: a.m, T: a.T, output: a.output,
        documentSha256: createHash('sha256').update(JSON.stringify(d.doc)).digest('hex') }
    }),
    caveat: 'Actual fresh-save whosyourdaddy fixture. The installer grants one unlimited workshop level, then collected curios raise some levels further (all observed levels exported). This is not a paid endgame investment. Frozen 10-source / 10-amplifier all-resource blueprint; only exterior positions and ley lines change.' }
  // Fast search objective: actual flow immediately before the fixed splitter.
  // Same native generator rates and amplifier formula, in output.mul units.
  // Every retained result is later checked against the full native blueprint.
  const canonical = game.stats.getD('output.mul'), u = game.flowUnit()
  const scales = ELEMENTS.map(e => (e === 'aether' ? u.aetherUnit : u.unit).div(canonical))
  const sourceRates = new Map(points.filter(p => p.gen).map(p => {
    const rate = generatorRates(baseEnvs.get(p.id))
    return [p.id, ELEMENTS.map((e,i) => scales[i].mul(rate[e]).toNumber())]
  }))
  const ampNodes = blueprint.nodes.filter(n => n.id.startsWith('gp-amp-'))
  for (const n of ampNodes) {
    const a = baseEnvs.get(n.id).analysis
    if (a.economy?.amplifierInk || (a.economy?.paint?.amplifier && (a.economy.paint.amplifier.capacity !== 1 || a.economy.paint.amplifier.follow !== 0)))
      throw new Error(`Fast unpainted fixture needs a new implementation for coating: ${JSON.stringify({ ink: a.economy?.amplifierInk, paint: a.economy?.paint?.amplifier })}`)
  }
  const fast = (old, external, throughputScale = 1) => {
    const input = ELEMENTS.map(() => 0)
    for (const [id, values] of sourceRates) for (let e=0;e<input.length;e++) input[e] += values[e] * old[id] * (external?.[id]?.gen ?? 1)
    for (let depth = 0; depth < ampNodes.length; depth++) {
      const id = ampNodes[depth].id, a = baseEnvs.get(id).analysis
      if (depth >= game.stats.get('amp.chain')) break
      const f = external?.[id], m = a.m * old[id] * (f?.m ?? 1)
      const T = game.stats.getD('ampT.mul').toNumber() * a.T * (f?.T ?? 1) * throughputScale
      const follow = game.stats.get('amp.follow'), raw = input.reduce((s,x) => s+x,0)
      const weight = game.stats.get('amp.efficiency') ** Math.max(0, depth + 1 - game.stats.get('amp.fullDepth'))
      for (let e=0;e<input.length;e++) {
        if (input[e] <= 0) continue
        const budget = follow > 0 ? Math.min(input[e], T + input[e] * follow) : input[e] * Math.min(1, T/raw)
        input[e] *= (1 + budget/input[e] * (m-1)) ** weight
      }
    }
    return { channels: input, total: input.reduce((s,x) => s+x,0) }
  }
  return { game, R, points, blueprint, baseEnvs, solve, fast, canonical, ELEMENTS, scales, summary, serialize, deserialize }
}
