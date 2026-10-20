/** Extend a completed mixed-chain search with the original high-reference frames.
 * node tools/audits/amplifier-stage-dense.mjs SEARCH_DIRECTORY
 * Keeps the prior winner and only replaces generators when native delivery rises.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { simulationLoader } from '../simulator/loader.mjs'

const root = resolve(process.argv[2]), out = join(root, 'dense')
mkdirSync(out, { recursive: true })
const prior = JSON.parse(readFileSync(join(root, 'result.json')))
const hash = b => createHash('sha256').update(b).digest('hex')
const server = await simulationLoader({ cacheDir: join(out, '.vite'), paintDetails: 'summary' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { createSubarraySample } = await server.ssrLoadModule('/src/content/economy/subarray-samples.ts')
  const { colorCalibrationDoc, colorOrbit } = await server.ssrLoadModule('/tools/audits/planar-color-policy.ts')
  const { independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const comparisons = {}, checkpoints = {}, counters = { generatorCandidates: 0, nativeConfigurations: 0 }
  const protectedState = s => JSON.stringify({ ward: s.ward, res: s.res, research: s.research, levels: s.researchLv,
    upgrades: s.upgrades, stars: s.stars, prestige: s.prestige, time: s.life.playTime })
  for (const [currency, comparison] of Object.entries(prior.comparisons)) {
    const bytes = readFileSync(join(root, `${currency}.txt.gz`)), g = new Game(deserialize(gunzipSync(bytes).toString()))
    const s = g.state, before = protectedState(s), originalIds = [...s.designOrder]
    const blueprint = structuredClone(s.blueprint), ley = structuredClone(s.ley)
    const element = currency === 'aether' ? 'aether' : 'fire'
    const sources = blueprint.nodes.filter(n => n.design && g.productionShape(n.design)?.kind === 'generator')
    let best = { ...comparison.winner, rate: g.rate(currency).toString() }, tested = 0
    if (g.hasResearch('r.sub')) for (const references of [4, 8, 12, 18, 24, 36, 48, 72, 96, 144, 192, 256]) {
      const made = createSubarraySample(g, element, references)
      if (!made.length) continue
      const leaf = made[0], painted = colorCalibrationDoc(g, s.designs[leaf].doc, element)
      let leafDoc = painted
      for (const count of [4, 8, 12, 16]) {
        const orbit = colorOrbit(g, element, count)
        const alternative = orbit && { ...orbit, ins: painted.ins }
        if (alternative && g.economicForDoc(alternative).output[element].gt(g.economicForDoc(leafDoc).output[element])) leafDoc = alternative
      }
      g.saveDesign(leaf, leafDoc)
      for (const id of made.slice(1)) g.saveDesign(id, colorCalibrationDoc(g, s.designs[id].doc, element))
      for (const id of made) {
        counters.generatorCandidates++; tested++
        assert.ok(g.designReady(id))
        for (const port of ['out', element]) {
          const bp = structuredClone(blueprint)
          for (const n of sources) {
            const replacement = bp.nodes.find(x => x.id === n.id)
            replacement.design = id; replacement.cfg = { combined: port === 'out' ? 1 : 0 }
            for (const link of bp.links.filter(l => l.from === n.id)) link.fromPort = port
          }
          g.setBlueprint(bp); g.setLey(ley)
          const rate = g.rate(currency); counters.nativeConfigurations++
          if (rate.gt(best.rate)) best = { ...best, rate: rate.toString(), blueprint: bp, ley,
            source: { id, label: `original frame refs=${references} depth=${made.indexOf(id)}`, port, generators: sources.length },
            refinedReferences: references, refinedDepth: made.indexOf(id) }
        }
      }
    }
    assert.equal(protectedState(s), before, 'Dense drawing search changed paid state')
    g.setBlueprint(best.blueprint); g.setLey(best.ley)
    const actual = g.rate(currency), independent = independentProduction(g)[currency]
    const error = actual.sub(independent).abs().div(actual.max(independent).max(1)).toNumber()
    assert.ok(error < 1e-8, `Dense native output mismatch: ${currency}/${error}`)
    assert.ok(actual.gte(comparison.winner.rate))
    const keep = new Set(originalIds)
    const retain = id => {
      if (keep.has(id)) return
      keep.add(id)
      for (const sh of s.designs[id]?.doc.shapes ?? []) if (sh.prim === 'sub') retain(`d${sh.p.did}`)
    }
    for (const n of s.blueprint.nodes) if (n.design) retain(n.design)
    writeFileSync(join(out, `${currency}.txt.gz`), gzipSync(serialize({
      ...s, designs: Object.fromEntries([...keep].map(id => [id, s.designs[id]])), designOrder: s.designOrder.filter(id => keep.has(id)),
    })))
    best.error = error; best.independentError = error
    comparisons[currency] = { ...comparison, winner: best, denseCandidates: tested,
      beforeDenseRate: comparison.winner.rate }
    checkpoints[currency] = hash(bytes)
    console.log(JSON.stringify({ currency, before: comparison.winner.rate, after: best.rate, references: best.refinedReferences }))
  }
  writeFileSync(join(out, 'result.json'), JSON.stringify({
    completed: true, inputResultSHA256: hash(readFileSync(join(root, 'result.json'))), checkpoints, comparisons, counters,
    sourceSHA256: { 'tools/audits/amplifier-stage-dense.mjs': hash(readFileSync(import.meta.filename)) },
    boundary: 'Additional native sweep of original radial reference frames, 4 to 256 references, all paid depths and legal orbit leaves. Same paid state; previous mixed amplifier chain retained. Finite refinement, not a global optimum.',
  }, null, 2) + '\n')
} finally { await server.close() }
