import { createServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

// node docs/reviews/2026-10-09/player-resource/verify.mjs SAVE_CODE_FILE
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const input = process.argv[2]
if (!input) throw Error('Provide the player SW1 text file')
const server = await createServer({ root, configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave, deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { buildDesignPackage, exportDesignPackage, importDesignPackage } = await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const raw = serialize(new Game(importSave(readFileSync(input, 'utf8').trim())).state)
  const fresh = () => new Game(deserialize(raw))
  const rates = g => Object.fromEntries(['mana','insight','fire','earth','water','wind','steam','magma','thunder','dust','aether'].map(id => [id,g.rate(id).toString()]))
  const advance = g => { assert(g.research('r.sub.depth2')); assert(g.advanceWard()); assert.equal(g.state.ward, 4) }
  const mana = g => { g.setNodeCfg('n413', { w1: 9, w2: 1 }); assert(g.connect('n413', 'o2', 'n1', 'in')) }
  const base = fresh(), report = { baseline: { ward: base.state.ward, aetherBalance: base.state.res.aether.toString(), depth2Cost: base.researchCost('r.sub.depth2'), rates: rates(base), slots: [base.slotsUsed(),base.slotsMax()], chain: base.stats.get('amp.chain'), efficiency: base.stats.get('amp.efficiency'), amps: base.state.blueprint.nodes.filter(n=>n.design==='d367').map(n=>({id:n.id,info:base.flow.nodes.get(n.id).info})) }, cases: {} }
  const promoted = fresh(); advance(promoted)
  report.cases.advance = { ward: promoted.state.ward, aetherRemaining: promoted.state.res.aether.toString(), rates: rates(promoted) }
  const routed = fresh(); mana(routed)
  assert(routed.rate('mana').gt(0)); assert(routed.rate('aether').eq(base.rate('aether')))
  report.cases.mana10percent = { rates: rates(routed) }
  const combined = fresh(); advance(combined); mana(combined)
  report.cases.combined = { rates: rates(combined) }
  // Fixed investment ETA: disable automatic spending before advancing real game time.
  for (const id of Object.keys(combined.state.familiars)) combined.setFamiliarEnabled(id,false)
  const cost = combined.researchCost('r.ins2'), eta = combined.timeToAfford(cost)
  assert(Number.isFinite(eta) && eta>=0)
  combined.tick(eta + .01); assert(combined.research('r.ins2'))
  const ids = ['d2','d165','d229','d367','d384']
  for (const id of ids) { const doc = structuredClone(combined.state.designs[id].doc); doc.ins.text = doc.ins.text.repeat(2); combined.saveDesign(id,doc) }
  report.cases.ins2 = { cost, seconds: eta, slots: combined.stats.get('ins.slots'), cap: combined.stats.get('ins.cap'), inscriptions: Object.fromEntries(ids.map(id=>[combined.state.designs[id].name,combined.state.designs[id].doc.ins.text])), rates: rates(combined) }
  const reload = new Game(deserialize(serialize(combined.state)))
  assert.deepEqual(rates(reload), rates(combined))
  const packageCode = exportDesignPackage(buildDesignPackage(combined.state,ids,'玩家产线十二铭位示例','folder'))
  const bundle = importDesignPackage(packageCode)
  const receiver = new Game(deserialize(serialize(combined.state)))
  const imported = receiver.importDesignBundle(bundle)
  for(let i=0;i<ids.length;i++) {
    assert(receiver.productionShape(imported.roots[i]).economy.total.eq(combined.productionShape(ids[i]).economy.total))
    assert.equal(receiver.productionShape(imported.roots[i]).m, combined.productionShape(ids[i]).m)
  }
  writeFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'twelve-inscriptions.txt'),packageCode+'\n')
  for (const [name,text] of [['longerWithoutResearch','TUWTUWTUWTUW'],['capacityInsteadOfStrength','XYZTUW']]) {
    const probe=fresh(),doc=structuredClone(probe.state.designs.d367.doc);doc.ins.text=text;probe.saveDesign('d367',doc)
    report.cases[name]={m:probe.productionShape('d367').m,rates:rates(probe)}
  }
  assert.equal(report.cases.longerWithoutResearch.rates.insight,report.baseline.rates.insight)
  writeFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'results.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({ verified:true, ward:promoted.state.ward, eta, importedDesigns:imported.count, rates:report.cases.ins2.rates },null,2))
} finally { await server.close() }
