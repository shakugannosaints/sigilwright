/** Formula and purchase-path audit; synthetic inputs, not fresh-save pacing. */
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { importSave } = await server.ssrLoadModule('/src/core/save/save.ts')
  const crownStars = R.stars.all().filter(x => x.sky === 'crown')
  const ringCosts = {
    outer: crownStars.filter(x => !x.id.startsWith('c2.')).reduce((n, x) => n + x.cost, 0),
    inner: crownStars.filter(x => x.id.startsWith('c2.')).reduce((n, x) => n + x.cost, 0),
  }
  const ascension = [34, 40, 50, 80, 81, 100, 250, 368, 804].map(exp => {
    const g = new Game()
    g.state.ward = 2
    g.state.stars = R.stars.all().filter(x => ['I', 'II'].includes(x.sky ?? 'I')).map(x => x.id)
    g.state.run.manaTotal = Decimal.pow(10, exp)
    g.invalidate()
    const gain = g.ascend().toString()
    const lit = g.lightAll('crown')
    return { manaExponent: exp, gain, crownsLeft: g.state.res.crown.toString(), starsLit: lit, innerLit: g.state.stars.filter(x => x.startsWith('c2.')).length, ward: g.state.ward, ascensions: g.state.life.ascensions }
  })
  const unity = [1200, 10000, 1e6, 1e9, 1e12].map(crowns => {
    const g = new Game()
    g.state.ward = 4
    g.state.life.crownTotal = new Decimal(crowns)
    g.invalidate()
    return { crownsInCycle: crowns, baseSeals: R.prestige.must('unity').gain(g.state, g.stats).toString() }
  })
  const rewriteCosts = R.upgrades.all().filter(u => u.group === 'rewrite').map(u => {
    const g = new Game()
    return { id: u.id, max: u.max, totalCost: Array.from({ length: u.max ?? 0 }, (_, L) => g.upgradeCost(u.id, L).toNumber()).reduce((n, x) => n + x, 0) }
  })
  const donor = new Game(importSave(readFileSync('D:/downloads/存档2.txt', 'utf8')))
  console.log(JSON.stringify({
    method: 'Synthetic valid late-tier-II gates; varying mana inputs, actual ascend and lightAll. Unity entries use the base layer formula without asserting the curve-design gate. Original save is inspected read-only.',
    ringCosts, ascension, unity, rewriteCosts,
    providedSave: { ward: donor.state.ward, ascensions: donor.state.life.ascensions, unities: donor.state.life.unities, crownsInCycle: donor.state.life.crownTotal.toString(), crowns: donor.state.res.crown.toString(), curveFactor: donor.crownCurveFactor(), nextAscension: donor.ascendGain().toString() },
  }, null, 2))
} finally { await server.close() }
