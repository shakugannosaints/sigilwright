// node tools/audits/sub-recompute-audit.mjs <output-directory> [baseline-result.json]
// Isolated, read-only Vite SSR diagnostics. Hooks exist only in transformed
// diagnostic modules; no ticks, player storage, source rewriting or rule changes.
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const out = resolve(process.argv[2] ?? 'F:/temp/codex/sigilwright-sub-recompute-20261006')
mkdirSync(out, { recursive: true })
const fingerprint = doc => createHash('sha256').update(JSON.stringify(doc.shapes)).digest('hex')
let recording, nextToken = 0
const active = new Map()
globalThis.__subRecomputeAudit = {
  begin(doc, ctx, opts) {
    if (!recording) return undefined
    const token = nextToken++, row = { document: fingerprint(doc), shapes: doc.shapes.length,
      references: doc.shapes.filter(s => s.prim === 'sub').length, localSubLoad: !!ctx.localSubLoad,
      capacity: ctx.capacity, precision: ctx.precision, inscription: !!ctx.ins,
      subEfficiency: ctx.tune('core.sub.eff', 1), tolerance: opts.tol ?? null }
    recording.analyses.push(row); active.set(token, { row, start: performance.now() })
    return token
  },
  end(token) {
    const entry = active.get(token)
    if (entry) { entry.row.inclusiveMs = performance.now() - entry.start; active.delete(token) }
  },
  geometry(doc) {
    if (recording) recording.geometryBuilds.push({ document: fingerprint(doc), shapes: doc.shapes.length })
  },
  intersections(active) {
    if (recording) recording.intersectionBuilds.push({ shapes: active.length })
  },
}
const server = await createServer({ root: process.cwd(), configFile: false, cacheDir: join(out, 'vite'), appType: 'custom',
  plugins: [{ name: 'sub-recompute-read-only-observer', enforce: 'pre', transform(source, id) {
    const path = id.replaceAll('\\', '/')
    if (path.endsWith('/src/core/sigil/analyze.ts')) {
      const original = "return measurePerformance('solve', () => analyzeMeasured(doc, ctx, opts))"
      if (!source.includes(original)) throw new Error('Analysis observer no longer matches source')
      return source.replace(original, `const token = globalThis.__subRecomputeAudit?.begin(doc, ctx, opts)
  try { ${original} } finally { globalThis.__subRecomputeAudit?.end(token) }`)
    }
    if (path.endsWith('/src/core/sigil/features.ts')) {
      const original = source.match(/^export function buildFeaturesUncached.*\{$/m)?.[0]
      if (!original) throw new Error('Geometry observer no longer matches source')
      const junctions = 'export function junctionsUncached(active: FeatureShape[], tol: number): Junction[] {'
      return source.replace(original, `${original}\n  globalThis.__subRecomputeAudit?.geometry(doc)`)
        .replace(junctions, `${junctions}\n  globalThis.__subRecomputeAudit?.intersections(active)`)
    }
  } }], server: { middlewareMode: true, ws: false, hmr: false, watch: null } })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { PreviewEngine } = await server.ssrLoadModule('/src/ui/studio/preview.ts')
  const { savedEconomicPreview, economicPreview } = await server.ssrLoadModule('/src/ui/sigil/economicPreview.ts')
  const { EconomicPreviewEngine } = await server.ssrLoadModule('/src/ui/studio/economicPreviewEngine.ts')
  const { importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { computeSummary, summariesFor } = await server.ssrLoadModule('/src/ui/blueprint/librarySummaries.ts')
  const makeGame = () => {
    const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.life.precisionBest = .02; g.invalidate(); return g
  }
  let leafDoc = emptyDoc()
  for (let i = 0; i < 80; i++) leafDoc = addShape(leafDoc, 'tri', {
    cx: .04 * Math.sin(i * .73), cy: .04 * Math.cos(i * .53), R: .65 + (i % 7) * .025, rot: i * .067,
  }).doc
  const leafFingerprint = fingerprint(leafDoc), g = makeGame()
  const leaf = g.createDesign('diagnostic leaf', leafDoc)
  let parentDoc = emptyDoc()
  for (const [cx, cy] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]])
    parentDoc = addShape(parentDoc, 'sub', { did: Number(leaf.slice(1)), cx, cy, r: .3, rot: 0 }).doc
  const parent = g.createDesign('diagnostic parent A', parentDoc)
  const parentB = g.createDesign('diagnostic parent B', parentDoc)
  const unrelated = g.createDesign('unrelated', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc)
  const rows = []
  const canonical = value => JSON.stringify(value, (key, v) => key === 'ctx' ? undefined
    : v instanceof Map ? { map: [...v] } : v instanceof Set ? { set: [...v] } : v)
  const timed = (name, run) => {
    recording = { name, analyses: [], geometryBuilds: [], intersectionBuilds: [] }
    const start = performance.now(), value = run(), row = recording
    row.wallMs = performance.now() - start; recording = undefined
    row.analysisCount = row.analyses.length; row.geometryBuildCount = row.geometryBuilds.length
    row.intersectionBuildCount = row.intersectionBuilds.length
    row.leafAnalysisCount = row.analyses.filter(a => a.document === leafFingerprint).length
    row.resultSHA256 = createHash('sha256').update(canonical(value) ?? 'undefined').digest('hex')
    rows.push(row)
    console.log(JSON.stringify({ name, wallMs: row.wallMs, analysisCount: row.analysisCount,
      geometryBuildCount: row.geometryBuildCount, intersectionBuildCount: row.intersectionBuildCount, leafAnalysisCount: row.leafAnalysisCount }))
    return value
  }
  timed('standalone-leaf', () => g.analysisFor(leaf))
  timed('first-parent-four-copies', () => g.analysisFor(parent))
  timed('same-parent-warm', () => g.analysisFor(parent))
  const draft = structuredClone(parentDoc); draft.shapes[0].p.rot = .11
  timed('parent-placement-edit', () => g.analyzeDoc(draft, parent))
  timed('other-parent-same-leaf', () => g.analysisFor(parentB))
  timed('saved-economy-first', () => savedEconomicPreview(g, parent))
  timed('saved-economy-warm', () => savedEconomicPreview(g, parent))
  g.saveDesign(unrelated, addShape(emptyDoc(), 'circle', { cx: .01, cy: 0, r: .5 }).doc)
  timed('saved-economy-after-unrelated-edit', () => savedEconomicPreview(g, parent))
  timed('geometric-parent-after-unrelated-edit', () => g.analysisFor(parent))
  timed('draft-economy-first', () => economicPreview(g, draft, parent))
  timed('draft-economy-identical-second', () => economicPreview(g, draft, parent))
  const engine = new PreviewEngine(), snapshot = serialize(g.state)
  timed('preview-new-game-cold', () => engine.compute({ id: 1, snapshot, doc: draft, selfId: parent, namedFound: [] }))
  timed('preview-same-game-placement-edit', () => engine.compute({ id: 2, doc: parentDoc, selfId: parent, namedFound: [] }))
  timed('preview-reload-identical-snapshot', () => engine.compute({ id: 3, snapshot, doc: draft, selfId: parent, namedFound: [] }))
  // Unlike an ordinary dense leaf, a dense body containing one reference skips
  // the pure feature cache entirely, including its expensive local intersections.
  const mixed = makeGame(), small = mixed.createDesign('small leaf', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc)
  const mixedDoc = addShape(leafDoc, 'sub', { did: Number(small.slice(1)), cx: .5, cy: 0, r: .2, rot: 0 }).doc
  const mixedId = mixed.createDesign('dense nested body', mixedDoc)
  const mixedParentDoc = addShape(emptyDoc(), 'sub', { did: Number(mixedId.slice(1)), cx: 0, cy: 0, r: .8, rot: 0 }).doc
  const mixedA = mixed.createDesign('mixed A', mixedParentDoc), mixedB = mixed.createDesign('mixed B', mixedParentDoc)
  timed('mixed-body-standalone', () => mixed.analysisFor(mixedId))
  timed('mixed-parent-A', () => mixed.analysisFor(mixedA))
  timed('mixed-parent-B-identical-body', () => mixed.analysisFor(mixedB))
  const mixedDraftA = structuredClone(mixedParentDoc); mixedDraftA.shapes[0].p.rot = .13
  const mixedDraftB = structuredClone(mixedParentDoc); mixedDraftB.shapes[0].p.rot = .14
  const economicEngine = new EconomicPreviewEngine()
  timed('mixed-economic-worker-draft-A', () => economicEngine.evaluate({ seq: 1, snapshot: serialize(mixed.state), doc: mixedDraftA, id: mixedA }))
  timed('mixed-economic-worker-placement-B', () => economicEngine.evaluate({ seq: 2, doc: mixedDraftB, id: mixedA }))
  // Shared grandchild reached through two paths: current fixed trial memo keys
  // contain every ancestor, unlike the economic DAG memo.
  const branchA = g.createDesign('branch A', parentDoc), branchB = g.createDesign('branch B', parentDoc)
  let grand = emptyDoc()
  for (const [id, cx] of [[branchA, -.4], [branchB, .4]])
    grand = addShape(grand, 'sub', { did: Number(id.slice(1)), cx, cy: 0, r: .35, rot: 0 }).doc
  timed('trial-diamond-shared-grandchild', () => g.trialCheck('t.nest', grand))
  timed('trial-identical-second-call', () => g.trialCheck('t.nest', grand))
  const actual = makeGame(), fixture = readFileSync('tests/fixtures/harmony-sub-code.txt', 'utf8').trim()
  const imported = actual.importDesignBundle(importDesignPackage(fixture))
  timed('actual-nested-fixture-summaries', () => {
    const summaries = summariesFor(actual)
    return summaries.pending(actual).map(request => computeSummary(actual, request))
  })
  const byName = name => rows.find(row => row.name === name)
  assert.equal(byName('first-parent-four-copies').leafAnalysisCount, 1)
  assert.equal(byName('same-parent-warm').analysisCount, 0)
  assert.equal(byName('parent-placement-edit').leafAnalysisCount, 0)
  assert.equal(byName('other-parent-same-leaf').leafAnalysisCount, 0)
  assert.equal(byName('saved-economy-warm').analysisCount, 0)
  assert.equal(byName('geometric-parent-after-unrelated-edit').analysisCount, 0)
  assert.equal(byName('saved-economy-first').resultSHA256, byName('saved-economy-after-unrelated-edit').resultSHA256)
  assert.equal(byName('mixed-parent-A').resultSHA256, byName('mixed-parent-B-identical-body').resultSHA256)
  assert.equal(byName('trial-diamond-shared-grandchild').leafAnalysisCount, 1)
  assert.equal(byName('trial-diamond-shared-grandchild').resultSHA256, byName('trial-identical-second-call').resultSHA256)
  assert.equal(byName('saved-economy-after-unrelated-edit').analysisCount, 0)
  assert.equal(byName('draft-economy-identical-second').analysisCount, 0)
  assert.equal(byName('preview-reload-identical-snapshot').leafAnalysisCount, 0)
  assert.equal(byName('mixed-economic-worker-placement-B').analysisCount, 1)
  assert.equal(byName('mixed-economic-worker-placement-B').intersectionBuildCount, 0)
  assert.equal(byName('trial-identical-second-call').leafAnalysisCount, 0)
  const sourceFiles = ['src/core/economy/game.ts', 'src/core/sigil/analyze.ts', 'src/core/sigil/features.ts',
    'src/core/sigil/economy.ts', 'src/core/sigil/cache-weight.ts', 'src/core/sigil/sub-contract.ts', 'src/ui/studio/preview.ts',
    'src/ui/sigil/economicPreview.ts', 'src/ui/studio/economicPreviewEngine.ts', 'src/ui/studio/economicPreviewClient.ts',
    'src/ui/studio/usePreview.ts', 'src/ui/studio/useEconomicPreview.ts', 'src/ui/blueprint/library.worker.ts',
    'src/ui/blueprint/useLibrarySummaries.ts', 'tools/audits/sub-recompute-audit.mjs']
  const result = { head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    node: process.version, fixtureSHA256: createHash('sha256').update(fixture).digest('hex'),
    fixtureDesigns: imported.count, fixtureRoots: imported.roots.length, leafShapes: leafDoc.shapes.length,
    geometryDepth: g.stats.get('sub.depth'), economicDepth: g.economicSubDepth(), assertionsPassed: 16,
    sourceSHA256: Object.fromEntries(sourceFiles.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')])), rows }
  if (process.argv[3]) {
    const baseline = JSON.parse(readFileSync(process.argv[3], 'utf8'))
    result.comparison = rows.map(row => {
      const before = baseline.rows.find(old => old.name === row.name)
      assert.ok(before, `Missing baseline ${row.name}`)
      return { name: row.name, beforeMs: before.wallMs, afterMs: row.wallMs,
        beforeAnalyses: before.analysisCount, afterAnalyses: row.analysisCount, equivalent: before.resultSHA256 === row.resultSHA256 }
    })
    result.equivalent = result.comparison.every(row => row.equivalent)
    assert.ok(result.equivalent, 'Full analysis / economy differs from the pre-fix baseline')
  }
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2))
} finally { delete globalThis.__subRecomputeAudit; await server.close() }
