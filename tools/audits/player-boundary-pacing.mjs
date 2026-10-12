/** Player zero-wallet online progression with the same automation as the cheat audit.
 * Preserve player ordinary progression/drawings; remove N0 effects and boundary studies. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const input = process.argv[2]
if (!input) throw new Error('Usage: node tools/audits/player-boundary-pacing.mjs <SW1 save> [report.json] [maxSeconds] [tickSeconds]')
const code = readFileSync(input, 'utf8')
const output = resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-player-pacing-20261012/results.json')
const modes = ['defaults']
assert.ok(modes.every(mode => ['supply', 'defaults'].includes(mode)))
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
  const { permanentGrowthTarget } = await server.ssrLoadModule('/tools/simulator/strategy.ts')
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
  assert.ok(Object.values(base.res).every(n => n.eq(0)))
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
    let elapsed = 0, nextDecision = 0, nextSample = 30, nextWallProgress = performance.now() + 15000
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
    'src/content/economy/progression.ts', 'src/content/economy/chapter2.ts', 'src/core/economy/game.ts', 'src/core/economy/reset.ts', 'tools/simulator/strategy.ts']
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceHashes: Object.fromEntries(sources.map(path => [path, sha(readFileSync(path))])), inputSha256: sha(code),
    baseline: { scope: 'Supplied player current ordinary progression, preserved investments, drawings, ordinary blueprint and ley. Remove N0 effects/devices and five boundary studies/history. All wallets zero. Enable all familiars; copy cheat default automation preferences and shared clock phase; no research/star/upgrade grants.',
      research: base.research.length, retiredResearch: base.research.filter(id => R.research.get(id)?.retired).length, removedInkDevices: removed.size,
      automation: base.automation, ...compact(new Game(cloneSaveState(base))) },
    maxSeconds, tickSeconds, scenarios, limitations: 'Same zero-wallet and online automation policy as the cheat audit, but retain each starting progression and layout; not equal research/investment grants. Existing lifetime/reset history retained, not a historical pre-N0 restore. No offline accrual, extra funds or forced resets. Game time excludes native computation/loading and human operation time.' }
  assert.equal(sha(readFileSync(input, 'utf8')), sha(code), 'Source save changed')
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, results: scenarios.map(row => ({ mode: row.mode, completed: row.completed, seconds: row.seconds })) }))
} finally { await server.close() }
