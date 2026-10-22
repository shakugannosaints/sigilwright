import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const out = path.resolve('docs/reviews/2026-10-23/ley-integration')
const server = await createServer({ server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error' })
let seed = 129730
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { SPELLCRAFT_EXAMPLES } = await server.ssrLoadModule('/src/content/ley/spellcraft-examples.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const scenarios = [], started = Date.now()
  const g = new Game(); g.state.ward = 5
  g.state.research.push('r.ley', 'r.ley2', 'r.ley.tangent', 'r.ley.orbit', 'r.ley.junction')
  g.invalidate()
  const base = g.leyCtx(), max = { ...base, tune: (key, fallback) => fallback + ({ 'ley.line': .5, 'ley.cross': .5, 'ley.ratio': 1 }[key] ?? 0),
    spellcraft: { ...base.spellcraft, strength: 1.35, familyStrength: { tangent: 1.15, orbit: 1.15, junction: 1.25 }, strokeValue: 4.2, crossingValue: 3 } }
  let comparisons = 0
  const score = (points, lines, ctx) => { comparisons++; const a = analyzeLey(points, lines, ctx, R.leyRules.all(), R.leyNamed.all()); return { ...a, output: points.reduce((sum, p) => sum + a.mul[p.id], 0) / points.length } }
  const candidates = points => points.flatMap((a, i) => points.slice(i + 1).map((b, j) => ({ id: `l${i}-${i + j + 1}`, a, b })))
  function greedy(points, count, ctx) {
    const pool = candidates(points), lines = []
    let result = score(points, lines, ctx)
    for (let i = 0; i < count; i++) {
      let best
      for (const line of pool) if (!lines.includes(line)) {
        const analysis = score(points, [...lines, line], ctx)
        if (!best || analysis.output > best.analysis.output) best = { line, analysis }
      }
      if (!best) break
      lines.push(best.line); result = best.analysis
    }
    // Match the drawing budget even where all available incidences are exhausted.
    while (lines.length < count) lines.push({ id: `extra${lines.length}`, a: { x: -.8, y: -.9 + lines.length * .01 }, b: { x: .7, y: -.9 + lines.length * .01 } })
    return { points, lines, mean: result.mean, output: result.output }
  }
  for (const [stage, context] of [['entry', base], ['developed', max]]) for (const example of SPELLCRAFT_EXAMPLES) {
    const count = example.strokes.length, n = example.points.length, ctx = { ...context, maxLines: count, namedActive: () => true }
    const crafted = score(example.points, example.strokes, ctx)
    const baseline = score(example.points, example.strokes, { ...ctx, spellcraft: undefined })
    const ring = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, x: .7 * Math.cos(i * 2 * Math.PI / n), y: .7 * Math.sin(i * 2 * Math.PI / n), gen: true }))
    const plain = greedy(ring, count, ctx)
    let winner = plain
    // Disclosed, seeded finite search: dense grids, rings and jittered clouds at several scales.
    for (let trial = 0; trial < 96; trial++) {
      const scale = [.025, .06, .12, .25, .5, .8][trial % 6], side = Math.ceil(Math.sqrt(n)), mode = Math.floor(trial / 6) % 3
      const points = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, gen: true,
        x: scale * (mode === 0 ? (i % side - (side - 1) / 2) / side : mode === 1 ? Math.cos(i * 2 * Math.PI / n) : random() - .5),
        y: scale * (mode === 0 ? (Math.floor(i / side) - (side - 1) / 2) / side : mode === 1 ? Math.sin(i * 2 * Math.PI / n) : random() - .5) }))
      const candidate = greedy(points, count, ctx)
      if (candidate.output > winner.output) winner = candidate
    }
    const legacyCtx = { ...ctx, spellcraft: undefined }
    assert.equal(score(winner.points, winner.lines, legacyCtx).mean, winner.mean, 'legacy baseline changes after new research')
    for (const bonus of Object.values(crafted.spellcraft.bonus)) assert(bonus <= (1 + count * ctx.spellcraft.strokeValue + ctx.spellcraft.crossingValue) * 2.5 + 1e-8)
    scenarios.push({ stage, example: example.id, nodes: n, strokes: count, craftedMean: crafted.mean, withoutNewReward: baseline.mean,
      plainMean: plain.mean, bestStraightMean: winner.mean, ratioToStraight: crafted.mean / winner.mean,
      craftedOutput: crafted.output, straightOutput: winner.output, outputRatio: crafted.output / winner.output, straightWinner: winner,
      steps: Array.from({ length: count + 1 }, (_, i) => score(example.points, example.strokes.slice(0, i), ctx).mean) })
    console.log(stage, example.id, JSON.stringify({ crafted: crafted.mean, straight: winner.mean, ratio: crafted.mean / winner.mean, outputRatio: crafted.output / winner.output }))
  }
  // Production node execution uses the real generator and the actual ley context.
  g.state.upgrades['u.slots'] = 10; g.invalidate()
  const design = g.createDesign('Ley integration probe', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
  const e = SPELLCRAFT_EXAMPLES[3]
  g.setBlueprint({ nodes: e.points.map(p => ({ id: p.id, type: 'sigil', design, x: 0, y: 0 })), links: [] })
  g.setLey({ pos: Object.fromEntries(e.points.map(p => [p.id, { x: p.x, y: p.y }])), lines: e.strokes })
  const ley = g.ley(), native = g.state.blueprint.nodes.map(n => ({ id: n.id, ley: g.nodeEnv(n).ley }))
  for (const n of native) assert.equal(n.ley, ley.mul[n.id])
  const result = { seed: 129730, comparisons, elapsedMs: Date.now() - started, trialsPerCase: 96, scope: 'Fixed array counts and equal stroke budgets; seeded straight-line candidates, not a global optimum or human aesthetic study.', scenarios, native }
  await fs.mkdir(out, { recursive: true }); await fs.writeFile(path.join(out, 'balance.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ comparisons, elapsedMs: result.elapsedMs, native: native.length }))
} finally { await server.close() }
