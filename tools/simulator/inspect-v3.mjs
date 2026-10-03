import { readFileSync, writeFileSync } from 'node:fs'
import { simulationLoader } from './loader.mjs'

const server = await simulationLoader()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { growthPolicy } = await server.ssrLoadModule('/tools/simulator/growth-search.ts')
  const { STRATEGIES } = await server.ssrLoadModule('/tools/simulator/strategy.ts')
  const g = new Game(deserialize(readFileSync(process.argv[2], 'utf8')))
  console.log('LOADED', g.state.ward, g.state.life.playTime)
  if (process.argv.includes('--configure')) {
    try { growthPolicy(STRATEGIES.skilled)(g) } catch (error) {
      writeFileSync('F:/temp/codex/sigilwright-v3/inspect-failure.txt', serialize(g.state)); throw error
    }
  }
  console.log(JSON.stringify({ recovery: g.recoveryInvestmentsReady(), deficits: Object.entries(g.state.flags).filter(([id,l]) => id.startsWith('rebuild.') && (g.state.upgrades[id.slice(8)] ?? 0) < l), queue: g.state.goalQueue, researchLevels: g.state.researchLv, blueprint: g.state.blueprint, rates: g.produce, stats: Object.fromEntries(['output.mul', 'aether.mul', 'ampT.mul', 'condense.mul', 'insight.mul', 'crown.mul', 'seal.mul'].map(id => [id, g.stats.getD(id).toString()])),
    goal: g.activeGoal(), level: g.state.upgrades, main: Object.values(g.state.designs).find(d => d.name === 'sim')?.id }, null, 2))
} finally { await server.close() }
