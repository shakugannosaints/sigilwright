/** Current registered bills and prerequisite price audit; no simulation or grants.
 * node tools/audits/research-pricing.mjs [OUTPUT.json] [--check] */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const output = process.argv.slice(2).find(arg => !arg.startsWith('--'))
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { curveCost } = await server.ssrLoadModule('/src/core/economy/cost.ts')
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const g = new Game(), research = R.research.all().filter(r => !r.retired)
  const zh = JSON.parse(readFileSync('src/i18n/zh-CN.json', 'utf8'))
  const bill = (r, level = 0) => {
    if (!level) return g.researchCost(r.id)
    return Object.fromEntries(Object.keys(r.cost).map(currency => [currency, curveCost(r.costCurves[currency], level)]))
  }
  const textBill = cost => Object.fromEntries(Object.entries(cost).map(([currency, amount]) => [currency, amount.toString()]))
  const rows = research.map(r => {
    const costs = Array.from({ length: r.levels ?? 1 }, (_, level) => bill(r, level))
    const total = {}
    for (const cost of costs) for (const [currency, amount] of Object.entries(cost)) total[currency] = total[currency]?.add(amount) ?? amount
    return { id: r.id, name: zh[r.nameKey], chapter: r.tier ?? 1, levels: r.levels ?? 1,
      cost: textBill(costs[0]), last: textBill(costs.at(-1)), total: textBill(total),
      requires: r.requires, requiresLevels: r.requiresLevels, gateRule: r.gateRule,
      curves: r.costCurves }
  })
  const edges = [], unresolved = [], inversions = []
  for (const r of research) {
    const requirements = new Map([...r.requires, ...Object.keys(r.requiresLevels ?? {})].map(id => [id, 'explicit']))
    // A discovered research-only rule also implies its method purchase even
    // when the deepening card expresses this as gateRule rather than requires.
    if (r.gateRule) for (const parent of research)
      if (parent.unlocks.rules?.includes(r.gateRule) || R.rules.get(r.gateRule)?.research === parent.id)
        requirements.set(parent.id, 'method')
    for (const [id, kind] of requirements) {
      const parent = R.research.get(id)
      if (!parent || parent.retired) { unresolved.push({ id: r.id, parent: id }); continue }
      const childCost = bill(r), parentCost = bill(parent, Math.max(0, (r.requiresLevels?.[id] ?? 1) - 1))
      for (const [currency, child] of Object.entries(childCost)) {
        const predecessor = parentCost[currency]
        if (!predecessor?.gt(0) || !child.gt(0)) continue
        const row = { id: r.id, parent: id, kind, currency, cost: child.toString(), parentCost: predecessor.toString(),
          ratio: child.div(predecessor).toString() }
        edges.push(row)
        if (child.lt(predecessor.mul(1 - 1e-12))) inversions.push(row)
      }
    }
  }
  const stars = R.stars.all().map(s => ({ id: s.id, name: zh[s.nameKey], sky: s.sky ?? 'I',
    currency: g.starCurrency(s.id), cost: g.starCost(s.id).toString(), rebuildCost: s.rebuildCost?.toString(), requires: s.requires }))
  for (const s of R.stars.all()) for (const id of s.requires) {
    if (g.starCurrency(s.id) !== g.starCurrency(id)) continue
    const cost = g.starCost(s.id), parentCost = g.starCost(id)
    const row = { id: s.id, parent: id, kind: 'star', currency: g.starCurrency(s.id),
      cost: cost.toString(), parentCost: parentCost.toString(), ratio: cost.div(parentCost).toString() }
    edges.push(row)
    if (cost.lt(parentCost.mul(1 - 1e-12))) inversions.push(row)
  }
  const sources = ['src/content/economy/balance.ts', 'src/content/economy/pricing.ts', 'src/core/economy/cost.ts', 'src/core/economy/game.ts', 'src/core/economy/state.ts']
  const report = { source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), economyVersion: ECONOMY_VERSION,
    sourceSHA256: Object.fromEntries(sources.map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])),
    research: rows, stars, edges, unresolved, inversions }
  if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ economyVersion: ECONOMY_VERSION, research: rows.length, stars: stars.length,
    comparedCurrencyEdges: edges.length, unresolved, inversions }, null, 2))
  if (process.argv.includes('--check') && (unresolved.length || inversions.length)) process.exitCode = 1
} finally { await server.close() }
