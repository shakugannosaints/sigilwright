import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { albumCheck } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const g = new Game(deserialize(readFileSync(process.argv[2], 'utf8')))
  console.log('precision', g.precision(), 'capacity', g.stats.get('capacity'))
  for (let slot = 0; slot < 7; slot++) {
    const d = Object.values(g.state.designs).find(d => d.name === `alb-GRAD-${slot}`)
    if (!d) continue
    const a = albumCheck(g, d.id, slot)
    console.log(slot, JSON.stringify({ P: a.P, stage: a.stage, method: a.methodShare, needs: a.reqs.filter(r => !r.ok), named: a.named }))
  }
} finally { await server.close() }
