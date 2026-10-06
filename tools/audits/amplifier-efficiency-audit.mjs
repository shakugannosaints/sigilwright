/** Static installed-circuit and migration verification; no campaign is advanced.
 * node tools/audits/amplifier-efficiency-audit.mjs OUTPUT.json BEFORE_SOURCE BEFORE_ROUTES AFTER_ROUTES
 * ROUTES contains ordinary/skilled/dense directories with real paid checkpoints.
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { resolve, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const afterRoot = args.find(a => a.startsWith('--after-source='))?.slice(15)
const [output, beforeRoot, beforeRoutes, afterRoutes, ...userPaths] = args.filter(a => !a.startsWith('--after-source='))
if (!afterRoutes) throw Error('Expected output, old source and two checkpoint roots')
const roots = { before: resolve(beforeRoot), after: resolve(afterRoot ?? '.') }, runtimes = {}, sourceHashes = {}
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const names = ['ordinary', 'skilled', 'dense']
const checkpoints = ['just-sub', 'chapter3-end', 'first-unity-funding', 'ward5', 'ward6', 'work6']
const read = path => { const bytes = readFileSync(path); return (path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString() }
const inventory = s => Object.fromEntries(Object.entries(s.res).map(([id, n]) => [id, n.toString()]))
const rows = [], compatibility = []
try {
  for (const [side, root] of Object.entries(roots)) {
    sourceHashes[side] = Object.fromEntries(['src/core', 'src/content'].flatMap(folder =>
      readdirSync(join(root, folder), { recursive: true }).filter(p => p.endsWith('.ts'))
        .map(p => `${folder}/${p.replaceAll('\\', '/')}`)).map(p => [p, hash(join(root, p))]))
    const server = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
      resolve: { alias: {
        'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'),
        fflate: fileURLToPath(import.meta.resolve('fflate')),
      } }, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
    await server.ssrLoadModule('/src/content/index.ts')
    const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
    const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
    const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
    const Decimal = (await server.ssrLoadModule('break_eternity.js')).default
    runtimes[side] = { server, Game, deserialize, serialize, R }
    for (const name of names) for (const checkpoint of checkpoints) {
      const path = join(side === 'before' ? beforeRoutes : afterRoutes, name, `${checkpoint}.txt.gz`)
      const g = new Game(deserialize(read(path)))
      const nodes = g.state.blueprint.nodes.filter(n => n.design)
      const amplifiers = nodes.filter(n => g.productionShape(n.design)?.kind === 'amplifier')
      const rates = Object.fromEntries(Object.keys(g.produce).map(id => [id, g.rate(id).toString()]))
      const grade = [1, 2, 3, 4, 5].filter(n => g.hasResearch(`r.amp.eff.${n}`)).at(-1) ?? 0
      const row = { side, name, checkpoint, t: g.state.life.playTime, ward: g.state.ward,
        slots: g.slotsMax(), sources: nodes.length - amplifiers.length, amplifiers: amplifiers.length,
        learnedDepth: g.stats.get('amp.chain'), efficiency: R.stats.has('amp.efficiency') ? g.stats.get('amp.efficiency') : 1,
        fullDepth: R.stats.has('amp.fullDepth') ? g.stats.get('amp.fullDepth') : g.stats.get('amp.chain'), grade, rates,
        stages: amplifiers.map(n => {
          const info = g.flow.nodes.get(n.id).info
          return { id: n.id, depth: Number(info.chainDepth), nominal: String(info.m),
            actual: String(info.effectiveM ?? (new Decimal(info.in).gt(0) ? new Decimal(info.total).div(info.in) : 1)),
            throughput: String(info.T), blocked: String(info.chainBlocked) }
        }) }
      if (checkpoint === 'work6' && amplifiers.length >= 3 && nodes.length === g.slotsMax()) {
        // Keep the paid state and total facility budget; exchange the last
        // three amplifiers for copies of the same source, with the route's ley.
        const original = JSON.parse(JSON.stringify(g.state.blueprint)), ley = JSON.parse(JSON.stringify(g.state.ley))
        const source = nodes.find(n => g.productionShape(n.design)?.kind === 'generator').design
        const amplifier = amplifiers[0].design, count = nodes.length - amplifiers.length + 3
        const installed = [], links = [], active = []
        const put = (id, type, design) => {
          installed.push({ id, type, ...(design ? { design, cfg: { combined: 1 } } : {}), x: installed.length * 160, y: 0 })
          if (design) active.push(id)
        }
        const wire = (from, to) => links.push({ id: `l${links.length}`, from, to, fromPort: 'out', toPort: 'in' })
        for (let i = 0; i < count; i++) put(`s${i}`, 'sigil', source)
        put('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge')
        let tail = 'merge'
        for (let i = count; i < nodes.length; i++) { put(`amp${i}`, 'sigil', amplifier); wire(tail, `amp${i}`); tail = `amp${i}` }
        g.setBlueprint({ nodes: installed, links })
        g.setLey({ ...ley, pos: Object.fromEntries(active.map((id, i) => [id, { x: (i % 3 - 1) * .6, y: 0 }])) })
        row.threeFewerAmplifiers = { sources: count, amplifiers: amplifiers.length - 3,
          aetherRetained: g.rate('aether').div(rates.aether).toString(), sameInvestment: true, extraResources: false }
        g.setBlueprint(original); g.setLey(ley)
      }
      if (side === 'after' && grade < 5) {
        // Isolated one-grade comparison: unchanged blueprint and investments.
        // The grant is a static effect probe, never a funded or timed campaign.
        const blueprint = JSON.stringify(g.state.blueprint), before = { ...g.produce }
        g.state.research.push(`r.amp.eff.${grade + 1}`); g.invalidate()
        row.nextGrade = { grade: grade + 1, funded: false, ratios: Object.fromEntries(Object.entries(before)
          .filter(([, rate]) => rate.gt(0)).map(([id, rate]) => [id, g.rate(id).div(rate).toString()])) }
        if (JSON.stringify(g.state.blueprint) !== blueprint) throw Error('Effect probe changed the circuit')
      }
      rows.push(row)
    }
  }
  const old = runtimes.before, current = runtimes.after
  const migrationInputs = names.flatMap(name => ['ward5', 'work6'].map(checkpoint => ({ name, checkpoint, path: join(beforeRoutes, name, `${checkpoint}.txt.gz`) })))
    .concat(userPaths.map(path => ({ name: basename(path), checkpoint: 'user', path })))
  for (const { name, checkpoint, path } of migrationInputs) {
    const text = read(path)
    const a = new old.Game(old.deserialize(text)), b = new current.Game(current.deserialize(text))
    const before = inventory(a.state), after = inventory(b.state)
    if (JSON.stringify(before) !== JSON.stringify(after)) throw Error(`Migration changed resources: ${path}`)
    if (JSON.stringify(a.state.upgrades) !== JSON.stringify(b.state.upgrades)) throw Error('Migration changed investments')
    if (a.state.research.some(id => !b.hasResearch(id))) throw Error('Migration removed a learned capability')
    const ratios = Object.fromEntries(Object.entries(a.produce).filter(([, rate]) => rate.gt(0))
      .map(([id, rate]) => [id, b.rate(id).div(rate.toString()).toString()]))
    if (Object.values(ratios).some(r => Math.abs(Number(r) - 1) > 1e-10)) throw Error(`Migration changed paid production: ${path}`)
    const saved = current.serialize(b.state)
    if (current.serialize(current.deserialize(saved)) !== saved) throw Error('Migration is not idempotent')
    compatibility.push({ name, checkpoint, fullDepth: b.stats.get('amp.fullDepth'), ratios, resourcesRetained: true, idempotent: true })
  }
  for (const [side, files] of Object.entries(sourceHashes)) for (const [path, sha] of Object.entries(files))
    if (hash(join(roots[side], path)) !== sha) throw Error(`Source changed during static audit: ${side}/${path}`)
  writeFileSync(output, JSON.stringify({ scope: 'Static real paid checkpoints. Next-grade effects are isolated unfunded probes; drawings and choices are not timed.', sourceHashes, rows, compatibility }, null, 2) + '\n')
  console.log(JSON.stringify({ checkpoints: rows.length, migrations: compatibility.length,
    ending: rows.filter(r => r.checkpoint === 'work6').map(({side,name,sources,amplifiers,slots}) => ({side,name,sources,amplifiers,slots})) }))
} finally {
  for (const r of Object.values(runtimes)) await r.server.close()
}
