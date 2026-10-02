/** Read-only accounting of an actual checkpoint: no unlocks or resources are granted. */
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const g = new Game(deserialize(readFileSync(process.argv[2], 'utf8')))
  for (const stat of ['output.mul', 'fire.mul', 'water.mul', 'earth.mul', 'wind.mul', 'condense.mul', 'insight.mul', 'fusion.mul', 'k', 'stardust.mul', 'crown.mul', 'seal.mul']) {
    const r = g.stats.result(stat)
    console.log(stat, r.d.toString(), r.parts.map(p => `${p.source}:${p.op}:${p.d}`).join(' '))
  }
  console.log('nodes', g.state.blueprint.nodes.map(n => [n.id,n.type,n.design]))
  console.log('produce', Object.fromEntries(Object.entries(g.produce).map(([k,v])=>[k,v.toString()])))
  for (const n of g.state.blueprint.nodes.filter(n=>n.type==='sigil'&&n.design)) {
    const a=g.analysisFor(n.design)
    console.log('sigil', n.id, a.kind, a.total, a.geometricFour, a.load, a.eta)
  }
  if (process.argv.includes('--album')) {
    const { albumCheck, albumSignature, GRADUATION_TASKS } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
    const { layeredHexagram, layeredPentad } = await server.ssrLoadModule('/tools/simulator/extreme-designs.ts')
    for (const n of [2, 3, 4, 5]) for (const [id, doc] of [[`basic-hex-${n}`, layeredHexagram(n)], [`basic-pent-${n}`, layeredPentad(n)]]) {
      const a = g.analyzeDoc(doc)
      console.log('portfolio simple layers', JSON.stringify({ id, P: a.ins?.raw.total ?? a.total, sig: albumSignature(a), load: a.load }))
    }
    for (const id of ['PENT6', 'PENT12']) {
      const saved = Object.values(g.state.designs).find(d => d.name === `alb-${id}`)
      if (!saved) continue
      const doc = { ...saved.doc, shapes: saved.doc.shapes.filter(s => s.prim !== 'circle') }
      const a = g.analyzeDoc(doc)
      console.log('portfolio open probe', JSON.stringify({ id, P: a.ins?.raw.total ?? a.total, sig: albumSignature(a), load: a.load }))
    }
    console.log('album', JSON.stringify(g.state.album))
    for (const [slot, task] of GRADUATION_TASKS.entries()) {
      const rows = Object.values(g.state.designs).filter(d => d.name.startsWith('alb-')).map(d => {
        const c = albumCheck(g, d.id, slot)
        return { name: d.name, P: c?.P, need: c?.need, share: c?.methodShare, named: c?.named, blocked: c?.reqs.filter(r=>!r.ok).map(r=>r.key) }
      }).sort((a,b)=>(b.P??0)-(a.P??0))
      console.log('album assignment ' + task.id, JSON.stringify(rows))
    }
    console.log('research', JSON.stringify(g.state.research))
  }
} finally { await server.close() }
