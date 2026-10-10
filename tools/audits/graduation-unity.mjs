/** Repeated ten-minute production/unity audit using the actual cheat preset.
 * No geometry overrides, price changes, runtime save I/O, or recovery grants. */
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-10/graduation-unity/results.json')
const rounds = Number(process.argv[3] ?? 5)
if (!Number.isSafeInteger(rounds) || rounds < 1 || rounds > 20) throw Error('Rounds must be an integer from 1 to 20')
const server = await createServer({ configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
const sha = data => createHash('sha256').update(data).digest('hex')
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, value]) => [id, value.toString()]))
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { compressedInkFeed, INK_FEED_RATE, INK_IDLE_RATE } = await server.ssrLoadModule('/src/core/ink/production.ts')
  const g = new Game()
  assert.equal(executeTestCode(g, 'whosyourdaddy'), true)
  const research = R.research.all().filter(r => !r.disabled && r.branch !== 'ink')
  const researchCheck = () => assert.deepEqual(research.filter(r => !g.researchMaxed(r.id)).map(r => r.id), [])
  researchCheck()
  // Keep ordinary purchasing/recovery active; every unity is explicitly at 600s.
  g.setFamiliarEnabled('fam.unity', false)
  g.setAutomation({ supply: false })
  const blueprint = JSON.stringify(g.state.blueprint), ley = JSON.stringify(g.state.ley)
  const docs = () => JSON.stringify(g.state.designOrder.map(id => [id, g.state.designs[id].doc]))
  const drawings = docs()
  const initial = { researchCount: research.length, researchLevels: research.reduce((n, r) => n + g.researchLevel(r.id), 0),
    rates: amounts(g.produce), wallet: amounts(g.state.res), upgrades: { ...g.state.upgrades },
    lifetimeSeals: g.state.life.sealTotal.toString(), familiars: { ...g.state.familiars },
    blueprint: g.state.blueprint, ley: g.state.ley }
  console.log(JSON.stringify({ phase: 'initial', rates: initial.rates, research: initial.researchCount }))
  const rows = []
  let production = {}
  const originalGain = g.gain.bind(g)
  // Observe actual credits without changing their amount or settlement order.
  g.gain = (id, amount) => {
    production[id] = (production[id] ?? g.state.res.mana.mul(0)).add(amount)
    return originalGain(id, amount)
  }
  let reforge = 0, ascend = 0, unity = 0
  g.bus.on('reforge', () => { reforge++ }); g.bus.on('ascend', () => { ascend++ }); g.bus.on('unity', () => { unity++ })
  for (let round = 1; round <= rounds; round++) {
    researchCheck()
    const beforeMana = g.state.life.manaTotal
    const beforeWallet = { ...g.state.res }, beforeLife = g.state.life.playTime
    const beforeCounts = { reforge, ascend, unity }, startRates = amounts(g.produce)
    const startUpgrades = { ...g.state.upgrades }, samples = []
    production = {}
    for (let minute = 1; minute <= 10; minute++) {
      g.simulate(60)
      samples.push({ second: minute * 60, rates: amounts(g.produce), manaProduced: g.state.life.manaTotal.sub(beforeMana).toString(),
        unityAvailable: g.unityGain().toString(), upgrades: { ...g.state.upgrades } })
      console.log(JSON.stringify({ phase: 'minute', round, minute, manaRate: g.rate('mana').toString(), unityAvailable: g.unityGain().toString() }))
    }
    assert.ok(Math.abs(g.state.life.playTime - beforeLife - 600) < 1e-6)
    assert.equal(JSON.stringify(g.state.blueprint), blueprint, 'Production blueprint changed')
    assert.equal(JSON.stringify(g.state.ley), ley, 'Ley layout changed')
    assert.equal(docs(), drawings, 'Preset drawings changed')
    researchCheck()
    assert.equal(unity, beforeCounts.unity, 'Unity ran before the ten-minute boundary')
    const finalRateValues = g.produce, finalRates = amounts(finalRateValues), producedMana = g.state.life.manaTotal.sub(beforeMana)
    assert.ok(production.mana.div(producedMana).sub(1).abs().lt(1e-9), 'Production credits differ from the lifetime mana ledger')
    const beforeUnity = { wallet: amounts(g.state.res), lifetimeSeals: g.state.life.sealTotal.toString(),
      upgrades: { ...g.state.upgrades }, prestige: amounts(g.state.prestige), runMana: g.state.run.manaTotal.toString() }
    assert.ok(g.canUnify(), 'Ten-minute production must qualify for actual unity')
    const predictedSeals = g.unityGain(), sealWallet = g.state.res.seal
    const gain = g.unify()
    assert.ok(gain.eq(predictedSeals), 'Actual unity differs from displayed payout')
    assert.ok(g.state.res.seal.eq(sealWallet.add(gain)), 'Unity did not credit its seals')
    const afterUnity = { rates: amounts(g.produce), wallet: amounts(g.state.res), upgrades: { ...g.state.upgrades } }
    // Spend earned seals through actual purchases; no extra input cheat after entry.
    const investments = []
    for (const id of ['u.law.force', 'u.law.crown', 'u.law.aether']) {
      const old = g.state.upgrades[id] ?? 0, plan = g.upgradeBulk(id, 'max')
      const bought = g.buyUpgradeN(id, plan.k)
      assert.equal(bought, plan.k)
      investments.push({ id, before: old, bought, after: g.state.upgrades[id] ?? 0, cost: plan.cost.toString() })
    }
    const fedRates = {}
    for (const [id, rate] of Object.entries(finalRateValues)) if (['fire', 'earth', 'water', 'wind', 'steam', 'magma', 'thunder', 'dust', 'aether'].includes(id))
      fedRates[id] = compressedInkFeed(rate).mul(INK_FEED_RATE).add(INK_IDLE_RATE).mul(60).toString()
    const row = { round, seconds: 600, startRates, finalRates,
      manaProduced: producedMana.toString(), meanManaRate: producedMana.div(600).toString(),
      grossProduction: amounts(production), hypotheticalSingleStreamInkPerMinuteWithoutResearch: fedRates,
      walletChanges: Object.fromEntries(Object.keys(g.state.res).map(id => [id,
        // Use the pre-unity balances, not the reset/purchased wallet.
        beforeWallet[id].neg().add(beforeUnity.wallet[id]).toString()])),
      startUpgrades, samples, resets: { reforge: reforge - beforeCounts.reforge, ascend: ascend - beforeCounts.ascend, unity: unity - beforeCounts.unity },
      seals: gain.toString(), beforeUnity, afterUnity, investments,
      afterInvestment: { rates: amounts(g.produce), wallet: amounts(g.state.res), upgrades: { ...g.state.upgrades } } }
    rows.push(row)
    console.log(JSON.stringify({ phase: 'round', round, manaProduced: row.manaProduced, finalManaRate: finalRates.mana,
      seals: row.seals, investments, resets: row.resets }))
  }
  const sources = ['src/content/testing/cheats.ts', 'src/content/testing/productionPresets.ts', 'src/content/economy/balance.ts',
    'src/content/economy/progression.ts', 'src/content/economy/pricing.ts', 'src/core/economy/game.ts',
    'src/core/economy/prestige-ledger.ts', 'src/core/economy/reset.ts', 'src/core/ink/production.ts']
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceHashes: Object.fromEntries(sources.map(path => [path, sha(readFileSync(path))])),
    secondsPerRound: 600, rounds, setup: 'One whosyourdaddy invocation; all ordinary research maxed; exact preset blueprint/ley/drawings retained; ordinary familiars active; automatic unity and automatic supply disabled; actual manual unity every 600s; earned seals bulk-spent force, crown, aether; no extra grants or recovery cheats.',
    initial, rows, checks: { allOrdinaryResearchMaxed: true, blueprintAndLeyUnchanged: true, drawingsUnchanged: true,
      unityPayoutMatchesPreview: true, unityWalletCreditsExact: true, actualPurchases: true },
    limitations: 'Preset benchmark, not a maximum over all possible drawings/blueprints. Initial cheat material balance is retained and recorded. Wallet changes are net of real purchases; manaProduced uses the lifetime production ledger. Ink rates are formula projections, not an N0 playthrough.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ phase: 'done', output, rows: rows.map(r => ({ round: r.round, manaProduced: r.manaProduced,
    manaRate: r.finalRates.mana, seals: r.seals, lawForce: r.investments[0].after })) }))
} finally { await server.close() }
