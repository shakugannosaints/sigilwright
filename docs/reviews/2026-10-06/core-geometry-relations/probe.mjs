import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, relative } from 'node:path'

// Freeze both SSR graphs before evaluating them. Economic sources are identical;
// only the geometry implementation is restored from the recorded Git revision.
const root = fileURLToPath(new URL('../../../../', import.meta.url))
const baseline = 'ca129d4'
const changed = ['src/core/geometry/facts.ts', 'src/core/sigil/types.ts',
  ...['cores', 'structure', 'chapter2', 'chapter3', 'chapter4', 'chapter6'].map(n => `src/content/rules/${n}.ts`),
  'src/content/named/index.ts']
const paths = ['src/core', 'src/content'].flatMap(folder => readdirSync(resolve(root, folder), { recursive: true })
  .filter(p => /\.(ts|json)$/.test(p)).map(p => `${folder}/${p.replaceAll('\\', '/')}`)).sort()
const sources = new Map(paths.map(p => [p, readFileSync(resolve(root, p), 'utf8')]))
const oldSources = new Map(sources)
for (const path of changed) oldSources.set(path, execFileSync('git', ['show', `${baseline}:${path}`], { cwd: root, encoding: 'utf8' }))
const sha = text => createHash('sha256').update(text).digest('hex')
async function probe(snapshot) {
  const server = await createServer({ root, configFile: false, appType: 'custom',
    resolve: { alias: { 'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js') } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    plugins: [{ name: 'frozen-probe-sources', enforce: 'pre', load(id) {
      const path = relative(root, id.split('?')[0]).replaceAll('\\', '/')
      return snapshot.get(path)
    } }],
  })
  try {
    await server.ssrLoadModule('/src/content/index.ts')
    const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
    const { analyze, defaultContext } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
    const { importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
    const { importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
    const docs = [
      ['player', importDesignPackage(readFileSync(resolve(root, 'tests/fixtures/starglow-player-code.txt'), 'utf8')).designs[0].doc],
      ['dense-306', importDesign(readFileSync(resolve(root, 'tests/fixtures/complex-player-code.txt'), 'utf8')).doc],
      ...['named.hexagram', 'named.reuleaux', 'named.sequence'].map(id => [id, R.named.must(id).sample()]),
    ]
    const rows = []
    for (const [name, doc] of docs) for (const precision of name === 'player' ? [.03, .02] : name === 'dense-306' ? [.08] : [.02]) {
      const context = defaultContext({ wardTier: 6, capacity: 1000, precision, symCap: 30, junctionCap: 40 })
      const start = performance.now(), a = analyze(doc, context), coldMs = performance.now() - start
      const warmStart = performance.now(); analyze(doc, context); const warmMs = performance.now() - warmStart
      const rules = Object.fromEntries(a.lines.map(l => [l.rule, { count: l.count, mul: l.mul }]))
      rows.push({ name, precision, shapes: a.shapesTotal, activeShapes: a.shapesActive,
        coreCount: a.cores.length, derived: a.cores.filter(c => c.core.kind === 'derived').length,
        starCount: a.cores.filter(c => c.muls.some(m => m.rule === 'st.starglow')).length,
        derivedConcur: a.cores.filter(c => c.core.kind === 'derived' && c.muls.some(m => m.rule === 'st.concur')).length,
        quality: a.total, coldMs, warmMs, rules,
        primitiveBases: a.cores.filter(c => c.core.kind === 'polygon').map(c => [c.core.id, c.core.rule, c.core.base]),
      })
    }
    return rows
  } finally { await server.close() }
}
const before = await probe(oldSources), after = await probe(sources)
const result = { baseline, context: 'ward 6, all rules mastered, base coefficients, capacity 1000; no player save loaded',
  currentSourceHash: sha(JSON.stringify([...sources])), economicSourcesIdentical: true,
  geometrySources: changed.map(path => ({ path, before: sha(oldSources.get(path)), after: sha(sources.get(path)) })),
  before, after,
}
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(before.map((row, i) => ({ name: row.name, precision: row.precision,
  cores: [row.coreCount, after[i].coreCount], stars: [row.starCount, after[i].starCount],
  derivedConcur: [row.derivedConcur, after[i].derivedConcur],
  primitiveBasesEqual: JSON.stringify(row.primitiveBases) === JSON.stringify(after[i].primitiveBases),
  coldMs: [row.coldMs, after[i].coldMs], warmMs: [row.warmMs, after[i].warmMs] })), null, 2))
