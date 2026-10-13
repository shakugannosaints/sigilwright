/** Static, read-only amplification attribution. No campaign replay or new drawing search. */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { simulationLoader } from '../simulator/loader.mjs'

const root = 'docs/reviews/2026-10-04/economy-v3/'
const output = resolve(process.argv[2] ?? 'F:/temp/codex/sigilwright-v3/amplifier-contribution')
const read = path => { const b = readFileSync(path); return path.endsWith('.gz') ? gunzipSync(b) : b }
const sha = b => createHash('sha256').update(b).digest('hex')
const cases = [
  ...[1, 2, 3, 4].flatMap(ward => ['middle', 'late'].map(phase => ({ ward, phase,
    state: `${root}j-manual-I-IV/checkpoints/v3-cadence-training-j-${ward === 1 && phase === 'late' ? 'before-ward2' : `ward${ward}-${phase}`}.txt.gz`,
    prices: `${root}j-manual-I-IV/price-map-with-fixed-I.json` }))),
  ...['middle', 'late'].map(phase => ({ ward: 5, phase,
    state: `${root}cadence-training-k/data/v3-cadence-training-k-ward5-${phase}.txt.gz`,
    prices: `${root}cadence-training-k/data/v3-cadence-training-k-price-map.json.gz` })),
  { ward: 6, phase: 'entry', state: `${root}vi-entry-l/data/start.txt.gz`, prices: `${root}vi-entry-l/data/prices-after-quote.json.gz` },
  { ward: 6, phase: 'nine-recognitions', state: `${root}vi-growth-chain/checkpoint.txt.gz`, prices: `${root}vi-growth-chain/observed-prices.json.gz` },
]
mkdirSync(output, { recursive: true })
const server = await simulationLoader()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const H = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { Decimal } = H, rows = []
  const sum = f => Object.values(f).reduce((s, v) => s.add(v), new Decimal(0))
  const strings = object => Object.fromEntries(Object.entries(object).map(([k, v]) => [k, v.toString()]))
  const settledRate = (g, flow, currency) => {
    if (currency === 'aether') return flow.aether
    if (currency === 'mana') return Object.entries(flow).reduce((s, [e, v]) => s.add(v.mul(R.resources.must(e).condense ?? 1)), new Decimal(0)).mul(g.stats.getD('condense.mul'))
    const kinds = Object.values(flow).filter(v => v.gt('1e-9')).length
    return sum(flow).mul(BAL.altar.ratio * (1 + BAL.altar.perKind * Math.max(0, kinds - 1))).mul(g.stats.getD('insight.mul'))
  }
  for (const input of cases) {
    const bytes = read(input.state), pricesBytes = read(input.prices), prices = JSON.parse(pricesBytes), g = new Game(deserialize(bytes.toString()))
    if (g.state.ward !== input.ward) throw Error(`Chapter mismatch ${input.state}`)
    const original = sha(serialize(g.state)), S = g.slotsMax(), actual = g.produce, independent = H.independentProduction(g)
    const error = Math.max(...['mana', 'insight', 'aether'].map(c => H.relativeError(actual[c] ?? new Decimal(0), independent[c] ?? new Decimal(0))))
    if (error > 1e-8) throw Error(`Actual DAG differs: ${input.state}`)
    // Only sources and amplifiers used by the existing skilled production/supply plans.
    const blueprints = [g.state.blueprint, ...['mana', 'insight', 'aether'].flatMap(c => g.state.supplyPlans[c] ? [g.state.supplyPlans[c].blueprint] : [])]
    const ids = [...new Set(blueprints.flatMap(bp => bp.nodes.filter(n => n.type === 'sigil' && n.design).map(n => n.design)))]
    const analyses = ids.map(id => ({ id, name: g.state.designs[id].name, analysis: H.productionAnalysis(g, g.state.designs[id].doc, id) })).filter(d => d.analysis)
    const generators = analyses.filter(d => d.analysis.kind === 'generator'), amps = g.hasResearch('r.amplifier') ? analyses.filter(d => d.analysis.kind === 'amplifier') : []
    // Existing concentrated ley configuration. Every replacement generator receives the same real node multiplier.
    const ley = g.leyOpen() ? Math.max(1, ...g.state.blueprint.nodes.filter(n => n.type === 'sigil').map(n => g.ley().mul[n.id] ?? 1)) : 1
    const ampLey = g.stats.get('ley.lens') >= 1 ? ley : 1
    const currencies = {}
    for (const currency of ['mana', 'insight', 'aether']) {
      if (currency === 'insight' && !g.isUnlocked('node', 'altar')) continue
      let best, without, withoutLens
      for (const gen of generators) {
        const f = H.physicalGenerator(g, gen.analysis, ley)
        // Ordinary and aether phases use distinct branches, as in the actual saved plans.
        for (const e of Object.keys(f)) if ((currency === 'aether') !== (e === 'aether')) f[e] = new Decimal(0)
        const bareRate = settledRate(g, f, currency).mul(S)
        if (!bareRate.gt(0)) continue
        if (!without || bareRate.gt(without.rate)) without = { rate: bareRate, source: gen.id, generators: S }
        for (const amp of [undefined, ...amps]) for (let count = amp ? 1 : S; count <= S; count++) {
          const flow = Object.fromEntries(Object.entries(f).map(([e, v]) => [e, v.mul(count)])), trace = []
          let delivered = flow
          for (let n = 0; n < (amp ? S - count : 0); n++) {
            const x = H.amplify(g, delivered, amp.analysis, ampLey)
            delivered = x.flow
            trace.push({ input: x.input.toString(), capacity: x.capacity.toString(), saturated: x.input.gte(x.capacity), multiplier: x.multiplier.toString() })
          }
          const rate = settledRate(g, delivered, currency)
          if (!best || rate.gt(best.rate)) best = { rate, source: gen.id, sourceName: gen.name, generators: count,
            amplifiers: amp ? S - count : 0, amplifier: amp?.id, m: amp?.analysis.m, T: amp?.analysis.T, trace }
          let noLensFlow = flow
          for (let n = 0; n < (amp ? S - count : 0); n++) noLensFlow = H.amplify(g, noLensFlow, amp.analysis, 1).flow
          const noLensRate = settledRate(g, noLensFlow, currency)
          if (!withoutLens || noLensRate.gt(withoutLens.rate)) withoutLens = { rate: noLensRate, source: gen.id,
            generators: count, amplifiers: amp ? S - count : 0, amplifier: amp?.id }
        }
      }
      if (!best || !without) continue
      // Check the derived winner through actual production. This changes only a disposable economic snapshot.
      const probe = new Game(g.economicSnapshot()), p = { main: currency === 'aether' ? 0 : best.generators,
        aether: currency === 'aether' ? best.generators : 0, mainAmps: currency === 'aether' ? 0 : best.amplifiers,
        aetherAmps: currency === 'aether' ? best.amplifiers : 0, share: currency === 'insight' ? 1 : 0, amp: best.amplifier ?? '' }
      H.installPlan(probe, best.source, currency === 'aether' ? best.source : undefined, best.amplifier, p)
      if (g.leyOpen()) H.installManualLey(probe)
      const delivered = probe.produce[currency] ?? new Decimal(0), deliveryError = H.relativeError(best.rate, delivered)
      if (deliveryError > 1e-8) throw Error(`Derived rate differs: ${input.state}/${currency}: ${deliveryError}`)
      if (probe.slotsMax() !== S || probe.state.life.playTime !== g.state.life.playTime || Object.entries(g.state.res).some(([c, v]) => !v.eq(probe.state.res[c])))
        throw Error('Static check changed clock, resource or slot investment')
      const bare = new Game(g.economicSnapshot())
      H.installPlan(bare, without.source, currency === 'aether' ? without.source : undefined, undefined, { ...p,
        main: currency === 'aether' ? 0 : S, aether: currency === 'aether' ? S : 0, mainAmps: 0, aetherAmps: 0 })
      if (g.leyOpen()) H.installManualLey(bare)
      const withoutDeliveryError = H.relativeError(without.rate, bare.produce[currency] ?? new Decimal(0))
      if (withoutDeliveryError > 1e-8) throw Error(`No-amplifier replacement differs: ${input.state}/${currency}`)
      const ratio = best.rate.div(without.rate)
      let doubledInput = H.physicalGenerator(g, H.productionAnalysis(g, g.state.designs[best.source].doc, best.source), ley)
      for (const e of Object.keys(doubledInput)) doubledInput[e] = (currency === 'aether') === (e === 'aether') ? doubledInput[e].mul(2 * best.generators) : new Decimal(0)
      for (let n = 0; n < best.amplifiers; n++) doubledInput = H.amplify(g, doubledInput, g.analysisFor(best.amplifier), ampLey).flow
      currencies[currency] = { with: { ...best, rate: best.rate.toString() }, without: { ...without, rate: without.rate.toString() },
        throughput: best.amplifier ? g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(best.T).toString() : null,
        speedup: ratio.toString(), log10Speedup: ratio.log10().toString(), remainingFrozenFundingTimeFraction: ratio.recip().toString(),
        withoutLens: { ...withoutLens, rate: withoutLens.rate.toString(), lensOnlySpeedup: best.rate.div(withoutLens.rate).toString() },
        seedInputDoublingSpeedup: settledRate(g, doubledInput, currency).div(best.rate).toString(),
        deliveryError, withoutDeliveryError }
    }
    let goal = g.state.automation.queue.find(x => x.kind === 'research')?.id || g.state.automation.target
    if (!R.research.has(goal)) goal = R.research.all().find(r => r.id.startsWith(`r.${input.ward === 6 ? 'album' : `course.${input.ward}`}.`) && g.researchReady(r.id) && !g.researchMaxed(r.id))?.id
    const level = goal ? g.state.researchLv[goal] ?? 0 : null, quoted = goal ? prices[goal]?.[level] : undefined
    const cost = quoted ? Object.fromEntries(Object.entries(quoted).map(([c, v]) => [c, new Decimal(v)])) : goal ? g.researchCost(goal) : undefined
    const eta = mode => cost && Object.entries(cost).reduce((t, [c, v]) => t.add(currencies[c] ? v.div(currencies[c][mode].rate) : Infinity), new Decimal(0))
    const withSeconds = eta('with'), withoutSeconds = eta('without')
    const row = { ward: input.ward, phase: input.phase, hours: g.state.life.playTime / 3600, slots: S, capacity: g.ctx().capacity,
      source: { state: input.state, sha256: sha(bytes), prices: input.prices, pricesSha256: sha(pricesBytes) },
      ley, ampLey, amplifierUpgradeLevel: g.state.upgrades['u.ampT'] ?? 0, outputMultiplier: g.stats.getD('output.mul').toString(), throughputMultiplier: g.stats.getD('ampT.mul').toString(),
      currencies, goal: cost ? { id: goal, level, priceOrigin: quoted ? 'actual-observed-training-bill' : 'current-fixed-price',
        cost: strings(cost), zeroStockFundingSecondsWith: withSeconds.toString(), zeroStockFundingSecondsWithout: withoutSeconds.toString(),
        speedup: withoutSeconds.div(withSeconds).toString(), note: 'Frozen investments and zero stock; sequential full-equipment phases. Excludes future investment, resets and by-product credit.' } : null,
      independentActualDAGError: error, stateUnchanged: sha(serialize(g.state)) === original }
    if (!row.stateUnchanged) throw Error(`Source state changed ${input.state}`)
    rows.push(row)
    console.log(JSON.stringify({ ward: row.ward, phase: row.phase, hours: row.hours, slots: S, boosts: Object.fromEntries(Object.entries(currencies).map(([c, x]) => [c, x.speedup])),
      goal: row.goal?.id, seconds: [row.goal?.zeroStockFundingSecondsWith, row.goal?.zeroStockFundingSecondsWithout] }))
  }
  const hashes = Object.fromEntries(['src/content/economy/nodes.ts', 'src/core/economy/game.ts', 'src/core/sigil/analyze.ts', 'src/content/economy/balance.ts',
    'tools/audits/manual-economy-model.ts', 'tools/audits/v3-amplifier-contribution.mjs'].map(p => [p, sha(readFileSync(p))]))
  const chapters = [1, 2, 3, 4, 5, 6].map(ward => {
    const [a, b] = rows.filter(r => r.ward === ward)
    return { ward, observedHours: b.hours - a.hours, currencies: Object.fromEntries(Object.keys(a.currencies).map(c => {
      const withDecades = new Decimal(b.currencies[c].with.rate).div(a.currencies[c].with.rate).log10()
      const withoutDecades = new Decimal(b.currencies[c].without.rate).div(a.currencies[c].without.rate).log10()
      return [c, { withIncomeDecades: withDecades.toString(), withoutIncomeDecades: withoutDecades.toString(),
        amplifierDecades: withDecades.sub(withoutDecades).toString(), fractionOfObservedLogGrowth: withDecades.sub(withoutDecades).div(withDecades).toString() }]
    })), boundary: 'Decomposition of growth between two paid states. This is not a fraction of whole-chapter play time or an unamplified growth trajectory.' }
  })
  const observations = [
    `${root}j-automatic-superseded/data/v3-cadence-training-j-progress.json.gz`,
    `${root}cadence-training-k/data/v3-cadence-training-k-progress.json.gz`,
    `${root}vi-growth-chain/progress.json.gz`,
  ].map(path => {
    const bytes = read(path), data = JSON.parse(bytes)
    return { path, sha256: sha(bytes), stageEntries: data.stages, lastHours: data.snapshots.at(-1).hours,
      relevantPurchases: data.purchases.filter(p => ['r.amplifier', 'rw.lens'].includes(p.id)) }
  })
  const result = { kind: 'static-amplifier-time-attribution', createdAt: new Date().toISOString(), head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    boundary: 'Existing skilled sources and amplifier drawings only. Same paid investment, full slot replacement and real concentrated ley. No advance, purchase, reset or campaign simulation. Training prices remain diagnostic, not final fixed fresh-save acceptance. Frozen funding factors are not whole-campaign counterfactual completion times.',
    formula: 'nextFlow = flow + (m * amplifierLey - 1) * min(flow, output.mul * ampT.mul * geometricT)',
    sourceHashes: hashes, observations, chapters, verification: { snapshotCount: rows.length,
      actualPurePhaseConfigurations: rows.reduce((n, row) => n + Object.keys(row.currencies).length * 2, 0),
      maximumDeliveryRelativeError: Math.max(...rows.flatMap(row => [row.independentActualDAGError, ...Object.values(row.currencies).flatMap(c => [c.deliveryError, c.withoutDeliveryError])])),
      allStatesUnchanged: rows.every(r => r.stateUnchanged), campaignSimulated: false }, rows }
  writeFileSync(`${output}/result.json`, JSON.stringify(result, null, 2))
} finally { await server.close() }
