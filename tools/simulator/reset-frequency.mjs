/** Read-only cadence diagnostic on a supplied save; never a fresh-save pacing audit. */
import { createServer } from 'vite'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

const savePath = process.argv[2]
if (!savePath) throw new Error('Usage: node tools/simulator/reset-frequency.mjs save.txt [output.json]')
const raw = readFileSync(savePath, 'utf8')
const sha = data => createHash('sha256').update(data).digest('hex')
const ruleSources = ['src/core', 'src/content'].flatMap(root => readdirSync(root, { recursive: true })
  .filter(p => /\.ts$/.test(p)).map(p => `${root}/${p.replaceAll('\\', '/')}`))
const sourceHashes = Object.fromEntries(ruleSources.map(p => [p, sha(readFileSync(p))]))
const server = await createServer({ configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const rows = []
  for (const dt of [30, 5, 1, 0.1]) {
    const g = new Game(deserialize(raw))
    for (const k of Object.keys(g.state.familiars)) g.state.familiars[k] = false
    let ascensions = 0, crowns = 0
    for (let t = 0; t < 60 - 1e-8; t += dt) {
      g.tick(dt)
      if (g.canAscend()) { crowns += g.ascend().toNumber(); ascensions++ }
    }
    rows.push({ dt, seconds: 60, ascensions, crowns, crownsPerSecond: crowns / 60,
      finalManaRate: g.rate('mana').toString() })
  }
  const result = { savePath: resolve(savePath), saveSha256: sha(raw), sourceHashes,
    ascend: BAL.ch2.ascend, rows,
    limitation: 'Restored-save branch; familiars disabled; no purchases; not a fresh-save completion or fast-simulation accuracy test.' }
  if (process.argv[3]) {
    writeFileSync(process.argv[3], JSON.stringify(result, null, 2))
    console.log(JSON.stringify({ output: resolve(process.argv[3]), rows }))
  } else console.log(JSON.stringify(result, null, 2))
} finally { await server.close() }
