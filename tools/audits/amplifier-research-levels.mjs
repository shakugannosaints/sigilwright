/** Recheck the frozen endgame finalists after grading research; no new search.
 * node tools/audits/amplifier-research-levels.mjs [OUTPUT.json] */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { endgameProfile } from './amplifier-endgame-profile.mjs'

const root = process.cwd()
const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-20/amplifier-research/validation.json')
const priorPath = 'docs/reviews/2026-10-20/amplifier-endgame/search.json'
const priorText = readFileSync(priorPath, 'utf8'), prior = JSON.parse(priorText)
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/amplifier-research/vite',
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { game, context, summary } = await endgameProfile(server, root)
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { settleEconomy } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { zeroFlow, layeredFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const D = game.state.res.mana.constructor
  const type = R.nodes.must('sigil'), node = { id: 'comparison', type: 'sigil', x: 0, y: 0 }
  const units = game.flowUnit(), env = { stats: game.stats, k: game.stats.get('k'), ...units }
  const research = R.research.all().filter(r => r.discoverFirstLevel && r.id.startsWith('r.amp.'))
  const prices = research.map(r => {
    const quote = new Game(), bills = []
    for (let level = 0; level < r.levels; level++) {
      quote.state.research = level ? [r.id] : []
      quote.state.researchLv[r.id] = level
      bills.push({ level: level + 1, strength: (level + 1) / r.levels,
        cost: Object.fromEntries(Object.entries(quote.researchCost(r.id)).map(([currency, amount]) => [currency, amount.toString()])) })
    }
    return { id: r.id, levels: r.levels, requires: r.requires, bills }
  })
  let maxGeometryError = 0, maxOutputError = 0, nativeOutputs = 0
  const candidates = []
  for (const c of prior.finalists) {
    const a = analyze(c.doc, context, { namedFilter: () => false })
    const economy = settleEconomy(a, context, undefined, true, undefined, c.doc).economy
    for (const key of ['load', 'm', 'T']) {
      const error = Math.abs(a[key] - c[key]) / Math.max(1, Math.abs(c[key]))
      maxGeometryError = Math.max(maxGeometryError, error)
      assert.ok(error < 1e-10, `${c.id} ${key} changed at full research: ${error}`)
    }
    const outputs = {}
    for (const objective of prior.objectives) {
      const p = prior.profile.inputs[objective], input = new D(p.raw)
      const flow = layeredFlow(new Map([[p.depth, { ...zeroFlow(), fire: input.div(units.unit) }]]))
      const result = type.solve(node, { in: flow }, { ...env, analysis: { ...a, economy } })
      const actual = units.unit.mul(result.out.out.fire), expected = c.runtime[objective].output
      const error = Math.abs(actual.div(expected).toNumber() - 1)
      maxOutputError = Math.max(maxOutputError, error); nativeOutputs++
      assert.ok(error < 1e-10, `${c.id}/${objective} output changed: ${error}`)
      outputs[objective] = actual.toString()
    }
    candidates.push({ id: c.id, load: a.load, m: a.m, T: a.T, outputs })
  }
  const report = {
    basis: 'Frozen 51 endgame finalists at all five research levels maxed. Same paid checkpoint, bounded upgrades, paint, inputs and chain positions as the original search. No geometry resampling or campaign playtime claim.',
    priorPath, priorSha256: createHash('sha256').update(priorText).digest('hex'),
    profile: { sourceSha256: summary.sourceSha256, capacity: summary.capacity, stats: summary.stats,
      structureLevels: Object.fromEntries(research.map(r => [r.id, summary.researchLevels[r.id]])) },
    prices, nativeOutputs, maxGeometryError, maxOutputError, candidates,
  }
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ output, candidates: candidates.length, nativeOutputs, maxGeometryError, maxOutputError }))
} finally {
  await server.close()
}
