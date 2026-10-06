/** Calibrate the 0.1.0.3 assignments against modest, repeatable geometry at a chapter-VI checkpoint.
 * This is a geometry benchmark, not a fresh-save pacing simulation. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game, designP } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { graduationHex, graduationSamples } = await server.ssrLoadModule('/src/content/testing/graduationPresets.ts')
  const { albumCheck, enshrine, endingReached } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const source = 'tests/fixtures/sim/ch6_220h.txt'
  const g = new Game(deserialize(readFileSync(source, 'utf8')))
  g.state.ward = 6; g.state.album = []; delete g.state.flags.ending
  g.state.life.sealTotal = g.state.life.sealTotal.max(1000)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  if (!g.state.research.includes('r.d.vesica')) g.state.research.push('r.d.vesica')
  g.state.researchLv['r.d.vesica'] = Math.max(2, g.state.researchLv['r.d.vesica'] ?? 0)
  g.invalidate()
  const child = g.createDesign('calibration child', graduationHex())
  const works = graduationSamples(Number(child.slice(1))).map(w => ({ ...w, did: g.createDesign(w.name, w.doc) }))
  const rows = works.map(w => {
    const a = g.analyzeDoc(w.doc, w.did), c = albumCheck(g, w.did, w.slot)
    return { slot: w.slot + 1, name: w.name, shapes: w.doc.shapes.length, P: c.P, need: c.need,
      methodShare: c.methodShare, load: a.load, eta: a.eta, named: c.named, blocked: c.reqs.filter(r => !r.ok).map(r => r.key) }
  })
  let casual = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: Math.PI / 2 }).doc
  casual = addShape(casual, 'circle', { cx: 0, cy: 0, r: .4 }).doc
  const rejected = albumCheck(g, g.createDesign('casual incircle', casual), 0)
  for (const w of works) if (!enshrine(g, w.did, w.slot)) throw new Error('Reference rejected: ' + w.name)
  const report = { version: '0.1.0.3', source,
    adjustments: { discoveredMethods: 'all', vesicaDeepen: 2, sealTotal: 1000, previousAlbum: 'cleared' },
    context: { capacity: g.ctx().capacity, precision: g.ctx().precision, symCap: g.ctx().symCap, researchLv: g.state.researchLv },
    child: { shapes: graduationHex().shapes.length, P: designP(g.analysisFor(child)) }, works: rows,
    casual: { P: rejected.P, methodShare: rejected.methodShare, blocked: rejected.reqs.filter(r => !r.ok).map(r => r.key) },
    submitted: g.state.album.map(e => e.slot + 1), ending: endingReached(g.state.album) }
  const output = JSON.stringify(report, null, 2) + '\n'
  if (process.argv[2]) writeFileSync(process.argv[2], output)
  console.log(output)
} finally { await server.close() }
