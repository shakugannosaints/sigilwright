/** Offline fixed-price calibration, followed by independent native payment replay.
 * Runtime prices never depend on a player's wallet or production. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const output = resolve(process.argv[2] ?? 'F:/temp/codex/whos-boundary-calibration/results.json')
const mode = process.argv[3] ?? 'measure'
assert.ok(['measure', 'verify'].includes(mode))
const step = Number(process.argv[4] ?? .5), targets = [120, 120, 120, 120, 120]
assert.ok([.1, .5].includes(step))
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/whos-boundary-calibration/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { BOUNDARY_STUDIES } = await server.ssrLoadModule('/src/content/economy/boundary-research.ts')
  const { cloneSaveState, deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const gift = new Game()
  assert.equal(executeTestCode(gift, 'whosyourdaddy'), true)
  assert.equal(gift.state.research.filter(id => R.research.get(id)?.retired).length, 0)
  assert.equal(gift.state.research.filter(id => R.research.get(id)?.disabled).length, 0)
  assert.equal(gift.state.inkWorld, undefined)
  gift.state.research = gift.state.research.filter(id => !BOUNDARY_STUDIES.includes(id))
  gift.state.researchHistory = gift.state.researchHistory.filter(id => !BOUNDARY_STUDIES.includes(id))
  for (const id of BOUNDARY_STUDIES) delete gift.state.researchLv[id]
  const Decimal = gift.state.res.mana.constructor
  for (const id of Object.keys(gift.state.res)) gift.state.res[id] = new Decimal(0)
  gift.setAutomation({ supply: false, queue: [], target: '', unityTarget: 'u.law.force' })
  gift.setFamiliarEnabled('fam.queue', false); gift.setFamiliarEnabled('fam.clock', false)
  gift.setFamiliarEnabled('fam.scribe', false)
  gift.invalidate()
  const base = cloneSaveState(gift.state)
  const amounts = values => Object.fromEntries(Object.entries(values).map(([id, n]) => [id, n.toString()]))
  const compact = g => ({ rates: amounts(g.produce), wallet: amounts(g.state.res), upgrades: { ...g.state.upgrades } })
  const originalLayout = JSON.stringify([base.designs, base.blueprint, base.ley])
  // A stable, price-independent growth policy permits an independent replay.
  // Buy all affordable law improvements, primary production first; manually
  // unify only when the real payout can fund at least one next improvement.
  const grow = g => {
    const laws = ['u.law.force', 'u.law.crown', 'u.law.aether']
    const nextBill = laws.reduce((n, id) => n.min(g.upgradeCost(id)), new Decimal(Infinity))
    if (g.canUnify() && g.unityGain().add(g.state.res.seal).gte(nextBill) && g.state.res.seal.lt(nextBill)) {
      assert.ok(g.unify().gt(0))
    }
    for (let pass = 0; pass < 60; pass++) {
      let bought = false
      for (const id of laws) if (g.upgradeReady(id) && g.canAfford({ seal: g.upgradeCost(id) })) {
        if (g.buyUpgrade(id)) bought = true
      }
      if (!bought) break
    }
  }
  const run = measuring => {
    const g = new Game(cloneSaveState(base)), start = g.state.life.playTime
    const initial = compact(g), rows = [], resets = []
    for (const type of ['reforge', 'ascend', 'unity']) g.bus.on(type, data => resets.push({ type, seconds: g.state.life.playTime - start, gain: data.gain.toString() }))
    let wallProgress = performance.now() + 15000
    for (const [i, id] of BOUNDARY_STUDIES.entries()) {
      const stageStart = g.state.life.playTime
      assert.ok(g.researchReady(id))
      while (true) {
        const elapsed = g.state.life.playTime - stageStart
        if (measuring ? elapsed + 1e-8 >= targets[i] : g.canAfford(g.researchCost(id))) break
        assert.ok(g.state.life.playTime - start < 1800, 'Pacing exceeded 30-minute audit limit')
        grow(g); g.tick(step, step)
        if (performance.now() >= wallProgress) {
          console.log(JSON.stringify({ phase: measuring ? 'measure' : 'verify', id, seconds: g.state.life.playTime - start }))
          wallProgress = performance.now() + 15000
        }
      }
      if (measuring) {
        const r = R.research.get(id)
        for (const currency of ['insight', 'aether']) {
          assert.ok(g.state.res[currency].gt(0))
          // Round down to three significant digits, ensuring the measured bill
          // can be paid without an arbitrary extra resource grant.
          const value = g.state.res[currency], exponent = Math.floor(value.log10().toNumber())
          const unit = Decimal.pow(10, exponent - 2)
          r.cost[currency] = value.div(unit).floor().mul(unit).toString()
        }
      }
      const cost = g.researchCost(id), before = { ...g.state.res }, beforeRates = amounts(g.produce)
      assert.ok(g.canAfford(cost)); assert.equal(g.research(id), true, `${id}: ready=${g.researchReady(id)}, owned=${g.hasResearch(id)}`)
      for (const [currency, price] of Object.entries(cost)) assert.ok(g.state.res[currency].eq(before[currency].sub(price)))
      rows.push({ id, targetSeconds: targets[i], seconds: g.state.life.playTime - stageStart,
        cumulativeSeconds: g.state.life.playTime - start, cost: amounts(cost), beforeRates,
        beforeWallet: amounts(before), afterWallet: amounts(g.state.res) })
      console.log(JSON.stringify({ phase: measuring ? 'quote' : 'paid', ...rows.at(-1) }))
    }
    assert.equal(JSON.stringify([g.state.designs, g.state.blueprint, g.state.ley]), originalLayout)
    assert.equal(g.state.inkWorld, undefined)
    const loaded = new Game(deserialize(serialize(g.state)))
    for (const id of BOUNDARY_STUDIES) assert.ok(loaded.researchMaxed(id))
    for (const [id, value] of Object.entries(g.state.res)) assert.ok(loaded.state.res[id].eq(value))
    return { seconds: g.state.life.playTime - start, initial, rows, resets, final: compact(g), exactPayments: true, reloadPreserved: true, layoutPreserved: true }
  }
  const measurement = mode === 'measure' ? run(true) : undefined
  const replay = run(false)
  assert.ok(Math.abs(replay.seconds - 600) < 30, 'Fixed-price replay missed ten-minute budget')
  const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
  const result = { mode, tickSeconds: step, targetSeconds: 600, researchGranted: base.research.length, retiredResearchGranted: 0,
    policy: 'Fresh corrected whosyourdaddy preset, remove only the five studies, zero every wallet. Preserve other grants, drawings, blueprint and ley. Supply, research queue, scribe and periodic reforge clock off; other familiars enabled. Pay affordable research first, otherwise grow every .5s: lawful unity funding a next law upgrade, buy affordable force/crown/aether upgrades in that order. No forced payouts, income or research grants during progression.',
    measurement, replay, sourceHashes: Object.fromEntries(['src/content/testing/cheats.ts', 'src/content/testing/productionPresets.ts',
      'src/content/economy/balance.ts', 'src/content/economy/boundary-research.ts', 'src/content/economy/chapter2.ts',
      'src/content/economy/progression.ts', 'src/core/economy/game.ts', 'src/core/economy/reset.ts',
      'tools/audits/whos-boundary-calibration.mjs'].map(path => [path, sha(path)])),
    limits: 'Game time excludes CPU and human operation time. Fixed preset and lawful growth policy, not a global optimum or a prediction for all players. Cheat normally grants the five studies immediately; they are withheld solely for pricing validation.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, seconds: replay.seconds }))
} finally { await server.close() }
