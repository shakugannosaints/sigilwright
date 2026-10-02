/** Controlled Chapter II comparison, not a simulation from a fresh save. Run: node tools/simulator/ch2-forge-audit.mjs */
import { createServer } from 'vite'
import Decimal from 'break_eternity.js'
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { BUILDERS } = await server.ssrLoadModule('/tools/simulator/sim.ts')
  const results = []
  for (const builder of ['C12', 'F1']) for (const interval of [1800, 180, 30, 5]) for (const buyFire of [false, true]) {
    const g = new Game(), s = g.state
    s.ward = 2
    s.stars = R.stars.all().filter(x => ['I', 'II'].includes(x.sky ?? 'I')).map(x => x.id)
    s.research = R.research.all().filter(x => (x.tier ?? 1) <= 2 && x.branch !== 'deepen').map(x => x.id)
    for (const r of R.rules.all()) if ((r.tier ?? 1) <= 2) s.rules[r.id] = 'mastered'
    s.upgrades = { 'f.fire': 10, 'f.cap': 12, 'f.k': 10 }
    s.flags.altar = 1
    for (const f of R.familiars.all()) s.familiars[f.id] = false
    g.invalidate()
    const id = g.createDesign(`fixed-${builder}`, BUILDERS.find(x => x.id === builder).build())
    const nodes = [{ id: 'con', type: 'condenser', x: 500, y: 0 }], links = []
    for (let i = 0; i < 3; i++) {
      nodes.push({ id: `gen${i}`, type: 'sigil', design: id, x: 0, y: i * 120 })
      links.push({ id: `link${i}`, from: `gen${i}`, fromPort: 'fire', to: 'con', toPort: 'in' })
    }
    g.setBlueprint({ nodes, links })
    let peak = s.run.manaTotal, firstAscend = null
    const samples = []
    for (let elapsed = 0; elapsed < 24 * 3600; elapsed += 5) {
      g.tick(5)
      for (const u of R.upgrades.all()) if (u.currency === 'mana' && u.visible(s)) g.buyUpgradeN(u.id, 100)
      if (s.run.manaTotal.gt(peak)) peak = s.run.manaTotal
      if (firstAscend === null && g.canAscend()) firstAscend = elapsed + 5
      if (s.run.time >= interval && g.canReforge()) {
        g.reforge()
        if (buyFire) g.buyUpgradeN('f.fire', 10000)
      }
      if ([1, 2, 4, 6, 8, 12, 24].includes((elapsed + 5) / 3600)) samples.push({
        hour: (elapsed + 5) / 3600, fire: s.upgrades['f.fire'],
        fireMultiplier: Decimal.pow(4, s.upgrades['f.fire']).toString(),
        peakRunMana: peak.toString(), dustTotal: s.life.stardustTotal.toString(), reforges: s.life.reforges,
      })
    }
    results.push({ builder, intervalSeconds: interval, buyFire, designP: g.analysisFor(id).total, firstAscendSeconds: firstAscend, samples })
  }
  console.log(JSON.stringify({
    setup: 'Controlled late Chapter II: full skies I/II, tier <=2 non-deepening research and mastered rules, initial star fire 10/capacity 12/resonance 10; fixed C12 or basic F1 triangle in 3 slots, no ascension or ward advance, 5-second ticks and greedy mana upgrades. No additional geometry, research, fusion nodes, or third-chapter bonuses.',
    results,
  }, null, 2))
} finally { await server.close() }
