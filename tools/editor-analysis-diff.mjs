/** Compare complete editor results against an isolated candidate. Never ticks or saves a Game. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const [input, candidate, output, stateFile] = process.argv.slice(2)
if (!input || !candidate) throw new Error('Usage: node tools/editor-analysis-diff.mjs <SWD1 file> <candidate root> [report.json] [state.json]')
const code = readFileSync(input, 'utf8').trim()
const state = stateFile ? readFileSync(stateFile, 'utf8') : undefined
const servers = []
try {
  const runs = []
  for (const root of [process.cwd(), resolve(candidate)]) {
    const server = await createServer({ root, configFile: false, cacheDir: 'node_modules/.vite-editor-diff',
      server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' })
    servers.push(server)
    await server.ssrLoadModule('/src/content/index.ts')
    const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
    const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
    const { deserialize, importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
    const { doc } = importDesign(code)
    const game = new Game(state ? deserialize(state) : undefined)
    if (!state) {
      game.state.ward = 6
      game.state.research = R.research.all().map(r => r.id)
      game.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
      game.invalidate(); game.ctx().capacity = 8
    }
    const before = JSON.stringify(game.state), started = performance.now()
    const analysis = game.analyzeDoc(doc)
    const ms = performance.now() - started
    if (before !== JSON.stringify(game.state)) throw new Error('Analysis changed player state')
    const normalized = JSON.parse(JSON.stringify(analysis, (key, value) => key === 'ctx' ? undefined
      : value instanceof Map ? { map: [...value] } : value instanceof Set ? { set: [...value] }
        : typeof value === 'number' && !Number.isFinite(value) ? { number: String(value) } : value))
    const hash = createHash('sha256').update(JSON.stringify(normalized)).digest('hex')
    runs.push({ root, ms, shapes: doc.shapes.length, points: analysis.features.points.length,
      cores: analysis.cores.length, P: analysis.total, hash, normalized })
    await server.close(); servers.pop()
  }
  const match = isDeepStrictEqual(runs[0].normalized, runs[1].normalized)
  const report = { scope: state ? 'provided-state-analysis-only' : 'VI mastered rules, capacity 8, fresh research levels',
    match, runs: runs.map(({ normalized, ...run }) => run) }
  if (output) writeFileSync(output, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  if (!match) throw new Error('Complete geometric analysis mismatch')
} finally { await Promise.all(servers.map(server => server.close())) }
