/** Native progression from the current whosyourdaddy preset, withholding only
 * the five boundary studies. No extra resources, changed prices or forced resets. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-12/whos-boundary-pacing/results.json')
const modes = (process.argv[3] ?? 'defaults,supply').split(',')
assert.ok(modes.every(mode => ['supply', 'defaults'].includes(mode)))
const maxSeconds = Number(process.argv[4] ?? 3600)
assert.ok(Number.isSafeInteger(maxSeconds) && maxSeconds > 0 && maxSeconds <= 86400)
const tickSeconds = Number(process.argv[5] ?? .5)
assert.ok([.1, .5].includes(tickSeconds), 'Tick step must be 0.1 or 0.5 seconds')
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, n]) => [id, n.toString()]))
const sha = data => createHash('sha256').update(data).digest('hex')
const server = await createServer({ configFile: false,
  cacheDir: 'F:/temp/codex/sigilwright-whos-boundary-20261012/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { BOUNDARY_STUDIES } = await server.ssrLoadModule('/src/content/economy/boundary-research.ts')
  const { cloneSaveState, deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { permanentGrowthTarget } = await server.ssrLoadModule('/tools/simulator/strategy.ts')
  const gift = new Game()
  assert.equal(executeTestCode(gift, 'whosyourdaddy'), true)
  assert.ok(BOUNDARY_STUDIES.every(id => gift.researchMaxed(id)), 'The cheat no longer grants all boundary studies')
  const ordinary = R.research.all().filter(r => !r.disabled && r.branch !== 'ink' && gift.hasResearch(r.id))
  const directCheat = { allBoundaryStudiesGranted: true, seconds: 0, ordinaryResearchGranted: ordinary.length,
    retiredResearchGranted: ordinary.filter(r => r.retired).length, rates: amounts(gift.produce),
    wallet: amounts(gift.state.res), lawLevels: Object.fromEntries(['u.law.force', 'u.law.crown', 'u.law.aether'].map(id => [id, gift.state.upgrades[id]])) }
  console.log(JSON.stringify({ phase: 'direct-cheat', ...directCheat }))
  gift.state.research = gift.state.research.filter(id => !BOUNDARY_STUDIES.includes(id))
  gift.state.researchHistory = gift.state.researchHistory.filter(id => !BOUNDARY_STUDIES.includes(id))
  for (const id of BOUNDARY_STUDIES) delete gift.state.researchLv[id]
  gift.invalidate()
  const base = cloneSaveState(gift.state)
  const drawings = sha(JSON.stringify(base.designs))
  const compact = g => ({ rates: Object.fromEntries(['mana', 'insight', 'aether'].map(id => [id, g.rate(id).toString()])),
    wallet: Object.fromEntries(['insight', 'aether', 'crown', 'seal'].map(id => [id, g.state.res[id].toString()])),
    lawLevels: Object.fromEntries(['u.law.force', 'u.law.crown', 'u.law.aether'].map(id => [id, g.state.upgrades[id] ?? 0])),
    crownLevels: Object.fromEntries(['u.crown.force', 'u.crown.dust', 'u.crown.yield'].map(id => [id, g.state.upgrades[id] ?? 0])),
    ordinaryLevels: Object.fromEntries(['u.ink', 'u.condense', 'u.insight', 'f.fire'].map(id => [id, g.state.upgrades[id] ?? 0])) })
  const scenarios = []
  for (const mode of modes) {
    const game = new Game(cloneSaveState(base))
    for (const id of BOUNDARY_STUDIES) game.enqueueGoal({ kind: 'research', id })
    game.setAutomation({ supply: mode === 'supply' })
    assert.ok(game.hasGrant('automation.queue') && game.familiarEnabled('fam.queue'))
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
    let elapsed = 0, nextDecision = 0, nextSample = 60
    console.log(JSON.stringify({ phase: 'start', mode, initial }))
    while (elapsed < maxSeconds && purchases.length < BOUNDARY_STUDIES.length) {
      if (mode === 'supply' && elapsed + 1e-8 >= nextDecision) {
        const next = BOUNDARY_STUDIES.find(id => !game.hasResearch(id))
        const target = permanentGrowthTarget(game, game.researchCost(next))
        if (target !== game.state.automation.unityTarget) {
          game.setAutomation({ unityTarget: target })
          decisions.push({ seconds: elapsed, target, research: next })
        }
        nextDecision += 30
      }
      game.tick(tickSeconds, tickSeconds); elapsed = game.state.life.playTime - start
      if (elapsed + 1e-8 >= nextSample) {
        samples.push({ seconds: elapsed, completed: purchases.length,
          resets: Object.fromEntries(['reforge', 'ascend', 'unity'].map(type => [type, resets.filter(row => row.type === type).length])), ...compact(game) })
        console.log(JSON.stringify({ phase: 'minute', mode, ...samples.at(-1) }))
        await new Promise(resolve => setImmediate(resolve))
        nextSample += 60
      }
    }
    assert.equal(sha(JSON.stringify(game.state.designs)), drawings, 'The preset drawings changed')
    assert.equal(game.state.inkWorld, undefined, 'A purchase should not enter N0')
    if (mode === 'defaults') {
      assert.equal(JSON.stringify(game.state.blueprint), originBlueprint)
      assert.equal(JSON.stringify(game.state.ley), originLey)
    }
    const completed = purchases.length === BOUNDARY_STUDIES.length
    const reloaded = new Game(deserialize(serialize(game.state)))
    for (const row of purchases) assert.ok(reloaded.researchMaxed(row.id))
    for (const [id, value] of Object.entries(game.state.res)) assert.ok(reloaded.state.res[id].eq(value))
    const result = { mode, completed, seconds: elapsed, wallMs: performance.now() - wallStart,
      setup: mode === 'supply' ? 'Five queued research goals; all granted familiars enabled; existing supply plans enabled; choose the law investment for the bottleneck every 30s.'
        : 'Five queued research goals; all granted familiars and default law investment target retained; automatic supply disabled.',
      initial, purchases, resets, decisions, samples, final: compact(game),
      checks: { originalDrawingsPreserved: true, exactNativeDeductions: true, reloadPreservesPurchases: true, enteredN0: false } }
    scenarios.push(result)
    console.log(JSON.stringify({ phase: 'finished', mode, completed, seconds: elapsed, resets: resets.length }))
  }
  const sources = ['src/content/testing/cheats.ts', 'src/content/testing/productionPresets.ts', 'src/content/economy/balance.ts',
    'src/content/economy/progression.ts', 'src/core/economy/game.ts', 'src/core/economy/reset.ts', 'tools/simulator/strategy.ts']
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceHashes: Object.fromEntries(sources.map(path => [path, sha(readFileSync(path))])), directCheat,
    baseline: { scope: 'Fresh game; one native whosyourdaddy invocation; remove only five boundary studies/current history; preserve all other grants and initial savings.', ...compact(new Game(cloneSaveState(base))) },
    maxSeconds, tickSeconds, scenarios, limitations: 'Native online ticks at the recorded step, no extra grants or forced reset times. The preset includes all other ordinary studies, stars, curio rewards, bounded upgrade maxima, and supplied blueprints. Supply uses existing player-selectable supply and law targets; it is not a global optimum or ordinary-player playtime prediction. Actual wall processing time is separate from simulated game time.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, results: scenarios.map(row => ({ mode: row.mode, completed: row.completed, seconds: row.seconds })) }))
} finally { await server.close() }
