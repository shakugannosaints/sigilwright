/** Price pacing on a supplied player save; no browser storage or source save writes.
 * The measurement branch grants predecessor effects only for quotes. Payment
 * branches earn resources with the native simulator and purchase every study. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const input = process.argv[2]
if (!input) throw new Error('Usage: node tools/audits/player-boundary-pricing.mjs <SW1 save> [report.json]')
const output = resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-boundary-pricing-20261012/results.json')
const code = readFileSync(input, 'utf8')
const sha256 = data => createHash('sha256').update(data).digest('hex')
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, n]) => [id, n.toString()]))
const currencies = ['insight', 'aether']
const seconds = [40, 50, 60, 70, 80]
const server = await createServer({ configFile: false,
  cacheDir: 'F:/temp/codex/sigilwright-boundary-pricing-20261012/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { BOUNDARY_STUDIES } = await server.ssrLoadModule('/src/content/economy/boundary-research.ts')
  const { importSave, cloneSaveState, deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const source = importSave(code), Decimal = source.res.mana.constructor
  const snapshot = cloneSaveState(source)
  // N0 clears former investments. This is a measurement of the supplied current
  // ordinary layout/investments with ink effects removed, not a historical undo.
  delete snapshot.inkWorld; delete snapshot.offlineProgress; delete snapshot.speedrun
  snapshot.research = snapshot.research.filter(id => !id.startsWith('r.ink.') && !BOUNDARY_STUDIES.includes(id))
  snapshot.researchHistory = snapshot.researchHistory.filter(id => !BOUNDARY_STUDIES.includes(id))
  for (const id of Object.keys(snapshot.researchLv)) if (id.startsWith('r.ink.') || BOUNDARY_STUDIES.includes(id)) delete snapshot.researchLv[id]
  for (const id of Object.keys(snapshot.flags)) if (id.startsWith('ink.')) delete snapshot.flags[id]
  const removed = new Set(snapshot.blueprint.nodes.filter(n => n.type.startsWith('ink-')).map(n => n.id))
  snapshot.blueprint.nodes = snapshot.blueprint.nodes.filter(n => !removed.has(n.id))
  snapshot.blueprint.links = snapshot.blueprint.links.filter(l => !removed.has(l.from) && !removed.has(l.to))
  assert.ok(source.flags.ending && source.ward >= 6, 'A graduated ordinary economy is required')
  const baseline = new Game(snapshot)
  for (const f of R.familiars.all()) baseline.setFamiliarEnabled(f.id, false)
  baseline.setAutomation({ supply: false, queue: [], target: '' })
  const frozen = cloneSaveState(baseline.state)
  const selectedRates = game => Object.fromEntries(['mana', ...currencies].map(id => [id, game.produce[id].toString()]))
  const maximum = values => values.reduce((n, value) => n.max(value), new Decimal(0))
  const quotes = []
  for (const [i, id] of BOUNDARY_STUDIES.entries()) {
    assert.ok(baseline.researchReady(id), `Missing prerequisite: ${id}`)
    assert.equal(baseline.researchDiscount(id), 1)
    const rates = selectedRates(baseline), cost = baseline.researchCost(id)
    const byCurrency = Object.fromEntries(currencies.map(currency => {
      assert.ok(baseline.produce[currency].gt(0), `Missing production: ${id}/${currency}`)
      return [currency, cost[currency].div(rates[currency]).toNumber()]
    }))
    quotes.push({ id, targetSeconds: seconds[i], cost: amounts(cost), beforeRates: rates,
      currencySecondsFromZero: byCurrency, secondsFromZero: Math.max(...Object.values(byCurrency)) })
    baseline.state.research.push(id); baseline.invalidate()
    console.log(JSON.stringify({ phase: 'quote', ...quotes.at(-1) }))
  }
  const verifyPayment = zeroWallet => {
    const game = new Game(cloneSaveState(frozen))
    if (zeroWallet) for (const id of Object.keys(game.state.res)) game.state.res[id] = new Decimal(0)
    const startWallet = Object.fromEntries(currencies.map(id => [id, game.state.res[id].toString()]))
    const investments = JSON.stringify(game.state.upgrades)
    const layouts = JSON.stringify([game.state.designs, game.state.blueprint, game.state.ley])
    let elapsed = 0
    const steps = []
    for (const [i, id] of BOUNDARY_STUDIES.entries()) {
      assert.ok(game.researchReady(id))
      for (const next of BOUNDARY_STUDIES.slice(i + 1)) assert.equal(game.researchReady(next), false)
      const cost = game.researchCost(id), rates = selectedRates(game)
      const beforeWallet = Object.fromEntries(currencies.map(currency => [currency, game.state.res[currency].toString()]))
      const eta = maximum(currencies.map(currency => cost[currency].sub(game.state.res[currency]).max(0).div(rates[currency])))
      assert.ok(eta.isFinite() && eta.lt(3600), `Funding exceeds audit budget: ${id}`)
      const wait = game.canAfford(cost) ? 0 : eta.toNumber() + .001
      let remaining = wait
      while (remaining > 0) {
        const dt = Math.min(remaining, 60)
        game.simulate(dt); remaining -= dt
      }
      elapsed += wait
      assert.ok(game.canAfford(cost), `Native production did not fund ${id}`)
      const before = Object.fromEntries(currencies.map(currency => [currency, game.state.res[currency]]))
      assert.equal(game.research(id), true, `Purchase failed: ${id}`)
      for (const currency of currencies) assert.ok(game.state.res[currency].eq(before[currency].sub(cost[currency])), `Wrong deduction: ${id}/${currency}`)
      assert.equal(JSON.stringify(game.state.upgrades), investments, 'An investment changed during funding')
      assert.equal(JSON.stringify([game.state.designs, game.state.blueprint, game.state.ley]), layouts, 'A layout changed during funding')
      assert.equal(game.state.inkWorld, undefined, 'A research purchase entered N0')
      steps.push({ id, seconds: wait, cumulativeSeconds: elapsed, cost: amounts(cost), beforeRates: rates,
        walletAtStart: beforeWallet, walletAfterPayment: Object.fromEntries(currencies.map(currency => [currency, game.state.res[currency].toString()])),
        afterRates: selectedRates(game) })
      console.log(JSON.stringify({ phase: zeroWallet ? 'zero-wallet' : 'retained-wallet', id, seconds: wait, cumulativeSeconds: elapsed }))
    }
    const loaded = new Game(deserialize(serialize(game.state)))
    assert.ok(BOUNDARY_STUDIES.every(id => loaded.researchMaxed(id)))
    for (const currency of currencies) assert.ok(loaded.state.res[currency].eq(game.state.res[currency]))
    return { zeroWallet, startWallet, seconds: elapsed, allPaid: true, exactDeductions: true,
      layoutsAndInvestmentsPreserved: true, reloadPreservesPayments: true, steps }
  }
  const payments = [verifyPayment(true), verifyPayment(false)]
  const referenceSave = sha256(code.trim()) === '61295877c08635f9489f64fbb51374e8c8fc93c2e008239425edb2e9ce23f52a'
  const historical = JSON.parse(readFileSync('docs/reviews/2026-10-12/player-boundary-pricing/results.json', 'utf8'))
  const historicalPrices = quotes.every((row, i) => currencies.every(currency => new Decimal(row.cost[currency]).eq(historical.quotes[i].cost[currency])))
  if (referenceSave && historicalPrices) {
    assert.ok(Math.abs(payments[0].seconds - 300) < 1, 'Expert baseline missed the five-minute budget')
    for (const [i, step] of payments[0].steps.entries())
      assert.ok(Math.abs(step.seconds / seconds[i] - 1) < .01, `Stage missed its funding budget: ${step.id}`)
  }
  assert.equal(sha256(readFileSync(input, 'utf8')), sha256(code), 'Source player save changed')
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sources: Object.fromEntries(['src/content/economy/balance.ts', 'src/content/economy/boundary-research.ts',
      'src/core/economy/game.ts', 'src/core/ink/progression.ts'].map(path => [path, sha256(readFileSync(path))])),
    input: { filename: basename(input), sha256: sha256(code), schema: source.schema, economyVersion: source.economyVersion,
      alreadyInN0: !!source.inkWorld, designs: source.designOrder.length, ordinaryBlueprintNodes: frozen.blueprint.nodes.length,
      removedInkDevices: removed.size, retainedOrdinaryResearch: frozen.research.length,
      retainedPaidBoundaryHistory: source.researchHistory.filter(id => BOUNDARY_STUDIES.includes(id)) },
    baseline: { beforeRates: quotes[0].beforeRates, precision: new Game(cloneSaveState(frozen)).precision(),
      capacity: baseline.ctx().capacity, subDepth: baseline.economicSubDepth() },
    quotes, payments, referencePacingChecked: referenceSave && historicalPrices,
    sensitivity: [1, .1, .01].map(fraction => ({ allStageIncomeFraction: fraction, approximateSecondsFromZero: payments[0].seconds / fraction })),
    limitations: 'The submitted save is already in N0. Preserve its current ordinary research, investments, stars, drawings and ordinary blueprint; remove ink-world bonuses/devices and boundary effects in memory. Historical pre-N0 investments were reset and cannot be recovered from this file. Freeze automation/investments/layout while measuring native production. Zero-wallet pacing counts newly funded resources; the retained-wallet branch uses existing savings. No source save edits, offline accrual, added income, global optimization claim, or human playtime estimate.' }
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, secondsFromZero: payments[0].seconds, secondsWithSavings: payments[1].seconds }))
} finally { await server.close() }
