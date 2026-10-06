/** Static throughput probes on the newly paid campaign checkpoints.
 * node docs/reviews/2026-10-06/economy-v11-campaign/throughput.mjs
 * Adds one unfunded u.ampT level only to isolated copies to measure its effect.
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const out = dirname(fileURLToPath(import.meta.url)), rows = []
const read = path => JSON.parse(gunzipSync(readFileSync(path)).toString())
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { 'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'), fflate: fileURLToPath(import.meta.resolve('fflate')) } },
  server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const Decimal = (await server.ssrLoadModule('break_eternity.js')).default
  for (const name of ['ordinary', 'skilled', 'dense']) {
    const trajectory = read(join(out, name, 'result.json.gz'))
    for (const checkpoint of ['just-sub', 'chapter3-end', 'first-unity-funding', 'ward5', 'ward6', 'work6']) {
      const bytes = gunzipSync(readFileSync(join(out, name, `${checkpoint}.txt.gz`)))
      for (const currency of ['mana', 'aether']) {
        const g = new Game(deserialize(bytes.toString())), s = g.state
        const sources = trajectory.events.filter(e => e.kind === 'drawing-change' && e.t <= s.life.playTime && Object.values(e.sources).every(id => id in s.designs)).at(-1).sources
        const amp = s.blueprint.nodes.find(n => n.design && g.productionShape(n.design)?.kind === 'amplifier').design
        const source = sources[currency === 'aether' ? 'aether' : 'fire'], slots = g.slotsMax()
        let best
        for (let count = 1; count <= slots; count++) {
          const nodes = [], links = [], active = []
          const add = (id, type, design) => { nodes.push({ id, type, ...(design ? { design, cfg: { combined: 1 } } : {}), x: 0, y: 0 }); if (design) active.push(id) }
          const wire = (a, b) => links.push({ id: `l${links.length}`, from: a, fromPort: 'out', to: b, toPort: 'in' })
          for (let i = 0; i < count; i++) add(`s${i}`, 'sigil', source)
          let tail = 's0'
          if (count > 1) { add('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
          for (let i = 0; i < Math.min(slots - count, Math.floor(g.stats.get('amp.chain'))); i++) { add(`a${i}`, 'sigil', amp); wire(tail, `a${i}`); tail = `a${i}` }
          if (currency === 'mana') { add('sink', 'condenser'); wire(tail, 'sink') }
          g.setBlueprint({ nodes, links }); g.setLey({ pos: Object.fromEntries(active.map((id, i) => [id, { x: (i % 3 - 1) * .6, y: 0 }])), lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] })
          const rate = g.rate(currency)
          if (!best || rate.gt(best.rate)) best = { rate, count, blueprint: s.blueprint, ley: s.ley }
        }
        g.setBlueprint(best.blueprint); g.setLey(best.ley)
        const stages = s.blueprint.nodes.filter(n => n.design === amp).map(n => {
          const info = g.flow.nodes.get(n.id).info
          return { id: n.id, depth: info.chainDepth, inputOverFixedCapacity: new Decimal(info.in).div(info.T).toString(), effectiveMultiplier: String(info.effectiveM) }
        })
        const level = s.upgrades['u.ampT'] ?? 0, follow = g.stats.get('amp.follow')
        s.upgrades['u.ampT'] = level + 1; g.invalidate()
        rows.push({ name, checkpoint, currency, level, follow, generators: best.count, rate: best.rate.toString(), stages, nextLevelGain: g.rate(currency).div(best.rate).toString() })
      }
    }
  }
  writeFileSync(join(out, 'throughput.json'), JSON.stringify({ scope: 'Static copies of newly paid checkpoints. Actual saved drawings; only source/amplifier slot allocation searched. One extra throughput level is an unfunded effect probe, not campaign progression. Fixed capacity excludes follow capacity; mixed channels share one fixed budget.', rows }, null, 2) + '\n')
  console.log(JSON.stringify(rows.map(({ name, checkpoint, currency, level, nextLevelGain }) => ({ name, checkpoint, currency, level, nextLevelGain }))))
} finally { await server.close() }
