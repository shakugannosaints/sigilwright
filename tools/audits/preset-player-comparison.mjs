/** Read-only native comparison. Shared context changes neither source drawings nor investments. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const input = process.argv[2]
if (!input) throw new Error('Usage: node tools/audits/preset-player-comparison.mjs <SW1 save> [report.json]')
const output = resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-preset-comparison-20261012/results.json')
const code = readFileSync(input, 'utf8'), sha = x => createHash('sha256').update(x).digest('hex')
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/sigilwright-preset-comparison-20261012/vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game, designP } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { importSave, cloneSaveState } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { BOUNDARY_STUDIES } = await server.ssrLoadModule('/src/content/economy/boundary-research.ts')
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { generatorRates, amplifierCapacity } = await server.ssrLoadModule('/src/content/economy/nodes.ts')
  const player = new Game(importSave(code)), gift = new Game()
  assert.equal(executeTestCode(gift, 'whosyourdaddy'), true)
  const Decimal = player.state.res.mana.constructor
  const amounts = x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.toString()]))
  const giftIds = Object.entries(gift.state.flags).filter(([key]) => /^testing\.production\.(amplifier|(?:fire|earth|water|wind|aether)\.\d+)$/.test(key)).map(([, id]) => 'd' + id)
  const roots = ELEMENTS.map(e => giftIds.filter(id => gift.state.flags[`testing.production.${e}.10`] === Number(id.slice(1)))[0]).filter(Boolean)
  const giftAmp = 'd' + gift.state.flags['testing.production.amplifier']
  roots.push(giftAmp)
  assert.equal(roots.length, 6)
  const deployed = [...new Set(player.state.blueprint.nodes.filter(n => n.type === 'sigil' && n.design).map(n => n.design))]
  const metrics = (g, id) => {
    const d = g.state.designs[id], base = { id, name: d.name, shapes: d.doc.shapes.length, ready: g.designReady(id), unresolved: !!d.unresolved }
    if (!base.ready) return base
    const a = g.analysisFor(id), p = g.productionShape(id), units = g.flowUnit()
    const normalized = generatorRates({ stats: g.stats, k: g.stats.get('k'), analysis: p, ...units, ley: 1 })
    const rates = Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(normalized[e]).mul(e === 'aether' ? units.aetherUnit : units.unit).toString()]))
    return { ...base, kind: p.kind, qualityP: designP(a), load: a.load, expandedLoad: a.expandedLoad, capacity: a.capacity, eta: a.eta,
      activeShapes: a.shapesActive, symmetry: a.symmetry, junctions: a.junctions, inscription: a.ins && { written: a.ins.written, counted: a.ins.counted, slots: a.ins.slots, grammar: a.ins.grammar },
      geometricTotal: a.total, settledOutput: amounts(p.economy.output), settledTotal: p.economy.total.toString(),
      geometricMultiplier: a.ins?.raw.m ?? a.m, effectiveMultiplier: p.m, throughputT: p.T,
      amplifierCapacityPerSecond: amplifierCapacity({ stats: g.stats, analysis: p }).toString(), standaloneElementRates: rates,
      standaloneElementTotal: Object.values(rates).reduce((n, v) => n.add(v), new Decimal(0)).toString() }
  }
  const rows = (g, ids, label) => ids.map(id => {
    console.log(JSON.stringify({ phase: label, id, name: g.state.designs[id].name }))
    return metrics(g, id)
  })
  const own = { player: { alreadyInN0: !!player.state.inkWorld, rates: amounts(player.produce), designs: rows(player, deployed, 'player-own') },
    cheat: { rates: amounts(gift.produce), designs: rows(gift, roots, 'cheat-own') } }
  const common = cloneSaveState(player.state)
  delete common.inkWorld; delete common.offlineProgress; delete common.speedrun
  common.research = common.research.filter(id => !id.startsWith('r.ink.'))
  for (const id of BOUNDARY_STUDIES) if (!common.research.includes(id)) common.research.push(id)
  for (const id of Object.keys(common.researchLv)) if (id.startsWith('r.ink.')) delete common.researchLv[id]
  for (const id of Object.keys(common.flags)) if (id.startsWith('ink.')) delete common.flags[id]
  const removed = new Set(common.blueprint.nodes.filter(n => n.type.startsWith('ink-')).map(n => n.id))
  common.blueprint.nodes = common.blueprint.nodes.filter(n => !removed.has(n.id))
  common.blueprint.links = common.blueprint.links.filter(l => !removed.has(l.from) && !removed.has(l.to))
  const remap = Object.fromEntries(giftIds.map((id, i) => [id, 'd' + (1000001 + i)]))
  for (const id of giftIds) {
    const d = structuredClone(gift.state.designs[id]); d.id = remap[id]
    for (const s of d.doc.shapes) if (s.prim === 'sub') {
      assert.ok(remap['d' + s.p.did], 'Preset dependency must be copied')
      s.p.did = Number(remap['d' + s.p.did].slice(1))
    }
    common.designs[remap[id]] = d; common.designOrder.push(remap[id])
    // Reversing the identifier mapping must recover identical source drawings.
    const recovered = structuredClone(d.doc)
    const reverse = Object.fromEntries(Object.entries(remap).map(([from, to]) => [to, from]))
    for (const s of recovered.shapes) if (s.prim === 'sub') s.p.did = Number(reverse['d' + s.p.did].slice(1))
    assert.deepEqual(recovered, gift.state.designs[id].doc)
  }
  const shared = new Game(common)
  const playerRows = rows(shared, player.state.designOrder, 'shared-player')
  const cheatRows = rows(shared, roots.map(id => remap[id]), 'shared-cheat')
  const best = Object.fromEntries(['fire', 'earth', 'water', 'wind', 'aether'].map(e => {
    const candidates = playerRows.filter(r => r.ready && r.kind === 'generator').sort((a, b) => new Decimal(b.standaloneElementRates[e]).cmp(a.standaloneElementRates[e]))
    const preset = cheatRows.find(r => r.id === remap['d' + gift.state.flags[`testing.production.${e}.10`]])
    return [e, { player: candidates[0]?.id, cheat: preset?.id, ratioCheatOverPlayer: preset && new Decimal(preset.standaloneElementRates[e]).div(candidates[0].standaloneElementRates[e]).toString() }]
  }))
  const blueprintRates = { player: amounts(shared.produce) }
  const changedAmp = cloneSaveState(common)
  for (const n of changedAmp.blueprint.nodes) if (n.type === 'sigil' && n.design && shared.productionShape(n.design)?.kind === 'amplifier') n.design = remap[giftAmp]
  blueprintRates.playerWithCheatAmplifiers = amounts(new Game(changedAmp).produce)
  const giftLayout = cloneSaveState(common)
  giftLayout.blueprint = structuredClone(gift.state.blueprint); giftLayout.ley = structuredClone(gift.state.ley)
  for (const n of giftLayout.blueprint.nodes) if (n.design && remap[n.design]) n.design = remap[n.design]
  blueprintRates.cheatLayout = amounts(new Game(giftLayout).produce)
  for (const id of player.state.designOrder) assert.deepEqual(common.designs[id].doc, player.state.designs[id].doc)
  assert.equal(sha(readFileSync(input, 'utf8')), sha(code))
  const report = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), inputSha256: sha(code),
    sourceHashes: Object.fromEntries(['src/core/economy/game.ts', 'src/content/economy/nodes.ts', 'src/content/testing/productionPresets.ts'].map(p => [p, sha(readFileSync(p))])),
    own, commonContext: { basis: 'Player current ordinary research, investments, stars and precision; all five boundary studies enabled for both; remove N0 effects and ink devices. No retired research added. Neutral ley=1 for standalone rates.',
      capacity: shared.ctx().capacity, precision: shared.precision(), subDepth: shared.economicSubDepth(), research: common.research.length,
      upgrades: common.upgrades, player: playerRows, cheat: cheatRows, bestPerElement: best, blueprintRates },
    checks: { sourceSaveUnchanged: true, playerDrawingsUnchanged: true, presetDrawingsUnchangedExceptReferenceIds: true },
    limitations: 'P is geometric quality without inscription, not production/s. Standalone elemental output excludes blueprint amplifiers/conversion/ley. Blueprint rates use native net settlement and their respective layouts; amplifier replacement changes only design references. Unready designs remain unready. Current N0 ordinary investments are not historical pre-N0 investments. Read-only computation; no ticks or automated growth.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ output, best, blueprintRates }))
} finally { await server.close() }
