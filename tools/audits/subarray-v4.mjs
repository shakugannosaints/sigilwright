/** Bounded static reference, not a fresh-game pacing run or an optimality claim.
 * node tools/audits/subarray-v4.mjs OUTPUT.json [PLAYER_SAVE.txt]
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const sha = data => createHash('sha256').update(data).digest('hex')
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave, deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { circleAmp } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const input = 'docs/reviews/2026-10-04/economy-v3/j-fixed-ii-check/data/v3-j-fixed-ii-check-ward3.txt.gz'
  const text = gunzipSync(readFileSync(input)).toString('utf8')
  const read = s => s.trim().startsWith('SW1.') ? importSave(s.trim()) : deserialize(s)
  const base = read(text)
  const sources = ['src/core/sigil/economy.ts', 'src/core/sigil/sub-contract.ts', 'src/core/economy/game.ts',
    'src/content/economy/sub-progression.ts', 'src/content/economy/balance.ts', 'src/content/economy/nodes.ts',
    'src/content/economy/pricing.ts', 'src/content/economy/project-prices.ts', 'tools/audits/subarray-v4.mjs']
  const result = { kind: 'controlled-static-reference', economyVersion: 4, schema: 7, at: new Date().toISOString(),
    gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceHashes: Object.fromEntries(sources.map(path => [path, sha(readFileSync(path))])),
    input, inputSHA256: sha(readFileSync(input)),
    boundary: 'Chapter III entry investments frozen; no injected bank balances, no resets or campaign simulation. Methods assumed mastered. Four rotated concentric sub references per layer, subject to actual content/symmetry deduplication; five amplifier stages; 50/50 fire/ether time, fire delivery split equally between mana and insight. Later rows change chapter/capabilities only: they are not reached new-game checkpoints.', stages: [] }
  for (const node of BAL.v4.subResearch) {
    const g = new Game(deserialize(serialize(base))), depth = node.depth - 1
    g.state.ward = node.tier
    g.state.research = g.state.research.filter(id => !R.research.get(id)?.retired || (R.research.get(id)?.tier ?? 1) < 3)
    for (const r of R.research.all()) if (!r.retired && (r.tier ?? 1) <= node.tier && !r.id.startsWith('r.sub.')
      && r.requires.every(id => !id.startsWith('r.sub.') || (BAL.v4.subResearch.find(n => n.id === id)?.depth ?? Infinity) <= depth))
      if (!g.state.research.includes(r.id)) g.state.research.push(r.id)
    for (const r of BAL.v4.subResearch) if (r.depth <= depth) g.state.research.push(r.id)
    for (const r of R.rules.all()) if ((r.tier ?? 1) <= node.tier) g.state.rules[r.id] = 'mastered'
    for (const key of Object.keys(g.state.flags)) if (/^legacy.sub|^album\.|^ability.subLey/.test(key)) delete g.state.flags[key]
    g.state.upgrades['a.depth'] = 0; g.state.upgrades['rw.depth'] = 0
    for (const f of R.familiars.all()) g.state.familiars[f.id] = false
    g.invalidate()
    const build = (element, child) => {
      let doc = emptyDoc()
      const put = (prim, p) => { doc = addShape(doc, prim, p).doc }
      const n = element === 'fire' ? 6 : 5
      for (let i = 0; i < (element === 'fire' ? 2 : 1); i++) put(element === 'fire' ? 'tri' : 'pent', { cx: 0, cy: 0, R: .475, rot: i * 2 * Math.PI / n })
      for (const r of [.475, .8]) put('circle', { cx: 0, cy: 0, r })
      for (let i = 0; i < n * 2; i++) put('ray', { x: 0, y: 0, a: i * Math.PI / n })
      if (child) for (let i = 0; i < 4; i++) put('sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .95, rot: i * 2 * Math.PI / (n * 4) })
      doc.ins = { text: element === 'fire' ? 'ABBBBC' : 'QRRRRS' }
      return doc
    }
    const source = {}
    for (const element of ['fire', 'aether']) {
      let id = g.createDesign(`reference ${element} leaf`, build(element))
      for (let level = 0; level < depth; level++) id = g.createDesign(`reference ${element} ${level + 1}`, build(element, id))
      source[element] = id
    }
    const amp = g.createDesign('reference amplifier', circleAmp(8, 6, 'TUUUUW'))
    const count = Math.min(5, g.slotsMax() - 1), rates = {}
    for (const element of ['fire', 'aether']) {
      const nodes = [{ id: 'source', type: 'sigil', design: source[element], x: 0, y: 0, cfg: { combined: 1 } }], links = []
      for (let i = 0; i < count; i++) {
        nodes.push({ id: `a${i}`, type: 'sigil', design: amp, x: i + 1, y: 0 })
        links.push({ id: `l${i}`, from: i ? `a${i - 1}` : 'source', fromPort: 'out', to: `a${i}`, toPort: 'in' })
      }
      nodes.push({ id: 'split', type: 'splitter', x: 8, y: 0, cfg: { n: 2 } }, { id: 'mana', type: 'condenser', x: 9, y: 0 }, { id: 'insight', type: 'altar', x: 9, y: 1 })
      links.push({ id: 'split-in', from: count ? `a${count - 1}` : 'source', fromPort: 'out', to: 'split', toPort: 'in' },
        { id: 'mana-in', from: 'split', fromPort: 'o1', to: 'mana', toPort: 'in' }, { id: 'insight-in', from: 'split', fromPort: 'o2', to: 'insight', toPort: 'in' })
      // The ether phase stores the complete final chain output instead of splitting it.
      g.setBlueprint({ nodes: element === 'aether' ? nodes.slice(0, count + 1) : nodes, links: element === 'aether' ? links.slice(0, count) : links })
      rates[element] = g.produce
    }
    const income = { insight: rates.fire.insight.mul(.5), aether: rates.aether.aether.mul(.5) }
    const cost = g.researchCost(node.id)
    const seconds = Object.entries(cost).reduce((t, [id, amount]) => t.max(amount.div(income[id])), g.stats.getD('output.mul').mul(0))
    result.stages.push({ research: node.id, chapter: node.tier, depthBefore: depth, amplifiers: count,
      income, cost, fullBillSeconds: seconds.toString(), output: g.stats.getD('output.mul'), aetherMultiplier: g.stats.getD('aether.mul') })
  }
  if (process.argv[3]) {
    const text = readFileSync(process.argv[3], 'utf8'), g = new Game(read(text)), before = serialize(g.state)
    const rates = g.produce
    const saved = serialize(g.state), restored = new Game(deserialize(saved))
    result.player = { inputSHA256: sha(readFileSync(process.argv[3])), chapter: g.state.ward, economicDepth: g.economicSubDepth(), rates,
      schema: g.state.schema, legacyCourses: g.state.research.filter(id => R.research.get(id)?.retired).length,
      stableSave: saved === serialize(restored.state), ratesStable: Object.entries(rates).every(([id, n]) => restored.rate(id).eq(n)),
      resourcesUntouchedByEvaluation: before === serialize(g.state) }
  }
  writeFileSync(process.argv[2], JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally { await server.close() }
