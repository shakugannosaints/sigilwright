/** Boundary pricing audit against the recorded developed graduation economy.
 * Separate the reference reconstruction from genuinely earned pre-boundary
 * cycles, then pay each bill using native production and research APIs. */
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-10/boundary-research/results.json')
const referencePath = 'docs/reviews/2026-10-10/graduation-unity/results.json'
const reference = JSON.parse(readFileSync(referencePath, 'utf8')), mature = reference.rows.at(-1)
const checkpointDir = resolve(process.argv[3] ?? resolve(dirname(output), 'checkpoints'))
const checkpoints = []
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, n]) => [id, n.toString()]))
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-boundary-research/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { BOUNDARY_STUDIES } = await server.ssrLoadModule('/src/content/economy/boundary-research.ts')
  const { cloneSaveState, deserialize, serialize, exportSave, importSave } = await server.ssrLoadModule('/src/core/save/save.ts')
  const g = new Game(), Decimal = g.state.res.mana.constructor
  const maximum = values => values.reduce((a, n) => a.max(n), new Decimal(0))
  const removeBoundary = game => {
    game.state.research = game.state.research.filter(id => !BOUNDARY_STUDIES.includes(id))
    game.state.researchHistory = game.state.researchHistory.filter(id => !BOUNDARY_STUDIES.includes(id))
    for (const id of BOUNDARY_STUDIES) delete game.state.researchLv[id]
    game.invalidate()
  }
  const stageQuotes = game => {
    const before = [...game.state.research], rows = []
    for (const id of BOUNDARY_STUDIES) {
      assert.ok(game.researchReady(id), `Prerequisites not met: ${id}`)
      assert.equal(game.researchDiscount(id), 1)
      const cost = game.researchCost(id), rates = game.produce
      const seconds = Object.fromEntries(Object.entries(cost).map(([currency, price]) => [currency, price.div(rates[currency]).toString()]))
      // Quote each stage with its predecessors' effects, without claiming
      // that these temporary research levels were paid or production earned.
      game.state.research.push(id); game.invalidate()
      rows.push({ id, cost: amounts(cost), beforeRates: amounts(rates), secondsFromZero: seconds,
        maxSecondsFromZero: maximum(Object.values(seconds).map(n => new Decimal(n))).toString(),
        afterRates: amounts(game.produce) })
    }
    game.state.research = before; game.invalidate()
    return rows
  }
  assert.equal(executeTestCode(g, 'whosyourdaddy'), true)
  g.state.upgrades = { ...mature.beforeUnity.upgrades }
  g.state.life.sealTotal = new Decimal(mature.beforeUnity.lifetimeSeals)
  g.invalidate()
  const referenceRates = g.produce
  for (const [id, expected] of Object.entries(mature.finalRates))
    assert.ok(referenceRates[id].div(expected).sub(1).abs().lt(1e-6), `Reference rate mismatch: ${id}`)
  removeBoundary(g)
  for (const f of R.familiars.all()) g.setFamiliarEnabled(f.id, false)
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal(0)
  g.invalidate()
  const beforeBoundaryRates = amounts(g.produce), rows = stageQuotes(g)

  // Reproduce the same five ten-minute cycles without granting the research
  // whose affordability we are checking. Production and investments are real.
  const earned = new Game()
  assert.equal(executeTestCode(earned, 'whosyourdaddy'), true)
  removeBoundary(earned)
  earned.setFamiliarEnabled('fam.unity', false)
  earned.setFamiliarEnabled('fam.scribe', false)
  earned.setAutomation({ supply: false })
  const blueprint = JSON.stringify(earned.state.blueprint), ley = JSON.stringify(earned.state.ley)
  const drawings = JSON.stringify(earned.state.designs)
  const preBoundaryRounds = []
  let earnedQuotes, earnedCheckpoint
  for (let round = 1; round <= mature.round; round++) {
    for (let minute = 0; minute < 10; minute++) earned.simulate(60)
    assert.ok(BOUNDARY_STUDIES.every(id => !earned.hasResearch(id)), 'Boundary research was auto-purchased')
    assert.equal(JSON.stringify(earned.state.blueprint), blueprint)
    assert.equal(JSON.stringify(earned.state.ley), ley)
    assert.equal(JSON.stringify(earned.state.designs), drawings)
    const finalRates = amounts(earned.produce), beforeWallet = amounts(earned.state.res)
    if (round === mature.round) {
      earnedQuotes = stageQuotes(earned)
      earnedCheckpoint = new Game(cloneSaveState(earned.state))
    }
    const sealPreview = earned.unityGain(), seals = earned.unify()
    assert.ok(seals.eq(sealPreview))
    const investments = []
    for (const id of ['u.law.force', 'u.law.crown', 'u.law.aether']) {
      const plan = earned.upgradeBulk(id, 'max'), bought = earned.buyUpgradeN(id, plan.k)
      assert.equal(bought, plan.k)
      investments.push({ id, bought, level: earned.state.upgrades[id] ?? 0, cost: plan.cost.toString() })
    }
    preBoundaryRounds.push({ round, finalRates, beforeWallet, seals: seals.toString(), investments,
      afterWallet: amounts(earned.state.res), afterRates: amounts(earned.produce) })
    console.log(JSON.stringify({ phase: 'pre-boundary-round', round, mana: finalRates.mana,
      insight: finalRates.insight, aether: finalRates.aether, seals: seals.toString() }))
  }
  const paymentProbe = (game, name) => {
    // Freeze investment spending and resets while reserving the two research
    // currencies. Research effects and native resource production stay active.
    for (const familiar of R.familiars.all()) game.setFamiliarEnabled(familiar.id, false)
    const start = game.state.life.playTime, beforeWallet = amounts(game.state.res)
    const upgrades = JSON.stringify(game.state.upgrades), steps = []
    for (const [i, id] of BOUNDARY_STUDIES.entries()) {
      assert.ok(game.researchReady(id))
      for (const later of BOUNDARY_STUDIES.slice(i + 1)) assert.equal(game.researchReady(later), false)
      const cost = game.researchCost(id), rates = game.produce, wallet = amounts(game.state.res)
      assert.equal(game.researchBulk(id).levels, game.canAfford(cost) ? 1 : 0)
      const eta = maximum(Object.entries(cost).map(([currency, price]) => price.sub(game.state.res[currency]).div(rates[currency])))
      assert.ok(eta.isFinite())
      let seconds = eta.toNumber() + .001
      assert.ok(seconds < 3600, `Unreasonably long frozen-state funding: ${name}/${id}`)
      const fundingSeconds = seconds
      while (seconds > 0) { const dt = Math.min(seconds, 60); game.simulate(dt); seconds -= dt }
      assert.ok(game.canAfford(cost), `Production did not cover ${name}/${id}`)
      const beforePayment = { ...game.state.res }
      assert.equal(game.research(id), true)
      for (const [currency, price] of Object.entries(cost)) {
        assert.ok(game.state.res[currency].eq(beforePayment[currency].sub(price)), `Incorrect deduction: ${id}/${currency}`)
        assert.ok(game.state.res[currency].lt(beforePayment[currency]), `Invisible deduction: ${id}/${currency}`)
      }
      assert.equal(JSON.stringify(game.state.upgrades), upgrades, 'Frozen investment levels changed')
      assert.equal(game.state.inkWorld, undefined, 'Purchasing research must not enter ℵ₀')
      steps.push({ id, cost: amounts(cost), walletAtStart: wallet, beforeRates: amounts(rates), fundingSeconds,
        walletBeforePayment: amounts(beforePayment), walletAfterPayment: amounts(game.state.res), afterRates: amounts(game.produce) })
    }
    const reloaded = new Game(deserialize(serialize(game.state)))
    assert.ok(BOUNDARY_STUDIES.every(id => reloaded.researchMaxed(id)), 'Paid research was lost on reload')
    for (const [currency, amount] of Object.entries(game.state.res)) assert.ok(reloaded.state.res[currency].eq(amount))
    return { name, startWallet: beforeWallet, seconds: game.state.life.playTime - start,
      allPaid: true, exactDeductions: true, serializedPurchaseRightsPreserved: true, steps }
  }
  const exportCheckpoint = (game, name, filename) => {
    for (const familiar of R.familiars.all()) game.setFamiliarEnabled(familiar.id, false)
    assert.ok(BOUNDARY_STUDIES.every(id => !game.hasResearch(id)))
    assert.equal(game.state.inkWorld, undefined)
    const before = amounts(game.produce), wallet = amounts(game.state.res)
    game.state.lastSeen = Date.now()
    mkdirSync(checkpointDir, { recursive: true })
    const path = resolve(checkpointDir, filename)
    writeFileSync(path, exportSave(game.state) + '\n')
    // Replay the distributed SW1 file itself, including native deserialization
    // and migration, rather than only checking the in-memory checkpoint.
    const imported = new Game(importSave(readFileSync(path, 'utf8')))
    assert.deepEqual(imported.state.upgrades, game.state.upgrades)
    assert.equal(JSON.stringify(imported.state.blueprint), JSON.stringify(game.state.blueprint))
    assert.equal(JSON.stringify(imported.state.designs), JSON.stringify(game.state.designs))
    for (const [currency, value] of Object.entries(wallet)) assert.ok(imported.state.res[currency].eq(value))
    for (const [currency, value] of Object.entries(before))
      assert.ok(imported.produce[currency].div(value).sub(1).abs().lt(1e-9), `Imported rate changed: ${name}/${currency}`)
    assert.ok(R.familiars.all().every(familiar => !imported.state.familiars[familiar.id]))
    assert.ok(BOUNDARY_STUDIES.every(id => !imported.hasResearch(id)))
    checkpoints.push({ name, file: relative(process.cwd(), path).replaceAll('\\', '/'), sha256: hash(path),
      format: 'SW1', beforeRates: before, wallet, upgrades: imported.state.upgrades,
      allFamiliarsDisabled: true, boundaryResearchPurchased: false, importPreservesWalletAndProduction: true })
    return imported
  }
  const importedReference = exportCheckpoint(g, 'recorded-investments-zero-wallet', 'funding-8.22min-mature-zero-wallet.txt')
  const importedEarned = exportCheckpoint(earnedCheckpoint, 'five-earned-pre-boundary-cycles-retained-wallet', 'funding-25.07min-earned-retained-wallet.txt')
  const paymentProbes = [paymentProbe(importedReference, 'recorded-investments-zero-wallet'),
    paymentProbe(importedEarned, 'five-earned-pre-boundary-cycles-retained-wallet')]
  for (const [i, checkpoint] of checkpoints.entries()) checkpoint.paymentSeconds = paymentProbes[i].seconds
  // The final paid research still requires an actual saved recursive drawing.
  const local = { shapes: [{ id: 's1', prim: 'tri', p: { cx: 0, cy: 0, R: .6, rot: 0 } }], nextSeq: 2 }
  const id = importedEarned.createDesign('界锚数值验证', local)
  assert.equal(importedEarned.saveDesign(id, { shapes: [...local.shapes,
    { id: 's2', prim: 'sub', p: { did: Number(id.slice(1)), cx: 0, cy: 0, r: .25, rot: 0 } }], nextSeq: 3 }), true)
  assert.ok(importedEarned.state.inkWorld)
  assert.equal(importedEarned.state.research.length, 0)
  assert.ok(importedEarned.state.res['ink.raw'].eq(1))
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sources: Object.fromEntries(['src/content/economy/balance.ts', 'src/content/economy/boundary-research.ts',
      'src/core/economy/game.ts'].map(path => [path, hash(path)])),
    reference: { path: referencePath, sha256: hash(referencePath), round: mature.round, ratesMatch: true,
      rates: amounts(referenceRates), beforeBoundaryRates },
    quotes: rows,
    withoutBoundary: { rounds: preBoundaryRounds, quotes: earnedQuotes },
    checkpoints, paymentProbes, checks: { realSavedDrawingEnteredN0: true, economyResearchReset: true, starterRawInk: 1 },
    limitations: 'The reference restores recorded investment levels and lifetime seals; it is not earned here. The second branch uses one cheat only for initial ordinary research/drawings, removes every boundary study before time advancement, and earns five cycles with real production/unity/investment purchases. All ordinary research, drawings, layouts, and unlocked stars are preset. Quote ETAs start each currency at zero and include predecessor effects. Payment probes pause familiars/investment purchases/resets after their checkpoint; only the first probe clears its wallet. No player saves, maximum-income claim, or human timing measurement.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, beforeBoundaryRates, rows: rows.map(r => ({ id: r.id, cost: r.cost,
    seconds: r.secondsFromZero, afterMana: r.afterRates.mana, afterAether: r.afterRates.aether })),
    withoutBoundaryQuotes: earnedQuotes.map(r => ({ id: r.id, seconds: r.secondsFromZero })),
    payments: paymentProbes.map(p => ({ name: p.name, seconds: p.seconds,
      steps: p.steps.map(s => ({ id: s.id, seconds: s.fundingSeconds })) })) }, null, 2))
} finally { await server.close() }
