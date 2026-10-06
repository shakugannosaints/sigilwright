/** Compare identical saved graphs against an exported v6 source tree.
 * node tools/audits/amplifier-v7-compat.mjs BASELINE_DIRECTORY OUTPUT.json SAVE...
 * Read-only on input saves. Both solvers run real content, without grants. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import Decimal from 'break_eternity.js'
const [baseline, output, ...inputs] = process.argv.slice(2)
if (!baseline || !output || !inputs.length) throw Error('Expected baseline, output and saved graphs')
const servers = []
try {
  const environments = []
  for (const root of [resolve(baseline), process.cwd()]) {
    const server = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: {
      'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'),
      fflate: fileURLToPath(import.meta.resolve('fflate')),
    } }, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
    servers.push(server)
    await server.ssrLoadModule('/src/content/index.ts')
    const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
    const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
    environments.push({ Game, deserialize, serialize })
  }
  const rows = []
  for (const input of inputs) {
    const bytes = readFileSync(input), text = (input.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString()
    const pair = environments.map(({ Game, deserialize }) => new Game(deserialize(text)))
    const before = pair[0], after = pair[1], rates = {}
    for (const currency of Object.keys(before.state.res)) {
      const old = before.rate(currency), next = after.rate(currency)
      // Each SSR tree owns its Decimal constructor. Pass scalars as strings,
      // otherwise a foreign Decimal object can silently become zero.
      const error = new Decimal(next.toString()).sub(old.toString()).div(Decimal.max(old.toString(), 1)).toNumber()
      if (error < -1e-10) throw Error(`Output regression ${input}/${currency}: ${old} -> ${next}`)
      rates[currency] = { before: old.toString(), after: next.toString(), relativeChange: error }
    }
    const { serialize, deserialize } = environments[1], saved = serialize(after.state)
    if (serialize(deserialize(saved)) !== saved) throw Error(`Migration is not idempotent: ${input}`)
    rows.push({ input, sha256: createHash('sha256').update(bytes).digest('hex'), ward: before.state.ward,
      slots: before.slotsMax(), depth: after.stats.get('amp.chain'),
      capacityBefore: before.stats.get('capacity'), capacityAfter: after.stats.get('capacity'), rates })
  }
  writeFileSync(output, JSON.stringify({ baseline: resolve(baseline), scope: 'Actual unchanged stored graphs; migration preserves resource delivery. No passage of time or resource grants.', rows }, null, 2) + '\n')
  console.log(JSON.stringify(rows.map(r => ({ ward: r.ward, slots: r.slots, depth: r.depth, aether: r.rates.aether }))))
} finally { for (const server of servers) await server.close() }
