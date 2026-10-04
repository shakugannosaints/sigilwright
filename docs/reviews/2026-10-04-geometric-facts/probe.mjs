// Run from the repository root: node docs/reviews/2026-10-04-geometric-facts/probe.mjs
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
const files = ['src/core/geometry/contour.ts', ...['patterns', 'sub-contract', 'symmetry', 'symmetry-geometry', 'symmetry-policy'].map(n => `src/core/sigil/${n}.ts`),
  ...['chapter3', 'chapter6', 'cores', 'structure'].map(n => `src/content/rules/${n}.ts`), 'src/content/named/index.ts', 'src/content/named/curios.ts']
const versions = []
for (const baseline of [true, false]) {
  const old = new Map(baseline ? files.map(path => [`${process.cwd().replaceAll('\\', '/')}/${path}`, execFileSync('git', ['show', `c07c559:${path}`], { encoding: 'utf8' })]) : [])
  const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom',
    plugins: [{ name: 'read-only-baseline', enforce: 'pre', load: id => old.get(id.replaceAll('\\', '/')) }] })
  try {
    await server.ssrLoadModule('/src/content/index.ts')
    const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
    const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
    const { importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
    const rows = []
    for (const path of ['D:/downloads/很卡法阵.txt', 'D:/downloads/很卡法阵2.txt']) {
      const { doc } = importDesign(readFileSync(path, 'utf8').trim())
      const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
      g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate()
      g.ctx().capacity = 8; g.ctx().precision = .08
      const ruleTimes = []
      const saved = R.rules.all().map(rule => [rule, rule.evaluate])
      for (const [rule, evaluate] of saved) rule.evaluate = (...args) => { const t = performance.now(); const hits = evaluate(...args); ruleTimes.push({ rule: rule.id, ms: performance.now() - t, hits: hits.length }); return hits }
      const t = performance.now(), a = g.analyzeDoc(doc), ms = performance.now() - t
      for (const [rule, evaluate] of saved) rule.evaluate = evaluate
      const warm = performance.now(); g.analyzeDoc(doc)
      rows.push({ path, shapes: doc.shapes.length, active: a.shapesActive, ms, cachedMs: performance.now() - warm, P: a.total,
        polygonBases: a.cores.filter(c => c.core.kind === 'polygon').map(c => [c.core.id, c.core.rule, c.core.base]),
        rules: a.lines.map(l => ({ rule: l.rule, count: l.count, mul: l.mul, points: l.points.length })), ruleTimes })
    }
    versions.push({ version: baseline ? 'c07c559 geometry with current economy' : 'candidate geometry with current economy', rows })
  } finally { await server.close() }
}
writeFileSync('docs/reviews/2026-10-04-geometric-facts/results.json', JSON.stringify(versions, null, 2))
for (let i = 0; i < versions[0].rows.length; i++) {
  const a = versions[0].rows[i], b = versions[1].rows[i]
  console.log(JSON.stringify({ shapes: a.shapes, before: { P: a.P, ms: a.ms }, after: { P: b.P, ms: b.ms, cachedMs: b.cachedMs },
    sameBases: JSON.stringify(a.polygonBases) === JSON.stringify(b.polygonBases),
    changedRules: b.rules.filter(l => JSON.stringify(l) !== JSON.stringify(a.rules.find(k => k.rule === l.rule))) }, null, 2))
}
