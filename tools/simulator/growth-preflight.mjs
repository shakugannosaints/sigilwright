/** Check the early and late growth omissions before starting campaign calibration. */
import { createServer } from 'vite'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const out = process.env.SIM_OUT ?? 'F:/temp/codex/sigilwright-growth-calibration'
mkdirSync(out, { recursive: true })
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { STRATEGIES } = await server.ssrLoadModule('/tools/simulator/strategy.ts')
  const { growthPolicy, nextGrowthResearch } = await server.ssrLoadModule('/tools/simulator/growth-search.ts')
  const { GROWTH_BUILDERS } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const H = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { Decimal } = H
  const phases = JSON.parse(gunzipSync(readFileSync('docs/reviews/2026-10-03/manual-economy-audit/data/phases.json.gz')))
  const results = []
  for (const previous of phases) {
    const g = new Game(deserialize(gunzipSync(readFileSync(`docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints/${previous.name}.txt.gz`)).toString()))
    const before = g.produce, beforeUpgrades = JSON.stringify(g.state.upgrades)
    const legal = GROWTH_BUILDERS.filter(b => b.needs.every(id => g.hasResearch(id)) && (b.tier ?? 1) <= g.state.ward)
      .map(b => ({ id: b.id, doc: b.build(), a: H.productionAnalysis(g, b.build()) }))
    const score = c => Object.entries(H.physicalGenerator(g, c.a)).reduce((s, [id,x]) => id === 'aether' ? s : s.add(x.mul(1)), new Decimal(0))
    const main = legal.sort((a,b)=>score(b).cmp(score(a)))[0]
    const existing = Object.values(g.state.designs).find(d=>d.name==='sim')
    if (main && existing) g.saveDesign(existing.id, main.doc)
    if (g.state.designs['el-aether']) {
      const ether = legal.filter(c=>c.a.output.aether>0).sort((a,b)=>b.a.output.aether-a.a.output.aether)[0]
      if (ether && ether.a.output.aether > g.analysisFor('el-aether').output.aether) g.saveDesign('el-aether',ether.doc)
    }
    const benchmark = Object.fromEntries(Object.entries(previous.cost).map(([id,n])=>[id,new Decimal(n)]))
    const started = performance.now(); growthPolicy(STRATEGIES.skilled,()=>Object.fromEntries(Object.entries(benchmark).map(([id,c])=>[id,c.add(g.state.res[id]??0)])))(g)
    const after = g.produce, independent = H.independentProduction(g)
    let error = 0
    for (const id of Object.keys(after)) error = Math.max(error,H.relativeError(new Decimal(after[id]??0),independent[id]??new Decimal(0)))
    if (error > 1e-8 || JSON.stringify(g.state.upgrades)!==beforeUpgrades) throw new Error(`Preflight failed ${previous.name}`)
    const goal = nextGrowthResearch(g), cost = Object.fromEntries(Object.entries(previous.cost).map(([id,n])=>[id,new Decimal(n)]))
    const seconds = rates=>Math.max(...Object.entries(cost).map(([id,c])=>c.div(rates[id]?.max('1e-300')??'1e-300').toNumber()))
    const row = { name: previous.name, ward: g.state.ward, source: main?.id, goal:goal?.id,
      before:Object.fromEntries(Object.entries(before).map(([id,n])=>[id,n.toString()])),
      after:Object.fromEntries(Object.entries(after).map(([id,n])=>[id,n.toString()])),
      originalPriceSeconds:seconds(before), optimizedPriceSeconds:seconds(after), manualPriceSeconds:previous.manualSeconds,
      mainAmps:g.state.blueprint.nodes.filter(n=>n.id.startsWith('growth-main-amp')).length,
      aetherAmps:g.state.blueprint.nodes.filter(n=>n.id.startsWith('growth-aether-amp')).length,
      ley:g.leyOpen()?{unique:g.ley().model.points.length,multiplier:g.ley().mean,named:g.ley().named}:null,
      error,wallSeconds:(performance.now()-started)/1000 }
    results.push(row); console.log(JSON.stringify(row))
  }
  writeFileSync(`${out}/preflight.json`,JSON.stringify(results,null,2))
} finally {await server.close()}
