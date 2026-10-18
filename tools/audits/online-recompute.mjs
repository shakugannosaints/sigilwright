/** Diagnostic invalidation trace and real wire/cache replay. Not a frame benchmark. */
import { createServer } from 'vite'
import fs from 'node:fs'
import { createHash } from 'node:crypto'

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('Usage: node tools/audits/online-recompute.mjs <save.json> <output.json>')
const hash = value => createHash('sha256').update(value).digest('hex')
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' })
const realDate = Date.now; Date.now = () => 1700000000000
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { newSpeedrun } = await server.ssrLoadModule('/src/core/economy/speedrun.ts')
  const { OnlinePreparationEngine, unpackOnlinePreparation } = await server.ssrLoadModule('/src/ui/onlinePreparation.ts')
  const raw = fs.readFileSync(input, 'utf8'), modes = []
  for (const speedrun of [false, true]) {
    const results = []
    for (const preflight of [false, true]) {
    const g = new Game(deserialize(raw)), ticks = [], events = [], shapes = [], invalidations = []
    if (speedrun) g.state.speedrun = newSpeedrun()
    const engine = new OnlinePreparationEngine()
    let source = 'cold', rows = [], revision = -1, preparedKeys = new Set(), hits = 0
    const invalidate = g.invalidate.bind(g), keep = g.keepProductionShape.bind(g)
    g.invalidate = (...args) => {
      source = new Error().stack.split('\n').slice(2, 5).map(s => s.trim()).join(' / ')
      invalidations.push({ what: args[0] ?? 'stats', source })
      return invalidate(...args)
    }
    g.keepProductionShape = (id, key, shape) => {
      const seeded = preparedKeys.has(`${id}|${key}`)
      if (seeded) hits++
      shapes.push({ id, key: hash(key), keyBytes: key.length * 2, source, seeded })
      return keep(id, key, shape)
    }
    const emit = g.bus.emit.bind(g.bus)
    g.bus.emit = (type, payload) => { events.push({ type, payload }); return emit(type, payload) }
    for (let i = 0; i < 40; i++) {
      let preparationMs = 0
      if (preflight && revision !== g.revision) {
        const start = performance.now(); revision = g.revision
        const before = serialize(g.state)
        rows = unpackOnlinePreparation(engine.prepare({ id: i, raw: before, horizon: 1 }).wire)
        if (serialize(g.state) !== before) throw new Error('Preparation changed the live state')
        preparedKeys = new Set(rows.map(row => `${row.id}|${row.key}`))
        preparationMs = performance.now() - start
      }
      const start = performance.now(), beforeShapes = shapes.length, beforeHits = hits
      if (preflight) g.withPreparedProductionCaches(rows, () => g.tick(.1, .1)); else g.tick(.1, .1)
      ticks.push({ ms: performance.now() - start, preparationMs, rows: rows.length, stores: shapes.length - beforeShapes, seeded: hits - beforeHits })
    }
    results.push({ preflight, ticks, stateSHA256: hash(serialize(g.state)), eventsSHA256: hash(JSON.stringify(events)), shapes, invalidations })
    }
    const stateEqual = results[0].stateSHA256 === results[1].stateSHA256, eventsEqual = results[0].eventsSHA256 === results[1].eventsSHA256
    if (!stateEqual || !eventsEqual) throw new Error(`Economic replay diverged: speedrun=${speedrun}`)
    modes.push({ mode: speedrun ? 'speedrun' : 'normal', stateEqual, eventsEqual, results })
  }
  const result = { inputSHA256: hash(raw), timingNote: 'Sequential in-process diagnostic replay with invalidation tracing. Not a browser-frame or independent cold-process benchmark.', modes }
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(modes.map(mode => ({ mode: mode.mode, stateEqual: mode.stateEqual, eventsEqual: mode.eventsEqual,
    runs: mode.results.map(r => ({ preflight: r.preflight, first: r.ticks[0], warmMs: r.ticks.slice(1).reduce((n, t) => n + t.ms, 0), stores: r.shapes.length, sources: [...new Set(r.shapes.map(s => s.source))] })) }))))
} finally { Date.now = realDate; await server.close() }
