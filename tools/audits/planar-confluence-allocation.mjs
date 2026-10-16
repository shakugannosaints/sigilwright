/** Read-only verification: count-first confluence versus all legal small assignments. */
import { createServer } from 'vite'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const option = key => {
  const i = process.argv.indexOf(key)
  if (i < 0) return undefined
  if (!process.argv[i + 1] || process.argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${key}`)
  return process.argv[i + 1]
}
const outputPath = process.argv[2]?.startsWith('--') ? undefined : process.argv[2]
const inputPath = option('--input'), coefficient = Number(option('--coefficient') ?? .5)
const precision = Number(option('--precision') ?? .00001)
if (!(coefficient > 0 && precision > 0) || !Number.isFinite(coefficient + precision)) throw new Error('Invalid audit context')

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
  let fixtures = [
    { name: 'starflower-76', doc: starflower(true), interstices: true, count: 8 },
    { name: 'starflower-60', doc: starflower(false), interstices: true, count: 8 },
    { name: 'two-element-ring-24', doc: twoElementRing(), interstices: false, count: 8 },
  ]
  let input
  if (inputPath) {
    const code = readFileSync(inputPath, 'utf8').trim(), bundle = importDesignPackage(code)
    const root = bundle.designs.find(d => d.id === bundle.roots[0])
    if (!root || root.doc.dimension === 3 || root.doc.shapes.some(s => s.prim === 'sub')) throw new Error('Oracle requires a local planar root')
    fixtures = [{ name: root.name, doc: root.doc, interstices: true }]
    input = { sha256: createHash('sha256').update(code).digest('hex'), designs: bundle.designs.length, root: root.id }
  }
  for (const fixture of fixtures) {
    const context = defaultContext({ wardTier: 6, capacity: 1000, precision, symCap: 30, junctionCap: 1000,
      ruleState: id => id === 'core.interstice' && !fixture.interstices ? 'unknown' : 'mastered',
      tune: (id, fallback) => id === 'dv.confluence.coef' ? coefficient : fallback })
    const a = analyze(fixture.doc, context, { namedFilter: () => false }), f = a.features
    const values = new Map(a.cores.map(c => [c.core.id, c.value * (a.factors?.global ?? 1) * a.eta]))
    const contains = (c, p) => Math.hypot(c.c.x - p.x, c.c.y - p.y) <= c.r + f.tol
    const side = (a, b) => f.cores.filter(c => c.vertices.every(p => contains(a, p)) && !contains(b, c.center))
    const groups = findLenses(f).map(([a, b]) => ({ domains: [a.id, b.id], options: side(a, b).flatMap(x => side(b, a).flatMap(y => {
      const product = fusionOf(x.element, y.element)
      const value = coefficient * Math.sqrt((values.get(x.id) ?? 0) * (values.get(y.id) ?? 0))
      return product && value > 0 ? [{ sources: [x.id, y.id], domains: [a.id, b.id], product, value }] : []
    })) }))
    const hits = R.rules.must('dv.confluence').derive(f, context, values), oracle = exact(groups)
    const domainKey = ids => [...ids].sort().join('|'), allocated = new Set(hits.map(h => domainKey(h.domainIds)))
    const participatingDomains = new Set(groups.flatMap(g => g.domains))
    const eligible = new Set(groups.flatMap(g => g.options.flatMap(p => p.sources))), used = new Set(hits.flatMap(h => h.sourceIds))
    const unused = f.cores.filter(c => eligible.has(c.id) && !used.has(c.id)).map(c => ({ id: c.id, kind: c.kind, rule: c.rule,
      element: c.element, center: c.center, baseOutput: values.get(c.id) }))
    const settlement = settleEconomy(a, context), economy = settlement.economy
    const economicValue = (economy.planarConfluences ?? []).reduce((n, h) => n + Number(h.value), 0)
    const close = (x, y) => Math.abs(x - y) <= Math.max(Math.abs(x), Math.abs(y)) * 1e-12
    // This oracle scores unpainted geometry. Do not silently apply its optimum
    // to a settlement whose source taxes or other modifiers change the inputs.
    if ([...eligible].some(id => !close(values.get(id), settlement.sourceValues.get(id)?.value.toNumber() ?? 0))
      || !close(hits.reduce((n, h) => n + h.value, 0), economicValue)) throw new Error('Economic inputs differ from the geometric oracle')
    if (fixture.count !== undefined && (hits.length !== fixture.count || oracle.maxCount.count !== 8)
      || hits.length !== oracle.maxCount.count || !close(economicValue, oracle.maxCount.value)
      || a.lines.find(l => l.rule === 'dv.confluence')?.count !== hits.length
      || economy.planarConfluences?.length !== hits.length || unused.some(c => !(c.baseOutput > 0))) throw new Error('Characterization changed')
    const share = exportDesignPackage(buildDesignPackage({ designs: { d1: { name: fixture.name, doc: fixture.doc } } }, ['d1'], fixture.name, 'design'))
    const imported = importDesignPackage(share).designs[0].doc
    if (JSON.stringify(imported.shapes) !== JSON.stringify(fixture.doc.shapes)) throw new Error('Share roundtrip changed geometry')
    rows.push({ name: fixture.name, shapes: fixture.doc.shapes.length, primitives: Object.fromEntries([...new Set(fixture.doc.shapes.map(s => s.prim))].map(prim => [prim, fixture.doc.shapes.filter(s => s.prim === prim).length])),
      authoredPaint: { strokes: fixture.doc.shapes.filter(s => s.paint?.length).length, areas: fixture.doc.areaPaint?.fills.length ?? 0, boundaryBands: fixture.doc.paint?.bands.length ?? 0 },
      inscribed: !!fixture.doc.ins?.text,
      active: a.shapesActive, symmetry: a.symmetry.n, load: a.load, total: a.total,
      nativeCores: f.cores.filter(c => c.kind !== 'derived').length, derivedCores: f.cores.filter(c => c.kind === 'derived').length,
      lenses: groups.length, eligible: eligible.size,
      domains: f.circles.filter(c => participatingDomains.has(c.id)).map(c => ({ id: c.id, center: c.c, radius: c.r })),
      unfilled: groups.filter(g => !allocated.has(domainKey(g.domains))).map(g => g.domains),
      allocation: { count: hits.length, value: hits.reduce((n, h) => n + h.value, 0), pairs: hits.map(h => ({ sources: h.sourceIds, domains: h.domainIds, value: h.value })) },
      economicCount: economy.planarConfluences.length, economicValue, unused, oracle, ...(!input ? { share } : {}) })
  }
  const report = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    boundary: input ? 'Original player geometry, explicit audit context; the share contains no player research, tuning or inventory. No game state is modified.'
      : 'Synthetic geometric reconstructions, not the player save; this audit does not modify game state.', policy: 'count-first', input,
    context: { wardTier: 6, capacity: 1000, precision, symCap: 30, junctionCap: 1000, paint: false, coefficient }, rows }
  if (outputPath) writeFileSync(outputPath, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ ...report, rows: rows.map(({ share: _share, domains: _domains, oracle, allocation, ...row }) => ({ ...row,
    allocation: { count: allocation.count, value: allocation.value }, oracle: { complete: oracle.complete, states: oracle.states,
      maxCount: oracle.maxCount.count, maxCountValue: oracle.maxCount.value, maxValueCount: oracle.maxValue.count, maxValue: oracle.maxValue.value } })) }, null, 2))
} finally { await server.close() }
