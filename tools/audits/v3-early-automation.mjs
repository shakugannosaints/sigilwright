/** Paired unfunded chapter-I diagnostic, changing only the two early familiar switches. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import { simulationLoader } from '../simulator/loader.mjs'

const output = process.argv[2]
if (!output) throw Error('v3-early-automation.mjs <output.json>')
const sourceHashes = Object.fromEntries(['src/core', 'src/content', 'tools/simulator'].flatMap(root =>
  readdirSync(root, { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p)).map(p => `${root}/${p.replaceAll('\\', '/')}`))
  .concat(['tools/audits/v3-early-automation.mjs'])
  .map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]))
const server = await simulationLoader()
try {
  const { runSim } = await server.ssrLoadModule('/tools/simulator/sim.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { STRATEGIES } = await server.ssrLoadModule('/tools/simulator/strategy.ts')
  const { EXPERT_BUILDERS } = await server.ssrLoadModule('/tools/simulator/expert-policy.ts')
  const { GROWTH_BUILDERS, budgetGrowthSearch } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { growthPolicy } = await server.ssrLoadModule('/tools/simulator/growth-search.ts')
  const enabled = Game.prototype.familiarEnabled, methods = ['buyUpgrade', 'buyUpgradeN', 'research', 'lightStar']
  let rows = []
  for (const method of methods) {
    const original = Game.prototype[method]
    Game.prototype[method] = function(id, ...args) {
      const result = original.call(this, id, ...args)
      if (result === true || method === 'buyUpgradeN' && result > 0)
        rows.push({ t: this.state.life.playTime, ward: this.state.ward, method, id, automated: this.automating })
      return result
    }
  }
  const cases = []
  for (const automate of [false, true]) {
    rows = []
    Game.prototype.familiarEnabled = function(id) {
      return !automate && ['fam.condense', 'fam.insight'].includes(id) ? false : enabled.call(this, id)
    }
    const strategy = STRATEGIES.skilled
    const result = runSim({ expert: true, strategy, evalEvery: strategy.evaluationSeconds,
      maxHours: 5, dt: 30, decideEvery: strategy.decisionSeconds, stopAtWard: 2, goalAware: true,
      builders: [...EXPERT_BUILDERS, ...GROWTH_BUILDERS], search: budgetGrowthSearch(), onConfigure: growthPolicy(strategy) })
    const manual = rows.filter(p => p.ward === 1 && !p.automated)
    const repeat = manual.filter(p => ['u.condense', 'u.insight'].includes(p.id))
    cases.push({ automate, completedFirstChapter: result.game.state.ward === 2,
      minutes: result.game.state.life.playTime / 60, firstReforgeMinutes: result.firstReforge / 60,
      manualPurchaseGroups: new Set(manual.map(p => `${p.t}:${p.method}:${p.id}`)).size,
      repetitiveProductionGroups: new Set(repeat.map(p => `${p.t}:${p.id}`)).size,
      automatedProductionPurchases: rows.filter(p => p.ward === 1 && p.automated && ['u.condense', 'u.insight'].includes(p.id)).length,
      methods: rows.filter(p => p.method === 'research' && ['r.hex', 'r.segment', 'r.ray', 'r.star'].includes(p.id)), purchases: rows })
  }
  Game.prototype.familiarEnabled = enabled
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify({
    boundary: 'Paired unfunded first-chapter diagnostic only. Same loaded geometry, fixed prices, drawing search and decision clock; baseline disables only two actual familiars. Purchase groups exclude configurations, navigation, drawing and human learning time.',
    sourceHashes, cases,
  }, null, 2))
  console.log(JSON.stringify(cases.map(({ purchases, methods, ...row }) => row)))
} finally { await server.close() }
