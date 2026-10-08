/** Read-only e64 incidence comparison; run from either checkout for a baseline. */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const input = process.argv[2] ?? 'tests/fixtures/e64-incidence-code.txt'
const code = readFileSync(input, 'utf8').trim()
const v = await createServer({ configFile: false, logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await v.ssrLoadModule('/src/content/index.ts')
  const { importDesignPackage } = await v.ssrLoadModule('/src/core/save/designPackage.ts')
  const { analyze, defaultContext } = await v.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { concurrences, yantraOf } = await v.ssrLoadModule('/src/content/rules/chapter6.ts')
  const { yantraDoc } = await v.ssrLoadModule('/src/content/testing/yantra.ts')
  const { EconomicSigils } = await v.ssrLoadModule('/src/core/sigil/economy.ts')
  const bundle = importDesignPackage(code), doc = bundle.designs.find(d => d.id === bundle.roots[0]).doc
  const ctx = defaultContext({ wardTier: 6, precision: .0001, capacity: 10000, symCap: 120, junctionCap: 1000 })
  const a = analyze(doc, ctx), sample = analyze(yantraDoc(), ctx)
  const docs = Object.fromEntries(bundle.designs.map(d => [`d${d.id}`, { doc: d.doc }]))
  const tree = new EconomicSigils(docs, ctx, 9, true).inspect(`d${bundle.roots[0]}`)
  const line = l => ({ rule: l.rule, count: l.count, value: l.value, points: l.points?.length ?? 0 })
  const sources = ['src/core/sigil/features.ts', 'src/core/geometry/entities.ts', 'src/core/geometry/intersect.ts', 'src/core/geometry/straight.ts', 'src/core/economy/game.ts']
  console.log(JSON.stringify({ revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceHashes: Object.fromEntries(sources.map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')])),
    inputHash: createHash('sha256').update(code).digest('hex'),
    context: { wardTier: 6, precision: .0001, capacity: 10000, symCap: 120, junctionCap: 1000, recursiveEdges: 9 },
    boundary: 'Geometry and ten finite self-reference layers under this explicit context; not the missing player save or its workshop multipliers.',
    root: { shapes: doc.shapes.length, active: a.shapesActive, crossings: a.features.points.length,
      concurrence: concurrences(a.features).points.length, load: a.load, total: a.total, named: a.named.map(n => n.id),
      bonuses: a.lines.filter(l => l.active && (l.phase === 'structure' || l.phase === 'global')).map(line) },
    officialYantra: { concurrence: concurrences(sample.features).points.length, accepted: !!yantraOf(sample.features) },
    recursive: { total: tree.economy.total.toString(), nodes: tree.inspection.nodes.map(n => ({ remaining: n.remaining,
      load: n.load, total: n.total, concurrence: n.lines?.find(l => l.rule === 'st.concur')?.points?.length ?? 0,
      bindu: n.lines?.find(l => l.rule === 'st.bindu')?.value ?? 0 })) } }, null, 2))
} finally { await v.close() }
