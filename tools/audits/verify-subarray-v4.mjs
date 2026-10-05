/** Archive and validate the bounded audit, including usable design packages.
 * node tools/audits/verify-subarray-v4.mjs TEMP_ROOT REPORT_DIRECTORY
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import Decimal from 'break_eternity.js'
const [input, out] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const sha = b => createHash('sha256').update(b).digest('hex')
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
const validation = { checkpoints: [], packages: [], node: process.version,
  benchmarkBoundary: 'First produce on a new Game; this process may already hold geometry caches. Not a browser frame-time measurement.' }
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game, designP } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave, serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { buildDesignPackage, exportDesignPackage, importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const { endingReached } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const { independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const relative = (a, b) => new Decimal(a).sub(b).abs().div(Decimal.max(new Decimal(a).abs(), new Decimal(b).abs(), '1e-300'))
  for (const folder of ['ordinary-final', 'dense-final']) {
    const report = JSON.parse(readFileSync(join(input, folder, 'result.json')))
    if (!report.completed || report.error || folder === 'ordinary-final' && !report.ending) throw Error(`Unfinished audit ${folder}`)
    const target = join(out, folder); mkdirSync(target, { recursive: true })
    // Older run logs used an ambiguous field label for the numeric reference
    // internal to economic settlement. This is not the game's certification P.
    for (const s of report.searches) for (const levels of Object.values(s.sources)) for (const row of levels)
      if (row.geometricP !== undefined && row.economicBodyReferenceQuality === undefined) {
        row.economicBodyReferenceQuality = row.geometricP; delete row.geometricP
      }
    report.archiveNote = 'Diagnostic geometricP field renamed economicBodyReferenceQuality. Currency, time, costs, search scores and events unchanged. Actual geometric P is verified separately.'
    writeFileSync(join(target, 'result.json'), JSON.stringify(report, null, 2) + '\n')
    for (const cp of report.checkpoints) {
      const raw = readFileSync(join(input, folder, cp.filename))
      if (sha(raw) !== cp.sha256) throw Error(`Checkpoint hash mismatch ${cp.name}`)
      copyFileSync(join(input, folder, cp.filename), join(target, cp.filename))
      const g = new Game(importSave(gunzipSync(raw).toString())), before = serialize(g.state), begin = performance.now()
      const rates = g.produce, firstProduceMs = performance.now() - begin
      const independent = independentProduction(g)
      let maximumRelativeError = new Decimal(0)
      for (const id of new Set([...Object.keys(rates), ...Object.keys(independent)])) {
        if (!(rates[id] ?? new Decimal(0)).isFinite()) throw Error(`Nonfinite income ${cp.name}/${id}`)
        maximumRelativeError = maximumRelativeError.max(relative(rates[id] ?? 0, independent[id] ?? 0))
      }
      if (maximumRelativeError.gt(1e-9)) throw Error(`Delivery disagreement ${cp.name}`)
      const saved = serialize(g.state), restored = new Game(deserialize(saved))
      if (saved !== serialize(restored.state)) throw Error(`Non-idempotent save ${cp.name}`)
      for (const id of Object.keys(rates)) if (relative(rates[id], restored.rate(id)).gt(1e-9)) throw Error(`Reload changes income ${cp.name}`)
      if (g.slotsUsed() > g.slotsMax()) throw Error(`Facility budget exceeded ${cp.name}`)
      const activeDrawings = g.state.blueprint.nodes.filter(n => n.design).map(n => ({ id: n.design, P: designP(g.analysisFor(n.design)) }))
      const ended = endingReached(g.state.album)
      validation.checkpoints.push({ folder, name: cp.name, firstProduceMs, rates, maximumRelativeError,
        saveIdempotent: true, readPreservedState: before === saved, ending: ended, activeDrawings })
      if (folder === 'ordinary-final' && cp.name === 'final' && !ended) throw Error('Saved final has not graduated')
      console.log(JSON.stringify({ verifiedCheckpoint: folder + '/' + cp.name, maximumRelativeError }))
    }
    const cp = report.checkpoints.find(c => c.name === (folder === 'dense-final' ? 'just-sub-optimized' : 'final'))
    const g = new Game(importSave(gunzipSync(readFileSync(join(input, folder, cp.filename))).toString()))
    const search = report.searches.at(-1), roots = [search.sources.fire.at(-1).id, search.sources.aether.at(-1).id, search.amplifier.id]
    const title = folder === 'dense-final' ? '刚解锁子阵-极限构筑' : '毕业前十层-验证构筑'
    const code = exportDesignPackage(buildDesignPackage(g.state, roots, title, 'folder'))
    writeFileSync(join(out, `${title}.txt`), code + '\n')
    const copied = new Game(deserialize(serialize(g.state))), imported = copied.importDesignBundle(importDesignPackage(code))
    for (const [i, id] of imported.roots.entries()) {
      const a = g.productionShape(roots[i]), b = copied.productionShape(id)
      for (const e of ELEMENTS) if (relative(a.economy?.output[e] ?? a.output[e], b.economy?.output[e] ?? b.output[e]).gt(1e-9)) throw Error('Package remapping changes production')
      if (relative(a.m, b.m).gt(1e-9)) throw Error('Package remapping changes amplifier')
    }
    validation.packages.push({ filename: `${title}.txt`, designs: imported.count, roots: imported.roots.length,
      verifiedRemapping: true, sha256: sha(Buffer.from(code + '\n')) })
    console.log(JSON.stringify({ verified: folder, checkpoints: report.checkpoints.length, package: title }))
  }
  const sources = ['src/core', 'src/content'].flatMap(base => readdirSync(base, { recursive: true })
    .filter(p => p.endsWith('.ts')).map(p => `${base}/${p.replaceAll('\\', '/')}`)).sort()
  const affine = JSON.parse(readFileSync(join(input, 'affine-final.json')))
  if (!affine.completed || affine.error || affine.stages.length !== 5) throw Error('Incomplete affine audit')
  for (const row of affine.stages) {
    if (row.sha256 !== sha(readFileSync(join(out, 'ordinary-final', row.checkpoint + '.txt.gz')))) throw Error('Affine snapshot mismatch')
    for (const e of ['fire', 'aether']) {
      const result = row.elements[e]
      if (!result.reproduced || !result.coefficientsStable || !result.projected) throw Error('Unverified affine extrapolation')
      if (result.cycles && !result.cycles.exactAliasAgreement) throw Error('Cycle disagreement')
    }
  }
  copyFileSync(join(input, 'affine-final.json'), join(out, 'affine.json'))
  validation.affine = { sha256: sha(readFileSync(join(out, 'affine.json'))), verifiedStages: affine.stages.length }
  validation.sourceHashes = Object.fromEntries([...sources, 'tools/audits/subarray-extreme-v4.mjs', 'tools/audits/subarray-affine-v4.mjs',
    'tools/audits/verify-subarray-v4.mjs', 'tools/audits/manual-economy-model.ts', 'tools/simulator/growth-designs.ts', 'tools/simulator/ley_layouts.ts']
    .map(file => [file, sha(readFileSync(file))]))
  validation.passed = true
  writeFileSync(join(out, 'validation.json'), JSON.stringify(validation, null, 2) + '\n')
} finally { await server.close() }
