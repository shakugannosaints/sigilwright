/** Fixed-state economic replay; browser scenarios separately measure frame gaps. */
import { createServer } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'

const [snapshot, output, referenceCost, referenceGame] = process.argv.slice(2)
if (!snapshot || !output) throw new Error('Usage: node tools/audits/scheduling-cpu.mjs <snapshot.json> <output.json> [reference-cost.ts] [reference-game.ts]')
const hash = text => createHash('sha256').update(text).digest('hex')
const costSource = fs.readFileSync(referenceCost || 'src/core/economy/cost.ts', 'utf8')
const gameSource = fs.readFileSync(referenceGame || 'src/core/economy/game.ts', 'utf8')
const server = await createServer({ configFile: false, plugins: referenceCost ? [{ name: 'historical-cost-oracle', enforce: 'pre',
  load(id) {
    if (id.replaceAll('\\', '/').endsWith('/src/core/economy/cost.ts')) return costSource
    if (referenceGame && id.replaceAll('\\', '/').endsWith('/src/core/economy/game.ts')) return gameSource
  },
}] : [], server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
const realDate = Date.now
Date.now = () => 1700000000000
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { newSpeedrun } = await server.ssrLoadModule('/src/core/economy/speedrun.ts')
  if (!fs.existsSync(snapshot)) { const g = new Game(); executeTestCode(g, 'whosyourdaddy'); fs.writeFileSync(snapshot, serialize(g.state)) }
  const input = fs.readFileSync(snapshot, 'utf8'), modes = []
  for (const mode of ['normal', 'speedrun']) {
    const g = new Game(deserialize(input)), ticks = [], events = []
    if (mode === 'speedrun') g.state.speedrun = newSpeedrun()
    let quotes = 0
    const original = g.upgradeCost.bind(g)
    g.upgradeCost = (...args) => { quotes++; return original(...args) }
    g.bus.on('upgrade:bought', e => events.push(e))
    for (let i = 0; i < 40; i++) {
      const at = performance.now(), before = quotes
      g.tick(.1, .1)
      ticks.push({ step: i, ms: performance.now() - at, prices: quotes - before })
    }
    const state = serialize(g.state), statePath = path.join(path.dirname(output), path.basename(output, '.json') + `-${mode}-state.json`)
    fs.writeFileSync(statePath, state)
    modes.push({ mode, ticks, quoteCalls: quotes, totalMs: ticks.reduce((n, t) => n + t.ms, 0), maxMs: Math.max(...ticks.map(t => t.ms)),
      stateSHA256: hash(state), eventsSHA256: hash(JSON.stringify(events)), eventCount: events.length,
      positiveMana: g.rate('mana').gt(0), playTime: g.state.life.playTime })
  }
  const result = { node: process.version, cpu: cpus()[0].model, logicalCpus: cpus().length, inputSHA256: hash(input), costSourceSHA256: hash(costSource.replace(/\r\n/g, '\n')), gameSourceSHA256: hash(gameSource.replace(/\r\n/g, '\n')), modes }
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n'); console.log(JSON.stringify(result))
} finally { Date.now = realDate; await server.close() }
