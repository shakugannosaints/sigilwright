/** Matched starting investments and active, lawful growth on player and cheat drawings.
 * No research grants to the player, no money grants, no source save writes. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const input = process.argv[2]
if (!input) throw new Error('Usage: node tools/audits/active-boundary-pacing.mjs <SW1 save> [report.json] [maxSeconds] [tickSeconds] [comma-separated modes]')
const code = readFileSync(input, 'utf8')
const output = resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-player-pacing-20261012/matched-active.json')
const modes = (process.argv[6] ?? 'player-original,player-active,cheat-active').split(',')
assert.ok(modes.every(m => ['player-original', 'player-active', 'cheat-active', 'cheat-no-retired'].includes(m)))
const maxSeconds = Number(process.argv[4] ?? 600)
assert.ok(Number.isSafeInteger(maxSeconds) && maxSeconds > 0 && maxSeconds <= 86400)
const tickSeconds = Number(process.argv[5] ?? .1)
assert.ok([.1, .5].includes(tickSeconds), 'Tick step must be 0.1 or 0.5 seconds')
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, n]) => [id, n.toString()]))
const sha = data => createHash('sha256').update(data).digest('hex')
const server = await createServer({ configFile: false,
  cacheDir: 'F:/temp/codex/sigilwright-player-pacing-20261012/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { BOUNDARY_STUDIES } = await server.ssrLoadModule('/src/content/economy/boundary-research.ts')
  const { importSave, cloneSaveState, deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { newPrestigeLedger } = await server.ssrLoadModule('/src/core/economy/prestige-ledger.ts')
  const gift = new Game()
  assert.equal(executeTestCode(gift, 'whosyourdaddy'), true)
  assert.ok(BOUNDARY_STUDIES.every(id => gift.researchMaxed(id)), 'The cheat no longer grants all boundary studies')
  const source = importSave(code), base = cloneSaveState(source)
  delete base.inkWorld; delete base.offlineProgress; delete base.speedrun
  base.research = base.research.filter(id => !id.startsWith('r.ink.') && !BOUNDARY_STUDIES.includes(id))
  base.researchHistory = base.researchHistory.filter(id => !BOUNDARY_STUDIES.includes(id))
  for (const id of Object.keys(base.researchLv)) if (id.startsWith('r.ink.') || BOUNDARY_STUDIES.includes(id)) delete base.researchLv[id]
  for (const id of Object.keys(base.flags)) if (id.startsWith('ink.')) delete base.flags[id]
  const removed = new Set(base.blueprint.nodes.filter(n => n.type.startsWith('ink-')).map(n => n.id))
  base.blueprint.nodes = base.blueprint.nodes.filter(n => !removed.has(n.id))
  base.blueprint.links = base.blueprint.links.filter(l => !removed.has(l.from) && !removed.has(l.to))
  const Decimal = source.res.mana.constructor
  for (const id of Object.keys(base.res)) base.res[id] = new Decimal(0)
  base.automation = { ...cloneSaveState(gift.state).automation, queue: [], supply: false }
  base.automationPhase = gift.state.automationPhase
  delete base.pin
  for (const f of R.familiars.all()) base.familiars[f.id] = true
  // A 17th-level law cannot be compared to the cheap first-level cheat growth.
  // Match starting investments downwards; never grant a missing player upgrade.
  const originalUpgrades = { ...base.upgrades }
  for (const id of Object.keys(base.upgrades)) base.upgrades[id] = Math.min(base.upgrades[id], gift.state.upgrades[id] ?? 0)
  for (const key of Object.keys(base.flags)) if (key.startsWith('rebuild.')) delete base.flags[key]
  for (const [key, value] of Object.entries(gift.state.flags)) if (key.startsWith('rebuild.')) base.flags[key] = value
  base.prestige = newPrestigeLedger()
  base.run.manaTotal = new Decimal(0); base.run.insightTotal = new Decimal(0)
  assert.ok(Object.values(base.res).every(n => n.eq(0)))
  const cheatBase = cloneSaveState(gift.state)
  cheatBase.research = cheatBase.research.filter(id => !BOUNDARY_STUDIES.includes(id))
  cheatBase.researchHistory = cheatBase.researchHistory.filter(id => !BOUNDARY_STUDIES.includes(id))
  for (const id of BOUNDARY_STUDIES) delete cheatBase.researchLv[id]
  for (const id of Object.keys(cheatBase.res)) cheatBase.res[id] = new Decimal(0)
  const compact = g => ({ rates: Object.fromEntries(['mana', 'insight', 'aether'].map(id => [id, g.rate(id).toString()])),
    wallet: Object.fromEntries(['insight', 'aether', 'crown', 'seal'].map(id => [id, g.state.res[id].toString()])),
    lawLevels: Object.fromEntries(['u.law.force', 'u.law.crown', 'u.law.aether'].map(id => [id, g.state.upgrades[id] ?? 0])),
    crownLevels: Object.fromEntries(['u.crown.force', 'u.crown.dust', 'u.crown.yield'].map(id => [id, g.state.upgrades[id] ?? 0])),
    ordinaryLevels: Object.fromEntries(['u.ink', 'u.condense', 'u.insight', 'f.fire'].map(id => [id, g.state.upgrades[id] ?? 0])) })
  const scenarios = []
  for (const mode of modes) {
    const initialBase = mode.startsWith('cheat-') ? cloneSaveState(cheatBase) : cloneSaveState(base)
    if (mode === 'cheat-no-retired') {
      initialBase.research = initialBase.research.filter(id => !R.research.get(id)?.retired)
      initialBase.researchHistory = initialBase.researchHistory.filter(id => !R.research.get(id)?.retired)
      for (const id of Object.keys(initialBase.researchLv)) if (R.research.get(id)?.retired) delete initialBase.researchLv[id]
    }
    if (mode === 'player-original') {
      initialBase.upgrades = { ...originalUpgrades }
      for (const key of Object.keys(initialBase.flags)) if (key.startsWith('rebuild.')) delete initialBase.flags[key]
      for (const [key, value] of Object.entries(source.flags)) if (key.startsWith('rebuild.')) initialBase.flags[key] = value
    }
    const drawings = sha(JSON.stringify(initialBase.designs))
    const game = new Game(cloneSaveState(initialBase))
    // The driver pays the five studies through research(), like a manual player.
    // No goal queue: its research reservation policy is not the active growth policy.
    game.setAutomation({ supply: false, queue: [], target: '' })
    game.setFamiliarEnabled('fam.queue', false)
    game.setFamiliarEnabled('fam.clock', false)
    assert.ok(game.hasGrant('familiar.unity') && game.familiarEnabled('fam.unity'))
    const start = game.state.life.playTime, purchases = [], resets = [], decisions = [], samples = []
    const wallStart = performance.now()
    const originBlueprint = JSON.stringify(game.state.blueprint), originLey = JSON.stringify(game.state.ley)
    const initial = compact(game)
    for (const type of ['reforge', 'ascend', 'unity']) game.bus.on(type, payload => {
      resets.push({ type, seconds: game.state.life.playTime - start, gain: payload.gain.toString(),
        lawLevels: Object.fromEntries(['u.law.force', 'u.law.crown', 'u.law.aether'].map(id => [id, game.state.upgrades[id] ?? 0])) })
    })
    game.bus.on('research:done', ({ id }) => {
      if (!BOUNDARY_STUDIES.includes(id)) return
      assert.equal(id, BOUNDARY_STUDIES[purchases.length], 'Research order changed')
      purchases.push({ id, seconds: game.state.life.playTime - start, ...compact(game) })
      console.log(JSON.stringify({ phase: 'research', mode, ...purchases.at(-1) }))
    })
    const pay = game.pay.bind(game)
    game.pay = cost => {
      const before = { ...game.state.res }
      pay(cost)
      for (const [id, price] of Object.entries(cost)) assert.ok(game.state.res[id].eq(before[id].sub(price)), `Wrong native deduction: ${id}`)
    }
    const diagnostic = () => ({ canUnify: game.canUnify(), curveOK: game.unityDesignOk(), curveP: game.bestCurveP(), curveRequired: game.stats.get('unity.designP'),
      unityGain: game.unityGain().toString(), unityTarget: game.prestigeTarget('unity'), unityCost: game.prestigeTargetCost('unity').toString(),
      recoveryReady: game.recoveryInvestmentsReady(), automaticReady: game.automaticResetReady('unity') })
    const initialDiagnostic = diagnostic()
    console.log(JSON.stringify({ phase: 'diagnostic', mode, ...initialDiagnostic }))
    let elapsed = 0, nextDecision = 0, nextSample = 30, nextWallProgress = performance.now() + 15000
    console.log(JSON.stringify({ phase: 'start', mode, initial }))
    while (elapsed < maxSeconds && purchases.length < BOUNDARY_STUDIES.length) {
      if (elapsed + 1e-8 >= nextDecision) {
        while (purchases.length < BOUNDARY_STUDIES.length) {
          const id = BOUNDARY_STUDIES[purchases.length]
          if (!game.researchReady(id) || !game.canAfford(game.researchCost(id))) break
          assert.equal(game.research(id), true)
        }
        if (purchases.length === BOUNDARY_STUDIES.length) break
        const next = BOUNDARY_STUDIES.find(id => !game.hasResearch(id))
        const cost = game.researchCost(next)
        const eta = id => {
          const needed = (cost[id] ?? new Decimal(0)).sub(game.state.res[id] ?? 0).max(0)
          return needed.eq(0) ? new Decimal(0) : game.rate(id).gt(0) ? needed.div(game.rate(id)) : new Decimal(Infinity)
        }
        const ordinaryEta = Object.keys(cost).filter(id => id !== 'aether').reduce((v, id) => v.max(eta(id)), new Decimal(0))
        const target = eta('aether').gt(ordinaryEta) ? 'u.law.aether' : 'u.law.force'
        if (target !== game.state.automation.unityTarget) {
          game.setAutomation({ unityTarget: target })
          decisions.push({ action: 'target', seconds: elapsed, target, research: next })
        }
        // Model a player actively investing/resetting via ordinary public actions.
        // Pay an affordable research first. Otherwise fund a complete next law bill,
        // without bypassing canUnify or granting reset resources.
        if (!game.canAfford(game.researchCost(next))) {
          const before = diagnostic()
          const lawTargets = [...new Set([target, 'u.law.crown', 'u.law.force', 'u.law.aether'])]
          const nextBill = lawTargets.reduce((n, id) => n.min(game.upgradeCost(id)), new Decimal(Infinity))
          const initialManual = mode === 'player-original' && !resets.some(r => r.type === 'unity')
          if (elapsed >= .5 && game.canUnify()
            && (initialManual || game.unityGain().add(game.state.res.seal).gte(nextBill))
            && game.state.res.seal.lt(nextBill)) {
            const gain = game.unify()
            assert.ok(gain.gt(0))
            decisions.push({ action: 'manual-unity', seconds: elapsed, gain: gain.toString(), before })
          }
          for (let pass = 0; pass < 60; pass++) {
            let bought = false
            for (const id of lawTargets) if (game.upgradeReady(id) && game.canAfford({ seal: game.upgradeCost(id) })) {
              const level = game.state.upgrades[id] ?? 0
              if (game.buyUpgrade(id)) { bought = true; decisions.push({ action: 'law', seconds: elapsed, id, from: level, to: game.state.upgrades[id] }) }
            }
            if (!bought) break
          }
        }
        nextDecision += .5
      }
      game.tick(tickSeconds, tickSeconds); elapsed = game.state.life.playTime - start
      if (performance.now() >= nextWallProgress) {
        console.log(JSON.stringify({ phase: 'progress', seconds: elapsed, completed: purchases.length, wallMs: performance.now() - wallStart }))
        nextWallProgress = performance.now() + 15000
      }
      if (elapsed + 1e-8 >= nextSample) {
        samples.push({ seconds: elapsed, completed: purchases.length,
          resets: Object.fromEntries(['reforge', 'ascend', 'unity'].map(type => [type, resets.filter(row => row.type === type).length])), ...compact(game) })
        console.log(JSON.stringify({ phase: 'minute', mode, ...samples.at(-1) }))
        await new Promise(resolve => setImmediate(resolve))
        nextSample += 30
      }
    }
    assert.equal(sha(JSON.stringify(game.state.designs)), drawings, 'The preset drawings changed')
    assert.equal(game.state.inkWorld, undefined, 'A purchase should not enter N0')
    {
      assert.equal(JSON.stringify(game.state.blueprint), originBlueprint)
      assert.equal(JSON.stringify(game.state.ley), originLey)
    }
    const completed = purchases.length === BOUNDARY_STUDIES.length
    const reloaded = new Game(deserialize(serialize(game.state)))
    for (const row of purchases) assert.ok(reloaded.researchMaxed(row.id))
    for (const [id, value] of Object.entries(game.state.res)) assert.ok(reloaded.state.res[id].eq(value))
    const result = { mode, completed, seconds: elapsed, wallMs: performance.now() - wallStart,
      setup: 'Match starting investments downward, clear old reset credits and rebuild targets; preserve research and drawings. Supply, research queue and periodic reforge clock off, other familiars on. Every .5s pay affordable studies first, choose actual-income bottleneck, unify when lawful payout funds any next law improvement, buy primary and auxiliary affordable law levels. Forge familiar retains necessary rebuilding resets.',
      initial, initialDiagnostic, purchases, resets, decisions, samples, final: compact(game), finalDiagnostic: diagnostic(),
      checks: { originalDrawingsPreserved: true, exactNativeDeductions: true, reloadPreservesPurchases: true, enteredN0: false } }
    scenarios.push(result)
    console.log(JSON.stringify({ phase: 'finished', mode, completed, seconds: elapsed, resets: resets.length }))
  }
  const sources = ['src/content/testing/cheats.ts', 'src/content/testing/productionPresets.ts', 'src/content/economy/balance.ts',
    'src/content/economy/progression.ts', 'src/content/economy/chapter2.ts', 'src/core/economy/game.ts', 'src/core/economy/reset.ts', 'tools/simulator/strategy.ts']
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceHashes: Object.fromEntries(sources.map(path => [path, sha(readFileSync(path))])), inputSha256: sha(code),
    baseline: { scope: 'Preserve player ordinary research, drawings, blueprint and ley; remove N0 and five boundary studies. Match investments down to cheat starting levels, reset lower prestige credit and learned upgrade rebuild targets to same starting foundation. Zero wallets, all familiars, same active manual reset/investment policy; no research/star/upgrade grants.',
      research: base.research.length, retiredResearch: base.research.filter(id => R.research.get(id)?.retired).length, removedInkDevices: removed.size,
      automation: base.automation, originalUpgrades, matchedUpgrades: base.upgrades, ...compact(new Game(cloneSaveState(base))) },
    maxSeconds, tickSeconds, scenarios, limitations: 'Starting upgrade levels matched downward; existing research/star/curio and drawing differences retained. Active policy manually invokes lawful resets funding next investment; no bypass of canUnify, added resources or research rights. Not original player save time or globally optimal strategy. Game time excludes host computation/loading/operation.' }
  assert.equal(sha(readFileSync(input, 'utf8')), sha(code), 'Source save changed')
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, results: scenarios.map(row => ({ mode: row.mode, completed: row.completed, seconds: row.seconds })) }))
} finally { await server.close() }
