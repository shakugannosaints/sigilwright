/** Reproduce long waits and purchases with the searched, paid-stage builds.
 * node tools/audits/amplifier-stage-payments.mjs RUN_ROOT
 * Both sides retain the same investments, wallet, prices and unlocked research.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const root = resolve(process.argv[2]), out = join(root, 'payments')
mkdirSync(out, { recursive: true })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
// Cold game modules, full paint details and no simulation transform plugins.
const server = await createServer({ root: process.cwd(), configFile: false, cacheDir: join(out, '.vite'),
  optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: {
    'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'),
    fflate: fileURLToPath(import.meta.resolve('fflate')),
  } }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom',
})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { albumCommission, albumCheck, enshrine } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const read = path => {
    const bytes = readFileSync(path)
    return new Game(deserialize((path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString()))
  }
  const capture = JSON.parse(readFileSync(join(root, 'capture', 'result.json')))
  assert.equal(capture.completed, true)
  const selected = folder => {
    let directory = folder, result = JSON.parse(readFileSync(join(folder, 'result.json')))
    assert.equal(result.completed, true); assert.equal(result.quick, false)
    for (const refinement of ['dense', 'harmony']) {
      const path = join(folder, refinement, 'result.json')
      if (!existsSync(path)) continue
      const next = JSON.parse(readFileSync(path))
      assert.equal(next.completed, true)
      assert.equal(next.inputResultSHA256, sha(readFileSync(join(directory, 'result.json'))))
      for (const [currency, hash] of Object.entries(next.checkpoints))
        assert.equal(hash, sha(readFileSync(join(directory, `${currency}.txt.gz`))))
      directory = join(folder, refinement); result = next
    }
    return { directory, result }
  }
  const checkRate = (g, expected) => {
    const actual = g.rate(expected.currency), value = new actual.constructor(expected.rate)
    const error = actual.sub(value).abs().div(actual.max(value).max(1)).toNumber()
    assert.ok(error < 1e-8, `Cold native output changed: ${expected.currency}/${error}`)
    return { currency: expected.currency, expected: expected.rate, actual: actual.toString(), error }
  }
  const stageChecks = []
  for (let ward = 1; ward <= 5; ward++) {
    const { directory, result } = selected(join(root, 'stages', `chapter${ward}`))
    for (const [currency, row] of Object.entries(result.comparisons)) {
      const g = read(join(directory, `${currency}.txt.gz`))
      assert.equal(g.state.ward, ward)
      stageChecks.push({ ward, ...checkRate(g, row.winner) })
    }
  }
  const rows = []
  for (const id of ['r.sub.depth2', 'r.sub.depth3', 'r.sub.full', 'r.amp.14', 'r.amp.eff.5', 'work.3', 'work.5']) {
    const folder = join(root, 'funding', id)
    const search = JSON.parse(readFileSync(join(folder, 'result.json')))
    assert.equal(search.completed, true); assert.equal(search.quick, false)
    const checkpoint = capture.events.find(e => e.kind === 'funding-entry' && e.label === id)
    assert.ok(checkpoint)
    assert.equal(sha(readFileSync(checkpoint.file)), checkpoint.sha256)
    assert.equal(search.inputSHA256, checkpoint.sha256)
    const currency = checkpoint.currency
    const { directory, result: refinedResult } = selected(folder), refined = directory !== folder
    const original = read(checkpoint.file), optimized = read(join(directory, `${currency}.txt.gz`))
    const paidState = g => JSON.stringify({
      ward: g.state.ward, res: g.state.res, research: g.state.research, levels: g.state.researchLv,
      upgrades: g.state.upgrades, stars: g.state.stars, prestige: g.state.prestige, time: g.state.life.playTime,
    })
    assert.equal(paidState(original), paidState(optimized), `Paid state changed: ${id}`)
    const result = { id, ward: original.state.ward, currency, inputSHA256: checkpoint.sha256, refined,
      nativeCheck: checkRate(optimized, refinedResult.comparisons[currency].winner), variants: {} }
    for (const [name, g] of [['original', original], ['extreme', optimized]]) {
      const s = g.state, D = s.res.mana.constructor, slot = id.startsWith('work.') ? Number(id.slice(5)) : null
      assert.ok(Object.values(s.familiars).every(v => !v) && !s.automation.supply, 'Paid replay requires explicit control')
      const cost = slot === null ? g.researchCost(id) : albumCommission(g, slot)
      if (slot === null) assert.ok(g.researchReady(id), `Research is not ready: ${id}`)
      const beforeFunding = { ...s.res }
      const rates = Object.fromEntries(Object.keys(cost).map(c => [c, g.rate(c)]))
      let seconds = 0
      for (const [c, value] of Object.entries(cost)) {
        const gap = new D(value).sub(s.res[c]).max(0)
        if (gap.gt(0)) { assert.ok(rates[c].gt(0)); seconds = Math.max(seconds, gap.div(rates[c]).toNumber()) }
      }
      assert.ok(Number.isFinite(seconds))
      const advanced = seconds > 0 ? Math.max(.5, seconds * (1 + 1e-9)) : 0
      if (advanced) g.tick(advanced)
      assert.ok(g.canAfford(cost), `Native funding did not reach bill: ${id}/${name}`)
      const beforePayment = { ...s.res }
      let design
      if (slot !== null) {
        design = s.designOrder.find(did => albumCheck(g, did, slot, 3)?.geometryOk)
        assert.ok(design, `Missing earned commission drawing: ${slot}`)
      }
      assert.ok(slot === null ? g.research(id) : enshrine(g, design, slot, 3), `Native purchase failed: ${id}/${name}`)
      for (const [c, value] of Object.entries(cost)) assert.ok(beforePayment[c].sub(value).eq(s.res[c]), `Payment mismatch: ${id}/${name}/${c}`)
      result.variants[name] = { cost, rates, beforeFunding, beforePayment, afterPayment: { ...s.res },
        seconds, advanced, design, endingTime: s.life.playTime }
      if (name === 'extreme') writeFileSync(join(out, `${id}-paid.txt.gz`), gzipSync(serialize(s)))
    }
    assert.deepEqual(result.variants.original.cost, result.variants.extreme.cost, `Bill changed between builds: ${id}`)
    result.speedup = result.variants.original.advanced / Math.max(1e-12, result.variants.extreme.advanced)
    result.rateSpeedup = result.variants.extreme.rates[currency].div(result.variants.original.rates[currency]).toNumber()
    rows.push(result)
    console.log(JSON.stringify({ id, oldMinutes: result.variants.original.seconds / 60,
      extremeMinutes: result.variants.extreme.advanced / 60, speedup: result.speedup }))
  }
  writeFileSync(join(out, 'result.json'), JSON.stringify({
    completed: true, rows, stageChecks,
    verification: 'Cold native Vite modules with no simulation transforms, full paint details, actual tick and research/commission payment.',
    boundary: 'Same paid checkpoint, actual native tick and purchase. No new investment or resource grants. Funding advance uses a 0.5 second minimum step. This compares the final funding segment, not preceding support investments or a whole campaign.',
  }, null, 2) + '\n')
} finally { await server.close() }
