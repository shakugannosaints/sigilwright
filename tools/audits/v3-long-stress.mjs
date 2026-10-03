/** Synthetic numeric stress. Never contributes to campaign calibration. */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import { simulationLoader } from '../simulator/loader.mjs'

const output = process.argv[2]
if (!output) throw new Error('v3-long-stress.mjs <report.json>')
const server = await simulationLoader()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { fireStack } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const g = new Game(), seconds = 3650 * 86400
  g.state.ward = 6
  g.state.flags.altar = 1
  g.state.research.push('r.hex', 'r.segment', 'r.splitter')
  for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
  g.state.upgrades['u.law.force'] = 2_000_000
  for (const f of R.familiars.all()) g.state.familiars[f.id] = false
  g.state.familiars['fam.queue'] = true
  const did = g.createDesign('synthetic stress source', fireStack(3))
  g.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', design: did, x: 0, y: 0 },
    { id: 'sink', type: 'condenser', x: 1, y: 0 }],
    links: [{ id: 'delivery', from: 'source', fromPort: 'fire', to: 'sink', toPort: 'in' }] })
  g.enqueueGoal({ kind: 'upgrade', id: 'u.ink', level: 800 })
  const seed = serialize(g.state), whole = new Game(deserialize(seed)), split = new Game(deserialize(seed))
  const started = performance.now()
  whole.tick(seconds, 0)
  for (let month = 0; month < 120; month++) split.tick(seconds / 120, 0)
  if (whole.state.upgrades['u.ink'] !== 800 || JSON.stringify(whole.state.upgrades) !== JSON.stringify(split.state.upgrades))
    throw new Error('Long-run queue clock mismatch')
  const rows = Object.keys(whole.state.res).map(currency => {
    const a = whole.state.res[currency], b = split.state.res[currency]
    if (!a.isFinite() || !b.isFinite() || a.lt(0) || b.lt(0)) throw new Error(`Invalid balance ${currency}`)
    const relative = a.sub(b).abs().div(a.max(1)).toNumber()
    if (relative > 1e-6) throw new Error(`Partition-dependent resource ${currency}: ${relative}`)
    return { currency, whole: a.toString(), split: b.toString(), relative }
  })
  if (whole.state.res.mana.log10().toNumber() < 1_000_000) throw new Error('Stress did not cross required magnitude')
  const saved = serialize(whole.state)
  if (serialize(deserialize(saved)) !== saved) throw new Error('Long-run save is not idempotent')
  whole.tick(0)
  if (serialize(whole.state) !== saved) throw new Error('Zero-time tick changed economic state')
  const report = { boundary: 'Synthetic numeric stress; injected permanent investment, no timing acceptance.',
    simulatedSeconds: seconds, simulatedYears: 10, partitions: 120, wallSeconds: (performance.now() - started) / 1000,
    queuedLevels: 800, resourceRows: rows, zeroTimeStable: true, saveIdempotent: true,
    sourceHashes: Object.fromEntries(['src/core/economy/game.ts', 'src/core/economy/cost.ts', 'src/core/graph/types.ts',
      'src/content/economy/nodes.ts', 'tools/audits/v3-long-stress.mjs'].map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])) }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ years: report.simulatedYears, queuedLevels: 800, mana: whole.state.res.mana.toString(), wall: report.wallSeconds }))
} finally { await server.close() }
