/** Read-only recommendation benchmarks and native copy verification. No browser/audio.
 * node tools/audits/recommendation-capacity.mjs OUTPUT.json
 */
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import path from 'node:path'
import { createServer } from 'vite'

const output = path.resolve(process.argv[2] ?? 'F:/temp/codex/sigilwright-recommendation-capacity-20261026/after.json')
const server = await createServer({ logLevel: 'error', cacheDir: 'F:/temp/codex/sigilwright-recommendation-capacity-vite', optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { finishSteps } = await server.ssrLoadModule('/src/core/steps.ts')
  const { generatorRates, amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const engine = await server.ssrLoadModule('/src/ui/codex/recommendationEngine.ts')
  // Synthetic capability checkpoints isolate load fitting from campaign purchasing.
  const phase = (ward, capacity) => {
    const g = new Game(); g.state.ward = ward
    g.state.research = R.research.all().filter(r => !r.disabled && !r.retired && (r.tier ?? 1) <= ward).map(r => r.id)
    for (const r of R.rules.all()) if ((r.tier ?? 1) <= ward) g.state.rules[r.id] = 'mastered'
    g.invalidate()
    g.state.upgrades['u.capacity'] = (g.state.upgrades['u.capacity'] ?? 0) + Math.max(0, capacity - g.ctx().capacity)
    g.invalidate()
    return g
  }
  const graduated = new Game(deserialize(gunzipSync(await readFile(new URL('../../docs/reviews/2026-10-20/amplifier-campaign/data/ordinary-graduated.txt.gz', import.meta.url))).toString()))
  const fixtures = [
    ['new-fire', new Game(), { kind: 'generator', elements: ['fire'] }],
    ['capacity24-fire', phase(1, 24), { kind: 'generator', elements: ['fire'] }],
    ['ward3-fire-water', phase(3, 80), { kind: 'generator', elements: ['fire', 'water'] }],
    ['ward6-magma', phase(6, 160), { kind: 'generator', elements: ['magma'] }],
    ['graduated-fire', graduated, { kind: 'generator', elements: ['fire'] }],
    ['graduated-fire-water', graduated, { kind: 'generator', elements: ['fire', 'water'] }],
    ['graduated-amplifier', graduated, { kind: 'amplifier' }],
    ['capacity240-amplifier', phase(6, 240), { kind: 'amplifier' }],
    ['ward6-wind', phase(6, 160), { kind: 'generator', elements: ['wind'] }],
    ['ward6-all-base', phase(6, 160), { kind: 'generator', elements: ['fire', 'earth', 'water', 'wind', 'aether'] }],
  ]
  const rows = []
  for (const [name, g, target] of fixtures) {
    g.ctx()
    const before = serialize(g.state), result = finishSteps(engine.recommendSigils(g, target))
    assert.equal(serialize(g.state), before, `${name}: read-only search`)
    assert.ok(result.candidates.length, `${name}: usable results`)
    assert.ok(result.tested <= engine.RECOMMENDATION_LIMIT)
    for (const [i, candidate] of result.candidates.entries()) {
      const copy = engine.recommendationGame(engine.recommendationSnapshot(g))
      const id = engine.copyRecommendation(copy, result, i, name), native = copy.productionShape(id)
      assert.ok(native, `${name}: ordinary editable copy`)
      const geometry = copy.peekGeometryAnalysis(id)
      assert.equal(geometry.features.active.length, candidate.doc.shapes.length)
      assert.equal(geometry.load, candidate.load)
      assert.equal(geometry.capacity, candidate.capacity)
      assert.equal(geometry.eta, candidate.efficiency)
      const env = { stats: copy.stats, k: copy.stats.get('k'), analysis: native, ...copy.flowUnit() }
      if (target.kind === 'generator') {
        const flow = generatorRates(env)
        for (const e of target.elements) assert.ok(copy.produceUnit(e).mul(flow[e]).eq(candidate.rates[e]))
      } else {
        assert.equal(native.m, candidate.m)
        assert.ok(amplifierCapacity(env).eq(candidate.throughput))
      }
    }
    const row = { name, target, capacity: g.ctx().capacity, tested: result.tested, elapsedMs: result.elapsedMs, unchanged: true, nativeCopiesMatch: true,
      candidates: result.candidates.map(c => ({ load: c.load, capacity: c.capacity, utilization: c.load / c.capacity, efficiency: c.efficiency,
        shapes: c.doc.shapes.length, rates: c.rates, m: c.m, throughput: c.throughput, score: c.score, family: c.family })) }
    rows.push(row)
    console.log(JSON.stringify(row))
  }
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, JSON.stringify(rows, null, 2) + '\n')
} finally { await server.close() }
