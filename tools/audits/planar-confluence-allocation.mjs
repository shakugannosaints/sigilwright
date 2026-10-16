/** Read-only characterization: greedy confluence versus all legal small assignments. */
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const server = await createServer({ configFile: false, logLevel: 'silent', optimizeDeps: { noDiscovery: true },
  appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { analyze, defaultContext } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { emptyDoc, fusionOf } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { findLenses } = await server.ssrLoadModule('/src/content/rules/chapter2.ts')
  const { settleEconomy } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { buildDesignPackage, exportDesignPackage, importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const add = (doc, prim, p) => addShape(doc, prim, p).doc
  const rotation = Math.PI / 16
  function starflower(rays) {
    let doc = emptyDoc()
    for (const r of [.5, .25, Math.SQRT1_2, 1]) doc = add(doc, 'circle', { cx: 0, cy: 0, r })
    for (let i = 0; i < 8; i++) {
      const angle = rotation + i * Math.PI / 4, c = Math.cos(angle), s = Math.sin(angle)
      doc = add(doc, 'circle', { cx: .5 * c, cy: .5 * s, r: .5 })
      for (const radius of [.5, .875]) {
        for (const rot of [angle, angle + Math.PI / 3]) doc = add(doc, 'tri', { cx: radius * c, cy: radius * s, R: .125, rot })
        doc = add(doc, 'circle', { cx: radius * c, cy: radius * s, r: .125 })
      }
    }
    if (rays) for (let i = 0; i < 16; i++) doc = add(doc, 'ray', { x: 0, y: 0, a: rotation + i * Math.PI / 8 })
    return doc
  }
  function twoElementRing() {
    let doc = emptyDoc()
    for (let i = 0; i < 8; i++) {
      const angle = rotation + i * Math.PI / 4, c = Math.cos(angle), s = Math.sin(angle)
      doc = add(doc, 'circle', { cx: .5 * c, cy: .5 * s, r: Math.sin(Math.PI / 8) })
      for (const prim of ['tri', 'hex']) doc = add(doc, prim, { cx: .58 * c, cy: .58 * s, R: .025, rot: angle })
    }
    return doc
  }
  // Independent small-instance oracle: choose at most one tuple per lens and
  // never reuse a core. Enumerate skips as well as choices, without greedy pruning.
  function exact(groups) {
    if (groups.length > 8 || groups.reduce((n, g) => n + g.options.length, 0) > 96) throw new Error('Oracle fixture is too large')
    const used = new Set(), selected = []
    let states = 0, maxCount = { count: 0, value: 0, pairs: [] }, maxValue = maxCount
    const visit = (i, value) => {
      if (++states > 2000000) throw new Error('Oracle enumeration incomplete')
      if (i === groups.length) {
        const result = { count: selected.length, value, pairs: [...selected] }
        if (result.count > maxCount.count || result.count === maxCount.count && value > maxCount.value) maxCount = result
        if (value > maxValue.value) maxValue = result
        return
      }
      visit(i + 1, value)
      for (const p of groups[i].options) if (p.sources.every(id => !used.has(id))) {
        p.sources.forEach(id => used.add(id)); selected.push(p); visit(i + 1, value + p.value)
        selected.pop(); p.sources.forEach(id => used.delete(id))
      }
    }
    visit(0, 0); return { complete: true, states, maxCount, maxValue }
  }
  const rows = []
  for (const fixture of [
    { name: 'starflower-76', doc: starflower(true), interstices: true, count: 7 },
    { name: 'starflower-60', doc: starflower(false), interstices: true, count: 7 },
    { name: 'two-element-ring-24', doc: twoElementRing(), interstices: false, count: 6 },
  ]) {
    const context = defaultContext({ wardTier: 6, capacity: 1000, precision: .00001, symCap: 30, junctionCap: 1000,
      ruleState: id => id === 'core.interstice' && !fixture.interstices ? 'unknown' : 'mastered' })
    const a = analyze(fixture.doc, context, { namedFilter: () => false }), f = a.features
    const values = new Map(a.cores.map(c => [c.core.id, c.value * (a.factors?.global ?? 1) * a.eta]))
    const contains = (c, p) => Math.hypot(c.c.x - p.x, c.c.y - p.y) <= c.r + f.tol
    const side = (a, b) => f.cores.filter(c => c.vertices.every(p => contains(a, p)) && !contains(b, c.center))
    const groups = findLenses(f).map(([a, b]) => ({ domains: [a.id, b.id], options: side(a, b).flatMap(x => side(b, a).flatMap(y => {
      const product = fusionOf(x.element, y.element)
      const value = .5 * Math.sqrt((values.get(x.id) ?? 0) * (values.get(y.id) ?? 0))
      return product && value > 0 ? [{ sources: [x.id, y.id], domains: [a.id, b.id], product, value }] : []
    })) }))
    const hits = R.rules.must('dv.confluence').derive(f, context, values), oracle = exact(groups)
    const eligible = new Set(groups.flatMap(g => g.options.flatMap(p => p.sources))), used = new Set(hits.flatMap(h => h.sourceIds))
    const unused = f.cores.filter(c => eligible.has(c.id) && !used.has(c.id)).map(c => ({ id: c.id, element: c.element, center: c.center, baseOutput: values.get(c.id) }))
    const economy = settleEconomy(a, context).economy
    if (hits.length !== fixture.count || a.lines.find(l => l.rule === 'dv.confluence')?.count !== fixture.count
      || economy.planarConfluences?.length !== fixture.count || oracle.maxCount.count !== 8 || unused.some(c => !(c.baseOutput > 0))) throw new Error('Characterization changed')
    const share = exportDesignPackage(buildDesignPackage({ designs: { d1: { name: fixture.name, doc: fixture.doc } } }, ['d1'], fixture.name, 'design'))
    const imported = importDesignPackage(share).designs[0].doc
    if (JSON.stringify(imported.shapes) !== JSON.stringify(fixture.doc.shapes)) throw new Error('Share roundtrip changed geometry')
    rows.push({ name: fixture.name, shapes: fixture.doc.shapes.length, active: a.shapesActive, symmetry: a.symmetry.n,
      nativeCores: f.cores.filter(c => c.kind !== 'derived').length, derivedCores: f.cores.filter(c => c.kind === 'derived').length,
      lenses: groups.length, eligible: eligible.size, greedy: { count: hits.length, value: hits.reduce((n, h) => n + h.value, 0), pairs: hits.map(h => ({ sources: h.sourceIds, domains: h.domainIds })) },
      economicCount: economy.planarConfluences.length, unused, oracle, share })
  }
  const report = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    boundary: 'Synthetic geometric reconstructions, not the missing player save; no pairing rule or player state is modified.',
    context: { wardTier: 6, capacity: 1000, precision: .00001, symCap: 30, junctionCap: 1000, paint: false, coefficient: .5 }, rows }
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ ...report, rows: rows.map(({ share: _share, oracle, greedy, ...row }) => ({ ...row,
    greedy: { count: greedy.count, value: greedy.value }, oracle: { complete: oracle.complete, states: oracle.states,
      maxCount: oracle.maxCount.count, maxCountValue: oracle.maxCount.value, maxValueCount: oracle.maxValue.count, maxValue: oracle.maxValue.value } })) }, null, 2))
} finally { await server.close() }
