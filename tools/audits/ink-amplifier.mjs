/** Static pricing reference on the recorded mature economy, never a player save
 * or an assertion that those investments can be recovered within this audit. */
import { createServer } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-10/ink-amplifier/results.json')
const reference = JSON.parse(readFileSync('docs/reviews/2026-10-10/graduation-unity/results.json', 'utf8')).rows.at(-1)
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-ink-amplifier/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc, ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { paintInterval, AMPLIFIER_INK_GAIN } = await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const { shapePaths } = await server.ssrLoadModule('/src/core/ink/paths.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { amplifierElementMultiplier } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const { INK_IDS } = await server.ssrLoadModule('/src/core/ink/types.ts')
  const { compressedInkFeed, INK_FEED_RATE, INK_IDLE_RATE } = await server.ssrLoadModule('/src/core/ink/production.ts')
  const g = new Game(), Decimal = g.state.res.mana.constructor
  executeTestCode(g, 'whosyourdaddy')
  g.state.upgrades = { ...reference.beforeUnity.upgrades }
  g.state.life.sealTotal = new Decimal(reference.beforeUnity.lifetimeSeals)
  g.invalidate()
  const initial = Object.fromEntries(Object.entries(g.produce).map(([id, rate]) => [id, rate.toString()]))
  for (const [id, expected] of Object.entries(reference.finalRates)) assert.ok(g.rate(id).div(expected).sub(1).abs().lt(1e-6), id)
  const ordinary = serialize(g.state)
  const triangle = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
  const loop = g.createDesign('参考回环', triangle)
  g.saveDesign(loop, addShape(triangle, 'sub', { did: +loop.slice(1), cx: 0, cy: 0, r: .3, rot: 0 }).doc)
  assert.ok(g.state.inkWorld)
  const inkWorld = g.state.inkWorld
  g.state = deserialize(ordinary); g.state.inkWorld = inkWorld; g.state.flags['ink.0'] = 1
  g.state.research.push('r.ink.foundation'); g.invalidate()
  const ampId = 'd' + g.state.flags['testing.production.amplifier'], original = g.state.designs[ampId].doc
  const baseAmp = g.productionShape(ampId)
  const length = s => shapePaths(s)[0]?.total ?? 0
  const totalLength = original.shapes.reduce((n, s) => n + length(s), 0)
  const paint = (amount, color) => ({ ...original, shapes: original.shapes.map(s => length(s) > 0
    ? paintInterval(s, 0, Math.min(1, amount * .1 / totalLength), { [color]: amount * length(s) / totalLength }) : s) })
  const cases = []
  for (const level of [0, 16]) for (const color of INK_IDS) for (const amount of [1, 10, 30, 100, 300]) {
    g.state.research = g.state.research.filter(id => id !== 'r.ink.power')
    if (level) g.state.research.push('r.ink.power')
    g.state.researchLv['r.ink.power'] = level
    const doc = paint(amount, color)
    const before = g.inkEditBill(original, doc)
    assert.ok(Math.abs(before[`ink.${color}`] - amount) < 1e-6)
    g.state.designs[ampId] = { ...g.state.designs[ampId], doc, rev: g.state.designs[ampId].rev + 1 }; g.invalidate()
    const a = g.productionShape(ampId), rates = g.produce
    assert.ok(a.economy.amplifierInk)
    assert.equal(a.quality, baseAmp.quality)
    assert.equal(a.m, baseAmp.m); assert.equal(a.T, baseAmp.T)
    const ratios = Object.fromEntries(Object.entries(initial).filter(([, n]) => new Decimal(n).gt(0)).map(([id, n]) => [id, rates[id].div(n).toNumber()]))
    cases.push({ level, color, amount, extraGain: a.economy.amplifierInk.gain,
      elementMultipliers: Object.fromEntries(ELEMENTS.map(e => [e, amplifierElementMultiplier(a, e)])),
      rates: Object.fromEntries(Object.entries(rates).map(([id, n]) => [id, n.toString()])), ratios,
      fireInkPerMinute: compressedInkFeed(rates.fire).mul(INK_FEED_RATE).add(INK_IDLE_RATE).mul(60).toNumber() })
    const reload = new Game(deserialize(serialize(g.state)))
    for (const e of ELEMENTS) assert.ok(reload.rate(e).div(g.rate(e)).sub(1).abs().lt(1e-9))
  }
  g.state.designs[ampId] = { ...g.state.designs[ampId], doc: original, rev: g.state.designs[ampId].rev + 1 }; g.invalidate()
  const bills = ['extraction', 'efficiency', 'power', 'production', 'similar', 'opposite'].map(id => {
    const levels = id === 'extraction' || id === 'power' ? 16 : id === 'efficiency' || id === 'production' ? 12 : 1
    return { id, first: Object.fromEntries(Object.entries(g.researchCostAt(`r.ink.${id}`, 0)).map(([k, n]) => [k, n.toString()])),
      last: Object.fromEntries(Object.entries(g.researchCostAt(`r.ink.${id}`, levels - 1)).map(([k, n]) => [k, n.toString()])) }
  })
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, JSON.stringify({ limitation: 'Mature all-ordinary-research investments reconstructed from the prior audit. Static previews with verified ink bills; not real purchases, a natural recovery playthrough or elapsed player time.',
    gainCoefficient: AMPLIFIER_INK_GAIN, initial, ampId, amplifierInstances: g.state.blueprint.nodes.filter(n => n.design === ampId).length,
    fullDepth: g.stats.get('amp.fullDepth'), totalLength, oneLayerMaxCoverage: totalLength / .4, cases, bills }, null, 2) + '\n')
  console.log(JSON.stringify({ cases: cases.length, reference100: cases.filter(c => c.amount === 100 && c.color === 'fire').map(c => ({ level: c.level, ratios: c.ratios, inkRate: c.fireInkPerMinute })) }))
} finally { await server.close() }
