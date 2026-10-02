/** Read-only constellation reward audit: fixed inputs, actual stats and reset formula. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import Decimal from 'break_eternity.js'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { StatSheet } = await server.ssrLoadModule('/src/core/stats/stats.ts')
  const { generatorRates } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const zh = JSON.parse(readFileSync('src/i18n/zh-CN.json', 'utf8'))
  const rank = { I: 1, II: 2, III: 3, IV: 4, V: 5 }
  const stars = R.stars.all().map(s => ({ id: s.id, name: zh[s.nameKey], description: zh[s.descKey], sky: s.sky ?? 'I',
    tier: s.sky === 'crown' ? s.tier ?? 2 : rank[s.sky ?? 'I'], currency: s.sky === 'crown' ? 'crown' : 'stardust',
    cost: s.cost, requires: s.requires, grants: s.grants ?? [], mods: (s.mods ?? []).map(({ stat, op, value }) => ({ stat, op, value })) }))
  const groups = {}
  // Compare like-for-like numeric effects. Additional grants/other stats remain in the raw inventory.
  for (const s of stars) if (!s.grants.length && s.mods.length === 1) {
    const m = s.mods[0], key = `${s.currency}:${m.stat}:${m.op}`
    ;(groups[key] ??= []).push(s)
  }
  const inversions = [], equalRewards = []
  for (const [key, rows] of Object.entries(groups)) {
    rows.sort((a,b) => a.tier - b.tier || a.cost - b.cost)
    for (const higher of rows) for (const lower of rows) {
      if (higher.tier <= lower.tier) continue
      const h = higher.mods[0], l = lower.mods[0]
      const strength = h.stat === 'precision' ? l.value - h.value : h.value - l.value
      const pair = { key, lower, higher }
      if (strength < 0) inversions.push(pair)
      else if (strength === 0 && higher.cost > lower.cost) equalRewards.push(pair)
    }
  }
  const dustIds = ['s.echo', 's2.dust', 's3.dust', 's4.dust', 's5.dust']
  const resetProbe = ids => {
    const g = new Game()
    g.state.ward = 5; g.state.stars = ids
    g.state.run.manaTotal = new Decimal(1e12); g.invalidate()
    return { ids, multiplier: g.stats.get('stardust.mul'),
      stardust: R.prestige.must('reforge').gain(g.state, g.stats).toNumber() }
  }
  const dust = dustIds.map(id => ({ ...stars.find(s => s.id === id), ...resetProbe([id]) }))
  const defs = new Map(R.stats.all().map(s => [s.id, s]))
  const kRate = ids => {
    const stats = new StatSheet(defs, [{ stat: 'k', op: 'add', value: .5, source: 'fixed-context' },
      ...ids.flatMap(id => R.stars.must(id).mods ?? [])])
    return generatorRates({ stats, k: stats.get('k'), unit: new Decimal(1), inv: 1,
      analysis: { kind: 'generator', output: { ...zeroFlow(), fire: 1000 }, geometricFour: 1000 } }).fire
  }
  const resonance = ['s.k2', 's2.k2', 's3.k2', 's4.k1', 's5.k'].map(id => ({
    id, increment: R.stars.must(id).mods.find(m => m.stat === 'k').value,
    actualFixedProductionGainPercent: 100 * (kRate([id]) / kRate([]) - 1) }))
  const precision = [[], ['s.fine'], ['s2.fine'], ['s.fine', 's2.fine']].map(ids => ({ ids,
    floor: new StatSheet(defs, ids.flatMap(id => R.stars.must(id).mods ?? [])).get('precision') }))
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    method: 'Actual registered star modifiers and reforge gain at fixed run mana 1e12. No prerequisite buying or natural progression; price currencies separated. Partial inverse comparisons do not automatically imply dominance.',
    stars, inversions, equalRewards, dust, stackedDust: resetProbe(dustIds), resonance, precision,
    scope: 'Same-effect numeric stars across constellations I-V and outer/inner crown rings; special unlocks and different geometry conditions are not ranked as equivalent rewards.' }
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ stars: stars.length, dust: dust.map(({ name, sky, cost, multiplier, stardust }) => ({ name, sky, cost, multiplier, stardust })),
    inversions: inversions.map(({ lower, higher }) => ({ lower: lower.name, lowerValue: lower.mods[0].value, lowerCost: lower.cost,
      higher: higher.name, higherValue: higher.mods[0].value, higherCost: higher.cost })), stackedDust: result.stackedDust }, null, 2))
} finally { await server.close() }
