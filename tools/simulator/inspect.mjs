import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom',
  plugins: [{ name: 'exact-cluster-index', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/core/geometry/intersect.ts')) return
    return code.replace(/export function clusterPoints(?:<T>)?\(/, 'export function clusterPointsOriginal(') +
      '\nexport { clusterPointsFast as clusterPoints } from "../../../tools/simulator/fast-cluster"\n'
  } }],
})
try {
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  await server.ssrLoadModule('/src/content/index.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { albumCheck } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const g = new Game(deserialize(readFileSync(process.argv[2], 'utf8')))
  if (process.argv.includes('--compact')) {
    console.log(JSON.stringify({ hours: g.state.life.playTime / 3600, rates: g.produce,
      sigils: g.state.blueprint.nodes.filter(n => n.type === 'sigil').map(n => ({ id: n.id, name: g.state.designs[n.design]?.name, kind: g.nodeEnv(n).analysis?.kind, m: g.nodeEnv(n).analysis?.m, T: g.nodeEnv(n).analysis?.T })),
      goals: R.research.all().filter(r => ['form', 'system'].includes(r.branch) && g.researchReady(r.id)).map(r => ({ id: r.id, cost: g.researchCost(r.id), eta: g.timeToAfford(g.researchCost(r.id)) })) }))
  } else {
  console.log(JSON.stringify({ ward: g.state.ward, hours: g.state.life.playTime / 3600, requirements: g.wardRequirements(),
    albumChecks: g.state.designOrder.filter(id => g.state.designs[id].name.startsWith('alb-GRAD')).map(id => ({ name: g.state.designs[id].name, check: albumCheck(g, id, Number(g.state.designs[id].name.slice(-1))) })),
    stats: Object.fromEntries(['output.mul', 'condense.mul', 'insight.mul', 'fire.mul', 'aether.mul'].map(id => [id, g.stats.result(id)])),
    flow: g.flow.produce, unit: g.flowUnit().unit,
    P: g.bestDesignP(), nested: g.bestDesignP('generator', d => d.shapes.some(s => s.prim === 'sub')), curve: g.bestCurveP(), precision: g.precision(), capacity: g.stats.get('capacity'),
    rates: g.produce, upgrades: g.state.upgrades,
    research: R.research.all().filter(r => g.researchReady(r.id)).map(r => ({ id: r.id, cost: g.researchCost(r.id), eta: g.timeToAfford(g.researchCost(r.id)) })),
    designs: g.state.designOrder.map(id => ({ id, name: g.state.designs[id].name, P: g.designQuality(id),
      nest: g.state.designs[id].doc.shapes.some(s => s.prim === 'sub') ? g.analysisFor(id)?.cores.map(c => ({ kind: c.core.kind, value: c.value, rules: c.muls.map(m => m.rule) })) : undefined })).sort((a, b) => b.P - a.P).slice(0, 2) }, null, 2))
  }
} finally { await server.close() }
