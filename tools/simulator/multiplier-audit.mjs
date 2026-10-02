/** Read-only marginal-return audit. Fixed diagnostic inputs, not a progression simulation. */
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { StatSheet } = await server.ssrLoadModule('/src/core/stats/stats.ts')
  const { generatorRates } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { zeroFlow } = await server.ssrLoadModule('/src/core/graph/types.ts')
  const { default: Decimal } = await import('break_eternity.js')
  const defs = new Map(R.stats.all().map(s => [s.id, s]))
  const game = new Game()
  const pct = x => (x - 1) * 100
  const price = (u, L) => game.upgradeCost(u.id, L).toNumber()
  const up = (id, L, stat) => {
    const u = R.upgrades.must(id)
    const before = new StatSheet(defs, u.mods(L)).get(stat)
    const after = new StatSheet(defs, u.mods(L + 1)).get(stat)
    return { id, L, stat, currency: u.currency, nextPrice: price(u, L), before, after, gainPercent: pct(after / before), costPerOnePercent: price(u, L) / pct(after / before) }
  }
  const upgrades = [0, 10, 20, 30, 40, 60].map(L => up('u.ink', L, 'output.mul'))
  const sameManaComparison = [
    [up('u.ink', 30, 'output.mul'), up('u.ink2', 0, 'output.mul')],
    [up('u.ink', 40, 'output.mul'), up('u.ink2', 4, 'output.mul')],
    [up('u.ink', 60, 'output.mul'), up('u.ink2', 12, 'output.mul')],
  ].map(([ink, deep]) => ({ ink, deep, inkCostPerPercentDivDeep: ink.costPerOnePercent / deep.costPerOnePercent }))
  const resonance = [10, 100, 1000, 1e6].map(P => {
    const k = 1.5, delta = 0.05
    const rate = value => {
      const stats = new StatSheet(defs, [{ stat: 'k', op: 'add', value: value - 1, source: 'fixed-input' }])
      return generatorRates({ stats, k: stats.get('k'), unit: new Decimal(1), inv: 1,
        analysis: { kind: 'generator', output: { ...zeroFlow(), fire: P }, geometricFour: P } }).fire
    }
    return { P, k, delta, oldGainPercent: pct((10 * P) ** delta), currentGainPercent: pct(rate(k + delta) / rate(k)) }
  })
  const capacity = [8, 32, 60, 100].map(C => ({ C, delta: 1, overloadedEtaGainPercent: pct(((C + 1) / C) ** 2), underCapacityFixedDrawingGainPercent: 0 }))
  const amplifier = [50, 100, 200, 1000].map(input => {
    const m = 4, T = 100, nextT = T * R.upgrades.must('u.ampT').mods(1)[0].value
    const out = L => {
      const stats = new StatSheet(defs, R.upgrades.must('u.ampT').mods(L))
      const env = { stats, k: 1, unit: new Decimal(1), inv: 1, analysis: { kind: 'amplifier', m, T } }
      const solved = R.nodes.must('sigil').solve({ id: 'amp', type: 'sigil', x: 0, y: 0 }, { in: { ...zeroFlow(), fire: input } }, env)
      return solved.out.out.fire
    }
    return { input, m, T, nextT, gainPercent: pct(out(1) / out(0)) }
  })
  const compareFusion = starIds => {
    const stats = new StatSheet(defs, starIds.flatMap(id => R.stars.must(id).mods ?? []))
    const unit = new Decimal(Math.max(1, ...['fire', 'earth', 'water', 'wind', 'steam', 'magma', 'thunder', 'dust'].map(e => stats.get(`${e}.mul`))))
    const env = { stats, unit, inv: unit.recip().toNumber(), k: stats.get('k') }
    const input = { ...zeroFlow(), fire: 100 / unit.toNumber(), water: 100 / unit.toNumber() }
    const fusion = R.nodes.must('fusion').solve({ id: 'probe', type: 'fusion', cfg: { recipe: 0 }, x: 0, y: 0 }, { in: input }, env)
    const output = { ...zeroFlow(), steam: 100 }
    const generator = generatorRates({ ...env, analysis: { kind: 'generator', output, geometricFour: 0 } })
    return { stars: starIds, steamMultiplier: stats.get('steam.mul'), fusionSteam: fusion.out.out.steam * unit.toNumber(), geometricSteam: generator.steam * unit.toNumber() }
  }
  const fusionRoutes = [[], ['s2.fused'], ['s2.fused', 'c.fused'], ['s2.lens']].map(compareFusion)
  const curio = R.stars.must('c2.start')
  const startDust = curio.mods.find(m => m.stat === 'start.stardust').value
  const fire = R.upgrades.must('f.fire')
  let forgeLevels = 0, dustLeft = startDust
  while (dustLeft >= price(fire, forgeLevels)) dustLeft -= price(fire, forgeLevels++)
  const result = {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    method: 'Actual registered upgrade/star/node definitions; isolated static inputs; no save edited, no resource/unlock injection into a progression run.',
    upgrades, sameManaComparison, resonance, capacity, amplifier, fusionRoutes,
    startDust: { star: curio.id, crownPrice: curio.cost, grantedDust: startDust, initialFireLevelsAffordable: forgeLevels, fireMultiplier: new StatSheet(defs, fire.mods(forgeLevels)).get('output.mul'), dustLeft },
    limitations: ['Marginal capacity examples hold geometry fixed and assume overload; they exclude the value of new constructions.', 'Costs in different currencies are not directly comparable.', 'Global progression and optimum reset strategy are not inferred from isolated percentage gains.'],
  }
  const json = JSON.stringify(result, null, 2)
  if (process.argv[2]) writeFileSync(process.argv[2], json)
  console.log(json)
} finally { await server.close() }
