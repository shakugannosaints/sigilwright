/** Fixed-investment geometry comparison, not a campaign simulation.
 * node tools/audits/subarray-entry-curve.mjs OUTPUT.json */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'

const input = 'docs/reviews/2026-10-05/subarray-strategy-calibration/data/ordinary-adaptive/just-sub.txt.gz'
const bytes = readFileSync(input), raw = JSON.parse(gunzipSync(bytes))
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { SCHEMA, ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const rows = []
  for (const mode of ['earned-legacy', 'new-entry', 'structure']) {
    const s = structuredClone(raw)
    if (mode !== 'earned-legacy') { s.schema = SCHEMA; s.economyVersion = ECONOMY_VERSION }
    if (mode === 'structure') s.research.push('r.sub.structure')
    const g = new Game(deserialize(JSON.stringify(s)))
    rows.push({ mode, coupling: g.subTransfer().coupling, ratios: Object.fromEntries([
      ['fire', 'd58', 'd59'], ['aether', 'd60', 'd61'],
    ].map(([element, leaf, root]) => [element, {
      leaf: g.productionShape(leaf).economy.output[element].toString(),
      root: g.productionShape(root).economy.output[element].toString(),
      rootPerLeaf: g.productionShape(root).economy.output[element].div(g.productionShape(leaf).economy.output[element]).toString(),
      geometricQuality: g.analysisFor(root).geometricFour,
    }])) })
  }
  const result = { input, inputSHA256: createHash('sha256').update(bytes).digest('hex'), rows,
    scope: 'Same archived geometry and paid investment. The new-entry rows intentionally apply current fresh-save transport instead of migration. Ratios compare each root with its own leaf, not the best possible pre-subarray construction. Not an output cap or a completion-time estimate.' }
  writeFileSync(process.argv[2], JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(rows, null, 2))
} finally { await server.close() }
